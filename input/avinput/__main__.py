"""Run from the input directory with python -B -m avinput --help."""
import argparse
import os
from pathlib import Path
import sys

from .agent import context, execute
from .authoring import propose
from .base import ROOT, Invalid, Unknown, digest, encode, need, read, write
from .comparison import align, compare_prefixes, compare_rules
from .compiler import compile_input, instantiate, ready_for_exploration
from .composition import audit
from .environment import enumerate_probes
from .harness import freeze, handoff, interpretation_subject, resolve, review_subject, run
from .intake import extract, source
from .ledger import apply, decide, offer, status, validate
from .library import Library, attest
from .prosa import expand
from .providers import live


def parser():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--ai-manifest",type=Path,help="Pin an exported, read-only Input guidance release")
    p.add_argument("--managed-store",type=Path,default=os.environ.get("AUTOVISA_INPUT_DB") or None,help="Load active local library and candidate-only profile")
    p.add_argument("--bundle",type=Path,action="append",default=[],help="Operator-managed extension bundle")
    p.add_argument("--out",type=Path,help="Create a new JSON file, never replace one")
    sub = p.add_subparsers(dest="cmd",required=True)

    def add(cmd,*paths):
        q = sub.add_parser(cmd)
        for key in paths:
            q.add_argument(key,type=Path)
        return q

    if (ROOT/"examples/request.json").is_file():
        add("demo")
    add("digest","file")
    add("intake","source")
    add("interpretation-subject","request","decision")
    add("resolve","request","decision","review")
    add("compile","document")
    add("choices")
    q=add("selection","packet")
    q.add_argument("--document",type=Path)
    add("questions","document")
    q = add("rocq-data","request")
    q.add_argument("--index",type=int,default=0)
    q.add_argument("--result",type=Path)
    q.add_argument("--frozen",type=Path)
    add("instantiate","document","values")
    add("compare","mapping")
    q = add("distinguish","request")
    q.add_argument("--provider",choices=["codex","opencode","deepseek","gpt"])
    q.add_argument("--model",default="")
    add("align","document","mapping")
    add("crosscheck","source","document")
    add("prefixes","left","right","family")
    q = add("case","fixture")
    q.add_argument("--observation",choices=["release_plan","status"],default="release_plan")
    q.add_argument("--generate",type=int,help="Small horizon for full restricted enumeration")
    q.add_argument("--budget",type=int,default=150000)
    q = add("run","request")
    q.add_argument("--provider",choices=["codex","opencode","deepseek","gpt"])
    q.add_argument("--model",default="")
    q.add_argument("--cache",type=Path)
    q = add("expand")
    q.add_argument("symbol")
    q.add_argument("question",nargs="?",default="readiness")
    q.add_argument("--budget",type=int,default=32)
    q = add("list")
    q.add_argument("slot",nargs="?",default="policy")
    q.add_argument("--search",default="")
    q = add("references")
    q.add_argument("key",nargs="?")
    add("draft","spec")
    q = add("propose","request")
    q.add_argument("--provider",choices=["codex","opencode","deepseek","gpt"])
    q.add_argument("--model",default="")
    q.add_argument("--response",type=Path,help="Local JSON reply for offline testing")
    add("register","spec","review")
    add("offer","document","condition")
    add("entry-subject","entry")
    add("decide","entry","review")
    q=add("apply","document","entry")
    q.add_argument("--document-only",action="store_true",help="Export only the new version, leaving the original intact")
    add("status","document","entry")
    add("review-subject","result")
    q = add("attest","subject")
    q.add_argument("--action",required=True,choices=["confirm","freeze","reject","register"])
    q.add_argument("--actor",required=True)
    q.add_argument("--reason",required=True)
    q.add_argument("--expect",required=True,help="Digest of the exact content independently reviewed")
    add("freeze","request","result","review")
    q = add("handoff","request","result","frozen")
    q.add_argument("destination",choices=["analysis","simulation","formal"])
    return p


def dispatch(a):
    if a.managed_store or a.ai_manifest:
        from .agent import use_profile
        from .management import runtime, attach_publication
        lib,profile=runtime(a.managed_store) if a.managed_store else (Library(),None)
        if a.ai_manifest:
            profile=attach_publication(profile,read(a.ai_manifest))
        for p in a.bundle:
            lib.install(read(p))
        with use_profile(profile):
            return _dispatch(a,lib)
    return _dispatch(a,Library([read(p) for p in a.bundle]))


