"""Append-only, explicit-scope assumption decisions. This API belongs to the operator."""
from __future__ import annotations

from copy import deepcopy

from .base import Unknown, digest, ident, impact, integer, need, shape
from .compiler import compile_input, verify
from .library import Library, reference, verify_receipt


def extension_pin(lib,key):
    """An unselected predicate must pin its source and registration as well."""
    return digest({"meaning":lib.get(key,"assumption"),"registration":lib.receipts.get(key)})


def dependencies(mir):
    """Identity and model fingerprints. Components are pinned selectively."""
    s = mir["system"]
    p = {"system":digest(mir["system_id"]), "clock":digest(s["tick_us"]),
         "resources":digest(s["resources"]), "cores":digest(s["cores"]),
         "parameters":digest(s["parameters"]), "rules":digest(mir["lock"]["semantics"]),
         "goal":digest(mir["query"]), "prosa":digest(mir["lock"]["prosa"]),
         "templates":digest(mir["lock"]["templates"]),
         "registrations":digest(mir["lock"]["registrations"]),
         "priority":digest(s["priority"]), "universe":digest(sorted(s["tasks"])),
         "assumptions":digest(s["assumptions"])}
    p.update({"task."+n:digest(v) for n,v in s["tasks"].items()})
    p.update({"slot."+k:digest([v,mir["lock"]["components"][v]])
              for k,v in s["bindings"].items()})
    p.update({"component."+k:v for k,v in mir["lock"]["components"].items()})
    return p


def changes(old,new,edges):
    a,b = dependencies(old), dependencies(new)
    direct = sorted(k for k in set(a)|set(b) if a.get(k)!=b.get(k))
    return {"changed":direct,"affected":impact(edges,direct)}


def offer(mir,role,tasks,condition,evidence,depends=(),lib=None):
    """Create an open item. A conditional result or a method need cannot assert a fact."""
    lib = lib or Library()
    verify(mir,lib)
    need(mir["system_id"] is not None,"system_identity_required")
    need(isinstance(role,str) and role in {"system","method","conditional","derived"},"assumption_role")
    need(isinstance(tasks,list) and tasks and len(set(ident(n) for n in tasks))==len(tasks)
         and set(tasks)<=mir["system"]["tasks"].keys(),"assumption_scope")
    need(isinstance(evidence,str) and 0<len(evidence.strip())<=2048,"missing_evidence")
    need(isinstance(condition,dict),"assumption_type")
    if condition.get("kind")=="suspension_limit":
        shape(condition,["kind","ticks"])
        integer(condition["ticks"],"ticks")
    elif condition.get("kind")=="predicate":
        shape(condition,["kind","ref"])
        lib.get(condition["ref"],"assumption")
    else:
        raise Unknown("unsupported_assumption")
    dep = dependencies(mir)
    labels = set(dep)-{"goal"}
    if role!="system":
        labels.add("goal")
    # Scope-preserving reuse is conservative. Any system semantic change reopens an
    # adopted fact until an explicit cross-version decision has been made.
    need(isinstance(depends,(list,tuple,set)) and all(isinstance(k,str) for k in depends)
         and set(depends)<=dep.keys(),"unknown_dependency")
    labels.update(depends)
    subject = {"role":role,"tasks":sorted(tasks),"condition":deepcopy(condition),
               "evidence":evidence,"origin":mir["source_digest"],"snapshot":mir["id"],
               "system_id":mir["system_id"],"pins":{k:dep[k] for k in sorted(labels)}}
    if condition["kind"]=="predicate":
        subject["extension"] = extension_pin(lib,condition["ref"])
    return {"id":digest(subject),"subject":subject,"events":[]}


