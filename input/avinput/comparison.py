"""Two independent checks: small constraint slices, then executable prefix languages."""
from __future__ import annotations

from itertools import product

from .base import Invalid, Unknown, digest, ident, integer, need, shape
from .compiler import ready_for_exploration
from .engine import Budget, Machine
from .environment import build
from .library import Library

AXIS = {"min_gap":"arrival","exact_gap":"arrival","parameter_only":"metadata",
        "no_suspension":"pause","suspension_bound":"pause","cost_bound":"cost",
        "serial":"dispatch","head_ready":"dispatch","basic_ready":"dispatch",
        "only_head_ready":"dispatch","no_parallel":"parallel"}
VALUED = {"min_gap","exact_gap","parameter_only","suspension_bound","cost_bound"}


def _rules(items, tasks):
    need(isinstance(items,list) and len(items)<=1024,"rules")
    rows = []
    for x in items:
        shape(x,["kind","tasks","source"],["value"])
        k = x["kind"]
        if not isinstance(k,str) or k not in AXIS:
            raise Unknown("no_comparison_rule")
        need(isinstance(x["tasks"],list) and x["tasks"] and
             all(isinstance(t,str) for t in x["tasks"]) and set(x["tasks"])<=set(tasks)
             and len(set(x["tasks"]))==len(x["tasks"]),"comparison_scope")
        need(isinstance(x["source"],str) and x["source"].strip(),"missing_evidence")
        if k in VALUED:
            integer(x.get("value"),"value",int(k in {"min_gap","exact_gap","parameter_only"}))
        else:
            need("value" not in x,"extra_value")
        if len(rows)+len(x["tasks"])>8192:
            raise Unknown("comparison_scope_budget")
        rows += [{**x,"task":t} for t in x["tasks"]]
    return rows


def _states(axis, rules):
    if axis=="dispatch":
        for p,h,r,x in product((False,True),repeat=4):
            if (not r or p) and (not x or r):
                yield {"pending":p,"prior_complete":h,"ready":r,"running":x}
    elif axis=="parallel":
        yield {"cores_used":1}
        yield {"cores_used":2}
    else:
        cuts = {r["value"] for r in rules if "value" in r}
        # All comparisons in these slices are constant on intervals between adjacent cuts.
        for v in sorted({0,1}|{max(0,c+d) for c in cuts for d in (-1,0,1)}):
            yield {axis:v}


def _holds(rule,s):
    k = rule["kind"]
    if k=="min_gap":
        return s["arrival"] >= rule["value"]
    if k=="exact_gap":
        return s["arrival"] == rule["value"]
    if k=="no_suspension":
        return s["pause"]==0
    if k=="suspension_bound":
        return s["pause"] <= rule["value"]
    if k=="cost_bound":
        return s["cost"] <= rule["value"]
    if k=="no_parallel":
        return s["cores_used"]<=1
    if k=="serial":
        return not s["running"] or s["prior_complete"]
    if k=="head_ready":
        return s["ready"]==(s["pending"] and s["prior_complete"])
    if k=="basic_ready":
        return s["ready"]==s["pending"]
    if k=="only_head_ready":
        return not s["ready"] or s["prior_complete"]
    raise Unknown("rule_not_executable")


