(* AutoVISA Input.  A finite list of reported jobs, with an empty continuation.
   This file contains no schedulability theorem or scheduler construction. *)
Require Import prosa.model.task.arrival.sporadic.
Require Import prosa.model.task.arrivals.
Require Import prosa.model.task.absolute_deadline.

Section FiniteReport.
  Context {Job : JobType} {Task : TaskType}.
  Context {jt : JobTask Job Task} {ja : JobArrival Job} {jc : JobCost Job}.
  Context {tc : TaskCost Task} {sm : SporadicModel Task}.
  Variable jobs : seq Job.

  Definition report_arrivals : arrival_sequence Job :=
    fun t => [seq j <- jobs | job_arrival j == t].

  Lemma report_valid :
    uniq jobs -> valid_arrival_sequence report_arrivals.
  Proof.
    move=> unique; split.
    - by move=> j t; rewrite /arrives_at /report_arrivals mem_filter; move/andP=> [/eqP -> _].
    - by move=> t; exact: filter_uniq unique.
  Qed.

  Lemma reported j : arrives_in report_arrivals j -> j \in jobs.
  Proof. by move=> [t]; rewrite /report_arrivals mem_filter; move/andP=> [_ present]. Qed.

  Lemma report_cost :
    all valid_job_cost jobs -> arrivals_have_valid_job_costs report_arrivals.
  Proof. by move=> /allP h j /reported /h. Qed.

  Definition pair_spaced (j k : Job) :=
    [|| j == k, job_task j != job_task k, job_arrival k < job_arrival j
      | job_arrival j + task_min_inter_arrival_time (job_task j) <= job_arrival k].

  Lemma report_sporadic :
    all (fun j => all (pair_spaced j) jobs) jobs ->
    forall tsk, respects_sporadic_task_model report_arrivals tsk.
  Proof.
    move=> /allP h tsk j k neq /reported hj /reported hk jt' kt' le.
    have test := (allP (h j hj)) k hk.
    have dif : (j == k) = false by apply/eqP.
    by move: test; rewrite /pair_spaced dif jt' kt' eqxx ltnNge le.
  Qed.
End FiniteReport.

Print Assumptions report_valid.
Print Assumptions report_cost.
Print Assumptions report_sporadic.
