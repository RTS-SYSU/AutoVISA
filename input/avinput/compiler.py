"""Closed Input schema → immutable-by-content Initial MIR candidate."""
from __future__ import annotations

import re
from fractions import Fraction
from copy import deepcopy

from .base import (Invalid, Unknown, digest, ident, integer, need, shape, validate_json)
from .library import Library, SLOTS, verify_receipt
from .applicability import simple
from .service_profile import inspect_domain
from .domains import domains, blocking

UNIT = {"us":1, "ms":1000, "s":1000000}
VERSION = "av.input/1"


def duration(value, tick, at, minimum=0, symbols=None):
    if isinstance(value, str) and value.startswith("$"):
        name = ident(value[1:], at)
        need(symbols and name in symbols, "unbound_parameter", at)
        need(symbols[name]["min"] >= minimum, "weak_parameter_bound", at)
        return {"param":name}
    if isinstance(value, str):
        m = re.fullmatch(r"([0-9]{1,18}(?:\.[0-9]{1,12})?)(us|ms|s)", value)
        need(m, "duration_literal", at)
        x = Fraction(m[1]) * UNIT[m[2]] / integer(tick, "/tick_us", 1)
        need(x.denominator == 1, "off_grid", at)
        value = int(x)
    return integer(value, at, minimum)


def _names(names, at):
    need(isinstance(names, list), "expected_list", at)
    for n in names:
        ident(n, at)
    need(len(names) == len(set(names)), "duplicate_name", at)
    return sorted(names)


def graph(raw, resources, tick, at):
    need(isinstance(raw, dict) and 0 < len(raw) <= 256, "vertices", at)
    nodes = {}
    for i, v in sorted(raw.items()):
        path = at+"/"+ident(i, at)
        shape(v, ["cost","after","lock"], at=path)
        preds = _names(v["after"],path+"/after")
        need(set(preds) <= raw.keys(), "unknown_predecessor", path)
        need(v["lock"] is None or v["lock"] in resources, "unknown_lock", path)
        nodes[i] = {"after":preds, "cost":duration(v["cost"],tick,path+"/cost",1),
                    "lock":v["lock"]}
    done = set()
    while len(done) < len(nodes):
        layer = {u for u in nodes if set(nodes[u]["after"]) <= done} - done
        need(layer, "dag_cycle", at)
        done |= layer
    return nodes


