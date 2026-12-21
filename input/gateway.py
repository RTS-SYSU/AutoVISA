"""One UTF-8 message over stdio from the loopback workbench. No general CLI dispatch."""
import sys
from pathlib import Path

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))

from avinput.base import Invalid, need, parse, shape, encode
from avinput.library import Library
from avinput.guidance import build, capabilities
from avinput.typed_mir import compile_tree
from avinput.selection import catalog, preparation_catalog, project


def call(req,store,control=False,*,include_release=False):
    shape(req,["op","data"])
    op,body=req["op"],req["data"]
    if control:
        from avinput.management import dispatch
        return dispatch(store,op,body)
    need(op in ("choices","selection"),"unknown_operation")
    if store.is_file():
        from avinput.management import runtime
        lib,_,revision=runtime(store,with_release=True)
    else:
        lib,revision=Library(),0
    metadata={"revision":revision} if include_release else {}
    if op=="choices":
        shape(body,[])
        base=catalog(lib)
        return {**base,"extended":preparation_catalog(lib,base),"guidance":capabilities(),**metadata}
    refs={}
    if isinstance(body,dict) and body.get("format")=="av.math-request/1":
        shape(body,["format","selection","evidence","revision"])
        need(body["revision"]==revision,"stale_selection")
        refs=body["evidence"]
        need(isinstance(refs,dict),"invalid_evidence")
        body=body["selection"]
    if isinstance(body,dict) and body.get("format")=="av.selection/3":
        symbolic=build(body,lib)
        typed=compile_tree(body,refs,pending=symbolic["open"]+symbolic["deferred"])
        return {**metadata,"typedMIR":typed, "selection":body,"taskModel":symbolic["taskModel"],
                "anchor":symbolic["anchor"],"symbolic":symbolic,
                "pending":symbolic["open"],"authority":"candidate_only"}
    out=project(body,None,lib)
    # The browser gets a candidate plus a replay anchor. No guesses about
    # freeform notes, task identities, quantities or source confirmations.
    typed=compile_tree(body,refs,out["mir"]["system"]["bindings"],out["pending_scope"])
    return {**metadata,"typedMIR":typed,"selection":out["selection"],"taskModel":out["taskModel"],"anchor":out["mir"]["id"],
            "pending":out["pending_scope"],"authority":out["authority"]}


if __name__=="__main__":
    try:
        need(len(sys.argv)==3 and sys.argv[1] in ("editor","control"),"invalid_channel")
        req=parse(sys.stdin.buffer.read(300001))
        answer={"ok":True,"value":call(req,Path(sys.argv[2]),sys.argv[1]=="control",include_release=True)}
    except Invalid as exc:
        answer={"ok":False,"code":exc.code[:80]}
    except Exception:
        answer={"ok":False,"code":"service_unavailable"}
    print(encode(answer))
