"""Parse only the emitted MetaRocq fragment. Unknown forms never become rules."""
from __future__ import annotations

import re
from pathlib import Path

from .base import Invalid, Unknown, ROOT, need, sha

HEAD = "prosa.model.readiness.sequential.basic_sequential_readiness"
BASIC = "prosa.model.readiness.basic.basic_readiness"
ONE = "prosa.analysis.definitions.readiness.sequential_readiness"
JR = "prosa.behavior.ready.JobReady"
REQ = "prosa.behavior.ready.job_ready"
PENDING = "prosa.behavior.service.pending"
PRIOR = "prosa.model.task.sequentiality.prior_jobs_complete"
BEFORE = "prosa.model.task.arrivals.task_arrivals_before"
SAME = "prosa.model.task.arrivals.task_arrivals_between"
INTERVAL = "prosa.behavior.arrival_sequence.arrivals_between"
ROOTS = [BASIC,HEAD,ONE]
NAMES = {BASIC:("av_basic","@basic_readiness Job PState ja jc RM"),
         HEAD:("av_head","@basic_sequential_readiness Job Task jt ja jc PState RM arr_seq"),
         ONE:("av_one_way","@sequential_readiness Job jc ja PState RM Task jt arr_seq")}
ATOMS = {
    REQ:("job_ready", ["Job","PState","Cost","Arrival","Ready","sched","j","t"]),
    PENDING:("pending",["Job","PState","sched","Cost","Arrival","j","t"]),
    PRIOR:("prior_jobs_complete",
           ["Job","Task","JobTask","Arrival","Cost","PState","arr_seq","sched","j","t"])}
SORTS = {"prosa.behavior.job.JobType":"Job", "prosa.model.task.concept.TaskType":"Task",
         "prosa.behavior.job.JobArrival":"Arrival","prosa.behavior.job.JobCost":"Cost",
         "prosa.behavior.schedule.ProcessorState":"PState",JR:"Ready",
         "prosa.model.task.concept.JobTask":"JobTask",
         "prosa.behavior.arrival_sequence.arrival_sequence":"arr_seq"}
REFERENCE = re.compile(r"(?:Const|Ind|Construct|Proj|Case\()\(([\w.']+),")


def dependencies(text):
    return sorted(set(REFERENCE.findall(text)))


def parse_dump(dump):
    """Check the projected name graph against every separately reified environment."""
    roots, raw, active = {}, {}, None
    for line in dump.splitlines():
        if line.startswith("AVROOT|"):
            deps = dependencies(line)
            need(len(deps)==1 and active is None,"root_record")
            active = deps[0]
            need(active not in roots,"duplicate_root")
            roots[active] = set()
        elif line.startswith(("AVCON|","AVIND|")):
            parts = line.split("|")
            need(active and len(parts)==(4 if parts[0]=="AVCON" else 3),"declaration_record")
            tag,key,*payload = parts
            need(key not in roots[active],"duplicate_declaration")
            roots[active].add(key)
            need(key not in raw or raw[key]==payload,"inconsistent_environment",key)
            raw[key] = payload
        elif line=="AVEND":
            need(active is not None,"end_record")
            active = None
    need(active is None and roots,"incomplete_quotation")
    nodes = {}
    for k,v in raw.items():
        ty,body = (v[0],v[1]) if len(v)==2 else v[0].split("::",1)
        nodes[k] = {"type_deps":dependencies(ty),"body_deps":dependencies(body),
                    "kind":"constant" if len(v)==2 else "inductive",
                    "opaque_or_axiom":body=="OPAQUE",
                    "type_hash":sha(ty.encode()),"body_hash":sha(body.encode())}
    for root, actual in roots.items():
        seen, todo = set(),[root]
        while todo:
            k = todo.pop()
            need(k in nodes,"unresolved_dependency",k)
            seen.add(k)
            todo.extend((set(nodes[k]["type_deps"])|set(nodes[k]["body_deps"]))-seen)
        need(actual==seen,"quotation_closure_disagrees",root)
    return nodes, {k:len(v) for k,v in sorted(roots.items())}, raw


