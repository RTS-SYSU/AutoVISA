"""An optional authoring mode in the same mapping context, with a different output schema."""
from __future__ import annotations

from .agent import CONFIG, published, guidance, attempt_limit
from .base import ROOT, Invalid, Unknown, digest, encode, need, parse, read, shape
from .grounding import describe
from .intake import anchor, source
from .library import FIELDS, Library, reference
from . import service_profile

PROFILE_GUIDE = """Only propose a scoped discrete suspension profile. Do not authorize anything.
Return {"expr":null,"quote":"verbatim source","summary":"short interpretation","unknown":[]}.
An expression is ["segments",runs,gaps] where runs lists 1..32 inclusive [min,max] ranges
for positive integer service demands. gaps has one fewer entry, each [min,max] for nonnegative
integer durations between those segments. All units are the stated ticks. No initial or trailing
pause. Missing events denote zero. The job cost is the sum of the chosen service amounts.
If the source does not settle the grid, lower bounds, number or positions of the segments,
return null and a question in unknown. A single upper bound alone is not a segmentation.
Give a unique exact source quote. Examples are for validation only. Never invent missing bounds."""

GUIDE = """You are drafting a single data-only candidate, never authorizing it.
Output exactly {"expr":null,"quote":"verbatim source","summary":"short interpretation","unknown":[]}.
Use null AND a question in unknown when the description does not choose a unique meaning,
needs unavailable state, or asks for a guarantee outside this language. Otherwise supply an expr.
Use exact ASCII field names in fields. A leaf is a field string or a nonnegative integer.
Binary expressions are [operator,left,right]. min, max, plus, monus (subtraction clamped to 0)
take two times and yield a time. le, lt, eq and multiple (positive right divides left)
take times and yield booleans. and, or take two booleans. No other operators or code.
A policy yields a time, smaller ranks run first. 'deadline' is absolute and 'D' relative.
An arrival is a boolean on a pair of adjacent observed releases already separated by at least T.
An assumption is a per-job boolean, cost means actual demand, C the declared bound.
Do not invent a tie breaker, release obligation or fact about a real system. Include one
unique, contiguous, verbatim quote. The harness owns identifiers, tests and registration."""


def view(request,lib=None):
    lib = lib or Library()
    shape(request,["source","key","slot","examples"],["encoding"])
    src = request["source"]
    shape(src,["id","text"],["page"])
    need(src==source(src["text"],src["id"],src.get("page")),"source_shape")
    key,slot = reference(request["key"]),request["slot"]
    need(key.startswith("custom.") and key not in lib.items and key not in lib.templates,
         "unknown_or_occupied_key")
    need(isinstance(slot,str) and slot in FIELDS,"authoring_slot")
    segments="encoding" in request
    need(not segments or (slot=="assumption" and request["encoding"]==service_profile.VERSION),
         "author_encoding")
    rows = request["examples"]
    need(isinstance(rows,list) and 2<=len(rows)<=128,"boundary_cases_required")
    for r in rows:
        shape(r,["fields","expect"])
        if segments:
            service_profile.plan(r["fields"])
            need(type(r["expect"]) is bool,"example_expect")
            continue
        shape(r["fields"],FIELDS[slot])
        need(all(type(v) is int and 0<=v<=2**53-1 for v in r["fields"].values()),"example_units")
        need(type(r["expect"]) is (int if slot=="policy" else bool),"example_expect")
    return {**{k:v for k,v in request.items() if k!="encoding"},
            "fields":["cost","suspensions"] if segments else sorted(FIELDS[slot]),
            "existing":[describe(lib,k) for k in lib.find(slot)]}


def prompt(data,feedback=None):
    mode = read(CONFIG)["modes"]["author"]
    shape(data,mode["reads"])
    folder = ROOT.parent/"skills"/mode["skill"]
    segments=data["fields"]==["cost","suspensions"]
    ref="references/clarifications.md" if segments else mode["reference"]
    files = [ROOT/"agents/system.md",folder/"SKILL.md",folder/ref]
    parts=[p.read_text(encoding="utf-8") for p in files]
    if published("author"):
        parts[1]=published("author")["body"]
    if guidance("author"):
        parts.append(guidance("author"))
    return "\n\n".join(parts+
                        [PROFILE_GUIDE if segments else GUIDE,
                         "" if not feedback else "Fix violation: "+feedback,"DATA\n"+encode(data)])


def validate(data,output,lib=None):
    lib = lib or Library()
    response = parse(output)
    shape(response,read(CONFIG)["modes"]["author"]["writes"])
    origin = anchor(data["source"],response["quote"])
    unknown = response["unknown"]
    need(isinstance(unknown,list) and len(unknown)<=16 and
         all(isinstance(v,str) and 0<len(v.strip())<=600 for v in unknown),"unknown_list")
    need(isinstance(response["summary"],str) and 0<len(response["summary"].strip())<=1000,
         "summary_required")
    if unknown or response["expr"] is None:
        need(unknown and response["expr"] is None,"unresolved_expression")
        return {"status":"needs_interpretation","origin":origin,"unknown":unknown}
    spec = {k:data[k] for k in ("slot","key","examples")}
    need(service_profile.profile(response["expr"])==(data["fields"]==["cost","suspensions"]),
         "author_encoding")
    spec.update(summary=response["summary"],expr=response["expr"],
                source="document="+origin["digest"]+" span="+str(origin["start"])+".."+str(origin["end"]))
    proposal = lib.draft(spec)
    # Simple decidable aliases. Structural equality only, never an equivalence oracle.
    aliases = []
    if data["slot"]=="policy" and response["expr"]=="deadline":
        aliases.append("policy.edf@1")
    if data["slot"]=="arrival" and response["expr"] in (["eq","gap","T"],["eq","T","gap"]):
        aliases.append("arrive.exact@1")
    return {"status":"proposal","origin":origin,"draft":proposal,
            "prefer_existing":sorted(set(aliases+proposal["same_expression"])),
            "open":["review interpretation","review boundary examples","test selected composition"]}


def propose(request,provider,lib=None,attempts=2):
    """Use a fresh mapping invocation. No other model output is visible on a retry."""
    config = read(CONFIG)
    need(type(attempts) is int and 1<=attempts<=config["max_attempts"],"attempt_budget")
    attempts=min(attempts,attempt_limit("author"))
    data = view(request,lib)
    events,error = [],None
    for attempt in range(1,attempts+1):
        message = prompt(data,error)
        record = {"role":"mapping","mode":"author","input":digest(data),"prompt":digest(message),
                  "attempt":attempt}
        try:
            output = provider(message)
            need(isinstance(output,str) and 0<len(output)<=64000,"response_size")
            record["output"]=digest(output)
            result = validate(data,output,lib)
            events.append({**record,"status":result["status"]})
            return {**result,"events":events}
        except Invalid as e:
            error = e.code
            events.append({**record,"status":"rejected","code":error})
            if isinstance(e,Unknown) or error in ("unauthorized_tool_event","credential_unavailable"):
                break
    return {"status":"unknown","events":events}
