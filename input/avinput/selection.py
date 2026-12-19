"""Finite support for a model picker. No release stream, job, owner or fact is guessed."""
from __future__ import annotations
from copy import deepcopy
from itertools import product

from .applicability import simple
from .base import digest, integer, need, shape, validate_json
from .compiler import compile_input
from .library import Library

SLOTS = ("policy","preemption","readiness")
TASK = ("arrival","body")
FEATURES = ("suspension","sharing")
BOUND = (*TASK,*FEATURES,"assumption")
FORMAT = "av.selection/1"


def catalog(lib=None):
    """Factor the domain. Each row is a support for one structural choice.

    Arrival and core count are independent. Templates join the support relation
    on the readiness column, and determine policy and preemption when selected.
    'allowed' includes positive cases, so requires support for the whole class.
    """
    lib=lib or Library()
    axes={k:lib.find(k) for k in (*TASK,*SLOTS,"template","assumption")}
    for k in FEATURES:
        axes[k]=["none","allowed"]
    rows=[]
    for ready,body,pause,lock in product(*(axes[k] for k in ("readiness","body",*FEATURES))):
        if body=="body.dag@1" and pause=="allowed":
            continue
        item=lib.get(ready)
        need(set(item["requires"])<={"simple_unblocked"},"unsupported_picker_guard",ready)
        if "simple_unblocked" in item["requires"]:
            # Representatives of zero/positive and absent/present. They stay in
            # this predicate and never enter a draft, ledger, or result.
            abstract={"body":body,"S":int(pause=="allowed"),"lock":None if lock=="none" else True}
            if any(state!="entailed" for _,_,state in simple(abstract,{})):
                continue
        rows.append(dict(readiness=ready,body=body,suspension=pause,sharing=lock))
    templates={k:lib.select({"template":k}) for k in axes["template"]}
    profiles={k:lib.get(k)["bounds"]["S"]["min"] for k in axes["assumption"] if lib.get(k).get("profile")}
    simple_ids=[k for k in axes["readiness"] if "simple_unblocked" in lib.get(k)["requires"]]
    # Never include registration text, real data, code, prompts or operator receipts.
    # Versioned names are the fallback labels for managed extensions.
    data={"format":"av.choices/1","axes":axes,"templates":templates,
          "supports":rows,"simple":simple_ids,"profiles":profiles,
          "names":{k:v["public_name"] for k,v in lib.specs.items() if "public_name" in v},
          "core":digest(lib.core),"additions":digest([lib.specs,lib.receipts])}
    return {**data,"id":digest(data)}


def supported(values,choices):
    """Whether at least one supported setting extends all current selections."""
    axes=choices["axes"]
    shape(values,[],[*axes,"cores"])
    if "cores" in values:
        integer(values["cores"],"/cores",1)
    for k,v in values.items():
        if k!="cores":
            need(v in axes[k],"invalid_choice",k)
    template=choices["templates"].get(values.get("template"),{})
    if any(k in values and k in template and values[k]!=template[k] for k in SLOTS):
        return False
    effective={**values,**template}
    gap=choices["profiles"].get(values.get("assumption"))
    if gap is not None:
        if effective.get("body","body.job@1")!="body.job@1":
            return False
        effective["body"]="body.job@1"
        if gap>0:
            if effective.get("suspension")=="none":
                return False
            effective["suspension"]="allowed"
    return any(all(k not in effective or effective[k]==v for k,v in row.items())
               for row in choices["supports"])


def availability(values,choices):
    need(supported(values,choices),"incompatible_choice")
    return {k:[v for v in opts if supported({**values,k:v},choices)]
            for k,opts in choices["axes"].items()}


def packet(values,choices):
    need(supported(values,choices) and values,"invalid_selection")
    return {"format":FORMAT,"catalog":choices["id"],"scope":"system_and_all_tasks",
            "values":dict(sorted(values.items()))}


