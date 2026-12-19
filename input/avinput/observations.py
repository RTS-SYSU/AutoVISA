"""Observable histories and deterministic replay of a finite action certificate."""
from .base import digest, encode, integer, need, parse, shape
from .compiler import ready_for_exploration
from .engine import Budget, Machine
from .environment import build
from .library import Library

MODES={"release_plan":"released IDs, demands and suspension plans; no future releases",
       "status":"released IDs, pending and eligible sets before dispatch; no future demand or pause plans"}


def label(mode):
    need(isinstance(mode,str) and mode in MODES,"observation_mode")
    return MODES[mode]


def observe(m,t,s,mode):
    release=m.env.observations[t]
    if mode=="release_plan":
        return release
    label(mode)
    p,_,e=m.snapshot(t,s)
    # Atomic strings keep the observation a sortable, hashable tuple. Include
    # release identities even when a zero-cost job does not enter the pending set.
    return (encode({"release":sorted(parse(x)[:2] for x in release),
                    "pending":list(m.names(p)),"eligible":list(m.names(e))}),)


def flatten(policy):
    """Avoid variable protocol depth. Each row refers to an earlier action or the root."""
    rows=[]
    def append(nodes,parent):
        for n in nodes:
            pos=len(rows)
            rows.append({"parent":parent,"t":n["t"],"observed":n["observed"],"run":n["run"]})
            append(n["children"],pos)
    append(policy,None)
    return rows


def replay(mir,family,report,lib=None,limit=150000):
    """Check all supplied histories, action membership and exact certificate coverage."""
    lib=lib or Library()
    system=ready_for_exploration(mir,lib)
    need(report["model"]==mir["id"] and report["family"]==digest(family),"policy_input_changed")
    result=report["online"]
    mode=result["mode"]
    need(result["status"]=="strategy" and result["observations"]==label(mode)
         and result["format"]=="av.policy/1","not_strategy")
    rules=result["policy"]
    need(isinstance(rules,list) and bool(rules) and isinstance(family,list) and 0<len(family)<=2048,
         "policy_size")
    edges={}
    for i,row in enumerate(rules):
        shape(row,["parent","t","observed","run"])
        if row["parent"] is not None:
            integer(row["parent"],"parent",0,i-1)
        integer(row["t"],"t")
        for k in ("observed","run"):
            need(isinstance(row[k],list) and all(isinstance(x,str) for x in row[k]),"policy_names")
        edge=(row["parent"],tuple(row["observed"]))
        need(edge not in edges,"two_actions_for_history")
        edges[edge]=i
    seen=set()
    steps=0
    budget=Budget(limit)
    horizon=None
    for env in family:
        m=Machine(system,build(system,env,lib))
        horizon=horizon or m.env.horizon
        need(m.env.horizon==horizon,"mixed_horizons")
        state,parent=m.initial,None
        for t in range(horizon):
            edge=(parent,observe(m,t,state,mode))
            need(edge in edges,"missing_policy_branch")
            at=edges[edge]
            seen.add(at)
            rule=rules[at]
            need(rule["t"]==t,"policy_time")
            frame=next((f for f in m.frames(t,state,budget)
                        if list(m.names(f.running))==rule["run"]),None)
            need(frame is not None,"illegal_policy_action")
            state,parent=m.advance(state,frame),at
            steps+=1
    need(len(seen)==len(rules),"unreachable_policy_branch")
    return {"status":"replayed","rows":len(rules),"steps":steps,"spent":budget.spent}
