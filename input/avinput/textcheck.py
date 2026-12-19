"""Reconstruct local restrictions from the original text, before consulting the target."""
from collections import defaultdict
from .base import Invalid, Unknown, digest, location, need, shape
from .comparison import AXIS, compare_rules, project
from .compiler import compile_input, duration
from .intake import extract, source
from .library import Library


def independent(src,lib=None):
    """This function has no target, form, hand-written sidecar, or model answer parameter."""
    lib=lib or Library()
    shape(src,["id","text"],["page"])
    need(digest(src)==digest(source(src["text"],src["id"],src.get("page"))),"source_shape")
    raw=extract(src)
    rows=defaultdict(list)
    for c in raw["claims"]:
        rows[c["task"],c["field"]].append(c)
    if len(raw["claims"])>512:
        raise Unknown("text_volume")
    gaps=[{"kind":a["code"],"origin":a["origin"]} for a in raw["issues"]]
    quote={c["id"]:c["origin"] for c in raw["claims"]}
    facts={}
    used=set()
    def gap(kind,refs,task=None,field=None):
        gaps.append({"kind":kind,"refs":sorted(refs),
                     **({"task":task,"field":field} if field else {})})
    tick_values={r["value"] for r in rows.get((None,"tick_us"),[])}
    clock=next(iter(tick_values)) if len(tick_values)==1 else None
    for (task,key),group in rows.items():
        refs=[r["id"] for r in group]
        try:
            def norm(v):
                if key not in {"T","S","C"}:
                    return v
                if isinstance(v,str) and not clock:
                    raise Unknown("source_clock_missing")
                return duration(v,clock,key,int(key!="S"))
            values={digest(norm(c["value"])):norm(c["value"]) for c in group}
        except Invalid as e:
            gap(e.code,refs,task,key)
            continue
        if len(values)!=1:
            gap("conflicting_statements",refs,task,key)
            continue
        facts[task,key]=(next(iter(values.values())),refs)
    names=sorted({c["task"] for c in raw["claims"] if c["task"]})
    rules=[]
    def emit(k,tasks,ids,v=None):
        used.update(ids)
        rules.append({"kind":k,"tasks":tasks,"refs":sorted(set(ids)),
                      **({"value":v} if v is not None else {})})
    for name in names:
        def field(k):
            return facts.get((name,k),(None,[]))
        arrival,a=field("arrival")
        T,g=field("T")
        S,s=field("S")
        C,c=field("C")
        body,b=field("body")
        if S is not None:
            emit("no_suspension" if S==0 else "suspension_bound",[name],s,S or None)
        if body=="body.job@1":
            emit("no_parallel",[name],b)
            if C is not None:
                emit("cost_bound",[name],c+b,C)
        if C is not None and body!="body.job@1":
            gaps.append({"kind":"unresolved_cost_carrier","task":name,"refs":c})
        if T is not None:
            # A parameter alone has no quantification over realized releases.
            minimum=any("最小释放间隔为" in quote[x]["quote"] for x in g)
            if arrival=="arrive.sporadic@1" or minimum:
                emit("min_gap",[name],a+g,T)
            else:
                emit("parameter_only",[name],g,T)
                gap("unbound_arrival_semantics",g)
        elif arrival:
            gap("missing_interval",a,name,"T")
    choices={}
    if (None,"template") in facts:
        key,ids=facts[None,"template"]
        try:
            selected=lib.select({"template":key})
            for k,v in selected.items():
                if k in {"order","readiness"}:
                    choices[k]=(v,ids)
        except Invalid as e:
            gap(e.code,ids)
    for slot in ("order","readiness"):
        if (None,slot) in facts:
            key,ids=facts[None,slot]
            if slot in choices and key!=choices[slot][0]:
                gap("unresolved_override",ids+choices[slot][1])
                del choices[slot]
            else:
                choices[slot]=(key,ids+choices.get(slot,(None,[]))[1])
    for component,refs in choices.values():
        kind={"order.serial@1":"serial","ready.pending@1":"basic_ready",
              "ready.head@1":"head_ready"}.get(component)
        if kind:
            emit(kind,None,refs)
        elif component!="order.free@1":
            gap("requires_richer_eligibility",refs)
    # Never claim to have compared attributes outside this language.
    return {"source":digest(src),"names":names,"clock_us":clock,"rules":rules,"origins":quote,
            "unprojected":[{"id":c["id"],"field":c["field"]} for c in raw["claims"]
                           if c["id"] not in used],"gaps":gaps}


