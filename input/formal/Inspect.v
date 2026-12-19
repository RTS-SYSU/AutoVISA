Require prosa.analysis.definitions.readiness.
Require prosa.behavior.arrival_sequence.
Require prosa.behavior.ready.
Require prosa.behavior.service.
Require prosa.model.preemption.fully_preemptive.
Require prosa.model.priority.edf.
Require prosa.model.readiness.basic.
Require prosa.model.readiness.sequential.
Require prosa.model.readiness.suspension.
Require prosa.model.schedule.nonpreemptive.
Require prosa.model.schedule.priority_driven.
Require prosa.model.schedule.work_conserving.
Require prosa.model.task.absolute_deadline.
Require prosa.model.task.arrival.periodic.
Require prosa.model.task.arrival.sporadic.
Require prosa.model.task.arrivals.
Require prosa.model.task.concept.
Require prosa.model.task.sequentiality.
Require prosa.model.task.suspension.dynamic.
From Stdlib Require Import List.
From MetaRocq.Template Require Import All.
Import MonadNotation.
Open Scope bs_scope.
Local Infix "^" := String.append.

Definition show_body (b : constant_body) :=
  match b.(cst_body) with
  | Some t => string_of_term t
  | None => "OPAQUE"
  end.

Definition av_row (p : kername * global_decl) :=
  let k := string_of_kername (fst p) in
  match snd p with
  | ConstantDecl b => "AVCON|" ^ k ^ "|" ^ string_of_term b.(cst_type) ^ "|" ^ show_body b
  | InductiveDecl b => "AVIND|" ^ k ^ "|" ^
      String.concat ";;" (List.map (fun body => string_of_term body.(ind_type) ^ "::" ^
        String.concat ",," (List.map (fun c => string_of_term c.(cstr_type)) body.(ind_ctors)))
        b.(ind_bodies))
  end.

Fixpoint av_emit (ds : global_declarations) : TemplateMonad unit :=
  match ds with
  | nil => tmReturn tt
  | cons d rest =>
      tmMsg (av_row d) ;;
      av_emit rest
  end.

Definition av_inspect {A : Type} (x : A) : TemplateMonad unit :=
  p <- tmQuoteRecTransp x false ;;
  tmMsg ("AVROOT|" ^ string_of_term (snd p)) ;;
  av_emit (declarations (fst p)) ;;
  tmMsg "AVEND".

Check (@prosa.analysis.definitions.readiness.sequential_readiness).
MetaRocq Run (av_inspect (@prosa.analysis.definitions.readiness.sequential_readiness)).
Check (@prosa.behavior.arrival_sequence.arrivals_between).
MetaRocq Run (av_inspect (@prosa.behavior.arrival_sequence.arrivals_between)).
Check (@prosa.behavior.arrival_sequence.valid_arrival_sequence).
MetaRocq Run (av_inspect (@prosa.behavior.arrival_sequence.valid_arrival_sequence)).
Check (@prosa.behavior.ready.job_ready).
MetaRocq Run (av_inspect (@prosa.behavior.ready.job_ready)).
Check (@prosa.behavior.service.pending).
MetaRocq Run (av_inspect (@prosa.behavior.service.pending)).
Check (@prosa.model.preemption.fully_preemptive.fully_preemptive_job_model).
MetaRocq Run (av_inspect (@prosa.model.preemption.fully_preemptive.fully_preemptive_job_model)).
Check (@prosa.model.priority.edf.policy_is_EDF).
MetaRocq Run (av_inspect (@prosa.model.priority.edf.policy_is_EDF)).
Check (@prosa.model.readiness.basic.basic_readiness).
MetaRocq Run (av_inspect (@prosa.model.readiness.basic.basic_readiness)).
Check (@prosa.model.readiness.sequential.basic_sequential_readiness).
MetaRocq Run (av_inspect (@prosa.model.readiness.sequential.basic_sequential_readiness)).
Check (@prosa.model.readiness.suspension.JobSuspension).
MetaRocq Run (av_inspect (@prosa.model.readiness.suspension.JobSuspension)).
Check (@prosa.model.schedule.nonpreemptive.nonpreemptive_schedule).
MetaRocq Run (av_inspect (@prosa.model.schedule.nonpreemptive.nonpreemptive_schedule)).
Check (@prosa.model.schedule.priority_driven.respects_FP_policy).
MetaRocq Run (av_inspect (@prosa.model.schedule.priority_driven.respects_FP_policy)).
Check (@prosa.model.schedule.priority_driven.respects_JLDP_policy).
MetaRocq Run (av_inspect (@prosa.model.schedule.priority_driven.respects_JLDP_policy)).
Check (@prosa.model.schedule.work_conserving.work_conserving).
MetaRocq Run (av_inspect (@prosa.model.schedule.work_conserving.work_conserving)).
Check (@prosa.model.task.absolute_deadline.job_deadline_from_task_deadline).
MetaRocq Run (av_inspect (@prosa.model.task.absolute_deadline.job_deadline_from_task_deadline)).
Check (@prosa.model.task.arrival.periodic.respects_periodic_task_model).
MetaRocq Run (av_inspect (@prosa.model.task.arrival.periodic.respects_periodic_task_model)).
Check (@prosa.model.task.arrival.periodic.valid_period).
MetaRocq Run (av_inspect (@prosa.model.task.arrival.periodic.valid_period)).
Check (@prosa.model.task.arrival.sporadic.respects_sporadic_task_model).
MetaRocq Run (av_inspect (@prosa.model.task.arrival.sporadic.respects_sporadic_task_model)).
Check (@prosa.model.task.arrival.sporadic.valid_task_min_inter_arrival_time).
MetaRocq Run (av_inspect (@prosa.model.task.arrival.sporadic.valid_task_min_inter_arrival_time)).
Check (@prosa.model.task.arrivals.task_arrivals_before).
MetaRocq Run (av_inspect (@prosa.model.task.arrivals.task_arrivals_before)).
Check (@prosa.model.task.concept.valid_job_cost).
MetaRocq Run (av_inspect (@prosa.model.task.concept.valid_job_cost)).
Check (@prosa.model.task.sequentiality.prior_jobs_complete).
MetaRocq Run (av_inspect (@prosa.model.task.sequentiality.prior_jobs_complete)).
Check (@prosa.model.task.sequentiality.sequential_tasks).
MetaRocq Run (av_inspect (@prosa.model.task.sequentiality.sequential_tasks)).
Check (@prosa.model.task.suspension.dynamic.valid_dynamic_suspensions).
MetaRocq Run (av_inspect (@prosa.model.task.suspension.dynamic.valid_dynamic_suspensions)).
