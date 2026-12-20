"""Turn a local difference into a question. This module never accepts a fact."""
from .agent import CONFIG, published, guidance
from .base import ROOT, Invalid, Unknown, digest, encode, need, parse, read, shape
from .comparison import compare_rules
from .intake import source


def statement(rule):
    k,v = rule["kind"],rule.get("value")
    return {"tasks":sorted(rule["tasks"]),"restriction":{
        "min_gap":f"adjacent release gap >= {v}",
        "exact_gap":f"adjacent release gap = {v}",
        "parameter_only":f"store T = {v} only, no restriction on gaps",
        "cost_bound":f"individual job cost <= {v}",
        "suspension_bound":f"total suspension per job <= {v}",
        "no_suspension":"no self-suspension",
        "no_parallel":"a single job occupies at most one core at a time",
        "serial":"running implies all strictly earlier jobs of the same task are complete",
        "head_ready":"ready iff pending and all strictly earlier jobs of this task are complete",
        "only_head_ready":"ready implies all strictly earlier jobs of this task are complete",
        "basic_ready":"ready iff pending"}[k]}


def question(request):
    shape(request,["source","tasks","A","B"],["background"])
    src=shape(request["source"],["id","text"],["page"])
    need(src==source(src["text"],src["id"],src.get("page")),"source_shape")
    need(len(src["text"])<=4000,"question_length")
    need(isinstance(request["tasks"],list) and len(request["tasks"])<=16,"question_carriers")
    back=request.get("background",[])
    for group in (request["A"],request["B"],back):
        need(isinstance(group,list) and len(group)<=12,"question_rules")
    report=compare_rules(request["A"],request["B"],request["tasks"],back)
    if report["status"] in ("unknown","inconsistent"):
        raise Unknown("underdetermined_or_inconsistent_slice")
    if not report["issues"]:
        raise Unknown("no_local_separator")
    tests=[]
    for x in report["issues"]:
        # The comparison treats A as source and B as target. Neither has authority.
        only_b=x["kind"]=="omission"
        values={ {"arrival":"adjacent_gap","pause":"job_total_suspension",
                   "cost":"job_cost"}.get(k,k):v for k,v in x["witness"].items()}
        tests.append({"task":x["task"],"assignment":values,"A":not only_b,"B":only_b})
    need(len(tests)<=32,"question_budget")
    shown={"statement":src["text"],"tasks":sorted(request["tasks"]),
           "conditions":[statement(x) for x in back],
           "A":[statement(x) for x in request["A"]],"B":[statement(x) for x in request["B"]],
           "tests":sorted(tests,key=lambda t:(t["task"],encode(t["assignment"])))}
    result={"input":digest(request),"view":shown,"source":src["id"],"scope":"local slices only",
            "question":"Which alternative describes this statement, or is neither established?",
            "permission":"candidate only","choices":["A","B","U"],"confirmation_required":True}
    return {**result,"id":digest(result)}


def prompt(card,with_tests=True):
    mode=read(CONFIG)["modes"]["distinguish"]
    path=ROOT.parent/"skills"/mode["skill"]/mode["reference"]
    view=shape(card["view"],mode["reads"])
    if not with_tests:
        view={**view,"tests":[]}
    return "\n\n".join([(ROOT/"agents/system.md").read_text(encoding="utf8"),
                        *([published("distinguish")["body"]] if published("distinguish") else []),
                        *([guidance("distinguish")] if guidance("distinguish") else []),
                        path.read_text(encoding="utf8"),
                        "Assume running implies ready and ready implies pending. A test's true value "
                        "means the candidate admits that assignment. Only check the described aspect.",
                        "DATA\n"+encode(view)])


def interpret(card,raw):
    value=shape(parse(raw),["choice"])["choice"]
    need(value in ("A","B","U"),"choice")
    return {"question":card["id"],"status":"undecided" if value=="U" else "suggestion",
            "choice":value,"confirmation_required":True}


def ask(request,provider=None,with_tests=True):
    card=question(request)
    result={"question":card}
    if provider:
        msg=prompt(card,with_tests)
        log={"prompt":digest(msg),"mode":"distinguish","examples":with_tests}
        try:
            text=provider(msg)
            need(isinstance(text,str) and 0<len(text)<=2048,"response_size")
            log["output"]=digest(text)
            result["advice"]=interpret(card,text)
        except Invalid as exc:
            result["advice"]={"status":"unknown","code":exc.code,"confirmation_required":True}
        result["event"]=log
    return result
