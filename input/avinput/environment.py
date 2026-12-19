"""The environment domain must be checked before adding scheduler obligations."""
from __future__ import annotations

from dataclasses import dataclass
from itertools import combinations, product

from .base import Invalid, Unknown, encode, ident, integer, need, shape, validate_json
from .library import evaluate

MAX_HORIZON = 80
MAX_UNITS = 14


@dataclass(frozen=True)
class Unit:
    id: str
    job: str
    task: str
    at: int
    cost: int
    prior: tuple[str, ...]
    lock: str | None
    pauses: tuple[tuple[int, int], ...]
    rank: int


@dataclass(frozen=True)
class Environment:
    horizon: int
    units: tuple[Unit, ...]
    observations: tuple[tuple[str, ...], ...]


def rank(system, lib, name, at):
    key = system["bindings"]["policy"]
    if key == "policy.fp@1":
        return system["priority"].index(name)
    t = system["tasks"][name]
    if key == "policy.edf@1":
        return at+t["D"]
    return evaluate(lib.get(key, "policy"),
                    {**t,"release":at,"deadline":at+t["D"]})


def arrivals(t, times, horizon, lib, path):
    T, rule = t["T"], t["arrival"]
    if rule == "arrive.periodic@1":
        need(times == list(range(t["phase"],horizon,T)), "periodic_coverage", path)
        return
    for a, b in zip(times, times[1:]):
        gap = b-a
        need(gap >= T, "minimum_separation", path)
        if rule == "arrive.exact@1":
            need(gap == T, "exact_gap", path)
        elif rule != "arrive.sporadic@1":
            need(evaluate(lib.get(rule,"arrival"),{"T":T,"gap":gap}),
                 "additional_arrival_condition", path)


def build(system, probe, lib):
    """Compile a finite, half-open observation. No deadline is tested here."""
    validate_json(probe)
    shape(probe, ["horizon","jobs"])
    H = integer(probe["horizon"],"/horizon",1)
    jobs = probe["jobs"]
    need(isinstance(jobs,list),"job_list")
    if H > MAX_HORIZON or len(jobs)>MAX_UNITS:
        raise Unknown("bounded_domain_exceeded")
    obs = [[] for _ in range(H)]
    times = {k:[] for k in system["tasks"]}
    ids, units = set(), []
    for n, j in enumerate(jobs):
        path = f"/jobs/{n}"
        shape(j,["id","at","task"],["cost","suspensions"],path)
        name, jid = ident(j["task"]), ident(j["id"])
        need(jid not in ids, "duplicate_job", path)
        ids.add(jid)
        need(name in times, "job_scope", path)
        t = system["tasks"][name]
        at = integer(j["at"],path+"/at",0,H-1)
        times[name].append(at)
        priority = rank(system,lib,name,at)
        pauses = {}
        if t["body"]=="body.job@1":
            need("cost" in j,"missing_cost",path)
            cost = integer(j["cost"],path+"/cost")
            need(cost<=t["C"],"outside_cost_bound",path+"/cost")
            raw = j.get("suspensions",[])
            need(isinstance(raw,list),"suspensions",path)
            for p in raw:
                shape(p,["after","length"],at=path)
                k = integer(p["after"],path+"/after",0,cost-1)
                need(k not in pauses,"duplicate_suspend",path)
                pauses[k] = integer(p["length"],path+"/length",1)
            need(sum(pauses.values())<=t["S"],"suspension_budget",path)
            units.append(Unit(jid,jid,name,at,cost,(),t["lock"],
                              tuple(sorted(pauses.items())),priority))
        else:
            need("cost" not in j and "suspensions" not in j, "dag_overrides",path)
            cost = t["C"]
            for v,b in t["vertices"].items():
                units.append(Unit(jid+"."+v,jid,name,at,b["cost"],
                                  tuple(jid+"."+w for w in b["after"]),b["lock"],(),priority))
        if len(units)>MAX_UNITS:
            raise Unknown("bounded_domain_exceeded")
        for key, target in system["assumptions"]:
            if name==target:
                need(evaluate(lib.get(key,"assumption"),{**t,"cost":cost,"release":at,
                                                       "events":sorted(pauses.items())}),
                     "outside_assumption",path,key)
        # In this experiment the release event reveals demand and pause plan, never future jobs.
        obs[at].append(encode([name,jid,cost,[list(p) for p in sorted(pauses.items())]]))
    for name,task in system["tasks"].items():
        arrivals(task,sorted(times[name]),H,lib,"/tasks/"+name)
    return Environment(H,tuple(sorted(units,key=lambda u:u.id)),
                       tuple(tuple(sorted(x)) for x in obs))


def enumerate_probes(system, lib, horizon, limit=256):
    """Exact subset experiment: every release subset and demand for non-suspending tasks.

    Job IDs are canonical task ordinals. Arbitrary input-dependent names, pause
    choices and partially released prefixes are outside this enumeration.
    """
    integer(horizon,"/horizon",1,12)
    integer(limit,"/limit",1,100000)
    groups = []
    explored = 0
    count = 1
    for name,t in sorted(system["tasks"].items()):
        if t["S"] != 0 or t["C"]>100 or len(name)>40:
            raise Unknown("generator_scope",name)
        options = []
        for size in range(horizon+1):
            for subset in combinations(range(horizon),size):
                try:
                    arrivals(t,list(subset),horizon,lib,name)
                except Unknown:
                    raise
                except Invalid:
                    continue
                costs = range(t["C"]+1) if t["body"]=="body.job@1" else [None]
                for demands in product(costs,repeat=size):
                    explored += 1
                    if explored>limit*8+128:
                        raise Unknown("generator_budget")
                    jobs = [{"id":name+"_j"+str(i),"at":at,"task":name,
                             **({"cost":cost} if cost is not None else {})}
                            for i,(at,cost) in enumerate(zip(subset,demands))]
                    if any(target==name and not evaluate(lib.get(key),
                               {**t,"cost":j.get("cost",t["C"]),"release":j["at"],"events":[]})
                           for key,target in system["assumptions"] for j in jobs):
                        continue
                    options.append(jobs)
                    if len(options)>limit:
                        raise Unknown("generator_budget")
        if not options:
            raise Unknown("empty_environment_domain",name)
        count *= len(options)
        if count>limit:
            raise Unknown("generator_budget")
        groups.append(options)
    return [{"horizon":horizon,"jobs":[j for chunk in e for j in chunk]}
            for e in product(*groups)]
