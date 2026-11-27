-- Up Migration
-- منصة مقاولون — 0524 (pathwalk batch A3, item 41): a moderator decides ANY other person's badge, whatever ties they share; his own request is another moderator's; and a request nobody may decide is seen.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 27 Nov 2026, first-hand: «the moderator can verifiy any user». Asked how far, he answered «1-a»: any moderator may APPROVE, REFUSE or REMOVE a badge
-- for any OTHER user, whatever ties they share (a report, a complaint, a rating, a job, a quote, a confirmed deal, a chat). Decision W's tie bar (a moderator does
-- not decide a case they are part of, 12 Sep) is dropped ENTIRELY for verification. A moderator's OWN request is refused to him (he is a party) and goes to another
-- moderator. Reports, complaints and the deletion of a review keep their own rules (0519, 0165, 0407): nothing here touches them.
--
-- 1. THE DOOR. `verification_decide` is 0407's body, with ONE counted replacement in the same place (right after the elevation gate, before the verdict word):
--    the call to `accounts_related(app_account_id(), p_account)` and its comment, which raised `verification_routed`, become an explicit party line:
--    `p_account IS NOT DISTINCT FROM app_account_id()` raises `verification_party` (42501). The call carried more than the ties: its first arm is the identity (`p_moderator = p_subject`,
--    0165), so dropping the call drops the refusal of a moderator's OWN request with it, and that refusal is what the line says on its own. It is NULL-safe: a NULL
--    account (`app_account_id()` is never NULL past the gate) is nobody's own and falls through to `verification_missing` as it did. Approve, reject and REVOKE are one
--    door (`p_status`, a verdict on a request already verified takes the badge away), so all three are free of the bar at once; the owner's «refuse» and «remove» are
--    this, not a second function. `verification_routed` is raised by nothing now. The notice to the applicant is EXACTLY 0407's (type `moderation`, to the applicant,
--    once per decision, in the same transaction, never to the moderator who acted): the decision still tells the person it was made about.
--    `accounts_related` is NOT edited: it keeps its other callers (account_suspend, account_unsuspend, review_delete, report_resolve, report_restore, reports_routed_away,
--    complaint_conflict, moderation_bars, 0211/0212/0398); verification simply stops calling it. `verification_document_open` never asked W (0284), so a moderator tied
--    to the applicant already opens the papers he may now decide on.
--    The grants are restated: a replaced definer loses them to the event trigger `mokawlon_functions_not_public`, and the door is the app's, as 0351 left it.
--
-- 2. THE ONE STATE NOBODY CAN DECIDE (the review of the plan, A-41-2). Without the bar the only request that can still strand is a pending one whose applicant is the
--    ONLY live moderator: the line above refuses him, and there is nobody else. LESSONS (0519, lesson 6): a rule that can leave a case with nobody who may decide it
--    owes a way to see that state in the same batch, and it cannot be the refusal (a refusal rolls its outbox row back, 0165). So it is read the way 0519 reads a
--    report nobody may decide, one for one:
--      `verification_nobody_may_decide(account)`  the predicate: some live moderator exists AND none is anybody but the applicant (`IS DISTINCT FROM`, so a NULL
--                                                 account is nobody's and the answer is false). The existence clause is not decoration: «every live moderator is the
--                                                 applicant» is a universal, and a universal over no moderators is true. STABLE, the owner's, nobody's to call.
--      `verifications_undecided_alert()`          the worker's sweep: raises `verification.no_decider` once in a ROLLING 24 HOURS per request (the outbox read by when
--                                                 the row was written, whatever its status: two statements, because PostgreSQL does not promise to short-circuit AND and
--                                                 the emit writes; the key has microseconds, so the key is only a uniqueness token and the window is the policy).
--      `owner_alerts_sweep`                       0519's body with a sixth kind and its arm: one moderation notice to each marked, living owner account, opening the
--                                                 verification queue, neutral, naming nobody. And the index `outbox_owner_alerts` names six kinds, or its query walks the
--                                                 push queue (0431, 0519).
--    The sweep needs no scan of the queue: «the applicant is the only live moderator» means there is exactly ONE live moderator and the request is HIS, so it reads the
--    one moderator row and the one request by its primary key. With two or more live moderators, or none, it returns 0 at once.
--    WHY THERE IS NO «TWO STUCK AT ONCE» HERE, as there is for 0519's reports: a request is one row per account and the stuck state is «the applicant is the only live
--    moderator», so there can never be two. The once-a-day rule's grain (per request, not for the sweep) is pinned in time instead: one moderator is stuck, goes off the
--    list, another becomes the only one and files his own inside the same day, and is raised again. The pattern fits otherwise unchanged.
--    The state clears by itself: a second live moderator exists, the predicate says no, nothing is raised, and he decides the request. A DECIDED request is never raised
--    (only `pending` waits). With NO live moderator the net is silent (nobody is stuck on an applicant, there is simply nobody, and that is the owner's to know).
--    THE WORDS OF THE OWNER'S NOTICE were settled by pathwalk (27 Nov 2026, the final copy's «41, added after the A3 review»), under the owner's instruction that every
--    notice be descriptive: they say what is stuck and the one cure, a second moderator, and they name nobody:
--    «طلب توثيق لا يبتّ فيه أحد» / «صاحب طلب توثيق بانتظار القرار هو المشرف الوحيد، فلا يوجد مشرف آخر يبتّ فيه. يُرجى إضافة مشرف آخر.»
--    The 24 hours rest on outbox rows surviving a day, as 0165's and 0519's do: a retention job must keep `verification.no_decider` rows for at least a day.
--
-- 3. THE MODERATOR'S OWN CARD SAYS WHAT IS TRUE (the review of this batch, L-2). The card on his own request says «يبت فيه مشرف آخر» only when another live moderator
--    exists; alone, the promise is false, and that is exactly the state the alert above exists for. The card asks the server, and the server answers through
--    `verification_another_moderator()`: `app_is_moderator() AND NOT verification_nobody_may_decide(app_account_id())`, so the card's long form and the alert are ONE
--    predicate and cannot disagree (the card shows the promise exactly when the alert would not fire for his request). It is the app's to call, and it answers a
--    moderator only: a caller who is not an elevated moderator reads false, so it tells nobody else whether another moderator exists.
--    ITS COST: core reads it in the SELECT list of the queue, inside a CASE that is true only for the caller's OWN row, so it runs at most once per read (a request is one
--    row per account, so one row is his own at most) and not at all for a page without his request: one call: `app_is_moderator()`'s join and two small EXISTS over `moderators`, which holds a handful of rows.
--
-- NOT HERE, ON PURPOSE. A moderator who is the only one and is also a contractor needs a SECOND moderator to be verified: that is the rule («his own request goes to
-- another moderator»), and the alert above is how the owner finds out. The app's card (the sentence on his own request, no buttons) and the route's `own` and
-- `anotherModerator` keys are the core, API and app halves of this batch; `own` is `q.account_id = app_account_id()` in the read.

