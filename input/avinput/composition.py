"""Check each admitted environment and, separately, common decisions on every history."""
from __future__ import annotations

from .base import Invalid, Unknown, digest, need
from .compiler import ready_for_exploration
from .engine import Budget, Machine
from .environment import build
from .library import Library
from .observations import flatten, label, observe, replay


def causal(machines, budget, mode="release_plan"):
    """Finite safety game over a supplied family with release-time observations.

    All results are relative to the public family and observation model. An
    environment may not reveal the identity of its future through its index.
    """
    if not machines:
        raise Unknown("empty_family")
    horizons = {m.env.horizon for m in machines}
    if len(horizons)!=1:
        raise Unknown("mixed_horizons")
    H = next(iter(horizons))
    memo = {}

    def solve(t, cohort):
        if t == H:
            return True, []
        key = (t,cohort)
        if key in memo:
            return memo[key]
        # The environment chooses this tick's observation before the scheduler acts.
        groups = {}
        for i,s in cohort:
            groups.setdefault(observe(machines[i],t,s,mode),[]).append((i,s))
        policy = []
        for observation, members in sorted(groups.items()):
            choices = {}
            for i,s in members:
                m = machines[i]
                choices[i] = {m.names(f.running):m.advance(s,f)
                              for f in m.frames(t,s,budget)}
            common = set.intersection(*(set(c) for c in choices.values()))
            failures = []
            for action in sorted(common):
                nxt = tuple((i,choices[i][action]) for i,s in members)
                success, child = solve(t+1,nxt)
                if success:
                    policy.append({"t":t,"observed":list(observation),"run":list(action),
                                   "children":child})
                    break
                failures.append({"run":list(action),"failure_at":child["at"],
                                 "blocked_members":child["members"]})
            else:
                memo[key] = False, {"at":t,"observed":list(observation),
                                    "members":[i for i,s in members],
                                    "common":[list(a) for a in sorted(common)],
                                    "failed_choices":failures}
                return memo[key]
        memo[key] = True,policy
        return memo[key]

    ok, data = solve(0,tuple((i,m.initial) for i,m in enumerate(machines)))
    return {"status":"strategy" if ok else "no_strategy",
            "format":"av.policy/1","mode":mode,"observations":label(mode),
            "policy" if ok else "losing_node":flatten(data) if ok else data}


def audit(mir, family, lib=None, limit=150000, diagnose=True, online=True,
          observation="release_plan"):
    """Never count a skipped, malformed, unsupported or empty family as a pass."""
    lib = lib or Library()
    label(observation)
    budget = Budget(limit)
    result = {"format":"av.audit/1","model":mir["id"],"family":digest(family),
              "limits":{"states_and_actions":limit,"kind":"finite_prefix"},
              "offline":"unknown","online":{"status":"not_run"},"probes":[],
              "diagnostics":[]}
    try:
        system = ready_for_exploration(mir,lib)
        need(isinstance(family,list),"expected_family")
        if not family:
            raise Unknown("empty_family")
        if len(family)>2048:
            raise Unknown("family_limit")
        machines = []
        for i,probe in enumerate(family):
            try:
                env = build(system,probe,lib)
            except Unknown:
                raise
            except Invalid as e:
                result["diagnostics"].append({**e.diagnostic(),"index":i})
                result["offline"]="invalid_probe"
                return result
            machines.append(Machine(system,env))
        # A legal empty environment is meaningful data. It cannot by itself
        # exercise a task at a downstream handoff.
        released = {u.task for m in machines for u in m.units}
        positive = {u.task for m in machines for u in m.units if u.cost>0}
        result["coverage"] = {"released":sorted(released),"positive":sorted(positive),
                              "absent":sorted(set(system["tasks"])-released),
                              "zero_only":sorted(released-positive)}
        for i,m in enumerate(machines):
            r = m.explore(budget)
            result["probes"].append({"index":i,**r})
            if r["status"]=="conflict":
                result["offline"]="conflict"
                if diagnose:
                    result["probes"][-1]["core"]=m.core(budget)
        if result["offline"]!="conflict":
            result["offline"]="covered"
        if online and result["offline"]=="covered":
            result["online"]=causal(machines,budget,observation)
            if result["online"]["status"]=="strategy":
                result["online"]["replay"]=replay(mir,family,result,lib,limit)
        elif result["offline"]=="conflict":
            result["online"]={"status":"no_strategy","by":"offline_counterexample"}
    except Unknown as e:
        result["diagnostics"].append(e.diagnostic())
        if online:
            result["online"]={"status":"unknown"}
    finally:
        result["spent"]=budget.spent
        result["witness_count"]=sum(p["status"]=="witness" for p in result["probes"])
        result["tested"]=len(result["probes"])
        result["requested"]=len(family) if isinstance(family,list) else 0
    return result