def compile_input(doc, library=None):
    """Pure operation, with no review authority and no implicit model-method coupling."""
    lib = library or Library()
    validate_json(doc)
    shape(doc, ["schema"], ["tick_us","cores","resources","parameters","tasks","model",
                            "goal","assumptions","system_id"])
    need(doc["schema"] == VERSION, "unsupported_schema")
    issues, constraints, used = [], [], set()

    def issue(code, path, detail=""):
        issues.append({"code":code, "path":path, "detail":detail})

    def get(obj, k, at=""):
        if obj.get(k) is None or obj.get(k) == "unknown":
            issue("missing", at+"/"+k)
            return None
        return obj[k]

    def add(op, scope, args, *sources, component=None):
        if component:
            used.add(component)
        constraints.append({"op":op, "scope":scope, "args":args, "source":sorted(sources),
                            "component":component})

    system_id = ident(doc["system_id"], "/system_id") if "system_id" in doc else None
    tick = get(doc, "tick_us")
    if tick is not None:
        integer(tick, "/tick_us", 1)
    params = doc.get("parameters", {})
    need(isinstance(params, dict), "parameters")
    symbols = {}
    for name, val in sorted(params.items()):
        path = "/parameters/"+ident(name)
        shape(val, ["sort","min"], ["max"], path)
        need(val["sort"] in ("ticks","count"), "parameter_sort", path)
        integer(val["min"], path+"/min")
        if "max" in val:
            integer(val["max"], path+"/max", val["min"])
        symbols[name] = deepcopy(val)

    def time(val, path, lo=0):
        if tick is None and isinstance(val,str) and not val.startswith("$"):
            need(re.fullmatch(r"[0-9]{1,18}(?:\.[0-9]{1,12})?(?:us|ms|s)",val),
                 "duration_literal",path)
            return None
        if isinstance(val, str) and val.startswith("$"):
            need(symbols.get(val[1:],{}).get("sort") == "ticks","time_parameter",path)
        return duration(val, tick, path, lo, symbols)

    m = get(doc, "cores")
    if isinstance(m, str) and m.startswith("$"):
        need(symbols.get(m[1:],{}).get("sort") == "count", "core_parameter")
        m = duration(m,tick,"/cores",1,symbols)
    elif m is not None:
        integer(m, "/cores", 1)
    resources = get(doc, "resources")
    if resources is not None:
        resources = _names(resources,"/resources")
    model = get(doc, "model")
    if model is None:
        model = {"components":[]}
    bindings = lib.select(model)
    for slot in sorted(SLOTS - bindings.keys()):
        issue("unbound_slot", "/model/"+slot)
    raw_tasks = get(doc, "tasks")
    if raw_tasks is None:
        raw_tasks = {}
    need(isinstance(raw_tasks, dict) and len(raw_tasks) <= 256, "task_map","/tasks")
    if not raw_tasks:
        issue("empty_task_set", "/tasks")
    need(not set(symbols).intersection(raw_tasks), "shadowing")
    tasks = {}
    for name, src in sorted(raw_tasks.items()):
        path = "/tasks/"+ident(name, "/tasks")
        shape(src, [], ["arrival","body","T","C","D","S","phase","lock","vertices"], path)
        task = {}
        for key, slot in (("arrival","arrival"),("body","body")):
            k = get(src,key,path)
            if k is not None:
                lib.get(k,slot)
                used.add(k)
                task[key] = k
        for key in ("T","C","D","S"):
            v = get(src,key,path)
            if v is not None:
                val = time(v,path+"/"+key,0 if key=="S" else 1)
                if val is not None:
                    task[key] = val
        if task.get("arrival") == "arrive.periodic@1":
            v = get(src, "phase", path)
            if v is not None:
                phase = time(v,path+"/phase")
                if phase is not None:
                    task["phase"] = phase
        else:
            need("phase" not in src, "phase_not_applicable", path)
        if task.get("body") == "body.dag@1":
            need("lock" not in src, "lock_is_vertex_scoped",path)
            raw = get(src,"vertices",path)
            if raw is not None and resources is not None and tick is not None:
                nodes = graph(raw, resources, tick, path+"/vertices")
                task["vertices"] = nodes
                if "C" in task:
                    if type(task["C"]) is int:
                        need(sum(v["cost"] for v in nodes.values()) == task["C"],
                             "graph_demand",path)
                    else:
                        issue("unknown_graph_sum",path+"/C")
            if task.get("S",0) != 0:
                issue("unsupported_graph_suspension",path+"/S")
        elif task.get("body") == "body.job@1":
            need("vertices" not in src, "vertices_not_applicable", path)
            if "lock" not in src or src["lock"]=="unknown":
                issue("missing", path+"/lock")
            else:
                lock = src["lock"]
                if lock is not None:
                    ident(lock, path+"/lock")
                    if resources is not None:
                        need(lock in resources, "unknown_lock",path)
                task["lock"] = lock
        tasks[name] = task
        if "arrival" in task and "T" in task and (
                task["arrival"] != "arrive.periodic@1" or "phase" in task):
            fields = ["T"] + (["phase"] if "phase" in task else [])
            add("Arrival", name, [task[x] for x in fields], path+"/arrival",
                *(path+"/"+x for x in fields), component=task["arrival"])
        for key, op in (("C","CostAtMost"),("D","RelativeDeadline"),("S","SuspensionAtMost")):
            if key in task:
                add(op,name,[task[key]],path+"/"+key)
        if "body" in task and ("lock" in task or "vertices" in task):
            attr = "lock" if "lock" in task else "vertices"
            add("Body",name,[task[attr]],path+"/body",path+"/"+attr,component=task["body"])

    priority = None
    if bindings.get("policy") == "policy.fp@1":
        priority = get(model,"priority","/model")
        if priority is not None:
            need(_names(priority, "/model/priority")==sorted(tasks), "priority_permutation")
            priority = list(priority)
    else:
        need("priority" not in model, "unused_priority", "/model/priority")
    for slot,key in bindings.items():
        item = lib.get(key)
        if "simple_unblocked" in item["requires"]:
            for name,t in tasks.items():
                checks={status for _,_,status in simple(t,symbols)}
                if checks & {"not_guaranteed","different_model"}:
                    issue("incompatible_readiness", "/tasks/"+name, key)
                elif "depends_on_parameter" in checks:
                    issue("symbolic_readiness", "/tasks/"+name, key)
        src = ("/model/replace/"+slot if slot in model.get("replace",{}) else
               "/model/template" if "template" in model else
               "/model/components/"+str(model["components"].index(key)))
        add("Component","*",[slot],src,component=key)
    if priority is not None:
        add("StrictTaskOrder","*",priority,"/model/priority")
    if m is not None:
        add("CoreCount","*",[m],"/cores")
    if resources is not None:
        add("Resources","*",resources,"/resources")

    assumptions = doc.get("assumptions", [])
    need(isinstance(assumptions,list), "assumptions")
    active = set()
    profiles = {}
    for i, a in enumerate(assumptions):
        path = f"/assumptions/{i}"
        shape(a, ["ref","tasks"], at=path)
        condition=lib.get(a["ref"], "assumption")
        targets = _names(a["tasks"],path)
        need(targets and set(targets) <= tasks.keys(), "assumption_scope", path)
        for name in targets:
            if "profile" in condition:
                task=tasks[name]
                if "body" in task:
                    need(task["body"]=="body.job@1","profile_requires_job",path)
                profiles.setdefault(name,[]).append(a["ref"])
            pair = (a["ref"], name)
            need(pair not in active,"repeated_assumption",path)
            active.add(pair)
            add("Assume",name,[],path,component=a["ref"])
    for name,keys in sorted(profiles.items()):
        check=inspect_domain(tasks[name],[lib.get(k)["expr"] for k in sorted(keys)],symbols)
        code={"empty":"empty_profile_domain","unknown":"unresolved_profile_domain",
              "depends_on_parameter":"symbolic_profile_domain"}.get(check["state"])
        if code and check.get("reason")!="missing_budget":
            issue(code,"/tasks/"+name,check.get("reason",",".join(sorted(keys))))
    for row in domains(tasks,active,lib):
        code=blocking(row)
        if code and row.get("reason") not in ("domain_missing_model","domain_needs_concrete_fields"):
            issue(code,"/tasks/"+row["task"],row.get("reason") or
                  (str(row["first_excluded"]["release"]) if row["state"]=="forced_hole"
                   else ",".join(row["predicates"])))
    goal, query = get(doc,"goal"), None
    if goal is not None:
        shape(goal, [], ["kind","task","bound"], "/goal")
        kind, target = get(goal,"kind","/goal"), get(goal,"task","/goal")
        if kind is not None:
            need(kind in ("meet_deadline","find_bound","check_bound"),"unsupported_goal")
        if target is not None:
            need(ident(target) in tasks or not tasks, "unknown_target")
        bound = None
        if kind == "check_bound":
            v = get(goal,"bound","/goal")
            if v is not None:
                bound = time(v, "/goal/bound")
        else:
            need("bound" not in goal,"unused_bound")
        if kind and target and target in tasks and (kind!="check_bound" or bound is not None):
            query = {"kind":kind, "target":target,
                     "binders":(["exists B:ticks"] if kind=="find_bound" else [])
                                + ["forall trace:legal", "forall job:released("+target+")"],
                     "op":"CompletedByReleasePlus",
                     "within":({"var":"B"} if kind=="find_bound" else
                               {"deadline":target} if kind=="meet_deadline" else bound),
                     "source":"/goal"}
    lock = lib.lock(used, model.get("template"))
    system = {"tick_us":tick, "cores":m, "parameters":symbols, "tasks":tasks,
              "resources":resources, "bindings":bindings,"priority":priority,
              "assumptions":[list(p) for p in sorted(active)]}
    # Evidence order and equivalent unit spellings do not change the denotation.
    semantics = {"system":system, "query":query, "rules":lock["semantics"],
                 "components":lock["components"], "prosa":lock["prosa"]}
    issues.sort(key=lambda x:(x["path"], x["code"], x["detail"]))
    result = {"format":"av.initial/1", "system_id":system_id, "source_digest":digest(doc),
              "system":system, "query":query, "lock":lock, "constraints":constraints,
              "issues":issues, "semantic_digest":digest(semantics),
              "stage":"incomplete" if issues else "candidate"}
    return {**result, "id":digest(result)}


