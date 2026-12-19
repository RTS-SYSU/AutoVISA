"""Scope of a Prosa citation. Catalog evidence is separate from model semantics."""
from .base import ROOT, digest, need, read, sha
from .library import Library
from .prosa import verified_index


def _evidence(graph, info):
    need(info["format"]=="av.references/1" and info["index"]==digest(graph),"reference_index")
    reports={}
    for path,pin in info["artifacts"].items():
        need(path in {"formal/"+x+".json" for x in
                      ("index","finite","verification","periodic","segment")},"reference_artifact")
        r=graph if path=="formal/index.json" else read(ROOT/path)
        need(digest(r)==pin,"stale_reference_evidence",path)
        for f,h in r.get("inputs",r.get("code",{})).items():
            p=(ROOT/f).resolve()
            need(p.is_relative_to(ROOT) and p.is_file() and
                 sha(p.read_bytes().replace(b"\r\n",b"\n"))==h,"stale_reference_input",f)
        if "symbol" in r:
            entry=graph["nodes"][r["symbol"]]
            need(r["body"]==entry["body_hash"] and r["source"]==entry["source"],
                 "counterexample_version",path)
        reports[path]=r
    return reports


def catalog(lib=None):
    lib=lib or Library()
    graph=verified_index()
    local_path=ROOT/"library/reference-scopes.json"
    if not local_path.is_file():
        # A code-and-library installation contains no experimental records.
        # Missing local evidence must never silently become a positive claim.
        rows={}
        for key,c in sorted(lib.items.items()):
            need(set(c["refs"])<=set(graph["root_closures"]),"missing_reference_scope",key)
            rows[key]={"component":digest(c),"roots":c["refs"],"equivalence_established":False,
                       "status":"indexed" if c["refs"] else "no_reference","evidence":None,
                       "note":"仅提供版本化的组件与符号关系。请独立核对适用条件。"}
        return {"index":digest(graph),"components":rows,"scope":"Library bindings only."}
    info=read(local_path)
    reports=_evidence(graph,info)
    selected={k for k,c in lib.items.items() if c["refs"]}
    need(set(info["items"])==selected,"missing_reference_scope")
    rows={}
    for key,c in sorted(lib.items.items()):
        entry={"component":digest(c),"roots":c["refs"],"equivalence_established":False}
        if not c["refs"]:
            rows[key]={**entry,"status":"no_reference","evidence":None,
                       "note":"本地规则。未绑定 Prosa 定义。"}
            continue
        local=info["items"][key]
        need(local["component"]==digest(c) and local["note"].strip() and
             set(c["refs"]) <= set(graph["root_closures"]),"stale_reference_scope",key)
        path=local["evidence"]
        status=local["status"]
        need(path in reports and status in {"indexed","checked_fragment","finite_instances",
                                            "refuted_inference"},"reference_kind",key)
        if status=="checked_fragment":
            need(path=="formal/verification.json" and
                 any(k in graph["summaries"] for k in c["refs"]),"unverified_reference",key)
        if status=="refuted_inference":
            need(path in {"formal/periodic.json","formal/segment.json"}
                 and reports[path]["symbol"] in c["refs"],"unrelated_counterexample",key)
            entry["counterexample"]=reports[path]["witness"]
        if status=="finite_instances":
            need(path=="formal/finite.json" and key in {"body.job@1","arrive.sporadic@1"},
                 "unrelated_instances",key)
        rows[key]={**entry,**local,"artifact":info["artifacts"][path]}
    return {"index":info["index"],"components":rows,
            "scope":"Versioned evidence only. No blanket equivalence or approval."}
