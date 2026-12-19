"""Provenance-first intake. Nothing here confirms what a real system does."""
from __future__ import annotations

from copy import deepcopy
import re

from .base import Invalid, digest, ident, integer, need, shape, validate_json
from .compiler import VERSION, compile_input, duration
from .library import reference

TASK = {"arrival","T","C","D","S","phase","body","lock"}
GLOBAL = {"cores","tick_us","template","priority","order","readiness","policy","goal"}
FIELDS = TASK | GLOBAL
NAME = r"[A-Za-z][A-Za-z0-9_]{0,47}"
TIME = r"[0-9]+(?:\.[0-9]+)?\s*(?:us|ms|s|μs|µs)?"
LITERAL = r"(?:\{("+NAME+r")\}|("+NAME+r"))"


def source(text, name="source", page=None):
    need(isinstance(text,str) and 0<len(text)<=100000,"source_length")
    out = {"id":ident(name),"text":text}
    if page is not None:
        out["page"] = integer(page,"page",1)
    validate_json(out)
    return out


def span(src, start, end):
    text = src["text"]
    integer(start,"start",0,len(text)-1)
    integer(end,"end",start+1,len(text))
    return {"doc":src["id"],"page":src.get("page"),"digest":digest(src),
            "start":start,"end":end,"quote":text[start:end]}


def anchor(src,quote,occurrence=None):
    need(isinstance(quote,str) and bool(quote.strip()),"empty_quote")
    hits = [m.start() for m in re.finditer("(?="+re.escape(quote)+")",src["text"])]
    need(hits,"invented_quote")
    need(occurrence is not None or len(hits)==1,"ambiguous_quote")
    i = hits[integer(occurrence if occurrence is not None else 0,"occurrence",0,len(hits)-1)]
    return span(src,i,i+len(quote))


def validate_span(src,s):
    shape(s,["doc","page","digest","start","end","quote"])
    need(digest(s)==digest(span(src,s["start"],s["end"])),"source_drift")


def make_claim(src, s, field, task, value, channel="manual"):
    validate_span(src,s)
    need(channel in ("manual","controlled","agent"),"claim_channel")
    need(isinstance(field,str) and field in FIELDS, "claim_field")
    if field in TASK or field=="goal":
        ident(task,"claim/task")
    else:
        need(task is None,"claim_scope")
    if field in {"T","C","D","S","phase"}:
        need(type(value) is int or (isinstance(value,str) and
             re.fullmatch(r"[0-9]+(?:\.[0-9]+)?(?:us|ms|s)|\$"+NAME,value)), "claim_time")
    elif field in {"cores","tick_us"}:
        integer(value,field,1)
    elif field=="goal":
        need(value in ("meet_deadline","find_bound"),"claim_goal")
    elif field=="priority":
        need(isinstance(value,list) and bool(value),"priority_list")
        for k in value:
            ident(k)
    elif field=="lock":
        if value is not None:
            ident(value)
    else:
        reference(value)
    item = {"origin":s, "field":field, "task":task,"value":deepcopy(value),
            "channel":channel,"status":"candidate"}
    return {**item,"id":digest(item)}


def _literal(v):
    x = re.sub(r"\s+","",v).replace("μs","us").replace("µs","us")
    if x.isdigit():
        need(len(x)<=16,"number_length")
        return int(x)
    return x


