"""Sensitivity to physical job labels vs incidental names in a scenario file."""
from copy import deepcopy
from .base import digest, need
from .compiler import ready_for_exploration
from .composition import audit
from .environment import build

MODES=("observable","check_labels")


def canonical(system,family,lib):
    """Name each job solely by its declared task and its observed arrival time.

    Positive minimum separation rules out two jobs of one task at the same time.
    The original probes must be valid before renaming. No ordering claim is made.
    """
    tasks={k:i for i,k in enumerate(sorted(system["tasks"]))}
    aliases={}
    neutral=deepcopy(family)
    for probe in neutral:
        build(system,probe,lib)
        for job in probe["jobs"]:
            key=(job["task"],job["at"])
            aliases.setdefault(key,set()).add(job["id"])
            job["id"]=f'T{tasks[key[0]]}R{key[1]}'
    return neutral,[{"task":k[0],"at":k[1],"variants":len(v)}
                    for k,v in sorted(aliases.items()) if len(v)>1]


def check(mir,family,lib,report,mode="check_labels"):
    """A second game under an observation coarsening. Never change the original game."""
    need(mode in MODES,"label_mode")
    need(report["model"]==mir["id"] and report["family"]==digest(family),"changed_label_input")
    result={"mode":mode,"affects_review":False}
    if report["online"]["status"]!="strategy":
        return {**result,"status":"no_strategy_to_check"}
    system=ready_for_exploration(mir,lib)
    neutral,changes=canonical(system,family,lib)
    result.update(varying=changes,neutral_family=digest(neutral))
    if not changes:
        return {**result,"status":"same_labels_per_task_and_arrival"}
    if system["bindings"]["tie"]!="tie.any@1":
        return {**result,"status":"ordering_uses_names","affects_review":mode!="observable"}
    test=audit(mir,neutral,lib,limit=report["limits"]["states_and_actions"],
               diagnose=False,observation=report["online"]["mode"])
    if test["online"]["status"]=="strategy":
        state="also_works_without_labels"
    elif test["online"]["status"]=="no_strategy" and test["offline"]=="covered":
        state="relies_on_labels"
    else:
        state="unknown"
    evidence={"digest":digest(test),"offline":test["offline"],"online":test["online"]["status"],
              "diagnostics":test["diagnostics"],"spent":test["spent"]}
    return {**result,"status":state,"affects_review":mode!="observable" and
            state!="also_works_without_labels","experiment":evidence}
