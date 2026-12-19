"""Pinned source locators, evidence tiers and demand-driven inspection."""
from __future__ import annotations

import collections
import re
import tarfile
from pathlib import Path

from .base import ROOT, Unknown, digest, integer, need, read, sha
from .quotation import (BEFORE, INTERVAL, JR, PRIOR, ROOTS, SAME, certificate,
                         parse_dump, readiness_formula)
from .readiness import SNAPSHOT, mask_comments, report


def source_index(archive):
    """Index source locations. Imports and nearby declarations are never model facts."""
    archive = Path(archive)
    need(sha(archive.read_bytes())==SNAPSHOT,"prosa_archive_mismatch")
    modules, symbols = {}, {}
    with tarfile.open(archive,"r:bz2") as tf:
        for item in tf:
            path = item.name.partition("/")[2]
            if not item.isfile() or not path.endswith(".v"):
                continue
            module = "prosa."+path[:-2].replace("/",".")
            raw = tf.extractfile(item).read()
            text = mask_comments(raw.decode("utf-8"))
            imports = re.findall(r"\bRequire\s+(?:(?:Import|Export)\s+)?(prosa\.[\w.]+)\.(?=\s|$)",text)
            modules[module] = {"path":path,"sha256":sha(raw),"imports":sorted(set(imports))}
            for m in re.finditer(r"\b(Definition|Class|Record|Instance|Fixpoint|Inductive|Lemma|"
                                 r"Theorem|Corollary|Fact|Proposition)\s+([\w']+)\b",text):
                key = module+"."+m[2]
                symbols.setdefault(key,[]).append([m[1],text.count("\n",0,m.start())+1])
            # A projection is a field rather than a top-level Definition.
            for m in re.finditer(r"(?m)^\s*([a-z][\w']*)\s*:\s+",text):
                key = module+"."+m[1]
                if key not in symbols:
                    symbols[key] = [["field_candidate",text.count("\n",0,m.start(1))+1]]
    return {"archive":SNAPSHOT,"modules":modules,"names":symbols}


def prepare(archive,dump):
    src = source_index(archive)
    nodes,roots,raw = parse_dump(dump)
    required = {k for c in read(ROOT/"library"/"core.json")["components"].values()
                for k in c["refs"]}
    need(required <= roots.keys(),"missing_library_root")
    need(JR in nodes,"missing_interface")
    for name,node in nodes.items():
        if not name.startswith("prosa."):
            continue
        module = name.rsplit(".",1)[0]
        if module in src["modules"]:
            node["source"] = {"file":src["modules"][module]["path"],
                              "hash":src["modules"][module]["sha256"],
                              "locations":src["names"].get(name,[])}
    for k in roots:
        need(nodes[k].get("source",{}).get("locations"),"missing_source",k)
    surface = report(Path(archive),[k.rsplit(".",1)[1] for k in ROOTS])
    formulas = {}
    for k,entry in zip(ROOTS,surface["entries"]):
        need(entry["status"]=="candidate","unsupported_surface",k)
        formula = readiness_formula(raw[k][1])
        need(formula==entry["formula"],"source_kernel_disagreement",k)
        formulas[k] = formula
    graph = {"format":"av.prosa/1","archive":SNAPSHOT,"nodes":nodes,
             "root_closures":roots, "summaries":dict(zip(ROOTS,surface["entries"])),
             "selected_terms":{k:{"type":raw[k][0],"body":raw[k][1]} for k in ROOTS}}
    return src,graph,certificate(formulas)


def verified_index():
    graph = read(ROOT/"formal"/"index.json")
    proof = read(ROOT/"library"/"prosa-lock.json")
    need(graph["archive"]==proof["archive"]==SNAPSHOT and proof["index"]==digest(graph),
         "changed_formal_index")
    need(proof["format"]=="av.prosa-lock/1" and
         set(proof["code"])=={"formal/Inspect.v","formal/CheckMapping.v.in","formal/CheckMapping.v",
                               "formal/rebuild.py","avinput/quotation.py","avinput/prosa.py",
                               "avinput/readiness.py"},"unverified_summary")
    for name,hash_ in proof["code"].items():
        need(sha((ROOT/name).read_bytes().replace(b"\r\n",b"\n"))==hash_,
             "stale_extractor",name)
    return graph


def expand(symbol,question="readiness",budget=32):
    """Only close a precisely named obligation. Reachability is no semantic proof."""
    integer(budget,"/budget",0,10000)
    graph = verified_index()
    if question not in {"readiness","strict_before","dependencies","meaning"}:
        raise Unknown("unsupported_question")
    nodes = graph["nodes"]
    visited,unresolved = [],[]
    todo = collections.deque([symbol])
    seen = set()
    chain = {PRIOR:BEFORE,BEFORE:SAME,SAME:INTERVAL}
    summary = None
    while todo:
        k = todo.popleft()
        if k in seen:
            continue
        seen.add(k)
        if k not in nodes or len(visited)>=budget:
            unresolved.append({"name":k,"reason":"missing" if k not in nodes else "budget"})
            continue
        node = nodes[k]
        deps = set(node["body_deps"]+node["type_deps"])
        if node["opaque_or_axiom"] and question!="dependencies":
            reason = "opaque_or_axiom"
            unresolved.append({"name":k,"reason":reason})
        elif question=="dependencies":
            reason = "reference_graph_only"
            todo.extend(sorted(deps))
        elif k in ROOTS and question in {"readiness","strict_before"}:
            summary = graph["summaries"][k]
            reason = "checked_boolean_shape"
            need(JR in deps,"interface_not_in_scope")
            todo.append(JR)
            if question=="strict_before":
                if PRIOR in deps:
                    todo.append(PRIOR)
                else:
                    unresolved.append({"name":k,"reason":"no_prior_reference"})
        elif k==JR and question in {"readiness","strict_before"}:
            reason = "checked_ready_implies_pending"
        elif question=="strict_before" and k in chain:
            need(chain[k] in deps,"missing_endpoint_dependency")
            todo.append(chain[k])
            reason = "checked_definition_step"
        elif question=="strict_before" and k==INTERVAL:
            reason = "checked_half_open_range"
        else:
            reason = "no_semantic_rule"
            unresolved.append({"name":k,"reason":reason})
        visited.append({"name":k,"reason":reason,"fingerprint":digest(node),
                        "remaining_references":sorted(deps)})
    if question=="strict_before" and INTERVAL not in seen:
        unresolved.append({"name":symbol,"reason":"endpoint_unresolved"})
    if question=="readiness" and symbol not in ROOTS:
        unresolved.append({"name":symbol,"reason":"no_readiness_formula"})
    return {"question":question,"root":symbol,"visited":visited,"unresolved":unresolved,
            "status":"unknown" if unresolved else
                     "indexed" if question=="dependencies" else "checked_fragment",
            "scope":"selected dependency or pointwise question only",
            "summary":summary,"index":digest(graph)}