def _recognize(sentence):
    """Whole clauses only. Do not infer facts inside conditionals, negations or instructions."""
    s = sentence.strip()
    if s.startswith("$") or s.endswith("$"):
        if not (s.startswith("$") and s.endswith("$") and s.count("$")==2):
            return None
        s = s[1:-1].strip()
    s = s.replace(r"\leq","≤").replace(r"\le","≤")
    s = s.replace(r"\geq","≥").replace(r"\ge","≥").replace(r"\,"," ")
    s = re.sub(r"\\(?:mathrm|text)\{(ms|us|s)\}",r"\1",s)
    if s in {"单核","双核","single core","dual core"}:
        return "cores",None,1 if s in {"单核","single core"} else 2
    if m := re.fullmatch(r"([0-9]{1,6})\s*(?:个?同速核|核|cores?)",s,re.I):
        return "cores",None,int(m[1])
    if m := re.fullmatch(r"(?:时间粒度|时隙|tick)\s*=?\s*("+TIME+")",s):
        val = _literal(m[1])
        if not isinstance(val,str):
            return None
        return "tick_us",None,duration(val,1,"tick",1)
    if m := re.fullmatch(r"([TCDS])_"+LITERAL+r"\s*(=|≤|<=)\s*("+TIME+")",s):
        k, n1,n2,rel,v = m.groups()
        # An inequality is a direct workload/total-pause bound only in the syntax below.
        if rel=="=":
            return k,n1 or n2,_literal(v)
        return None
    if m := re.fullmatch(r"(?:任务|Task)\s*("+NAME+r")\s*(?:不会自挂起|不自挂起|does not self-suspend)",s):
        return "S",m[1],0
    if m := re.fullmatch(r"(?:任务|Task)\s*("+NAME+r")\s*(?:为|是|is )?(偶发任务|周期任务|sporadic|periodic)",s):
        if m[2] in ("周期任务","periodic"):
            # "Periodic" alone does not settle presence at every period.
            return None
        return "arrival",m[1],"arrive.sporadic@1"
    if m := re.fullmatch(r"任务\s*("+NAME+r")\s*为普通串行作业",s):
        return "body",m[1],"body.job@1"
    if m := re.fullmatch(r"任务\s*("+NAME+r")\s*不使用锁",s):
        return "lock",m[1],None
    if m := re.fullmatch(r"任务\s*("+NAME+r")\s*的最小释放间隔为\s*("+TIME+")",s):
        return "T",m[1],_literal(m[2])
    if m := re.fullmatch(r"任务\s*("+NAME+r")\s*的相对截止期为\s*("+TIME+")",s):
        return "D",m[1],_literal(m[2])
    if m := re.fullmatch(r"(?:检查|验证)任务\s*("+NAME+r")\s*的截止期",s):
        return "goal",m[1],"meet_deadline"
    if m := re.fullmatch(r"求任务\s*("+NAME+r")\s*的响应时间上界",s):
        return "goal",m[1],"find_bound"
    if m := re.fullmatch(r"(?:模板|template)\s*=?\s*([A-Za-z0-9_.]+@[0-9]+)",s):
        return "template",None,m[1]
    if m := re.fullmatch(r"(?:优先级|priority)\s*=?\s*("+NAME+r"(?:\s*>\s*"+NAME+r")*)",s):
        return "priority",None,re.split(r"\s*>\s*",m[1])
    if s in ("同任务严格早到的作业先执行完","同任务的后到作业只能在早到作业完成后执行"):
        return "order",None,"order.serial@1"
    if s in ("全局固定优先级","全局 FP","global FP"):
        return "policy",None,"policy.fp@1"
    if s in ("全局 EDF","global EDF"):
        return "policy",None,"policy.edf@1"
    return None


def extract(src):
    """Preserve uncovered source spans even when all other clauses are recognized."""
    shape(src,["id","text"],["page"])
    need(src==source(src["text"],src["id"],src.get("page")),"source_shape")
    claims,issues = [],[]
    blocked = False
    previous = 0
    for m in re.finditer(r"[^。；;\r\n]+",src["text"]):
        if not m[0].strip():
            continue
        # A split conditional can scope several clauses. Keep its whole paragraph
        # unresolved. This is a conservative guard on a controlled notation.
        if re.search(r"\n[ \t\r]*\n",src["text"][previous:m.start()]):
            blocked = False
        previous = m.end()
        s = span(src,m.start(),m.end())
        if re.search(r"如果|^\s*若|假[设定]|仅当|只要|除非|前提|考虑以下|(?:在|当).{0,80}(?:情况下|条件下)"
                     r"|\b(if|suppose|assuming|assume|unless|provided|whenever|hypothesis)\b",
                     m[0],re.I):
            blocked = True
        if blocked:
            issues.append({"origin":s,"code":"conditional_scope"})
            continue
        try:
            item = _recognize(m[0])
            if item:
                claims.append(make_claim(src,s,*item,channel="controlled"))
                continue
            code = "needs_interpretation"
        except Invalid as exc:
            code = exc.code
        issues.append({"origin":s,"code":code})
    if not claims and not issues:
        issues.append({"code":"no_statements","origin":span(src,0,len(src["text"]))})
    return {"document":digest(src),"claims":claims,"issues":issues}


def binding(claim):
    field, task, v = claim["field"],claim["task"],claim["value"]
    if field in TASK:
        return ["tasks",task,field], v
    if field in {"order","policy","readiness"}:
        return ["model","replace",field],v
    if field in {"priority","template"}:
        return ["model",field],v
    if field=="goal":
        return ["goal"],{"kind":v,"task":task}
    return [field],v


