"""Data-only projection. No text, identifier, proof script or class name comes from an LLM."""
from .base import Unknown, digest, integer, need, sha
from .compiler import compile_input, ready_for_exploration
from .environment import build
from .harness import handoff
from .library import Library


def project(document,probe,lib=None):
    """Rematerialize the candidate. Include only the supported release sublanguage."""
    lib = lib or Library()
    mir = compile_input(document,lib)
    system = ready_for_exploration(mir,lib)
    env = build(system,probe,lib)
    tasks = system["tasks"]
    if not 1<=len(tasks)<=16 or not env.units:
        raise Unknown("rocq_projection_size")
    if system["assumptions"] or any(
            task["body"]!="body.job@1" or task["arrival"]!="arrive.sporadic@1"
            or task["S"]!=0 or task["lock"] is not None for task in tasks.values()):
        raise Unknown("rocq_projection_scope")
    if max(t[k] for t in tasks.values() for k in ("C","T","D"))>1024:
        raise Unknown("rocq_projection_literal")
    names = sorted(tasks)
    identifiers = [u.id for u in env.units]
    # The second table reads original probe rows, not the environment projection.
    original = {j["id"]:j for j in probe["jobs"]}
    rows = []
    for i,jid in enumerate(identifiers):
        j=original[jid]
        earlier=[identifiers.index(k["id"]) for k in sorted(
            probe["jobs"],key=lambda k:(k["at"],k["id"]))
            if k["task"]==j["task"] and k["at"]<j["at"]]
        rows.append({"job":i,"task":names.index(j["task"]),"arrival":j["at"],"cost":j["cost"],
                     "deadline":j["at"]+tasks[j["task"]]["D"],"earlier":earlier})
    data={"snapshot":mir["id"],"probe":digest(probe),"jobs":identifiers,"tasks":names,
          "job_map":[names.index(u.task) for u in env.units],
          "job_a":[u.at for u in env.units],"job_c":[u.cost for u in env.units],
          **{"task_"+k:[tasks[n][k] for n in names] for k in ("T","C","D")},
          "horizon":env.horizon,"expected":rows,
          "scope":"Observed jobs, zero-based ordinals, no new releases after the finite prefix.",
          "excludes":["scheduling","platform","readiness","priority","goal","source interpretation"],
          "status":"candidate_projection"}
    return {**data,"id":digest(data)}


def authorized(request,result,frozen,index,lib=None):
    """A separate export route for operator-authorized handoffs."""
    packet=handoff(frozen,request,result,"formal",lib)
    integer(index,"index",0,len(request["family"])-1)
    data=project(result["packet"]["proposal"]["document"],request["family"][index],lib)
    need(data["snapshot"]==frozen["snapshot"]["id"],"projection_drift")
    return {"data":data,"handoff":digest(packet),"frozen":packet["frozen"],
            "status":"operator_bound_data_only"}


def numeral(n):
    return str(integer(n,"literal",0,2048))


def seq(ns):
    return "[::"+";".join(numeral(n) for n in ns)+"]"


def header():
    return """Require Import prosa.model.task.arrival.sporadic.
Require Import prosa.model.task.arrivals.
Require Import prosa.model.task.absolute_deadline.
Require Import FiniteInput.
"""


def module(data,index=0):
    name="Input"+numeral(index)
    lines=["Module "+name+".",
           "Definition J : JobType := Equality.clone nat _.",
           "Definition T : TaskType := Equality.clone nat _.",
           "Definition js : seq J := "+seq(range(len(data["jobs"])))+"."]
    for ref,kind,projection in (
            ("job_map","JobTask J T","job_task"),("job_a","JobArrival J","job_arrival"),
            ("job_c","JobCost J","job_cost"),("task_C","TaskCost T","task_cost"),
            ("task_D","TaskDeadline T","task_deadline"),
            ("task_T","SporadicModel T","task_min_inter_arrival_time")):
        lines.append(f"#[local] Instance {ref} : {kind} := "
                     +"{|"+projection+" x := nth 0 "+seq(data[ref])+" x|}.")
    lines.extend(["Definition rel : arrival_sequence J := @report_arrivals J job_a js.",
       "Definition check_release : valid_arrival_sequence rel :=",
       "  @report_valid J job_a js (Corelib.Init.Logic.eq_refl true).",
       "Definition check_cost : arrivals_have_valid_job_costs rel :=",
       "  @report_cost J T job_map job_a job_c task_C js (Corelib.Init.Logic.eq_refl true).",
       "Definition check_gap : forall tsk : T, respects_sporadic_task_model rel tsk :=",
       "  @report_sporadic J T job_map job_a task_T js (Corelib.Init.Logic.eq_refl true)."])
    certified=["check_release","check_cost","check_gap"]
    for i in range(len(data["tasks"])):
        t=numeral(i)
        for field,key,projection in (("C","task_C","task_cost"),("D","task_D","task_deadline"),
                                     ("T","task_T","task_min_inter_arrival_time")):
            right=numeral(data[key][i])
            check=f"t{t}_{field}"
            certified.append(check)
            lines.append(f"Definition {check} : @{projection} T {key} {t} = {right} "
                         ":= Corelib.Init.Logic.eq_refl _.")
        certified.append(f"positive_{t}")
        lines.append(f"Definition positive_{t} : @valid_task_min_inter_arrival_time T task_T {t} "
                     ":= Corelib.Init.Logic.eq_refl true.")
    for row in data["expected"]:
        j,t,at = (numeral(row[k]) for k in ("job","task","arrival"))
        for prop,left,right in (("task","@job_task J T job_map "+j,t),
                                ("arrival","@job_arrival J job_a "+j,at),
                                ("cost","@job_cost J job_c "+j,numeral(row["cost"])),
                                ("deadline","@job_deadline J _ "+j,numeral(row["deadline"]))):
            check=f"j{j}_{prop}"
            certified.append(check)
            lines.append(f"Definition {check} : {left} = {right} := Corelib.Init.Logic.eq_refl _.")
        check=f"j{j}_prior"
        certified.append(check)
        lines.append(f"Lemma {check} : task_arrivals_before rel {t} {at} = "+seq(row["earlier"])+".")
        lines.append("Proof. by rewrite /task_arrivals_before /task_arrivals_between /arrivals_between; "
                     "rewrite unlock; vm_compute. Qed.")
    lines.extend("Print Assumptions "+x+"." for x in certified)
    lines.append("End "+name+".")
    return "\n".join(lines)+"\n"


def render(data):
    source=header()+module(data)
    return {"data":data,"source":source,"sha256":sha(source.encode("ascii")),
            "kernel_status":"not_checked_by_export"}
