"""Reproducible Input workflow. Only the operator may supply review receipts."""
from __future__ import annotations

from copy import deepcopy
from pathlib import Path
import re

from .agent import CONFIG, attempt_limit, check, context, execute, guidance, prompt, release_tag
from .base import (ROOT, Invalid, Unknown, digest, encode, integer, need, read, sha,
                   shape, validate_json, write)
from .comparison import align
from .claim_review import report as review_claims
from .compiler import compile_input, verify
from .composition import audit
from .grounding import grounded_target, manifest
from .identities import check as check_labels, MODES as LABEL_MODES
from .intake import assemble, extract, make_claim, source, validate_span
from .library import Library, verify_receipt
from .prosa import expand
from .observations import label
from .textcheck import automatic, review_flags

DESTINATIONS = {"analysis","simulation","formal"}


def source_review(src,issue,claims,form):
    """A correction may attach explicit field proposals or point to a reviewed form."""
    validate_span(src,issue["origin"])
    need(isinstance(claims,list) and len(claims)<=512,"interpretation_list")
    checked = []
    for claim in claims:
        shape(claim,["field","task","value"])
        checked.append(make_claim(src,issue["origin"],channel="manual",**claim))
    return {"source":digest(src),"origin":issue["origin"],"claims":checked,"form":digest(form)}


def declarations(request):
    src,form = request["source"],request["form"]
    shape(src,["id","text"],["page"])
    need(src==source(src["text"],src["id"],src.get("page")),"source_shape")
    part = extract(src)
    open_items = {digest(x["origin"]):x for x in part["issues"]}
    for decision in request.get("interpretations",[]):
        shape(decision,["key","claims","review"])
        key = decision["key"]
        need(isinstance(key,str) and key in open_items,"unknown_or_repeated_span")
        issue = open_items.pop(key)
        record = source_review(src,issue,decision["claims"],form)
        verify_receipt(decision["review"],"confirm",record)
        part["claims"].extend(record["claims"])
    part["issues"] = [{"key":k,**v} for k,v in sorted(open_items.items())]
    return part


def interpretation_subject(request,decision):
    """The pending quote, form and proposed fields are a single review object."""
    shape(decision,["key","claims"])
    opened=declarations(request)
    current=next((i for i in opened["issues"] if i["key"]==decision["key"]),None)
    need(current is not None,"unknown_or_repeated_span")
    return source_review(request["source"],current,decision["claims"],request["form"])


def resolve(request,decision,receipt):
    record=interpretation_subject(request,decision)
    verify_receipt(receipt,"confirm",record)
    updated=deepcopy(request)
    updated.setdefault("interpretations",[]).append({**deepcopy(decision),"review":deepcopy(receipt)})
    declarations(updated)
    return updated


def _checkpoint(directory,stage,inputs,fn):
    """Untrusted cache for advisory runs only. All authoritative operations are replayed."""
    if directory is None:
        return fn()
    key = digest({"stage":stage,"inputs":inputs})
    path = Path(directory)/(stage+"-"+key+".json")
    if path.exists():
        saved = read(path)
        shape(saved,["key","body","digest"])
        need(saved["key"]==key and digest(saved["body"])==saved["digest"],"checkpoint_drift")
        return saved["body"]
    body = fn()
    if body["status"]=="candidate":
        write(path,{"key":key,"body":body,"digest":digest(body)})
    return body


def _view(request,mir,role,lib,*,legacy=False):
    if role=="inspect":
        need(bool(request.get("symbol")),"missing_symbol")
        return context(role,symbol=request["symbol"])
    target = grounded_target(request["source"],request.get("target",mir["system"]),lib,legacy=legacy)
    return context(role,document=request["source"],tasks=list(mir["system"]["tasks"]),target=target)


def _candidate(role,data,out):
    """Replay structural checks on an advisory cache hit, including original quote locations."""
    shape(out,["status","events","result"])
    need(out["status"] in ("candidate","unknown") and isinstance(out["events"],list)
         and 0<len(out["events"])<=attempt_limit(role),"advisory_state")
    for i,e in enumerate(out["events"],1):
        tag=release_tag(role)
        shape(e,["input","prompt","attempt","role","status",*tag],["output","code"])
        need(all(type(e[k]) is type(v) and e[k]==v for k,v in tag.items()),"advisory_context")
        need(e["input"]==digest(data) and type(e["attempt"]) is int and e["attempt"]==i and e["role"]==role,
             "advisory_context")
        expected="validated_candidate" if i==len(out["events"]) and out["status"]=="candidate" else "rejected"
        need(e["status"]==expected,"advisory_state")
        if expected=="rejected":
            need(isinstance(e.get("code"),str) and re.fullmatch("[a-z0-9_]{1,80}",e["code"]),
                 "advisory_error")
        else:
            need("code" not in e and "output" in e,"advisory_state")
        need("output" not in e or isinstance(e["output"],str) and re.fullmatch("[0-9a-f]{64}",e["output"]),
             "advisory_output")
        feedback=out["events"][i-2]["code"] if i>1 else None
        need(e["prompt"]==digest(prompt(role,data,feedback=feedback)),"advisory_prompt")
    if out["status"]=="unknown":
        need(out["result"] is None,"advisory_state")
        return
    result = out["result"]
    need(out["events"][-1]["status"]=="validated_candidate","advisory_state")
    if role=="inspect":
        check(role,data,encode(result))
        return
    shape(result,["claims","findings","unknown"])
    raw = {"claims":[],"findings":[],"unknown":result["unknown"]}
    for field,keys in [("claims",["field","task","value"]),("findings",["task","kind","reason"])]:
        need(isinstance(result[field],list) and len(result[field])<=128,"advisory_state")
        for item in result[field]:
            shape(item,["origin",*keys],["status","channel","id"])
            origin = item["origin"]
            src = data["source"]
            validate_span(src,origin)
            quote = origin["quote"]
            occ = 0
            pos = src["text"].find(quote)
            while pos!=-1 and pos<origin["start"]:
                occ+=1
                pos = src["text"].find(quote,pos+1)
            raw[field].append({"quote":quote,"occurrence":occ,**{k:item[k] for k in keys}})
    need(digest(check(role,data,encode(raw)))==digest(result),"advisory_mismatch")


