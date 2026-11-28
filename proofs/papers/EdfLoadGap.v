(* EDF load audit. Baruah & Goossens, RTSS 2008, pp. 368 and 371.
   Standalone check of the load step, scoped to finite constrained tasks. *)
From Stdlib Require Import Reals Lra List.
Import ListNotations.
Open Scope R_scope.

Record task := Task {
  cost     : R;
  deadline : R;
  period   : R
}.

Definition valid (a : task) : Prop :=
  0 <= cost a /\ 0 < deadline a /\ deadline a <= period a.

(* up x is floor(x) + 1. Before the first deadline demand is zero. *)
Definition dbf (a : task) (t : R) : R :=
  if Rlt_dec t (deadline a) then 0
  else cost a * IZR (up ((t - deadline a) / period a)).

Fixpoint total (tasks : list task) (t : R) : R :=
  match tasks with
  | []        => 0
  | a :: rest => dbf a t + total rest t
  end.

(* A loose finite bound suffices to construct a least upper bound. *)
Fixpoint cap (tasks : list task) : R :=
  match tasks with
  | []        => 0
  | a :: rest => cost a * (/ period a + / deadline a) + cap rest
  end.

Lemma dbf_bound (a : task) (t : R) :
  valid a -> 0 < t ->
  dbf a t <= cost a * (/ period a + / deadline a) * t.
Proof.
  intros [Hc [Hd Hdt]] Ht.
  assert (Htinv : 0 < / period a) by (apply Rinv_0_lt_compat; lra).
  assert (Hdinv : 0 < / deadline a) by (apply Rinv_0_lt_compat; lra).
  unfold dbf.
  destruct (Rlt_dec t (deadline a)) as [Hearly | Hlate].
  - apply Rmult_le_pos; [apply Rmult_le_pos | ]; lra.
  - replace (cost a * (/ period a + / deadline a) * t)
      with (cost a * ((/ period a + / deadline a) * t)) by ring.
    apply Rmult_le_compat_l; [exact Hc | ].
    pose proof (proj2 (archimed ((t - deadline a) / period a))) as Hfloor.
    assert (Hone : deadline a * / deadline a = 1) by (field; lra).
    unfold Rdiv in Hfloor.
    nra.
Qed.

Lemma total_bound (tasks : list task) (t : R) :
  Forall valid tasks -> 0 < t -> total tasks t <= cap tasks * t.
Proof.
  intros Hall Ht.
  induction Hall as [| a rest Ha Hrest IH]; simpl.
  - lra.
  - pose proof (dbf_bound a t Ha Ht).
    nra.
Qed.

Definition ratios (tasks : list task) (x : R) : Prop :=
  exists t : R, 0 < t /\ x = total tasks t / t.

(* Result A: even with real periods there is a least upper bound. *)
Theorem load_sup_exists (tasks : list task) :
  Forall valid tasks -> exists L : R, is_lub (ratios tasks) L.
Proof.
  intro Hall.
  assert (Hbounded : bound (ratios tasks)).
  { exists (cap tasks).
    intros x [t [Ht ->]].
    apply (Rmult_le_reg_r t); [exact Ht | ].
    replace (total tasks t / t * t) with (total tasks t) by (field; lra).
    apply total_bound; assumption. }
  assert (Hnonempty : exists x, ratios tasks x).
  { exists (total tasks 1 / 1), 1. split; [lra | reflexivity]. }
  destruct (completeness _ Hbounded Hnonempty) as [L HL].
  now exists L.
Qed.

Definition load_max (tasks : list task) (L : R) : Prop :=
  ratios tasks L /\ is_upper_bound (ratios tasks) L.