def compare_rules(source, target, tasks, background=None):
    """A missing source restriction means unspecified, never permission in a real system."""
    need(isinstance(tasks,list) and 0<len(tasks)<=256 and
         len({ident(t) for t in tasks})==len(tasks),"comparison_tasks")
    left,right,back = [_rules(xs,tasks) for xs in (source,target,[] if background is None else background)]
    issues, checked, disjoint = [], [], []
    budget=2_000_000
    for t in sorted(tasks):
        axes = {AXIS[r["kind"]] for r in left+right+back if r["task"]==t}-{"metadata"}
        for axis in sorted(axes):
            l,r,b = [[x for x in xs if x["task"]==t and AXIS[x["kind"]]==axis]
                     for xs in (left,right,back)]
            local=l+r+b
            # Bound the number of potential predicate evaluations, before building witnesses.
            budget-=max(16,2+3*len({v["value"] for v in local if "value" in v}))*len(local)
            if budget<0:
                raise Unknown("comparison_budget")
            values = [s for s in _states(axis,local) if all(_holds(x,s) for x in b)]
            def allows(xs):
                return {i for i,v in enumerate(values) if all(_holds(x,v) for x in xs)}
            a,c = allows(l),allows(r)
            record = {"task":t,"axis":axis,
                      "source_refs":sorted({x["source"] for x in l}),
                      "target_refs":sorted({x["source"] for x in r}),
                      "context":sorted({x["source"] for x in b})}
            if not values or not a or not c:
                issues.append({**record,"kind":"inconsistent_slice",
                               "empty":[k for k,v in (("background",values),("source",a),
                                                        ("target",c)) if not v]})
                continue
            checked.append(record)
            if not a.intersection(c):
                disjoint.append({**record,"reason":"no_common_assignment"})
            for diff,direction in ((c-a,"omission"),(a-c,"additional")):
                if not diff:
                    continue
                witness = values[min(diff)]
                if any(type(v) is int and v>2**53-1 for v in witness.values()):
                    raise Unknown("unrepresentable_witness",axis)
                if direction=="additional":
                    excluded = [x for x in r if not _holds(x,witness)]
                    if any(x["kind"]==y["kind"] and x.get("value")==y.get("value")
                           and y["task"]!=t and not any(
                             z["kind"]==x["kind"] and z.get("value")==x.get("value") for z in l)
                           for x in excluded for y in left):
                        direction = "scope_widened"
                issues.append({**record,"kind":direction,"witness":witness,
                               "level":"local_assignment"})
    ignored = [x["source"] for x in left+right+back if x["kind"]=="parameter_only"]
    return {"scope":"independent slices; no cross-axis realizability","disjoint":disjoint,
            "status":("inconsistent" if any(i["kind"]=="inconsistent_slice" for i in issues)
                      else "incompatible" if disjoint
                      else "differences" if issues else "same_on_slices" if checked else "unknown"),
            "issues":issues,"checked":checked,"metadata_only":sorted(set(ignored))}


def project(mir):
    """Exposes a partial, named abstraction. It never claims coverage outside this fragment."""
    out, gaps = [], []
    s = mir["system"]
    for name,t in sorted(s["tasks"].items()):
        def emit(kind,attr,value=None):
            out.append({"kind":kind,"tasks":[name],"source":attr,
                        **({"value":value} if value is not None else {})})
        for attr,kind in (("S","suspension_bound"),("C","cost_bound")):
            if t.get("body")=="body.dag@1" and attr=="C":
                gaps.append(f"/tasks/{name}/exact_graph_demand")
                continue
            if type(t.get(attr)) is int:
                v = t[attr]
                if attr=="S" and v==0:
                    emit("no_suspension",f"/tasks/{name}/S")
                else:
                    emit(kind,f"/tasks/{name}/{attr}",v)
            else:
                gaps.append(f"/tasks/{name}/{attr}")
        if t.get("arrival") in {"arrive.sporadic@1","arrive.exact@1","arrive.periodic@1"} and type(t.get("T")) is int:
            emit("min_gap" if t["arrival"]=="arrive.sporadic@1" else "exact_gap",
                 f"/tasks/{name}/arrival",t["T"])
            if t["arrival"]=="arrive.periodic@1":
                gaps.append(f"/tasks/{name}/periodic_presence")
        else:
            gaps.append(f"/tasks/{name}/arrival")
        if t.get("body")=="body.job@1":
            emit("no_parallel",f"/tasks/{name}/body")
        else:
            gaps.append(f"/tasks/{name}/vertices")
        for slot,mapping in (("readiness",{"ready.head@1":"head_ready","ready.pending@1":"basic_ready"}),
                             ("order",{"order.serial@1":"serial"})):
            key = s["bindings"].get(slot)
            if key in mapping:
                emit(mapping[key],key)
            elif key!="order.free@1":
                gaps.append(f"/model/{slot}")
    return {"rules":out,"outside_fragment":sorted(set(gaps))+
            ["platform","deadlines","priority","work","locks","assumptions","goal"]}