def advise(request,mir,provider,name,checkpoint=None,lib=None):
    """Model selection affects suggestions, never the authoritative snapshot."""
    config = read(CONFIG)
    roles = {}
    for role in ("inspect","mapping"):
        try:
            if role=="inspect" and not request.get("symbol"):
                continue
            data = _view(request,mir,role,lib)
            skill = config["contexts"][role]["skill"]
            files = [ROOT.parent/"skills"/skill/"SKILL.md", ROOT/"agents/system.md",
                     ROOT/"avinput/agent.py",ROOT/"avinput/providers.py"]
            deps = [digest(config),digest(data),name]+[sha(p.read_bytes()) for p in files]
            if guidance(role):
                deps.append(digest(guidance(role)))
            out = _checkpoint(checkpoint,role,deps,lambda:execute(role,data,provider))
            _candidate(role,data,out)
            roles[role] = out
        except Invalid as exc:
            roles[role] = {"status":"unknown","diagnostic":exc.diagnostic()}
    return roles


def evaluate(request,lib=None):
    """Pure route. Its result can be regenerated without a provider."""
    lib = lib or Library()
    validate_json(request)
    shape(request,["source","form","family"],
          ["symbol","target","interpretations","mapping","budget","observation","job_labels"])
    label_mode=request.get("job_labels","check_labels")
    need(label_mode in LABEL_MODES,"label_mode")
    mode=request.get("observation","status")
    label(mode)
    integer(request.get("budget",150000),"/budget",0,5000000)
    need(("symbol" not in request or isinstance(request["symbol"],str) and request["symbol"])
         and isinstance(request.get("target",""),str),
         "definition_and_target")
    need(isinstance(request["family"],list) and
         isinstance(request.get("interpretations",[]),list),"request_lists")
    statements = declarations(request)
    proposal = assemble(request["source"],statements["claims"],request["form"],lib)
    issues = [*statements["issues"],*proposal["issues"]]
    mir = proposal["mir"]
    evidence = (expand(request["symbol"]) if "symbol" in request else
                {"status":"not_requested","scope":"local model semantics only"})
    if evidence["status"] not in ("checked_fragment","not_requested"):
        issues.append({"code":"unverified_reference","path":"/symbol"})
    mapping = None
    if "mapping" in request:
        mapping = align(mir,request["mapping"]) if mir else {"status":"missing_input"}
        if mapping["status"]!="same_on_requested_slices":
            issues.append({"code":"mapping_review","path":"/mapping"})
    report = None
    aliases = {"mode":label_mode,"status":"no_executable_model","affects_review":False}
    if mir:
        issues.extend(mir["issues"])
        bindings = mir["system"]["bindings"]
        if "readiness" in bindings and "symbol" in request:
            refs = lib.get(bindings["readiness"])["refs"]
            if request["symbol"] not in refs:
                issues.append({"code":"definition_binding_mismatch","path":"/symbol"})
        if not mir["issues"]:
            report = audit(mir,request["family"],lib,limit=request.get("budget",150000),
                           observation=mode)
            if report["offline"] in {"conflict","invalid_probe"} or report["online"]["status"]=="no_strategy":
                issues.append({"code":"unrealizable_or_invalid_probe","path":"/family"})
            if report["diagnostics"]:
                issues.append({"code":"unresolved_audit","path":"/family"})
            for field in ("absent","zero_only"):
                for task in report.get("coverage",{}).get(field,[]):
                    issues.append({"code":"coverage_"+field,"path":"/tasks/"+task})
            if report["offline"]!="covered" or report["online"]["status"]!="strategy":
                issues.append({"code":"incomplete_executable_evidence","path":"/family"})
            aliases = check_labels(mir,request["family"],lib,report,label_mode)
            if aliases["affects_review"]:
                issues.append({"code":"label_visibility_required","path":"/job_labels",
                               "reason":aliases["status"]})
    result = {"format":"av.packet/1","request":digest(request),"proposal":proposal,
              "declarations":statements,"definition":evidence,"comparison":mapping,
              "source_comparison":automatic(request["source"],proposal,lib,request["form"]),
              "commitments":manifest(mir,proposal["document"],proposal["paths"],lib) if mir else None,
              "text_target":"advisory_only" if "target" in request else "not_supplied",
              "observation":{"mode":mode,"meaning":label(mode),"labels":aliases,"selection":
                  "explicit" if "observation" in request else "experiment_only_not_a_fact"},
              "checks":report,"issues":issues,"state":"needs_resolution" if issues else "reviewable"}
    return {**result,"id":digest(result)}


