"""Static data dependencies. Config references are separate from instantaneous outputs."""
from __future__ import annotations

from .base import need

# Environment values, or independently defined service / release-history functions.
INPUTS = {"T","C","D","cores","phase","releases","release","deadline","gap","cost",
          "vertices","edges","suspension","locks","demand","priority","identifier"}
HISTORY = {"service","previous_running","holders","pending","prior","unblocked"}
# The scheduler chooses running. Constraints can mention the candidate set being checked.
DECISIONS = {"running"}
WRITERS = {"machine":"capacity","readiness":"ready","policy":"rank","body":"units"}
DEPENDENT = {"capacity":"machine","ready":"readiness","rank":"policy","units":"body"}
ASSUMPTIONS = {"simple_unblocked","priority_permutation"}


def graph(lib,bindings,allow_partial=False):
    """Return a deterministic stratification or an error. Each value has one scope owner."""
    selected = {k:lib.get(key,k) for k,key in sorted(bindings.items())}
    owners = {}
    for slot,c in selected.items():
        need(c["role"] in {"defines","constrains"},"contract_role",slot)
        need(set(c["requires"])<=ASSUMPTIONS,"unknown_requirement",slot)
        if c["role"]=="defines":
            target = c["target"]
            need(target not in owners,"duplicate_definition",target)
            need(WRITERS.get(slot)==target,"wrong_output",slot)
            owners[target]=slot
        else:
            need(slot not in WRITERS,"missing_definition",slot)
            need(c["target"] in {"run","environment"},"unknown_constraint",slot)
    dependencies,unbound,history,parameters,choices = {},[],{},{},{}
    for slot,c in selected.items():
        need(isinstance(c["reads"],list) and all(isinstance(x,str) for x in c["reads"]),
             "contract_inputs",slot)
        reads = set(c["reads"])
        need(len(reads)==len(c["reads"]),"duplicate_read",slot)
        need(not (c["role"]=="defines" and reads&DECISIONS),"decision_feedback",slot)
        read_slots = set()
        for field in sorted(reads-INPUTS-HISTORY-DECISIONS):
            need(field in DEPENDENT,"unknown_read",slot,field)
            if field not in owners:
                need(allow_partial,"unbound_read",slot,field)
                unbound.append({"consumer":slot,"field":field,"slot":DEPENDENT[field]})
            else:
                read_slots.add(owners[field])
        dependencies[slot]=sorted(read_slots)
        history[slot]=sorted(reads&HISTORY)
        parameters[slot]=sorted(reads&INPUTS)
        choices[slot]=sorted(reads&DECISIONS)
    levels,done = [],set()
    while len(done)<len(selected):
        level = sorted(k for k,d in dependencies.items() if k not in done and set(d)<=done)
        need(level,"instantaneous_cycle","/model",",".join(sorted(set(selected)-done)))
        levels.append(level)
        done.update(level)
    # These dependencies name choices of mathematical comparator. They do not
    # demand that another predicate have already returned True on the action.
    references={}
    for slot,c in selected.items():
        needed = set(c.get("uses_slots",[]))
        missing = sorted(needed-set(selected))
        need(allow_partial or not missing,"unbound_comparator",slot,",".join(missing))
        references[slot]=sorted(needed)
        for v in missing:
            unbound.append({"consumer":slot,"field":"selection","slot":v})
    return {"owners":owners,"levels":levels,"reads_from":dependencies,
            "parameters":parameters,"past":history,"actions":choices,
            "uses_slots":references,"unbound":unbound,
            "scope":"instantaneous definitions; configuration links are not data flow"}