def validate(entry):
    shape(entry,["id","subject","events"])
    need(entry["id"]==digest(entry["subject"]) and isinstance(entry["events"],list),
         "ledger_drift")
    data=shape(entry["subject"],["role","tasks","condition","evidence","origin","snapshot",
                                 "system_id","pins"],["extension"])
    ident(data["system_id"])
    need(data["role"] in ("system","method","conditional","derived"),"assumption_role")
    tasks=data["tasks"]
    need(isinstance(tasks,list) and tasks and tasks==sorted(set(ident(t) for t in tasks)),
         "assumption_scope")
    need(isinstance(data["evidence"],str) and 0<len(data["evidence"].strip())<=2048,
         "missing_evidence")
    pins=data["pins"]
    need(isinstance(pins,dict) and pins.get("system")==digest(data["system_id"]) and
         all("task."+k in pins for k in tasks) and
         (data["role"]=="system" or "goal" in pins),"ledger_pins")
    condition=shape(data["condition"],["kind"],["ref","ticks"])
    if condition["kind"]=="suspension_limit":
        shape(condition,["kind","ticks"])
        integer(condition["ticks"],"ticks")
        need("extension" not in data,"unexpected_extension_pin")
    else:
        need(condition["kind"]=="predicate","unsupported_assumption")
        shape(condition,["kind","ref"])
        reference(condition["ref"])
        need("extension" in data,"missing_extension_pin")
    for pin in (data["origin"],data["snapshot"],*pins.values(),data.get("extension",entry["id"])):
        need(isinstance(pin,str) and len(pin)==64 and all(c in "0123456789abcdef" for c in pin),
             "ledger_digest")
    need(len(entry["events"])<=1,"decision_already_recorded")
    for event in entry["events"]:
        need(isinstance(event,dict) and event.get("action") in ("confirm","reject"),"invalid_decision")
        verify_receipt(event,event["action"],entry["subject"])


def decide(entry,receipt):
    validate(entry)
    updated = deepcopy(entry)
    updated["events"].append(deepcopy(receipt))
    validate(updated)
    return updated


def status(entry,mir,lib=None):
    lib = lib or Library()
    verify(mir,lib)
    validate(entry)
    item = entry["subject"]
    current = dependencies(mir)
    actual = {k:v for k,v in current.items() if k!="goal" or "goal" in item["pins"]}
    changed = sorted(k for k in set(actual)|set(item["pins"])
                     if actual.get(k)!=item["pins"].get(k))
    if "extension" in item:
        key = item["condition"]["ref"]
        if (key not in lib.items or lib.items[key]["slot"]!="assumption" or
                item["extension"]!=extension_pin(lib,key)):
            changed.append("extension")
    if changed:
        return {"state":"stale","changed":changed}
    if not entry["events"]:
        return {"state":"open"}
    if entry["events"][0]["action"]=="reject":
        return {"state":"rejected"}
    return {"state":"confirmed" if item["role"]=="system" else "reviewed_nonfact"}


def apply(doc,mir,entries,lib=None):
    """Return a newly sourced proposal. Never edit a frozen snapshot or widen scope."""
    lib = lib or Library()
    verify(mir,lib,doc)
    need(isinstance(entries,list) and entries,"missing_decision")
    out = deepcopy(doc)
    seen = set()
    for entry in entries:
        need(status(entry,mir,lib)["state"]=="confirmed","inactive_condition")
        item = entry["subject"]
        cond = item["condition"]
        if cond["kind"]=="suspension_limit":
            for k in item["tasks"]:
                old = mir["system"]["tasks"][k].get("S")
                need(old is None or old==cond["ticks"],"conflicting_limit",k)
                need(k not in seen,"multiple_limits",k)
                seen.add(k)
                out["tasks"][k]["S"] = cond["ticks"]
        else:
            out.setdefault("assumptions",[]).append({"ref":cond["ref"],"tasks":item["tasks"]})
    candidate=compile_input(out,lib)
    return {"document":out,"parent":mir["id"],"reviews":[digest(e) for e in entries],
            "candidate":candidate["id"],"stage":candidate["stage"],"issues":candidate["issues"]}


def requirement(mir,targets,limit,lib=None):
    """A declared weaker budget does not imply the method precondition."""
    verify(mir,lib)
    integer(limit,"limit")
    need(isinstance(targets,list) and targets and
         set(ident(t) for t in targets)<=mir["system"]["tasks"].keys(),"unknown_target")
    result = {}
    for k in sorted(set(targets)):
        upper = mir["system"]["tasks"][k].get("S")
        result[k] = ("unknown" if type(upper) is not int else
                     "established" if upper<=limit else "not_guaranteed")
    return result