def run(request,lib=None,provider=None,name="offline",checkpoint=None):
    packet = evaluate(request,lib)
    mir = packet["proposal"]["mir"]
    roles = advise(request,mir,provider,name,checkpoint,lib) if provider and mir else {}
    claims=review_claims(request["source"],roles)
    return {"packet":packet,"advice":roles,"advisories":warnings(roles,claims),
            "claim_review":claims,
            "events":chain(packet,roles)}


def warnings(roles,claims=None):
    # Advice can raise questions, never mutate the canonical model or mark it approved.
    shape(roles,[],["inspect","mapping"])
    advisories = []
    for role,v in sorted(roles.items()):
        if v["status"]!="candidate":
            advisories.append({"role":role,"kind":"generation_failed"})
        else:
            if v["result"]["unknown"]:
                advisories.append({"role":role,"kind":"open_question"})
            if role=="mapping" and v["result"]["findings"]:
                advisories.append({"role":role,"kind":"review_findings"})
    if claims and claims.get("require_attention"):
        advisories.append({"role":"mapping","kind":"check_claim_support",
                           "entries":claims["require_attention"]})
    return advisories


def chain(packet,advice):
    stages = [("received",packet["request"]),("extracted",packet["declarations"]),
              ("bound",packet["proposal"]),("compared",packet["comparison"]),
              ("checked",packet["checks"]),("advisory",advice),
              (packet["state"],packet["id"])]
    events = []
    for stage,value in stages:
        events.append({"stage":stage,"digest":digest(value),
                       "previous":digest(events[-1]) if events else None})
    return events


def review_subject(result):
    """The operator must see the complete packet, including untrusted suggestions."""
    shape(result,["packet","advice","advisories","events","claim_review"])
    return {"packet":result["packet"]["id"],"advice":digest(result["advice"]),
            "claim_review":digest(result["claim_review"]),
            "source_review":review_flags(result["packet"]["source_comparison"]),
            "advisories":result["advisories"],"chain":digest(result["events"])}


def freeze(request,result,receipt,lib=None):
    packet = evaluate(request,lib)
    shape(result,["packet","advice","advisories","events","claim_review"])
    need(digest(result["packet"])==digest(packet) and
         digest(result["events"])==digest(chain(packet,result["advice"])),
         "replay_mismatch")
    need(packet["state"]=="reviewable","open_issues")
    roles = shape(result["advice"],[],["inspect","mapping"])
    for role,v in roles.items():
        if isinstance(v,dict) and v.get("status")=="unknown" and "diagnostic" in v:
            shape(v,["status","diagnostic"])
            continue
        _candidate(role,_view(request,packet["proposal"]["mir"],role,lib),v)
    claims=review_claims(request["source"],roles)
    need(digest(claims)==digest(result["claim_review"]),"claim_review_mismatch")
    need(digest(result["advisories"])==digest(warnings(roles,claims)),"warning_mismatch")
    subject = review_subject(result)
    verify_receipt(receipt,"freeze",subject)
    body = {"format":"av.frozen/1","snapshot":packet["proposal"]["mir"],
            "authorization":receipt,"subject":subject,"packet":packet["id"],
            "trace":packet["proposal"]["paths"],"checks":digest(packet["checks"]),
            "limits":["finite probe coverage only","no timing theorem","advice is untrusted"]}
    return deepcopy({**body,"id":digest(body)})


def handoff(frozen,request,result,destination,lib=None):
    need(isinstance(destination,str) and destination in DESTINATIONS,"destination")
    need(isinstance(frozen,dict) and "authorization" in frozen and
         digest(freeze(request,result,frozen["authorization"],lib))==digest(frozen),"frozen_drift")
    m = frozen["snapshot"]
    verify(m,lib,result["packet"]["proposal"]["document"])
    payload = {"analysis":{"system":m["system"],"query":m["query"],
                           "constraints":m["constraints"],"method_requirements":[]},
               "simulation":{"system":m["system"],"probes":request["family"],
                             "interval":"[0,horizon)","observation":result["packet"]["observation"]},
               "formal":{"references":result["packet"]["definition"],
                         "constraints":m["constraints"],"query":m["query"],
                         "obligation":"establish implementation correspondence"}}[destination]
    return deepcopy({"format":"av.handoff/1","destination":destination,"frozen":frozen["id"],
                     "source":m["source_digest"],"model":m["semantic_digest"],
                     "lock":m["lock"],"payload":payload,"limits":frozen["limits"]})