def align(mir, mapping):
    """Check an independent annotation against the actual selected rules.

    Every requested axis is checked for all tasks. Passing this does not
    validate the natural-language interpretation or unrequested axes.
    """
    shape(mapping,["source","tasks"],["target","background"])
    tasks = mapping["tasks"]
    need(isinstance(tasks,list) and all(isinstance(x,str) for x in tasks) and
         sorted(tasks)==sorted(mir["system"]["tasks"]),"different_carriers")
    raw = _rules(mapping["source"],tasks)
    if "target" in mapping:
        raw += _rules(mapping["target"],tasks)
    # A parameter-only target can hide the failure to constrain arrivals.
    axes = {"arrival" if r["kind"]=="parameter_only" else AXIS[r["kind"]] for r in raw}
    projection = project(mir)
    actual = [r for r in projection["rules"] if AXIS[r["kind"]] in axes]
    uncovered = []
    system = mir["system"]
    for t in sorted(tasks):
        task = system["tasks"][t]
        present = {AXIS[r["kind"]] for r in actual if t in r["tasks"]}
        for axis in sorted(axes):
            reason = None
            if axis not in present:
                reason = "no_projected_rule"
            elif axis=="arrival" and task.get("arrival")=="arrive.periodic@1":
                reason = "periodic_presence_outside_slice"
            elif (axis=="dispatch" and system["bindings"].get("readiness") not in
                  ("ready.pending@1","ready.head@1")):
                reason = "eligibility_outside_slice"
            elif axis in {"cost","arrival","pause"} and any(k==t for _,k in system["assumptions"]):
                reason = "custom_filter_outside_slice"
            if reason:
                uncovered.append({"task":t,"axis":axis,"reason":reason})
    back = mapping.get("background",[])
    requested = mapping.get("target",actual)
    lexical = compare_rules(mapping["source"],requested,tasks,back)
    # A restrictive user-supplied background must not conceal raw target drift.
    binding = compare_rules(requested,actual,tasks) if "target" in mapping else None
    direct = compare_rules(mapping["source"],actual,tasks,back)
    ok = (not mir["issues"] and not uncovered and direct["status"]=="same_on_slices"
          and lexical["status"]=="same_on_slices" and
          (binding is None or binding["status"]=="same_on_slices"))
    return {"status":"same_on_requested_slices" if ok else "review",
            "model":mir["id"],"axes":sorted(axes),"annotation":lexical,
            "target_to_model":binding,"source_to_model":direct,
            "uncovered":uncovered,"outside":projection["outside_fragment"],
            "unrequested":sorted(set(AXIS.values())-axes-{"metadata"}),
            "scope":"operator-proposed rules only, no natural-language or whole-model equivalence"}


def _language(s,probe,lib,budget):
    try:
        env = build(s,probe,lib)
    except Unknown:
        raise
    except Invalid as e:
        if e.code not in {"periodic_coverage","minimum_separation","exact_gap",
                          "additional_arrival_condition","outside_assumption","suspension_budget",
                          "outside_cost_bound"}:
            raise Unknown("noncomparable_probe",e.path,e.code) from e
        return None,e.code
    m = Machine(s,env)
    frontier = [(m.initial,())]
    for t in range(env.horizon):
        nxt = []
        for state,prefix in frontier:
            for f in m.frames(t,state,budget):
                nxt.append((m.advance(state,f),prefix+((m.names(f.ready),m.names(f.running)),)))
        if not nxt:
            return set(),"no_execution"
        frontier = nxt
    return {prefix for state,prefix in frontier},None


def compare_prefixes(left,right,probes,lib=None,limit=150000):
    lib = lib or Library()
    budget = Budget(limit)
    result = {"status":"unknown","scope":"bounded ready+dispatch languages",
              "evidence":[],"checked":0,"diagnostics":[]}
    try:
        a,b = [ready_for_exploration(m,lib) for m in (left,right)]
        if a["tick_us"]!=b["tick_us"] or a["tasks"].keys()!=b["tasks"].keys():
            raise Unknown("different_carriers")
        for t in a["tasks"]:
            if any(a["tasks"][t].get(k)!=b["tasks"][t].get(k) for k in ("body","vertices")):
                raise Unknown("different_units",t)
        need(isinstance(probes,list) and len(probes)<=2048,"probe_list")
        if not probes:
            raise Unknown("empty_family")
        for i,p in enumerate(probes):
            (u,ea),(v,eb) = [_language(s,p,lib,budget) for s in (a,b)]
            if u==set() or v==set():
                result["diagnostics"].append({"index":i,"code":"inconsistent_model",
                    "empty":[side for side,x in (("source",u),("target",v)) if x==set()]})
                continue
            if u is None and v is None:
                result["diagnostics"].append({"index":i,"code":"outside_both"})
                continue
            result["checked"]+=1
            for diff,kind in (((v or set())-(u or set()),"omission"),
                              ((u or set())-(v or set()),"additional")):
                if diff:
                    result["evidence"].append({"index":i,"kind":kind,
                        "level":"environment" if u is None or v is None else "finite_prefix",
                        "probe":digest(p),"excluded_by":[ea,eb],
                        "witness":[{"ready":list(x),"running":list(y)} for x,y in min(diff)]})
        if result["checked"] and not result["diagnostics"]:
            result["status"]="differences" if result["evidence"] else "same_on_probes"
    except Unknown as e:
        result["diagnostics"].append(e.diagnostic())
    return result
