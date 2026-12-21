"""A small many-sorted trace logic. Only a closed, typed Boolean tree is a formula."""
from copy import deepcopy
from .base import digest, integer, need, shape, validate_json

SORTS = ["Task","Job","Processor","Instant","Duration","Speed","Work","Count","Bool"]
# Arguments followed by result. Instant and duration differ even on tick-based backends.
SIG = {
    "task":["Job","Task"], "release":["Job","Instant"], "deadline":["Job","Instant"],
    "cost":["Job","Work"], "C":["Task","Work"], "T":["Task","Duration"], "D":["Task","Duration"],
    "next":["Job","Job","Bool"], "speed":["Processor","Speed"],
    "rate":["Job","Processor","Instant","Speed"],
    "executesFor":["Job","Processor","Instant","Duration","Bool"],
    "service":["Job","Processor","Instant","Duration","Work"],
    "on":["Job","Processor","Instant","Bool"], "higher":["Job","Job","Instant","Bool"],
    "ready":["Job","Instant","Bool"], "active":["Job","Instant","Bool"],
    "pending":["Job","Instant","Bool"], "preemptible":["Job","Instant","Bool"],
    "resume":["Job","Instant","Bool"], "resumeCost":["Job","Instant","Duration"],
    "resumeCore":["Job","Processor","Bool"], "initialCore":["Job","Processor","Bool"],
    "waiting":["Job","Instant","Bool"],
    "redispatch":["Instant","Bool"], "tick":["Instant","Bool"],
    "mayRedispatch":["Instant","Bool"], "completion":["Instant","Bool"],
    "m":["Count"],"zeroDuration":["Duration"]
}
ORDERED = {"Count","Instant","Duration","Speed","Work"}
BINDERS = {"forall","exists","count"}
FIXED = {"not":["Bool","Bool"], "implies":["Bool","Bool","Bool"],"iff":["Bool","Bool","Bool"],
         "add":["Instant","Duration","Instant"],"mul":["Speed","Duration","Work"]}
INFIX = {"eq":"=","lt":"<","le":r"\le","ge":r"\ge","and":r"\land","or":r"\lor",
         "iff":r"\iff","implies":r"\Rightarrow","add":"+","mul":r"\cdot"}
LABELS = {"Job":"J","Task":r"\mathcal{T}","Instant":r"\mathbb{T}","Duration":r"\Delta",
          "Processor":"P","Work":r"\mathcal{W}","Speed":r"\mathcal{S}","Count":r"\mathbb{N}","Bool":r"\mathbb{B}"}
VARIABLES = {"i":"Task","j":"Job","k":"Job","p":"Processor","q":"Processor","t":"Instant","h":"Duration"}


def _infer(node, scope, annotate):
    need(isinstance(node,dict) and type(node.get("op")) is str,"invalid_term")
    op=node["op"]
    def fields(*keys):
        shape(node,["op",*keys],["type"] if annotate else [])
    # Check the supplied annotation independently when reading a serialized tree.
    stated=node.get("type")
    if not annotate:
        need(type(stated) is str,"missing_annotation")
        node={k:v for k,v in node.items() if k!="type"}
    if op=="var":
        fields("name")
        name=node["name"]
        need(type(name) is str and name in scope,"unbound_variable")
        result=scope[name]
    elif op=="nat":
        fields("value")
        integer(node["value"],"nat")
        result="Count"
    elif op in BINDERS:
        fields("bind","body")
        bind=node["bind"]
        need(type(bind) is list and 0<len(bind)<=12 and (op!="count" or len(bind)==1),"invalid_binder")
        env=dict(scope)
        for b in bind:
            shape(b,["name","type"])
            n=b["name"]
            need(type(n) is str and len(n)==1 and n.isascii() and n.isalpha()
                 and n not in env and b["type"] in SORTS,"binder_type_or_capture")
            env[n]=b["type"]
        need(_infer(node["body"],env,annotate)=="Bool","non_boolean_body")
        result="Count" if op=="count" else "Bool"
    else:
        fields(*(["fn","args"] if op=="call" else ["args"]))
        need(isinstance(node["args"],list),"invalid_arguments")
        args=[_infer(x,scope,annotate) for x in node["args"]]
        if op in ("eq","lt","le","ge"):
            need(len(args)==2 and args[0]==args[1] and (op=="eq" or args[0] in ORDERED),"comparison_type")
            result="Bool"
        elif op in ("and","or"):
            need(len(args)>=2 and set(args)=={"Bool"},"logical_type")
            result="Bool"
        else:
            if op=="call":
                need(type(node["fn"]) is str and node["fn"] in SIG,"unknown_symbol")
                signature=SIG[node["fn"]]
            else:
                need(op in FIXED,"unknown_operator")
                signature=FIXED[op]
            need(args==signature[:-1],"signature_mismatch")
            result=signature[-1]
    if annotate:
        node["type"]=result
    else:
        need(stated==result,"incorrect_annotation")
    return result