def assemble(src, claims, form=None, library=None):
    """Combine proposals without last-write-wins. The form is separate evidence."""
    validate_json(claims)
    need(isinstance(claims,list) and len(claims)<=512,"claim_list")
    base = deepcopy(form) if form is not None else {"schema":VERSION}
    validate_json(base)
    need(isinstance(base,dict),"form_type")
    paths, issues, origins = {},[],{}
    for claim in claims:
        shape(claim,["id","origin","field","task","value","status","channel"])
        need(digest(claim)==digest(make_claim(src,claim["origin"],claim["field"],claim["task"],
                               claim["value"],claim["channel"])),"candidate_drift")
        keys,v = binding(claim)
        p = "/"+"/".join(keys)
        paths.setdefault(p,[]).append((claim,keys,v))
    for p,entries in sorted(paths.items(),key=lambda x:(x[0]!="/tick_us",x[0])):
        keys = entries[0][1]
        obj = base
        for k in keys[:-1]:
            if obj.get(k) in (None,"unknown"):
                obj[k] = {}
            obj = obj.setdefault(k,{})
            need(isinstance(obj,dict),"incompatible_path",p)
        def canonical(v):
            tick = base.get("tick_us")
            if (keys[-1] in {"T","C","S","D","phase"} and type(tick) is int
                    and not (isinstance(v,str) and v.startswith("$"))):
                try:
                    return duration(v,tick,p)
                except Invalid:
                    pass  # Compiler will diagnose the original literal at this exact path.
            return v
        values = {digest(canonical(e[2])):canonical(e[2]) for e in entries}
        if keys[-1] in obj and obj[keys[-1]]!="unknown" and (
                keys[-1]=="lock" or obj[keys[-1]] is not None):
            old = obj[keys[-1]]
            values[digest(canonical(old))] = canonical(old)
        origins[p] = sorted(e[0]["id"] for e in entries)
        if len(values)>1:
            issues.append({"code":"conflicting_statements","path":p,"claims":origins[p]})
            continue
        obj[keys[-1]] = deepcopy(next(iter(values.values())))
    try:
        # "Global FP" names one policy. No template, tie breaker or readiness rule follows.
        # Preserve the source slots even when no template is present to override.
        model = base.get("model")
        if (isinstance(model,dict) and not {"components","template"}.intersection(model)
                and isinstance(model.get("replace"),dict)
                and all("/model/replace/"+slot in origins for slot in model["replace"])):
            from .library import Library
            active = library or Library()
            model["components"] = []
            for slot,key in sorted(model.pop("replace").items()):
                active.get(key,slot)
                p = "/model/components/"+str(len(model["components"]))
                origins[p] = origins.pop("/model/replace/"+slot)
                model["components"].append(key)
        if isinstance(model,dict) and ("template" in model) != ("components" in model):
            from .library import Library
            active = library or Library()
            mode = "template" if "template" in model else "components"
            original = active.select({mode:model[mode]})
            declared = (form or {}).get("model",{})
            explicit = declared.get("replace",{}) if isinstance(declared,dict) else {}
            need(isinstance(explicit,dict) and isinstance(model.get("replace",{}),dict),
                 "replacement_map","/model/replace")
            for slot,key in sorted(model.get("replace",{}).items()):
                path = "/model/replace/"+slot
                if path not in origins or slot in explicit:
                    continue
                active.get(key,slot)
                if mode=="components" and slot not in original:
                    # A declaration can complete an open slot. It cannot silently
                    # replace the existing owner of a slot in a component list.
                    dest="/model/components/"+str(len(model["components"]))
                    model["components"].append(model["replace"].pop(slot))
                    origins[dest]=origins.pop(path)
                elif original.get(slot)!=key:
                    ref=({"template":model["template"],"original_path":"/model/template"}
                         if mode=="template" else
                         {"original_path":"/model/components/"+str(model["components"].index(original[slot]))})
                    issues.append({"code":"implicit_override","path":path,"claims":origins[path],
                                   **ref,"original":original[slot],"candidate":key})
            if model.get("replace")=={} and isinstance(declared,dict) and "replace" not in declared:
                model.pop("replace")
        mir = compile_input(base,library)
    except Invalid as exc:
        mir = None
        issues.append(exc.diagnostic())
    return {"format":"av.proposal/1","text":digest(src),"form":digest(form),"document":base,
            "claims":sorted(claims,key=lambda q:q["id"]),"paths":origins,"issues":issues,
            "mir":mir,"status":"candidate"}
