Require Import prosa.model.readiness.basic.
Require Import prosa.model.readiness.sequential.
Require Import prosa.analysis.definitions.readiness.

Section AV.
Context {Job : JobType} {Task : TaskType} {jt : JobTask Job Task}.
Context {ja : JobArrival Job} {jc : JobCost Job}.
Context {PState : ProcessorState Job} {RM : JobReady Job PState}.
Variable arr_seq : arrival_sequence Job.
Definition av_basic :
  @basic_readiness Job PState ja jc RM =
  (forall sched j t, job_ready sched j t = pending sched j t) := Corelib.Init.Logic.eq_refl _.
Definition av_head :
  @basic_sequential_readiness Job Task jt ja jc PState RM arr_seq =
  (forall sched j t, job_ready sched j t = andb (pending sched j t) (prior_jobs_complete arr_seq sched j t)) := Corelib.Init.Logic.eq_refl _.
Definition av_one_way :
  @sequential_readiness Job jc ja PState RM Task jt arr_seq =
  (forall sched j t, job_ready sched j t -> prior_jobs_complete arr_seq sched j t) := Corelib.Init.Logic.eq_refl _.
Definition av_prior (sched : schedule PState) (j : Job) (t : instant) :
  prior_jobs_complete arr_seq sched j t =
    all (fun k => completed_by sched k t)
        (task_arrivals_before arr_seq (job_task j) (job_arrival j)) :=
  Corelib.Init.Logic.eq_refl _.
Definition av_before (tsk : Task) (t : instant) :
  task_arrivals_before arr_seq tsk t = task_arrivals_between arr_seq tsk 0 t :=
  Corelib.Init.Logic.eq_refl _.
Definition av_same (tsk : Task) (a b : instant) :
  task_arrivals_between arr_seq tsk a b =
    [seq k <- arrivals_between arr_seq a b | job_of_task tsk k] :=
  Corelib.Init.Logic.eq_refl _.
Definition av_interval (a b : instant) :
  arrivals_between arr_seq a b = \cat_(a <= t < b) arr_seq t :=
  Corelib.Init.Logic.eq_refl _.
Lemma av_ready_pending : forall sched j t, job_ready sched j t -> pending sched j t.
Proof. by case: RM => r h. Qed.
End AV.
Print Assumptions av_prior.
Print Assumptions av_before.
Print Assumptions av_same.
Print Assumptions av_interval.
Print Assumptions av_ready_pending.
Print Assumptions av_basic.
Print Assumptions av_head.
Print Assumptions av_one_way.