def check(tree):
    validate_json(tree)
    need(_infer(tree,{},False)=="Bool","expected_closed_predicate")
    return True


def node(op,*args):
    return {"op":op,"args":[{"op":"var","name":x} if isinstance(x,str) else x for x in args]}


def f(name,*args):
    return {**node("call",*args),"fn":name}


def bind(op,names,expr):
    return {"op":op,"bind":[{"name":n,"type":VARIABLES[n]} for n in names],"body":expr}


def latex(x):
    op=x["op"]
    if op=="var":return x["name"]
    if op=="nat":return str(x["value"])
    if op in BINDERS:
        vs=[]
        for b in x["bind"]:
            if vs and b["type"]==vs[-1][1]:
                vs[-1][0]+=","+b["name"]
            else:
                vs.append([b["name"],b["type"]])
        prefix=r",\;".join(n+r"\in "+LABELS[s] for n,s in vs)
        inner=latex(x["body"])
        if op=="count":return r"\left|\{"+prefix+r"\mid "+inner+r"\}\right|"
        quant=r"\forall " if op=="forall" else r"\exists "
        return quant+prefix+r"\;.\;"+inner
    args=[latex(a) for a in x["args"]]
    if op=="call":
        name=x["fn"]
        if name in ("speed","release","cost","deadline","C","T","D"):
            sym={"speed":"s","release":"r","cost":"c","deadline":"d"}.get(name,name)
            return sym+"_{"+args[0]+"}"
        if name=="higher":return args[0]+r"\succ_{"+args[2]+"}"+args[1]
        if name=="m":return "m"
        if name=="zeroDuration":return "0"
        sym={"task":r"\tau","service":"W","rate":"v"}.get(name,r"\operatorname{"+name+"}")
        return sym+"("+",".join(args)+")"
    if op=="not":return r"\neg\left("+args[0]+r"\right)"
    for i,a in enumerate(x["args"]):
        if a["op"] in {"implies","iff","or","exists","forall"} or (op=="mul" and a["op"]=="add"):
            args[i]=r"\left("+args[i]+r"\right)"
    return (" "+INFIX[op]+" ").join(args)


def running(j):
    return bind("exists","q",f("on",j,"q","t"))


def busy(p):
    return bind("exists","k",f("on","k",p,"t"))