def _dispatch(a,lib):
    cmd = a.cmd
    if cmd=="demo":
        return run(read(ROOT/"examples/request.json"),lib)
    if cmd=="digest":
        return {"digest":digest(read(a.file))}
    if cmd=="intake":
        return extract(read(a.source))
    if cmd=="interpretation-subject":
        return interpretation_subject(read(a.request),read(a.decision))
    if cmd=="resolve":
        return resolve(read(a.request),read(a.decision),read(a.review))
    if cmd=="compile":
        return compile_input(read(a.document),lib)
    if cmd in ("choices","selection"):
        from .selection import catalog,project
        if cmd=="choices":
            return catalog(lib)
        return project(read(a.packet),read(a.document) if a.document else None,lib)
    if cmd=="questions":
        from .applicability import agenda
        return agenda(compile_input(read(a.document),lib),{},lib)
    if cmd=="rocq-data":
        from .base import integer
        from .rocq import authorized, project, render
        req=read(a.request)
        if a.result or a.frozen:
            need(a.result and a.frozen,"paired_authorization")
            record=authorized(req,read(a.result),read(a.frozen),a.index,lib)
            return {**render(record["data"]),"binding":record}
        packet=run(req,lib)["packet"]
        need(packet["state"]=="reviewable","open_issues")
        i=integer(a.index,"index",0,len(req["family"])-1)
        return render(project(packet["proposal"]["document"],req["family"][i],lib))
    if cmd=="align":
        return align(compile_input(read(a.document),lib),read(a.mapping))
    if cmd=="crosscheck":
        from .textcheck import check_text
        return check_text(read(a.source),read(a.document),lib)
    if cmd=="instantiate":
        d = read(a.document)
        return instantiate(d,read(a.values),lib)
    if cmd=="distinguish":
        from .discrimination import ask
        return ask(read(a.request),(lambda p:live(a.provider,p,a.model)) if a.provider else None)
    if cmd=="compare":
        from .base import shape
        return compare_rules(**shape(read(a.mapping),["source","target","tasks"],["background"]))
    if cmd=="prefixes":
        return compare_prefixes(compile_input(read(a.left),lib),
                                compile_input(read(a.right),lib),read(a.family),lib)
    if cmd=="case":
        c = read(a.fixture)
        m = compile_input(c["document"],lib)
        probes = (c["family"] if a.generate is None else
                  enumerate_probes(ready_for_exploration(m,lib),lib,a.generate))
        return audit(m,probes,lib,a.budget,observation=a.observation)
    if cmd=="run":
        provider = (lambda p:live(a.provider,p,a.model)) if a.provider else None
        return run(read(a.request),lib,provider,f"{a.provider}/{a.model}",a.cache)
    if cmd=="expand":
        return expand(a.symbol,a.question,a.budget)
    if cmd=="list":
        if a.slot=="template":
            return {k:lib.templates[k] for k in lib.find("template",a.search)}
        return {k:lib.get(k) for k in lib.find(a.slot,a.search)}
    if cmd=="references":
        from .references import catalog
        report=catalog(lib)
        if a.key is not None:
            lib.get(a.key)
            report["components"]={a.key:report["components"][a.key]}
        return report
    if cmd=="draft":
        return lib.draft(read(a.spec))
    if cmd=="propose":
        need(bool(a.response)!=bool(a.provider),"choose_transport")
        call = ((lambda p:encode(read(a.response))) if a.response else
                (lambda p:live(a.provider,p,a.model)))
        return {"source_mode":"offline_fixture" if a.response else "provider",
                **propose(read(a.request),call,lib,attempts=1 if a.response else 2)}
    if cmd=="register":
        bundle = {"spec":read(a.spec),"review":read(a.review)}
        lib.install(bundle)
        return bundle
    if cmd=="offer":
        from .base import shape
        d = shape(read(a.condition),["role","tasks","condition","evidence"],["depends"])
        return offer(compile_input(read(a.document),lib),**d,lib=lib)
    if cmd=="decide":
        return decide(read(a.entry),read(a.review))
    if cmd=="entry-subject":
        item=read(a.entry)
        validate(item)
        return item["subject"]
    if cmd=="status":
        return status(read(a.entry),compile_input(read(a.document),lib),lib)
    if cmd=="apply":
        d = read(a.document)
        new=apply(d,compile_input(d,lib),[read(a.entry)],lib)
        return new["document"] if a.document_only else new
    if cmd=="review-subject":
        return review_subject(read(a.result))
    if cmd=="attest":
        return attest(a.action,read(a.subject),a.actor,a.reason,a.expect)
    if cmd=="freeze":
        return freeze(read(a.request),read(a.result),read(a.review),lib)
    if cmd=="handoff":
        return handoff(read(a.frozen),read(a.request),read(a.result),a.destination,lib)
    raise Invalid("command")


def main():
    a = parser().parse_args()
    try:
        result = dispatch(a)
        if a.out:
            write(a.out,result)
        else:
            print(encode(result,True))
        return 0
    except Invalid as exc:
        print(encode({"status":"unknown" if isinstance(exc,Unknown) else "invalid",
                      "diagnostic":exc.diagnostic()}),file=sys.stderr)
        return 2
    except (FileExistsError,OSError,KeyError,TypeError,AttributeError,IndexError,RecursionError) as exc:
        print(encode({"status":"error","code":type(exc).__name__}),file=sys.stderr)
        return 3


if __name__=="__main__":
    raise SystemExit(main())