def check_text(src,document,lib=None):
    """Compare only what the controlled clauses denote, on explicitly listed candidate tasks."""
    lib=lib or Library()
    original=independent(src,lib)
    mir=compile_input(document,lib)
    dst=project(mir)
    system=mir["system"]
    names=sorted(system["tasks"])
    extra=sorted(set(names)-set(original["names"]))
    absent=sorted(set(original["names"])-set(names))
    lhs=[]
    gaps=list(original["gaps"])
    clock=original["clock_us"]
    if clock is not None and clock!=system["tick_us"]:
        gaps.append({"kind":"different_clock","source_us":clock,"candidate_us":system["tick_us"]})
    for i,r in enumerate(original["rules"]):
        carriers=[t for t in (r["tasks"] or names) if t in names]
        if not carriers:
            continue
        if clock is not None and clock!=system["tick_us"] and "value" in r:
            continue
        lhs.append({"tasks":carriers,"kind":r["kind"],"source":"rule"+str(i),
                    **({"value":r["value"]} if "value" in r else {})})
    # An absent projection can indicate an unsupported model, not a dropped restriction.
    target=dst["rules"]
    unknown=set()
    blocked={"T":["arrival"],"arrival":["arrival"],"S":["pause"],"C":["cost"],
             "body":["parallel","cost"],"order":["dispatch"],"readiness":["dispatch"]}
    for name,t in system["tasks"].items():
        unsupported=[]
        for g in original["gaps"]:
            if g.get("task") in (None,name):
                unsupported+=blocked.get(g.get("field"),[])
                if g.get("field")=="tick_us":
                    unsupported+=["arrival","cost","pause"]
        if clock is not None and clock!=system["tick_us"]:
            unsupported+=["arrival","pause","cost"]
        if any(g.get("task")==name and g["kind"]=="unresolved_cost_carrier" for g in original["gaps"]):
            unsupported.append("cost")
        if t.get("body")!="body.job@1":
            unsupported+=["cost","parallel"]
        if t.get("arrival") not in ("arrive.exact@1","arrive.sporadic@1"):
            unsupported+=["arrival"]
        if system["bindings"].get("readiness") not in ("ready.head@1","ready.pending@1"):
            unsupported+=["dispatch"]
        if any(k==name for _,k in system["assumptions"]):
            unsupported+=["cost","arrival","pause"]
        for k in ("S","C","T"):
            if type(t.get(k)) is not int:
                unsupported.append({"S":"pause","C":"cost","T":"arrival"}[k])
        for axis in sorted(set(unsupported)):
            unknown.add((name,axis))
            gaps.append({"kind":"unsupported_projection","task":name,"axis":axis})
    def supported(rows):
        for r in rows:
            axis="arrival" if r["kind"]=="parameter_only" else AXIS[r["kind"]]
            tasks=[t for t in r["tasks"] if (t,axis) not in unknown]
            if tasks:
                yield {**r,"tasks":tasks}
    comparison=compare_rules(list(supported(lhs)),list(supported(target)),names) if names else None
    buckets={"declared_difference":[],"supplement_to_text":[],"inconsistent":[]}
    if comparison:
        for issue in comparison["issues"]:
            category=("inconsistent" if issue["kind"]=="inconsistent_slice" else
                      "supplement_to_text" if issue["kind"]=="additional" and not issue["source_refs"]
                      else "declared_difference")
            buckets[category].append(issue)
    if absent:
        gaps.append({"kind":"missing_tasks","tasks":absent})
    # Extra tasks and target-only fields can be explicit, reviewed form additions.
    # Their presence relative to prose does not establish that they were invented.
    return {"format":"av.text-diff/1","original":original,"model":mir["id"],
            "candidate_only_task_names":extra,"missing_tasks":absent,
            "interpretation":"text alone, before any form or accepted clarification",
            "carrier":"candidate task IDs for explicitly global clauses",
            "units":"bare numerals are common ticks by the controlled syntax",
            "comparison":comparison,"triage":buckets,"unresolved":gaps,"model_issues":mir["issues"],
            "outside":dst["outside_fragment"],
            "status":"review" if (not comparison or comparison["status"]!="same_on_slices" or
                       extra or gaps or mir["issues"]) else "same_on_projected_slices",
            "limits":"Not a model equivalence or an approval. Check actual extensions and global consistency."}


def automatic(src,proposal,lib=None,form=None):
    """Attach evidence separately from user-supplied sidecars and final model facts."""
    if not proposal.get("mir"):
        return {"status":"no_candidate"}
    try:
        result=check_text(src,proposal["document"],lib)
    except Unknown as exc:
        return {"status":"unknown","diagnostic":exc.diagnostic()}
    claims={c["id"]:c["channel"] for c in proposal["claims"]}
    provenance={}
    for c in proposal["mir"]["constraints"]:
        for p in c["source"]:
            if p not in proposal["paths"]:
                categories=["form"]
            else:
                categories=sorted({claims[i] for i in proposal["paths"][p]})
            provenance[p]=categories
    result["field_sources"]=provenance
    supplied=[]
    for p in provenance:
        try:
            value=location(form or {},p)
        except Invalid:
            continue
        if value!="unknown" and (value is not None or p.endswith("/lock")):
            supplied.append(p)
    result["also_in_form"]=sorted(supplied)
    result["component_sources"]={c["component"]:[{"path":p,"channels":provenance[p]}
        for p in c["source"]] for c in proposal["mir"]["constraints"] if c["op"]=="Component"}
    result["policy"]="display to operator; independent of explicit mapping and hard issues"
    return result


def review_flags(report):
    """Make the non-binding comparison legible in the exact object the operator reviews."""
    if "triage" not in report:
        return {"status":report["status"],"diagnostic":report.get("diagnostic")}
    return {"status":report["status"],
            "directions":[{k:i[k] for k in ("task","axis","kind")}
                          for i in report["triage"]["declared_difference"]],
            "supplements":len(report["triage"]["supplement_to_text"]),
            "gaps":sorted({g["kind"] for g in report["unresolved"]}),
            "unprojected_fields":sorted({c["field"] for c in report["original"]["unprojected"]}),
            "additional_tasks":report["candidate_only_task_names"],
            "scope":"controlled clauses before form, inspect full packet and commitments",
            "report":digest(report)}