def compile_tree(selection, evidence=None, fixed=None, pending=()):
    """Closed templates over validated selections; optional cited candidates never authorize facts."""
    v={**selection["values"],**(fixed or {})}
    refs=evidence or {}
    need(isinstance(refs,dict),"invalid_evidence")
    for indices in refs.values():
        need(isinstance(indices,list) and len(indices)<=128,"invalid_evidence")
        for loc in indices:
            need(isinstance(loc,list) and len(loc)==3,"invalid_evidence")
            for number in loc:integer(number,"source",minimum=1)
    formulas=[]
    mapped=set()
    def emit(key,axis,title,en,names,body,role="selected"):
        if role!="paper_candidate":
            mapped.add(axis)
        tree=deepcopy(bind("forall",names,body) if names else body)
        need(_infer(tree,{},True)=="Bool","expected_closed_predicate")
        check(tree)
        locations=refs.get(axis,[])
        if axis=="rate" and refs.get(key):
            locations=refs[key] if key=="platform.size" else locations+refs[key]
        sources=sorted(set(tuple(s) for s in locations))
        formulas.append({"id":key,"origin":axis,"role":role,"title":[title,en],
                         "sources":[list(s) for s in sources],"tree":tree,"latex":latex(tree)})
    def candidate(key,title,en,names,body):
        if refs.get(key):emit(key,key,title,en,names,body,"paper_candidate")
    def imp(a,b):return node("implies",a,b)
    def both(*xs):return node("and",*xs)
    def neg(x):return node("not",x)
    def on(j,p):return f("on",j,p,"t")
    def nat(n):return {"op":"nat","value":n}
    ti=f("task","j")
    if v.get("arrival") in ("arrive.sporadic@1","arrive.exact@1"):
        sporadic=v["arrival"]=="arrive.sporadic@1"
        relation=node("le" if sporadic else "eq",node("add",f("release","j"),f("T",ti)),f("release","k"))
        emit("arrival.gap","arrival","相邻释放间隔","Interarrival gap","jk",
             imp(f("next","j","k"),relation))
    if v.get("deadline") in ("constrained","implicit"):
        emit("task.deadline","deadline","相对截止期约束","Relative deadline","i",
             node("le" if v["deadline"]=="constrained" else "eq",f("D","i"),f("T","i")))
    candidate("job.cost","单次作业需求上界","Job demand bound","j",
              node("le",f("cost","j"),f("C",ti)))
    candidate("job.deadline","绝对截止时刻","Absolute deadline","j",
              node("eq",f("deadline","j"),node("add",f("release","j"),f("D",ti))))
    candidate("job.serial","单个作业不可并行","No intra-job parallelism","jpqt",
              imp(both(on("j","p"),on("j","q")),node("eq","p","q")))
    if "cores" in v:
        emit("platform.size","cores","处理器数量","Processor count","",node("eq",f("m"),nat(v["cores"])))
    if v.get("rate")=="uniform@1":
        if "cores" not in v:
            emit("platform.size","rate","处理器数量","Processor count","",node("ge",f("m"),nat(1)))
        emit("platform.rate","rate","每核速率固定，与作业无关","Fixed per-core speed","jpt",
             node("eq",f("rate","j","p","t"),f("speed","p")))
        emit("platform.service","rate","连续执行区间内的服务量","Service during uninterrupted execution","jpth",
             imp(f("executesFor","j","p","t","h"),
                 node("eq",f("service","j","p","t","h"),node("mul",f("speed","p"),"h"))))
    if v.get("policy")=="policy.edf@1":
        emit("priority.edf","policy","较早的绝对截止期优先","Earlier deadlines first","jkt",
             imp(node("lt",f("deadline","j"),f("deadline","k")),f("higher","j","k","t")))
    if v.get("preemption")=="preempt.full@1":
        emit("execution.preempt","preemption","运行中的作业允许抢占","Fully preemptive","jpt",
             imp(on("j","p"),f("preemptible","j","t")))
    candidate("execution.initial","初次执行不限制核位置","Any initial core","jp",f("initialCore","j","p"))
    candidate("execution.resume","抢占后允许换核","Any resume core after preemption","jp",f("resumeCore","j","p"))
    candidate("execution.free","恢复代价为零","No resumption cost","jt",
              imp(f("resume","j","t"),node("eq",f("resumeCost","j","t"),f("zeroDuration"))))
    if v.get("readiness")=="ready.pending@1":
        emit("job.ready","readiness","就绪与待完成等价","Ready iff pending","jt",
             node("iff",f("ready","j","t"),f("pending","j","t")))
    if v.get("activeSet") in ("activeReady@1","activePending@1"):
        pred="ready" if v["activeSet"]=="activeReady@1" else "pending"
        emit("job.active","activeSet","活跃作业范围","Active jobs","jt",
             node("iff",f("active","j","t"),f(pred,"j","t")))
    if v.get("policy")=="policy.edf@1" and v.get("preemption")=="preempt.full@1":
        candidate("priority.dispatch","执行者不低于等待者的优先级","No waiting job outranks the running job","jkpt",
                  imp(both(on("j","p"),f("waiting","k","t")),neg(f("higher","k","j","t"))))
    if v.get("work")=="work.busy@1":
        emit("work.ready","work","库中工作守恒的就绪条件","Library non-idling condition","jpt",
             imp(both(f("ready","j","t"),neg(running("j"))),busy("p")),
             "conditional" if refs.get("work.active") and v.get("activeSet")!="activeReady@1" else "selected")
    candidate("work.active","原文按活跃作业判断等待","Non-idling for active jobs","jpt",
              imp(both(f("active","j","t"),neg(running("j"))),busy("p")))
    def faster():return node("ge",f("speed","p"),f("speed","q"))
    if v.get("coreUse")=="fastest@1":
        under=node("lt",bind("count","j",f("active","j","t")),f("m"))
        emit("placement.cores","coreUse","负载不足时优先使用最快的核","Use fastest available cores","pqt",
             imp(both(under,busy("p"),neg(busy("q"))),faster()))
    if v.get("pairing")=="faster@1":
        emit("placement.pair","pairing","高优先级作业使用更快的核","Faster cores for higher priority","jkpqt",
             imp(both(on("j","p"),on("k","q"),f("higher","j","k","t")),faster()))
    if v.get("boundary")=="onTick@1":
        emit("execution.tick","boundary","仅在时隙边界改派","Dispatch at tick boundaries","t",
             imp(f("redispatch","t"),f("tick","t")))
    if v.get("boundary")=="immediate@1":
        emit("execution.immediate","boundary","允许完成时立即改派","Dispatch allowed at completion","t",
             imp(both(f("completion","t"),neg(f("tick","t"))),f("mayRedispatch","t")))
    free=sorted(k for k in ("coreUse","pairing") if v.get(k) in ("anyCore@1","anyPair@1"))
    if any(x["id"]=="priority.dispatch" for x in formulas):
        pending=[*pending,"waiting_scope"]
    data={"format":"av.typed-mir/1","authority":"candidate_only","scope":selection["scope"],
          "selection":deepcopy(selection),"sorts":list(SORTS),"signatures":deepcopy(SIG),
          "semantics":{"trace":"one arbitrary schedule","m":"cardinality of Processor",
                       "next":"consecutive releases of the same task, in sequence order",
                       "count":"finite cardinality of the satisfying domain at the observation",
                       "executesFor":"continuous execution throughout [t,t+h) on p",
                       "higher":"strict priority, equal deadlines alone do not order jobs",
                       "waiting":"paper-defined jobs awaiting execution, scope requires review",
                       "initialCore":"permitted initial location, does not imply dispatch",
                       "resumeCore":"permitted location after preemption, does not require migration",
                       "sources":"[review document, claim, page], all one-based"},
          "formulas":formulas,"unrestricted":free,
          "untranslated":sorted(set(v)-mapped-set(free)),
          "open":sorted(set(pending)),"timeDomain":"unspecified" if not v.get("unit") else v["unit"],
          "execution":"not_compiled","proof":"not_checked"}
    return {**data,"id":digest(data)}


def verify(packet):
    """Check structural integrity, declared types, closure and reproducible display."""
    validate_json(packet)
    need(isinstance(packet,dict) and packet.get("format")=="av.typed-mir/1" and
         packet.get("authority")=="candidate_only" and packet.get("signatures")==SIG
         and packet.get("sorts")==SORTS,"invalid_typed_ir")
    need(packet.get("id")==digest({k:v for k,v in packet.items() if k!="id"}),"typed_ir_drift")
    need(isinstance(packet.get("formulas"),list),"invalid_formulas")
    for item in packet["formulas"]:
        need(isinstance(item,dict),"invalid_formula")
        check(item.get("tree"))
        need(latex(item["tree"])==item.get("latex"),"display_drift")
    return True
