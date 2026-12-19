"""Keep source-selected meanings apart from candidate-only library selections."""
from __future__ import annotations

from .contracts import graph
from .applicability import agenda
from .base import ROOT, digest, need, read
from .intake import extract
from .library import Library


def describe(lib,key):
    c = lib.get(key)
    return {"key":key,"slot":c["slot"],"rule":c["summary"],
            "scope":c["scope"],"applicability_to_check":c["requires"],
            **({"expr":c["expr"]} if "expr" in c else {})}


def source_context(src,lib=None):
    """Never accept a template or a replacement merely because it is in the target."""
    lib = lib or Library()
    raw = extract(src)
    names = {}
    for c in raw["claims"]:
        if c["field"] in {"template","readiness","order","policy","arrival","body"}:
            names.setdefault((c["field"],c["task"]),{}).setdefault(c["value"],[]).append(c["origin"])
    lexicon,unknown = [],[]
    for (field,task),values in sorted(names.items(),key=lambda kv:str(kv[0])):
        if len(values)!=1:
            unknown.append({"reason":"conflicting_selection","slot":field,"task":task})
            continue
        key,refs = next(iter(values.items()))
        entry = {"name":key,"field":field,"task":task,"quotes":refs}
        if field=="template" and key in lib.templates:
            rows = [describe(lib,k) for k in sorted(lib.templates[key])]
        elif field!="template" and key in lib.items:
            rows = [describe(lib,key)]
        else:
            unknown.append({**entry,"reason":"missing_version"})
            continue
        lexicon.append({**entry,"meaning":rows})
    return {"document":raw["document"],"declared_symbols":lexicon,"unresolved":unknown}


def guards(lib):
    notes=read(ROOT/"library/guards.json")
    need(notes["format"]=="av.guard/1","guard_format")
    for key,item in notes["items"].items():
        need(item["component"]==digest(lib.get(key)),"stale_guard",key)
    return notes


def grounded_target(src,target,lib=None,*,legacy=False):
    lib=lib or Library()
    lexicon=source_context(src,lib)
    # Preserve exact historical prompts for archived studies. Only the current
    # annotation is used for normal Harness invocations.
    if not legacy:
        notes=guards(lib)
        for selection in lexicon["declared_symbols"]:
            for row in selection["meaning"]:
                if row["key"] in notes["items"]:
                    row["activation"]=notes["items"][row["key"]]["activation"]
    return {"source_dictionary":lexicon,"candidate":target,
            "instructions":("Use a dictionary entry only for the exact source symbol and scope. "
                             "A declared template includes the listed rules. Requirements are checks, "
                             "not facts about a real system. Report an unresolved conflict between "
                             "an explicit clause and its template. Never import candidate-only "
                             "choices into the source. Report only the differences being compared.")}


def manifest(mir,doc,paths,lib=None):
    """A deterministic checklist. The operator decides whether inherited meaning is intended."""
    lib = lib or Library()
    notes=guards(lib)
    rows = []
    for c in mir["constraints"]:
        key = c["component"]
        if not key:
            continue
        path = next((p for p in c["source"] if p.endswith(("/arrival","/body"))),c["source"][0])
        via = ("template" if path=="/model/template" else
               "replacement" if path.startswith("/model/replace/") else "direct")
        refs = paths.get(path,[])
        rows.append({**describe(lib,key),"applies_to":c["scope"],"via":via,
                     **({"guard":notes["items"][key]} if key in notes["items"] else {}),
                     "origin":"declaration" if refs else "form",
                     "path":path,"refs":refs,"fingerprint":mir["lock"]["components"][key],
                     "status":"review_required"})
    template = (doc.get("model") or {}).get("template") if isinstance(doc.get("model"),dict) else None
    return {"scope":"candidate commitments, not evidence of system behavior","template":template,
            "applicability":agenda(mir,paths,lib),
            "rules":rows,"assumptions":mir["system"]["assumptions"],
            "dependencies":graph(lib,mir["system"]["bindings"],allow_partial=True),
            "open_fields":mir["issues"],"facts_confirmed":[]}