def project(selection,document=None,lib=None):
    """Replay an explicit uniform selection against a named task set, when known.

    This is a conservative join. It never invents a task, grants approval,
    overwrites an established declaration or discharges a missing prerequisite.
    """
    lib=lib or Library()
    validate_json(selection)
    shape(selection,["format","catalog","scope","values"])
    choices=catalog(lib)
    need(selection["catalog"]==choices["id"],"stale_selection")
    vals=selection["values"]
    need(selection==packet(vals,choices),"selection_scope")
    before=deepcopy(document) if document is not None else {"schema":"av.input/1"}
    initial=compile_input(before,lib)
    doc=deepcopy(before)
    pending=[]
    added=[]

    def put(dst,k,value,path):
        if k in dst and dst[k]!="unknown" and (dst[k] is not None or k=="lock"):
            need(dst[k]==value,"selection_conflict",path)
        else:
            dst[k]=value
            added.append(path)

    if "cores" in vals:
        put(doc,"cores",vals["cores"],"/cores")
    model=doc.get("model") or {}
    if model=="unknown":
        model={}
    prev=initial["system"]["bindings"]
    tpl=vals.get("template")
    requested=lib.select({"template":tpl}) if tpl else {k:vals[k] for k in SLOTS if k in vals}
    for k,value in requested.items():
        need(prev.get(k,value)==value,"selection_conflict","/model/"+k)
    if tpl:
        need(model.get("template",tpl)==tpl,"selection_conflict","/model/template")
        if not prev:
            doc["model"]={"template":tpl}
            added.append("/model/template")
        elif "template" not in model:
            # Preserve explicit provenance, including replacement references.
            # The immutable selection still identifies the source template.
            missing=[v for k,v in sorted(requested.items()) if k not in prev]
            start=len(model["components"])
            model["components"].extend(missing)
            added.extend("/model/components/"+str(start+i) for i in range(len(missing)))
    elif requested and "template" not in model:
        existing=model.get("components",[])
        extra=[v for k,v in sorted(requested.items()) if k not in prev]
        if extra:
            doc["model"]={**model,"components":existing+extra}
            added.extend("/model/components/"+str(len(existing)+i) for i in range(len(extra)))

    effective=lib.select(doc["model"]) if isinstance(doc.get("model"),dict) else {}
    facts={**vals,**{k:effective[k] for k in SLOTS if k in effective}}
    need(supported(facts,choices),"selection_conflict","/model")
    tasks=doc.get("tasks") if isinstance(doc.get("tasks"),dict) else {}
    if not tasks:
        pending.extend(k for k in BOUND if k in vals)
    if tasks and "assumption" in vals:
        key=vals["assumption"]
        bound={name for row in doc.get("assumptions",[]) if row["ref"]==key for name in row["tasks"]}
        new=sorted(tasks.keys()-bound)
        if new:
            items=doc.setdefault("assumptions",[])
            added.append("/assumptions/"+str(len(items)))
            items.append({"ref":key,"tasks":new})
    for name,t in tasks.items():
        path="/tasks/"+name
        for k in TASK:
            if k in vals:
                put(t,k,vals[k],path+"/"+k)
        if vals.get("suspension")=="none":
            known=initial["system"]["tasks"][name].get("S")
            if known is None:
                put(t,"S",0,path+"/S")
            else:
                fixed=isinstance(known,dict) and doc["parameters"][known["param"]].get("max")==0
                need(known==0 or fixed,"selection_conflict",path+"/S")
        if t.get("body")=="body.dag@1":
            need(vals.get("suspension")!="allowed","unsupported_graph_suspension",path)
        if vals.get("sharing")=="none":
            need(t.get("lock") in (None,"unknown"),"selection_conflict",path+"/lock")
            if t.get("body")=="body.job@1":
                put(t,"lock",None,path+"/lock")
            elif t.get("body")=="body.dag@1" and isinstance(t.get("vertices"),dict):
                for vertex,n in t["vertices"].items():
                    need(isinstance(n,dict),"expected_object",path+"/vertices/"+vertex)
                    if "lock" not in n:
                        pending.append(path+"/vertices/"+vertex+"/lock")
                    need(n.get("lock") is None,"selection_conflict",path+"/vertices/"+vertex+"/lock")
            else:
                pending.append(path+"/lock")
    mir=compile_input(doc,lib)
    for issue in mir["issues"]:
        if issue["code"] in {"incompatible_readiness","unsupported_graph_suspension",
                "empty_profile_domain","impossible_required_release"}:
            need(False,issue["code"],issue["path"])
    return {"selection":selection,"previous":initial["id"],"document":doc,"mir":mir,
            "added":sorted(added),"pending_scope":sorted(pending),
            "authority":"candidate_only"}