def verify(mir, library=None, source=None):
    need(isinstance(mir,dict) and mir.get("format")=="av.initial/1" and
         mir.get("id")==digest({k:v for k,v in mir.items() if k!="id"}), "snapshot_drift")
    lib = library or Library()
    lib.check(mir["lock"])
    if source is not None:
        need(digest(compile_input(source, lib))==digest(mir),"replay_mismatch")
    return True


def instantiate(doc, values, library=None):
    """Ground all formal parameters before finite exploration, retaining original source."""
    compile_input(doc,library)  # Do not substitute away a sort error or an illegal occurrence.
    params = doc.get("parameters",{})
    shape(values, params)
    for k,v in params.items():
        integer(values[k], k, v["min"], v.get("max",2**53-1))

    def ground(v):
        if isinstance(v,dict):
            return {k:ground(x) for k,x in v.items()}
        if isinstance(v,list):
            return [ground(x) for x in v]
        return values[v[1:]] if isinstance(v,str) and v.startswith("$") and v[1:] in values else v
    grounded = ground({k:v for k,v in doc.items() if k!="parameters"})
    compile_input(grounded,library)
    return grounded


def ready_for_exploration(mir, lib):
    verify(mir,lib)
    if mir["issues"]:
        raise Unknown("incomplete_input")
    if mir["system"]["parameters"]:
        raise Unknown("symbolic_input")
    return mir["system"]