-- 1. The door.
CREATE OR REPLACE FUNCTION public.verification_decide(p_account uuid, p_submissions integer, p_status verification_status, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE seen int; was verification_status; was_by uuid; note_ text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'the badge is given by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  -- A MODERATOR DECIDES ANY BADGE BUT HIS OWN (0524; the owner, 27 Nov 2026: «the moderator can verifiy any user», and, asked how far, «1-a»).
  -- Decision W's bar (`accounts_related`, 0407) is gone from this door: a tie of any kind, a report, a complaint, a rating, a job, a quote or a confirmed
  -- deal, no longer sends the request to another moderator, for approve, reject and revoke alike. The bar's first arm, the identity, went with it, so
  -- it is said here on its own: a moderator's OWN request is another moderator's, because he is a party to it. It stands before the verdict word and
  -- before the lookup, as the bar did. `IS NOT DISTINCT FROM`, because the caller is never NULL past the gate and a NULL account is therefore nobody's
  -- own: it falls through to `verification_missing` below (and `=` here would be the guard schema-audit refuses: a parameter compared without its NULL).
  IF p_account IS NOT DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a moderator does not decide the badge of his own account'
      USING ERRCODE = '42501', CONSTRAINT = 'verification_party';
  END IF;
  IF p_status NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'a verdict is one of two words' USING ERRCODE = '23514', CONSTRAINT = 'verdict_status';
  END IF;
  IF p_submissions IS NULL THEN
    RAISE EXCEPTION 'a verdict says which submission it read' USING ERRCODE = '22023', CONSTRAINT = 'verdict_submission';
  END IF;
  -- A VERDICT IS ON THE SUBMISSION THE MODERATOR OPENED. A moderator's screen
  -- stays open for minutes, and the click verified whatever the row held at
  -- that instant, a number swapped in after they looked included
  -- (`mokawlon-2f`). The queue shows `submissions`, and the verdict carries it
  -- back. A request that has moved on is refused, distinctly from one that does
  -- not exist, as `plan_accept` does. A moderator may still change their mind
  -- about the submission they looked at.
  SELECT r.submissions, r.status, r.decided_by INTO seen, was, was_by FROM verification_requests r
   WHERE r.account_id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no request to verify is open under that account' USING ERRCODE = '23503', CONSTRAINT = 'verification_missing';
  END IF;
  IF seen <> p_submissions THEN
    RAISE EXCEPTION 'the submission was replaced since the request was read; read it again'
      USING ERRCODE = '23514', CONSTRAINT = 'verification_replaced';
  END IF;
  note_ := left(coalesce(nullif(btrim(coalesce(p_note, '')), ''),
                         CASE WHEN p_status = 'verified'
                              THEN 'تم توثيق حسابك بعد المراجعة'
                              ELSE 'لم يتم قبول طلب التوثيق بعد المراجعة' END), 500);
  UPDATE verification_requests
     SET status = p_status,
         note = note_,
         decided_by = app_account_id(), decided_at = now()
   WHERE account_id = p_account;

  -- The contractor is told (0351): Firebase's notice, once per decision.
  IF was IS DISTINCT FROM p_status OR was_by IS DISTINCT FROM app_account_id() THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    VALUES (p_account, 'moderation',
            CASE WHEN p_status = 'verified' THEN 'تم توثيق حسابك' ELSE 'لم يتم قبول طلب التوثيق' END,
            note_, 'worker', p_account, true);
  END IF;
END $function$;
-- As 0351 left them: a CREATE OR REPLACE of a definer takes EXECUTE from every role (bootstrap's event trigger), so it is the app's again, by name.
REVOKE ALL ON FUNCTION verification_decide(uuid, integer, verification_status, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION verification_decide(uuid, integer, verification_status, text) TO mokawlon_app;

-- 2. The predicate: nobody may decide this applicant's request, because every live moderator IS the applicant (and one exists).
CREATE FUNCTION verification_nobody_may_decide(p_account uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM moderators WHERE revoked_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM moderators m
                      WHERE m.revoked_at IS NULL
                        AND m.account_id IS DISTINCT FROM p_account)
$$;
COMMENT ON FUNCTION verification_nobody_may_decide(uuid) IS
  '0524: nobody may decide this account''s verification request, because every live moderator is the applicant himself (verification_decide refuses a moderator his own request). False on an empty bench and for a NULL account.';
REVOKE ALL ON FUNCTION verification_nobody_may_decide(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- 3. The card's question: does ANOTHER live moderator exist, asked by an elevated moderator about himself. One predicate with the alert's (above).
CREATE FUNCTION verification_another_moderator() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT app_is_moderator() AND NOT verification_nobody_may_decide(app_account_id())
$$;
COMMENT ON FUNCTION verification_another_moderator() IS
  '0524: the caller, an elevated moderator, asks whether another live moderator exists (so another may decide his own verification request). False for anybody who is not an elevated moderator, and false when he is the only one. The same predicate as the stuck-request alert, negated.';
REVOKE ALL ON FUNCTION verification_another_moderator() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION verification_another_moderator() TO mokawlon_app;

-- The worker's sweep, as reports_undecided_alert (0519): a pending request of which nobody may decide is raised once in a rolling 24 hours.
CREATE FUNCTION verifications_undecided_alert() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE raised int := 0; r record; live uuid[];
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the worker raises these' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(array_agg(m.account_id), '{}') INTO live FROM moderators m WHERE m.revoked_at IS NULL;
  -- Every live moderator is the applicant, so there is exactly ONE live moderator and the request is his: none is no bench at all, and two cannot both be it.
  IF cardinality(live) <> 1 THEN RETURN 0; END IF;
  FOR r IN SELECT v.account_id
             FROM verification_requests v
            WHERE v.account_id = live[1]
              AND v.status = 'pending'
              AND verification_nobody_may_decide(v.account_id)
  LOOP
    -- A ROLLING 24 HOURS, as 0165's and 0519's (two statements: the emit writes, and PostgreSQL does not promise to short-circuit AND).
    IF EXISTS (SELECT 1 FROM outbox o
                WHERE o.event_type = 'verification.no_decider'
                  AND o.aggregate_id = r.account_id::text
                  AND o.created_at > now() - interval '24 hours') THEN
      CONTINUE;
    END IF;
    IF outbox_emit('verification.no_decider', 'verification', r.account_id::text,
                   'verificationnodecider:' || r.account_id::text || ':'
                     || to_char(clock_timestamp(), 'YYYY-MM-DD"T"HH24:MI:SS.US'),
                   jsonb_build_object('account', r.account_id))
       IS NOT NULL THEN
      raised := raised + 1;
    END IF;
  END LOOP;
  RETURN raised;
END $$;
REVOKE ALL ON FUNCTION verifications_undecided_alert() FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION verifications_undecided_alert() TO mokawlon_worker;

-- The owner's alerts: 0519's owner_alerts_sweep with its sixth kind and arm, and the index naming six kinds.
DROP INDEX outbox_owner_alerts;
CREATE INDEX outbox_owner_alerts ON outbox (run_after, id)
  WHERE status IN ('pending', 'processing')
    AND event_type IN ('account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider', 'report.decided_in_conflict', 'report.no_decider', 'verification.no_decider');
COMMENT ON INDEX outbox_owner_alerts IS
  'owner_alerts_sweep (0431, 0519, 0524): the six owner alerts while they wait, oldest first, without walking the push queue.';

CREATE OR REPLACE FUNCTION public.owner_alerts_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE taken int := 0; r record; title_ text; body_ text; opens_ notification_place; case_ text;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  FOR r IN
    SELECT o.id, o.event_type, o.payload
      FROM outbox o
     WHERE o.status IN ('pending', 'processing')
       AND o.event_type IN ('account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider', 'report.decided_in_conflict', 'report.no_decider', 'verification.no_decider')
       AND o.run_after <= now()
       AND (o.locked_until IS NULL OR o.locked_until <= now())
     ORDER BY o.run_after, o.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE OF o SKIP LOCKED
  LOOP
    title_ := NULL; opens_ := NULL;
    -- Isolated (FSI … PDI), as the complaint's own notices set it (trg_complaint_step_tells): a Latin case number inside Arabic.
    case_ := chr(8294) || notice_cut(coalesce(r.payload->>'case', ''), 40) || chr(8297);
    IF r.event_type = 'account.moderated' THEN
      IF jsonb_typeof(r.payload->'conflicts') = 'array' AND jsonb_array_length(r.payload->'conflicts') > 0 THEN
        IF r.payload->>'action' = 'unsuspend' THEN
          title_ := 'رفع إيقاف للمراجعة';
          body_ := 'رفع أحد المشرفين الإيقاف عن حساب بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        ELSE
          title_ := 'إيقاف حساب للمراجعة';
          body_ := 'أوقف أحد المشرفين حسابًا بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        END IF;
      END IF;
    ELSIF r.event_type = 'complaint.decided_in_conflict' THEN
      title_ := 'قرار في شكوى للمراجعة';
      body_ := 'بُتّ في الشكوى رقم ' || case_ || ' مع وجود صلة بين المشرف وأحد طرفيها، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.';
      opens_ := 'complaintQueue';
    ELSIF r.event_type = 'complaint.no_decider' THEN
      title_ := 'شكوى لا يبتّ فيها أحد';
      body_ := 'لا يوجد مشرف بلا صلة بطرفي الشكوى رقم ' || case_ || ' ليبتّ فيها. يُرجى متابعتها.';
      opens_ := 'complaintQueue';
    -- 0519: a report decided by a moderator tied to a party, because no other moderator was free. A report has no case number, and the
    -- notice names no party and no moderator: it says a decision coincided with a tie, and asks for a review.
    ELSIF r.event_type = 'report.decided_in_conflict' THEN
      title_ := 'قرار في بلاغ للمراجعة';
      body_ := 'بُتّ في بلاغ مع وجود صلة بين المشرف وأحد طرفيه، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.';
      opens_ := 'reportQueue';
    -- 0519: a pending report of which nobody may decide, because every live moderator is a party of it (the net, 4.). Neutral, naming nobody.
    ELSIF r.event_type = 'report.no_decider' THEN
      title_ := 'بلاغ لا يبتّ فيه أحد';
      body_ := 'لا يوجد مشرف ليس طرفًا في بلاغ بانتظار القرار ليبتّ فيه. يُرجى متابعته.';
      opens_ := 'reportQueue';
    -- 0524: a pending verification request of which nobody may decide, because its applicant is the only live moderator. Neutral, naming nobody.
    ELSIF r.event_type = 'verification.no_decider' THEN
      title_ := 'طلب توثيق لا يبتّ فيه أحد';
      body_ := 'صاحب طلب توثيق بانتظار القرار هو المشرف الوحيد، فلا يوجد مشرف آخر يبتّ فيه. يُرجى إضافة مشرف آخر.';
      opens_ := 'verificationQueue';
    END IF;
    IF title_ IS NOT NULL THEN
      INSERT INTO notifications (account_id, type, title, body, opens, by_system)
      SELECT a.id, 'moderation', title_, body_, opens_, true
        FROM accounts a
       WHERE a.is_platform AND a.deleted_at IS NULL
         AND a.id IS DISTINCT FROM (r.payload->>'by')::uuid;
    END IF;
    UPDATE outbox SET status = 'done', done_at = now(), locked_until = NULL WHERE id = r.id;
    taken := taken + 1;
  END LOOP;
  RETURN taken;
END $function$;
REVOKE ALL ON FUNCTION owner_alerts_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION owner_alerts_sweep(integer) TO mokawlon_worker;
