"""Generate a portable Draft 2020-12 schema. Strict transport and semantics stay in the compiler."""
from pathlib import Path
import sys
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from avinput.base import need, read, write
from avinput.compiler import VERSION
from avinput.library import SLOTS
from avinput.comparison import AXIS
from avinput.observations import MODES
from avinput.identities import MODES as LABEL_MODES

SCHEMA = ROOT/"schema/autovisa-input.json"
MAX = 2**53-1


def obj(fields,required=None):
    return {"type":"object","properties":fields,"required":list(fields if required is None else required),
            "additionalProperties":False}


def ref(name):
    return {"$ref":"#/$defs/"+name}


def seq(node,lo=0,hi=None,unique=False):
    return {"type":"array","items":node,"minItems":lo,**({"maxItems":hi} if hi is not None else {}),
            **({"uniqueItems":True} if unique else {})}


def mapping(key,value,hi=None):
    return {"type":"object","propertyNames":key,"additionalProperties":value,
            **({"maxProperties":hi} if hi else {})}


def maybe(node):
    return {"anyOf":[node,{"enum":[None,"unknown"]}]}


def one(*nodes):
    return {"anyOf":list(nodes)}


def schema():
    name = ref("name")
    key = ref("versioned")
    text = {"type":"string","minLength":1}
    nat = ref("natural")
    pos = ref("positive")
    ns = seq(name,unique=True)
    value = ref("time")
    sha = ref("digest")
    nil = {"type":"null"}
    d = {
        "name":{"type":"string","maxLength":48,"pattern":r"^[A-Za-z][A-Za-z0-9_]*$",
                "not":{"enum":["constructor","prototype","__proto__","unknown"]}},
        "versioned":{"type":"string","pattern":r"^[a-z][a-z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+@[1-9][0-9]{0,7}$"},
        "digest":{"type":"string","pattern":"^[a-f0-9]{64}$"},
        "natural":{"type":"integer","minimum":0,"maximum":MAX},
        "positive":{"type":"integer","minimum":1,"maximum":MAX},
        "symbol":{"type":"string","pattern":r"^\$[A-Za-z][A-Za-z0-9_]{0,47}$"},
        "time":one(nat,ref("symbol"),{"type":"string","pattern":r"^[0-9]{1,18}(?:\.[0-9]{1,12})?(?:us|ms|s)$"}),
        "parameter":obj({"sort":{"enum":["count","ticks"]},"min":nat,"max":nat},["sort","min"]),
        "vertex":obj({"cost":value,"after":ns,"lock":one(name,nil)}),
        "task":obj({"body":maybe(key),"arrival":maybe(key),
                    **{k:maybe(value) for k in ("T","C","D","S","phase")},
                    "lock":one(name,nil,{"const":"unknown"}),"vertices":maybe(mapping(name,ref("vertex"),256))},[]),
        "slot":{"enum":sorted(SLOTS)},
        "goalKind":{"enum":["meet_deadline","check_bound","find_bound"]},
        "goal":obj({"kind":maybe(ref("goalKind")),"task":maybe(name),"bound":maybe(value)},[]),
        "assumption":obj({"ref":key,"tasks":seq(name,1,256,True)}),
        "model":{**obj({"template":key,"components":seq(key,unique=True),
                        "replace":mapping(ref("slot"),key),"priority":maybe(ns)},[]),
                 "oneOf":[{"required":["template"]},{"required":["components"]}]},
        "document":obj({"schema":{"const":VERSION},"system_id":name,"tick_us":maybe(pos),
                        "cores":maybe(one(pos,ref("symbol"))),"parameters":mapping(name,ref("parameter")),
                        "tasks":maybe(mapping(name,ref("task"),256)),"resources":maybe(ns),
                        "assumptions":seq(ref("assumption")),"model":maybe(ref("model")),
                        "goal":maybe(ref("goal"))},["schema"]),
        "source":obj({"id":name,"text":{**text,"maxLength":100000},"page":pos},["id","text"]),
        "review":obj({"actor":{**text,"maxLength":100},"reason":{**text,"maxLength":2000},
                      "action":{"enum":["freeze","register","confirm","reject"]},"subject":sha}),
        "claim":obj({"field":text,"task":one(name,nil),"value":one(nat,text,nil,ns)}),
        "interpretation":obj({"key":sha,"claims":seq(ref("claim")),"review":ref("review")}),
        "job":obj({"task":name,"id":name,"at":nat,"cost":nat,"suspensions":seq(
                  obj({"after":nat,"length":pos}))},["task","id","at"]),
        "probe":obj({"horizon":pos,"jobs":seq(ref("job"))}),
        "rule":obj({"source":text,"kind":{"enum":sorted(AXIS)},"tasks":seq(name,1,256,True),
                    "value":nat},["source","kind","tasks"]),
        "mapping":obj({"tasks":seq(name,1,256,True),
                       **{k:seq(ref("rule"),0,1024) for k in ("source","target","background")}},
                      ["source","tasks"]),
        "request":obj({"source":ref("source"),"form":ref("document"),"family":seq(ref("probe")),
                       "observation":{"enum":sorted(MODES)},
                       "job_labels":{"enum":sorted(LABEL_MODES)},
                       "symbol":text,"target":{"type":"string"},"mapping":ref("mapping"),
                       "interpretations":seq(ref("interpretation")),
                       "budget":{"type":"integer","minimum":0,"maximum":5000000}},["source","form","family"]),
        "norm":one(nat,obj({"param":name})),
        "normTask":obj({"body":key,"arrival":key,**{k:ref("norm") for k in ("T","C","D","S","phase")},
                        "lock":one(name,nil),"vertices":mapping(name,ref("vertex"),256)},[]),
        "system":obj({"tick_us":one(pos,nil),"cores":one(ref("norm"),nil),"resources":one(ns,nil),
                      "parameters":mapping(name,ref("parameter")),"tasks":mapping(name,ref("normTask"),256),
                      "bindings":mapping(ref("slot"),key),"priority":one(ns,nil),
                      "assumptions":seq({"type":"array","prefixItems":[key,name],"minItems":2,"items":False})}),
        "query":obj({"kind":ref("goalKind"),"target":name,"binders":seq(text,2,3),
                     "op":{"const":"CompletedByReleasePlus"},"source":{"const":"/goal"},
                     "within":one(ref("norm"),obj({"var":{"const":"B"}}),obj({"deadline":name}))}),
        "constraint":obj({"op":{"enum":["Arrival","Body","CostAtMost","SuspensionAtMost","RelativeDeadline",
                                       "Component","StrictTaskOrder","CoreCount","Resources","Assume"]},
                          "scope":one(name,{"const":"*"}),"args":seq({}),
                          "component":one(key,nil),"source":seq(text,1)}),
        "lock":obj({"semantics":text,"prosa":obj({"version":text,"sha256":sha,"relation":text}),
                    **{k:mapping(key,sha) for k in ("templates","components","registrations")}}),
        "initial":obj({"format":{"const":"av.initial/1"},"stage":{"enum":["candidate","incomplete"]},
                       "system_id":one(name,nil),"source_digest":sha,"system":ref("system"),
                       "query":one(ref("query"),nil),"lock":ref("lock"),"constraints":seq(ref("constraint")),
                       "issues":seq(obj({"code":text,"path":text,"detail":{"type":"string"}})),
                       "semantic_digest":sha,"id":sha}),
        "handoff":obj({"format":{"const":"av.handoff/1"},"destination":{"enum":["analysis","simulation","formal"]},
                       "frozen":sha,"source":sha,"model":sha,"lock":ref("lock"),
                       "payload":{"type":"object"},"limits":seq(text,1)})}
    return {"$schema":"https://json-schema.org/draft/2020-12/schema",
            "$id":"urn:autovisa:input:1","title":"AutoVISA Input and read-only handoff",
            "$comment":"A structural filter only. Semantic checks, exact integer transport, lock validation and review replay remain mandatory.",
            "$defs":d,"oneOf":[ref(k) for k in ("document","request","initial","probe","handoff")]}


if __name__=="__main__":
    current=schema()
    if "--check" in sys.argv:
        need(read(SCHEMA)==current,"schema_drift")
    else:
        write(SCHEMA,current,replace=True)
    print(len(current["$defs"]),"schema definitions")
