"""Translate a component's prerequisites into scoped questions. Never infer a field."""
from collections import defaultdict
from .base import digest, need
from .service_profile import inspect_domain
from .domains import domains

TEXT={
    "body":"任务的一个作业是单执行单元，还是有内部依赖的作业图？",
    "S":"每个作业允许的自挂起总时长上界是多少？若尚不清楚，保留未决。",
    "lock":"执行单元是否使用互斥资源？请提供锁名，或明确无锁。",
    "priority":"按优先级从高到低列出全部任务，是否有未给出的平局规则？",
    "C":"普通作业的执行量上界或图总需求是多少？",
    "D":"该任务的相对截止期是多少？",
    "T":"相邻释放的最小或精确间隔是多少？",
    "arrival":"应使用最小间隔、仅相邻等距，还是带相位的每周期必到达？",
    "phase":"观察起点以后，首次必到达的时刻是多少？",
    "tasks":"需要建模的任务有哪些？",
    "resources":"系统声明哪些共享资源？无资源时请明确给出空集合。",
    "tick_us":"一个时隙等于多少微秒？时间如何落在该网格上？",
    "cores":"可交换的单位速度处理器有多少颗？",
    "goal":"希望针对哪个任务表达哪种时间性质？",
    "model":"要使用哪些带版本号的行为定义或模板？",
    "vertices":"每个顶点的需求、前驱集合和锁是什么？"
}


def simple(task,symbols):
    out=[]
    for k,v in (("body","body.job@1"),("S",0),("lock",None)):
        actual=task.get(k)
        if k=="lock" and task.get("body")=="body.dag@1":
            state="vertex_scoped"
        elif k not in task:
            state="unknown"
        elif k=="S" and isinstance(actual,dict):
            bounds=symbols[actual["param"]]
            state=("entailed" if bounds.get("max")==0 else
                   "not_guaranteed" if bounds["min"]>0 else "depends_on_parameter")
        elif actual==v:
            state="entailed"
        else:
            state="not_guaranteed" if k=="S" else "different_model"
        out.append((k,v,state))
    return out


def requirements(mir,paths,lib):
    """Only explicit declarations can discharge these checks in the supported language."""
    sys=mir["system"]
    obligations=[]
    def add(key,rule,path,test,state):
        r={"component":key,"predicate":rule,"path":path,"required":test,"state":state,
           "component_digest":mir["lock"]["components"][key],
           "claims":paths.get(path,[]),"role":"component_prerequisite"}
        obligations.append({**r,"id":digest([mir["id"],r])})
    for key in sorted(sys["bindings"].values()):
        for rule in lib.get(key)["requires"]:
            if rule=="simple_unblocked":
                if not sys["tasks"]:
                    add(key,rule,"/tasks","declared_universe","unknown")
                for name,t in sorted(sys["tasks"].items()):
                    for field,value,state in simple(t,sys["parameters"]):
                        add(key,rule,f"/tasks/{name}/{field}",{"equals":value},state)
            elif rule=="priority_permutation":
                state="entailed" if sys["tasks"] and sys["priority"] is not None else "unknown"
                add(key,rule,"/model/priority",{"permutation_of":sorted(sys["tasks"])},state)
            else:
                add(key,rule,"/model",rule,"uninterpreted")
    grouped=defaultdict(list)
    for key,name in sys["assumptions"]:
        if "profile" not in lib.get(key):
            continue
        grouped[name].append(key)
        task=sys["tasks"][name]
        add(key,"segmented_job","/tasks/"+name+"/body",{"equals":"body.job@1"},
            "entailed" if task.get("body")=="body.job@1" else "unknown")
    for name,keys in sorted(grouped.items()):
        check=inspect_domain(sys["tasks"][name],[lib.get(k)["expr"] for k in keys],sys["parameters"])
        for key in keys:
            add(key,"common_service_plan","/tasks/"+name,
                {"profiles":keys,"under":["C","S"],"check":check,
                 "scope":"Existence for one job, ignoring other predicates. Does not justify segmentation."},
                check["state"])
    return obligations


def agenda(mir,paths,lib):
    """Deduplicate questions about the same field. Do not choose an answer or a replacement."""
    obs=requirements(mir,paths,lib)
    checks=domains(mir["system"]["tasks"],mir["system"]["assumptions"],lib)
    prompts=defaultdict(list)
    grouped=set()
    for o in obs:
        if o["state"] not in ("entailed","vertex_scoped","nonempty"):
            prompts[o["path"]].append(o["id"])
            grouped.add(o["path"].rsplit("/",1)[0])
    for issue in mir["issues"]:
        if issue["code"] in ("incompatible_readiness","symbolic_readiness") and issue["path"] in grouped:
            continue
        prompts[issue["path"]].append(issue["code"])
    queries=[]
    for path,causes in sorted(prompts.items()):
        k=path.split("/")[-1]
        message=TEXT.get(k,"请核实这个字段或组件的准确含义与版本。")
        if any(a["path"]==path and a["predicate"]=="common_service_plan" for a in obs):
            message="请核对任务的执行分段、段间挂起及总预算是否允许同一个作业计划。仅有总上界不能推出分段位置。"
        if "impossible_required_release" in causes:
            message="存在周期任务必须释放却没有合法作业计划的时刻。请核对相位、周期与额外假设。"
        elif "no_admissible_job" in causes or "no_positive_job" in causes:
            message="找不到具有正执行需求的合法作业。请核对额外约束是否排除了整个任务。"
        if any(a["path"]==path and a["state"] in ("not_guaranteed","different_model") for a in obs):
            message+=" 当前声明不足以支持所选组件。可重新选择组件，保留原系统描述。"
        fields={"path":path,"trigger":sorted(set(causes)),"question":message}
        queries.append({**fields,"id":digest([mir["id"],fields])})
    return {"model":mir["id"],"obligations":obs,"field_questions":queries,
            **({"domains":checks} if checks else {}),
            "scope":"Declared fields and registered prerequisites. No inferred system facts.",
            "permission":"advisory_only"}
