"""Finite operational semantics for Input consistency. No timing-bound inference."""
from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations

from .base import Unknown, integer, need


@dataclass
class Budget:
    limit: int = 150000
    spent: int = 0

    def __post_init__(self):
        integer(self.limit, "/budget", 0, 5000000)

    def step(self):
        self.spent += 1
        if self.spent > self.limit:
            raise Unknown("search_budget")


@dataclass(frozen=True)
class State:
    remaining: tuple
    wake: tuple
    previous: frozenset


@dataclass(frozen=True)
class Frame:
    t: int
    pending: frozenset
    prior: frozenset
    eligible: frozenset
    ready: frozenset
    running: frozenset


# Deletable conjuncts for the diagnostic core. Physical constraints, rank,
# lock ownership, preemption and scheduling comparators remain fixed.
CLAUSES = frozenset({"readiness", "order", "work", "dispatch"})


def subsets(items, cap=None):
    ordered = sorted(items)
    for size in range(min(len(items),len(items) if cap is None else cap)+1):
        for sub in combinations(ordered,size):
            yield frozenset(sub)


class Machine:
    def __init__(self, system, env):
        self.units, self.env = env.units, env
        self.m = system["cores"]
        self.b = system["bindings"]
        self.indices = range(len(self.units))
        by_id = {u.id:i for i,u in enumerate(self.units)}
        self.pred = [tuple(by_id[k] for k in u.prior) for u in self.units]
        self.older = [frozenset(k for k,v in enumerate(self.units)
                                if v.task==u.task and v.at<u.at) for u in self.units]
        self.pauses = [dict(u.pauses) for u in self.units]
        self.initial = State(tuple(u.cost for u in self.units),
                             tuple(u.at+self.pauses[i].get(0,0) for i,u in enumerate(self.units)),
                             frozenset())
        self.priority = [(u.rank,u.id if self.b["tie"]=="tie.id@1" else "")
                         for u in self.units]

    def snapshot(self,t,s):
        r, us = s.remaining, self.units
        pending = frozenset(i for i in self.indices if us[i].at<=t and r[i]>0)
        prior = frozenset(i for i in pending if not (self.older[i] & pending))
        held = {us[i].lock:i for i in pending if us[i].lock and r[i]<us[i].cost}
        eligible = frozenset(i for i in pending if s.wake[i]<=t
                             and not any(r[k] for k in self.pred[i])
                             and held.get(us[i].lock,i)==i)
        return pending,prior,eligible

    def lock_ok(self,running):
        locks = [self.units[k].lock for k in running if self.units[k].lock]
        return len(locks)==len(set(locks))

    def frames(self,t,s,budget,keep=CLAUSES):
        """Remove predicates, never rewrite remaining ones when minimizing a core."""
        need(set(keep) <= CLAUSES,"unknown_clause")
        p,h,e = self.snapshot(t,s)
        b = self.b
        fixed_order = b["order"]=="order.serial@1"
        head = b["readiness"] in {"ready.head@1","ready.eligibleHead@1"}
        chosen = e & h if head else e
        # Dropping readiness leaves R ⊆ eligible. This is a local existential relaxation.
        for ready in ([chosen] if "readiness" in keep else subsets(e)):
            continued = (s.previous & ready if b["preemption"]=="preempt.segment@1"
                         else frozenset())
            for run in subsets(ready,self.m):
                budget.step()
                if not continued <= run or not self.lock_ok(run):
                    continue
                if "order" in keep and fixed_order and not run<=h:
                    continue
                wait = ready-run

                def compatible(j, base):
                    return (not fixed_order or j in h) and self.lock_ok(base|{j})

                if "work" in keep and len(run)<self.m and wait:
                    if b["work"]=="work.busy@1":
                        continue
                    if b["work"]=="work.maximal@1" and any(compatible(j,run) for j in wait):
                        continue
                if "dispatch" in keep and any(
                    self.priority[i]>self.priority[j] and
                    (b["dispatch"]=="dispatch.strict@1" or compatible(j,run-{i}))
                    for i in run-continued for j in wait):
                    continue
                yield Frame(t,p,h,e,ready,run)

    def advance(self,s,f):
        r, w = list(s.remaining),list(s.wake)
        for i in sorted(f.running):
            r[i] -= 1
            delay = self.pauses[i].get(self.units[i].cost-r[i],0)
            if delay:
                w[i] = f.t+1+delay
        previous = (f.running if self.b["preemption"]=="preempt.segment@1" else frozenset())
        return State(tuple(r),tuple(w),previous)

    def names(self,indices):
        return tuple(self.units[k].id for k in sorted(indices))

    def record(self,frame):
        return {"t":frame.t, **{k:list(self.names(getattr(frame,k))) for k in
                                ("pending","prior","eligible","ready","running")}}

    def explore(self,budget,keep=CLAUSES):
        """SAT means a complete prefix of exactly H slots, not all jobs completed."""
        states = {self.initial:[]}
        levels = [1]
        for t in range(self.env.horizon):
            nxt = {}
            for s,path in states.items():
                for f in self.frames(t,s,budget,keep):
                    after = self.advance(s,f)
                    if after not in nxt:
                        nxt[after] = path+[self.record(f)]
            levels.append(len(nxt))
            if not nxt:
                sample,path = next(iter(states.items()))
                p,h,e = self.snapshot(t,sample)
                return {"status":"conflict","at":t,"levels":levels,"sample_prefix":path,
                        "state":{"pending":list(self.names(p)),"prior":list(self.names(h)),
                                 "eligible":list(self.names(e))}}
            states = nxt
        return {"status":"witness","levels":levels,"prefix":next(iter(states.values()))}

    def core(self,budget):
        """Deletion-minimal under the fixed background. Minimal cardinality not promised."""
        if self.explore(budget)["status"]!="conflict":
            return None
        keep = set(CLAUSES)
        for k in sorted(CLAUSES):
            if self.explore(budget,keep-{k})["status"]=="conflict":
                keep.remove(k)
        tests = {k:self.explore(budget,keep-{k}) for k in sorted(keep)}
        need(all(v["status"]=="witness" for v in tests.values()),"invalid_core")
        return {"slots":sorted(keep),"rules":[self.b[k] for k in sorted(keep)],
                "background":{k:v for k,v in self.b.items() if k not in CLAUSES},
                "disabled":sorted(CLAUSES-keep),
                "drop_witness":{k:v["prefix"] for k,v in tests.items()},
                "scope":"deletion-minimal relative to fixed physical and comparison semantics"}

    def local(self,prefix,unit,budget,keep=CLAUSES):
        """Local consequences conditioned on one replayed prefix, never a system fact."""
        s = self.initial
        need(len(prefix)<self.env.horizon,"past_horizon")
        for t,step in enumerate(prefix):
            f = next((f for f in self.frames(t,s,budget,keep) if self.record(f)==step),None)
            need(f is not None,"bad_prefix")
            s = self.advance(s,f)
        names = [u.id for u in self.units]
        need(unit in names, "unknown_unit")
        k = names.index(unit)
        t = len(prefix)
        flags = sorted({k in f.ready for f in self.frames(t,s,budget,keep)})
        return {"scope":"next-step","at":t,"unit":unit,"possible_ready":flags,
                "status":("inconsistent" if not flags else "conditional" if len(flags)==1 else "open"),
                "dependencies":sorted(keep),"prefix":prefix}