(* Result B: whenever the paper's max exists, it equals the supremum. *)
Theorem max_equals_sup (tasks : list task) (M L : R) :
  load_max tasks M -> is_lub (ratios tasks) L -> M = L.
Proof.
  intros [Hattained Hmax] [Hupper Hleast].
  apply Rle_antisym.
  - exact (Hupper M Hattained).
  - exact (Hleast M Hmax).
Qed.

(* Result C: Theorem 1, p. 371, non-carry-in part before inequality (12).
   The scheduling-to-DBF premise is explicit in the statement. *)
Theorem non_carry_bound
    (tasks : list task) (L delta work : R)
    (Hload   : is_upper_bound (ratios tasks) L)
    (Hdelta  : 0 < delta)
    (Hdemand : work <= total tasks delta) :
  work <= delta * L.
Proof.
  assert (Hratio : total tasks delta / delta <= L).
  { apply Hload. exists delta. split; [exact Hdelta | reflexivity]. }
  apply (Rmult_le_compat_r delta) in Hratio; [| lra].
  replace (total tasks delta / delta * delta)
    with (total tasks delta) in Hratio by (field; lra).
  lra.
Qed.

Print Assumptions load_sup_exists.
Print Assumptions max_equals_sup.
Print Assumptions non_carry_bound.

(* Stress-test the literal maximum on an admissible subfamily:
   two unit-cost tasks with implicit deadlines and no common positive tick. *)
Definition unit_task (p : R) := Task 1 p p.

Lemma implicit_count (p t : R) :
  0 < p -> 0 < t ->
  exists k : Z,
    dbf (unit_task p) t = IZR k /\ t / p - 1 < IZR k <= t / p.
Proof.
  intros Hp Ht.
  unfold dbf, unit_task; simpl.
  destruct (Rlt_dec t p) as [Hearly | Hlate].
  - exists 0%Z. split; [reflexivity | ].
    assert (Hi : 0 < / p) by (apply Rinv_0_lt_compat; lra).
    assert (Hone : p * / p = 1) by (field; lra).
    unfold Rdiv. simpl. nra.
  - exists (up ((t - p) / p)). split; [ring | ].
    pose proof (archimed ((t - p) / p)) as [Hlo Hhi].
    replace ((t - p) / p) with (t / p - 1) in * by (field; lra).
    lra.
Qed.

Theorem no_max_without_common_tick
    (a : R) (Ha : 0 < a)
    (Htick : forall (t : R) (j k : Z), 0 < t ->
               t = IZR j -> t / a = IZR k -> False) :
  ~ exists L : R, load_max [unit_task 1; unit_task a] L.
Proof.
  set (ts := [unit_task 1; unit_task a]).
  set (u := 1 + / a).
  assert (Hbounds : forall t, 0 < t ->
            u * t - 2 < total ts t /\ total ts t < u * t).
  { intros t Ht.
    destruct (implicit_count 1 t Rlt_0_1 Ht) as [j [Hj Bj]].
    destruct (implicit_count a t Ha Ht) as [k [Hk Bk]].
    replace (t / 1) with t in Bj by field.
    change (u*t - 2 < dbf (unit_task 1) t + (dbf (unit_task a) t + 0) /\
            dbf (unit_task 1) t + (dbf (unit_task a) t + 0) < u*t).
    rewrite Hj, Hk. unfold u. unfold Rdiv in *.
    split; [nra | ].
    destruct (Rlt_dec (IZR j) t); [nra | ].
    destruct (Rlt_dec (IZR k) (t * / a)); [nra | ].
    exfalso. apply (Htick t j k Ht); lra. }
  intros [M [[m [Hm Hvalue]] Hupper]].
  change (M = total ts m / m) in Hvalue.
  assert (HM : M * m = total ts m) by (rewrite Hvalue; field; lra).
  destruct (Hbounds m Hm) as [_ Hstrict].
  assert (Hgap : 0 < u - M) by nra.
  set (s := 3 / (u - M)).
  assert (Hs : 0 < s) by (unfold s; apply Rdiv_lt_0_compat; lra).
  assert (Hstep : s * (u - M) = 3) by (unfold s; field; lra).
  destruct (Hbounds s Hs) as [Hnear _].
  assert (Hratio : total ts s / s <= M).
  { apply Hupper. exists s. split; [exact Hs | reflexivity]. }
  apply (Rmult_le_compat_r s) in Hratio; [| lra].
  replace (total ts s / s * s) with (total ts s) in Hratio by (field; lra).
  nra.
Qed.

Print Assumptions no_max_without_common_tick.

From Stdlib Require Import ZArith Wf_Z Lia.
Local Open Scope Z_scope.

Lemma square_twice_impossible :
  forall j, 0 <= j -> forall k, 0 < j -> 0 < k -> j*j = 2*k*k -> False.
Proof.
  apply (Z_lt_induction (fun j =>
    forall k, 0 < j -> 0 < k -> j*j = 2*k*k -> False)).
  intros j smaller k Hj Hk Heq.
  assert (Heven : Z.even j = true).
  { pose proof (f_equal Z.even Heq) as H.
    repeat rewrite Z.even_mul in H.
    destruct (Z.even j); simpl in *; congruence. }
  apply Z.even_spec in Heven. destruct Heven as [b Hb].
  assert (Hsmall : 0 <= k < j) by nia.
  apply (smaller k Hsmall b); nia.
Qed.

Local Open Scope R_scope.

Lemma sqrt_two_no_tick (t : R) (j k : Z) :
  0 < t -> t = IZR j -> t / sqrt 2 = IZR k -> False.
Proof.
  intros Ht Hj Hk.
  assert (Hs : 0 < sqrt 2) by (apply sqrt_lt_R0; lra).
  assert (Hs2 : sqrt 2 * sqrt 2 = 2) by (apply sqrt_sqrt; lra).
  assert (Heq : t = IZR k * sqrt 2).
  { rewrite <- Hk. field; lra. }
  assert (Hreal : IZR j * IZR j = 2 * IZR k * IZR k).
  { rewrite <- Hj, Heq. replace (IZR k * sqrt 2 * (IZR k * sqrt 2))
      with ((sqrt 2 * sqrt 2) * IZR k * IZR k) by ring.
    now rewrite Hs2. }
  assert (Hjpos : (0 < j)%Z) by (apply lt_IZR; simpl; lra).
  assert (Hkpos : (0 < k)%Z) by (apply lt_IZR; simpl; nra).
  apply (square_twice_impossible j ltac:(lia) k Hjpos Hkpos).
  apply eq_IZR. repeat rewrite mult_IZR. exact Hreal.
Qed.

Definition implicit_task (c p : R) := Task c p p.

Lemma weighted_dbf (c p t : R) :
  dbf (implicit_task c p) t = c * dbf (unit_task p) t.
Proof.
  unfold dbf, implicit_task, unit_task; simpl.
  destruct (Rlt_dec t p); ring.
Qed.

(* Original counterexample: arbitrary positive costs, periods 1 and sqrt(2).
   The difference from U is positive at every t and smaller than (c+d)/t. *)
Theorem edf_maximum_counterexample
    (c d : R) (Hc : 0 < c) (Hd : 0 < d) :
  let ts := [implicit_task c 1; implicit_task d (sqrt 2)] in
  let u  := c + d / sqrt 2 in
  (forall t, 0 < t -> 0 < u - total ts t / t < (c+d)/t) /\
  is_lub (ratios ts) u /\ ~ exists L, load_max ts L.
Proof.
  intros ts u.
  assert (Hs : 0 < sqrt 2) by (apply sqrt_lt_R0; lra).
  assert (Hb : forall t, 0 < t -> u*t - (c+d) < total ts t < u*t).
  { intros t Ht.
    destruct (implicit_count 1 t Rlt_0_1 Ht) as [j [Hj Bj]].
    destruct (implicit_count (sqrt 2) t Hs Ht) as [k [Hk Bk]].
    replace (t/1) with t in Bj by field.
    change (u*t-(c+d) <
      dbf (implicit_task c 1) t + (dbf (implicit_task d (sqrt 2)) t + 0) < u*t).
    rewrite !weighted_dbf, Hj, Hk.
    unfold u. change (c + d * /sqrt 2) with (c + d /sqrt 2).
    replace ((c + d / sqrt 2)*t) with (c*t + d*(t/sqrt 2)) by (unfold Rdiv; ring).
    split.
    - nra.
    - destruct (Rlt_dec (IZR j) t); [nra | ].
      destruct (Rlt_dec (IZR k) (t/sqrt 2)); [nra | ].
      exfalso. apply (sqrt_two_no_tick t j k Ht); lra. }
  assert (Hdiff : forall t, 0 < t -> 0 < u-total ts t/t < (c+d)/t).
  { intros t Ht. destruct (Hb t Ht) as [Hlo Hhi].
    assert (Hprod : (total ts t/t)*t = total ts t) by (field; lra).
    assert (Hcost : ((c+d)/t)*t = c+d) by (field; lra).
    split; apply (Rmult_lt_reg_r t); [lra | nra | lra | nra]. }
  split; [exact Hdiff | ].
  assert (Hleast : is_lub (ratios ts) u).
  { split.
    - intros x [t [Ht ->]]. specialize (Hdiff t Ht). lra.
    - intros b Hub. destruct (Rle_dec u b); [assumption | ].
      set (s := (c+d+1)/(u-b)).
      assert (Hspos : 0 < s) by (unfold s; apply Rdiv_lt_0_compat; lra).
      assert (Hprod : s*(u-b) = c+d+1) by (unfold s; field; lra).
      assert (Hratio : total ts s / s <= b).
      { apply Hub. exists s; auto. }
      apply (Rmult_le_compat_r s) in Hratio; [|lra].
      replace (total ts s / s * s) with (total ts s) in Hratio by (field; lra).
      specialize (Hb s Hspos). nra. }
  split; [exact Hleast | ].
  intros [M HM].
  pose proof (max_equals_sup ts M u HM Hleast) as Heq.
  destruct HM as [[t [Ht Hvalue]] _]. specialize (Hdiff t Ht). lra.
Qed.

Print Assumptions edf_maximum_counterexample.

Definition floorR (x : R) := IZR (up x - 1).

Lemma implicit_floor (p t : R) :
  0 < p -> 0 < t -> dbf (unit_task p) t = floorR (t / p).
Proof.
  intros Hp Ht. destruct (implicit_count p t Hp Ht) as [k [Hk Bk]].
  pose proof (archimed (t/p)) as [Hlo Hhi].
  assert (Ha : (k < up (t/p))%Z) by (apply lt_IZR; lra).
  assert (Hb : (up (t/p) < k+2)%Z).
  { apply lt_IZR. rewrite plus_IZR. simpl. lra. }
  unfold floorR. rewrite Hk. f_equal. lia.
Qed.

Theorem edf_paper_gap
    (c d : R) (Hc : 0 < c) (Hd : 0 < d) :
  let ratio := fun t => (c * floorR t + d * floorR (t / sqrt 2)) / t in
  let u := c + d / sqrt 2 in
  (forall t, 0 < t -> ratio t < u) /\
  (forall eps, 0 < eps -> exists T, 0 < T /\
     forall t, T <= t -> Rabs (ratio t - u) < eps).
Proof.
  intros ratio u.
  set (ts := [implicit_task c 1; implicit_task d (sqrt 2)]).
  destruct (edf_maximum_counterexample c d Hc Hd) as [Hdiff _].
  assert (Hr : forall t, 0 < t -> total ts t/t = ratio t).
  { intros t Ht. unfold ts, ratio.
    change ((dbf (implicit_task c 1) t + (dbf (implicit_task d (sqrt 2)) t + 0))/t =
            (c * floorR t + d * floorR (t / sqrt 2)) / t).
    rewrite !weighted_dbf, !implicit_floor by (try apply sqrt_lt_R0; lra).
    replace (t/1) with t by field. rewrite Rplus_0_r. reflexivity. }
  assert (Hbound : forall t, 0 < t -> 0 < u-ratio t < (c+d)/t).
  { intros t Ht. rewrite <- Hr by assumption. exact (Hdiff t Ht). }
  split.
  - intros t Ht. specialize (Hbound t Ht). lra.
  - intros eps Heps. exists ((c+d)/eps + 1).
    assert (Hpos : 0 < (c+d)/eps) by (apply Rdiv_lt_0_compat; lra).
    split; [lra | ]. intros t Ht.
    specialize (Hbound t ltac:(lra)).
    rewrite Rabs_left by lra.
    assert (Hcancel : ((c+d)/eps)*eps = c+d) by (field; lra).
    assert (Hcancel' : ((c+d)/t)*t = c+d) by (field; lra).
    apply (Rmult_lt_reg_r t); [lra | ]. nra.
Qed.

Print Assumptions edf_paper_gap.