def term(s):
    """Small total parser for the names/applications/binders used by the three targets."""
    tokens = re.findall(r"[\w.']+|[\[\](),]",s)
    need("".join(tokens)==s and len(tokens)<16000,"unsupported_term")
    pos = 0

    def take():
        nonlocal pos
        need(pos<len(tokens),"truncated_term")
        pos += 1
        return tokens[pos-1]

    def one(depth):
        need(depth <= 120,"term_depth")
        k = take()
        if k=="[":
            end = "]"
        elif pos<len(tokens) and tokens[pos]=="(":
            take()
            end = ")"
        else:
            need(k not in ("(",")","]",","),"syntax")
            return k
        args = [k]
        if pos<len(tokens) and tokens[pos]!=end:
            args.append(one(depth+1))
            while pos<len(tokens) and tokens[pos]==",":
                take()
                args.append(one(depth+1))
        need(take()==end,"term_delimiter")
        return args
    result = one(0)
    need(pos==len(tokens),"extra_term")
    return result


def _head(t):
    if t[0]=="App":
        return _head(t[1])
    need(t[0] in {"Const","Ind"},"unexpected_term_head")
    return t[1]


def _atoms(t,context):
    need(t[0]=="App" and t[2][0]=="[","expected_atom")
    name = _head(t)
    args = t[2][1:]
    if name=="Corelib.Init.Datatypes.andb":
        need(len(args)==2,"conjunction_arity")
        return _atoms(args[0],context)+_atoms(args[1],context)
    need(name in ATOMS,"unregistered_atom",name)
    actual = []
    for r in args:
        need(len(r)==2 and r[0]=="Rel" and str(r[1]).isdigit()
             and int(r[1])<len(context),"nonlocal_argument")
        actual.append(context[-1-int(r[1])])
    label, expected = ATOMS[name]
    need(actual==expected,"instance_or_argument_drift",name)
    return [label]


def _truth(t):
    need(t[0]=="App" and _head(t)=="Corelib.Init.Datatypes.is_true" and len(t[2])==2,
         "not_boolean_proposition")
    return t[2][1]


def readiness_formula(body):
    t = term(body)
    ctx = []
    while t[0]=="Lambda":
        k = _head(t[2])
        need(k in SORTS and SORTS[k] not in ctx,"unknown_or_duplicate_binder",k)
        ctx.append(SORTS[k])
        t = t[4]
    binders = ["sched","j","t"]
    for n in binders:
        need(t[0]=="Prod" and t[1]==n,"quantification")
        ctx.append(n)
        t = t[4]
    if t[0]=="Prod":
        need(t[1]=="_","dependent_implication")
        left = _atoms(_truth(t[3]),ctx)
        right = _atoms(_truth(t[4]),ctx+["_"])
        op = "->"
    else:
        need(t[0]=="App" and _head(t)=="Corelib.Init.Logic.eq" and len(t[2])==4
             and _head(t[2][1])=="Corelib.Init.Datatypes.bool","not_boolean_equality")
        left,right = _atoms(t[2][2],ctx),_atoms(t[2][3],ctx)
        op = "="
    return {"forall":binders,"left":left,"relation":op,"right":right}


def certificate(formulas):
    """Only the closed vocabulary below reaches Rocq. No user code is inserted."""
    render = {"job_ready":"job_ready sched j t","pending":"pending sched j t",
              "prior_jobs_complete":"prior_jobs_complete arr_seq sched j t"}

    def conj(xs):
        need(0<len(xs)<=4 and all(x in render for x in xs),"atom_limit")
        if len(xs)==1:
            return render[xs[0]]
        return "andb ("+render[xs[0]]+") ("+conj(xs[1:])+")"

    declarations = []
    for name in ROOTS:
        label,ref = NAMES[name]
        f = formulas[name]
        need(f["relation"] in {"=","->"} and f["forall"]==["sched","j","t"],"shape")
        expr = f'{conj(f["left"])} {f["relation"]} {conj(f["right"])}'
        declarations.append(f"Definition {label} :\n  {ref} =\n  (forall sched j t, {expr})"
                            " := Corelib.Init.Logic.eq_refl _.")
    text = (ROOT/"formal"/"CheckMapping.v.in").read_text(encoding="utf-8")
    return text.replace("(* GENERATED READINESS DEFINITIONS *)","\n".join(declarations))
