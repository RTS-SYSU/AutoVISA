"""Versioned symbolic input components. Never submit these to the unit-core executor."""
from .base import digest, need, shape
from .selection import preparation_catalog, project, supported, task_view

# An option identifies a relation, never a whole scheduling template. Unset and
# explicitly unrestricted denote different researcher commitments.
COMPONENTS = {
    "rate": {
        "uniform@1": {"binds": ["P", "s:P->rate"],
                      "constraints": ["|P|=m>=1", "rate(j,p,t)=s(p)", "work(p,dt)=s(p)*dt"],
                      "references": ["processor.multiprocessor", "processor.varspeed"]}},
    "coreUse": {
        "fastest@1": {"when": "active_count(t)<m",
                      "constraint": "forall p in busy(t),q in idle(t): s(p)>=s(q)"},
        "anyCore@1": {"unrestricted": "speed_preference_for_busy_cores"}},
    "pairing": {
        "faster@1": {"when": "assigned(j,p,t) and assigned(k,q,t) and higher(j,k,t)",
                     "constraint": "s(p)>=s(q)"},
        "anyPair@1": {"unrestricted": "priority_to_speed_pairing"}},
    "activeSet": {
        "activeReady@1": {"constraint":"active(j,t) iff ready(j,t)"},
        "activePending@1": {"constraint":"active(j,t) iff arrived(j,t) and not completed(j,t)"}},
    "boundary": {
        "onTick@1": {"constraint":"redispatch_at_tick_boundaries_only"},
        "immediate@1": {"constraint":"redispatch_permitted_at_completion_inside_tick"}},
}
REQUIRES = {k:{"rate":"uniform@1"} for k in COMPONENTS if k!="rate"}
REQUIRES["activeSet"]["coreUse"]="fastest@1"


def capabilities():
    table={"format":"av.guidance/1","components":COMPONENTS,
           "axes":{k:list(opts) for k,opts in COMPONENTS.items()},
           "requires":REQUIRES,"exclusive":[["template","rate"]],
           "deferred":["boundary"],"scope":"system_and_all_tasks"}
    return {**table,"id":digest(table)}


def build(selection,lib):
    """Revalidate the entire packet. The partial legacy projection cannot stand for this input."""
    shape(selection,["format","catalog","capabilities","scope","values"])
    cat=preparation_catalog(lib)
    spec=capabilities()
    need(selection["format"]=="av.selection/3" and selection["scope"]==spec["scope"],"selection_scope")
    need(selection["catalog"]==cat["id"] and selection["capabilities"]==spec["id"],"stale_selection")
    values=selection["values"]
    need(isinstance(values,dict) and "rate" in values,"missing_platform")
    need(not any(all(k in values for k in pair) for pair in spec["exclusive"]),"incompatible_choice")
    base={k:v for k,v in values.items() if k not in COMPONENTS}
    need(supported(base,cat),"incompatible_choice")
    if base:
        project({"format":"av.selection/2","catalog":cat["id"],"scope":spec["scope"],"values":base},None,lib)
    bindings={}
    for k,opts in COMPONENTS.items():
        if k not in values:
            continue
        need(isinstance(values[k],str) and values[k] in opts,"invalid_choice",k)
        need(all(values.get(f)==v for f,v in REQUIRES.get(k,{}).items()),"missing_dependency",k)
        bindings[k]={"id":values[k],**opts[values[k]]}
    symbolic={"format":"av.symbolic-input/1","authority":"candidate_only",
              "selection":selection,"taskModel":task_view(base),
              "processorCount":base.get("cores",{"parameter":"m","sort":"count","min":1}),
              "relations":bindings, "execution":"unsupported_uniform",
              "prosa":"mapping_required"}
    # Missing predicates are tracked independently of backend limitations.
    immediate=[k for k in ("policy","coreUse","pairing")
               if k not in values and (k=="policy" or base.get("cores")!=1)]
    deferred=[k for k in ("boundary","tie","readiness","preemption","work","body","arrival","deadline")
              if k not in values]
    if values.get("coreUse")=="fastest@1":
        if "activeSet" not in values:
            deferred.append("activeSet")
        if (values.get("work")=="work.busy@1" and values.get("activeSet")!="activeReady@1"
                and not (values.get("activeSet")=="activePending@1" and values.get("readiness")=="ready.pending@1")):
            deferred.append("check_active_vs_ready_for_work")
    if values.get("boundary")=="onTick@1" and "unit" not in values:
        deferred.append("tick_length")
    symbolic.update(open=immediate,deferred=deferred)
    return {**symbolic,"anchor":digest(symbolic)}
