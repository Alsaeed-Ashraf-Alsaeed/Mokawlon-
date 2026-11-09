-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0387 — every action tells the other side. The owner, 8 November, through the app's lane (its full walk, ISSUES.md,
-- "From the owner" 4): "Notifications must arrive for every action". The app's lane walked every path on three phones,
-- and this lane read every door the app may call that writes no notice. Four tell nobody when somebody else should know:
--
--   * N1. The contractor starts a milestone (pending → inProgress): the customer was not told.
--   * N2. The customer sends a submitted milestone back («لم تكتمل بعد»): the contractor was not told, nor what is
--     missing. Now told, with this move's note.
--   * N3. The last payment finishes the project (plan_recount): nobody was told. The contractor got only «تم تأكيد
--     السداد», and neither side was asked to rate. Now both are told, once, and asked.
--   * N4. A moderator closes a report: the reporter was never told, though the report sheet promises a review. Now
--     told «راجعنا بلاغك», without the outcome: what was done is the moderator's, and a takedown shows for itself.
--
-- Everything else that writes no notice is the actor's own content (an upload, a withdrawal, a portfolio item), a read,
-- a session or a moderation step whose notice a trigger or a *_tells_* function already writes. Every new notice opens
-- a target the clients route today (request, property, listing, sponsoredAd, worker; account, myChats), so neither
-- client changes.
--
-- Each body below is its last definition, change for change: plan_stage_move (0385), plan_recount (0329),
-- report_resolve (0377). plan_stage_move's note is trimmed with 0339's app_trim instead of btrim, the trim of what
-- either client trims, so it leaves 0339's list of functions that still trim by the space alone.

-- Up Migration


CREATE OR REPLACE FUNCTION plan_stage_move(p_stage uuid, p_next stage_status, p_note text DEFAULT NULL,
                                           p_photos text[] DEFAULT NULL)
RETURNS stage_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; role_ party_role; s plan_stages%ROWTYPE; p project_plans%ROWTYPE; customer uuid; excerpt text; moved_note text;
BEGIN
  IF p_stage IS NULL OR p_next IS NULL THEN
    RAISE EXCEPTION 'a move needs a milestone and a status' USING ERRCODE = '22023', CONSTRAINT = 'move_required';
  END IF;
  -- PHOTOGRAPHS GO THROUGH `plan_stage_photos_set` (0268): checked uploads, not addresses. The
  -- loader keeps this path for a legacy stage's Firebase addresses.
  IF p_photos IS NOT NULL AND NOT app_is_etl() THEN
    RAISE EXCEPTION 'a milestone''s photographs are attached through plan_stage_photos_set, as checked uploads'
      USING ERRCODE = '42501', CONSTRAINT = 'photos_by_door';
  END IF;
  SELECT * INTO s FROM plan_stages WHERE id = p_stage;
  IF FOUND THEN role_ := plan_role_of(s.plan_id); END IF;
  IF NOT app_is_etl() AND role_ IS NULL THEN
    RAISE EXCEPTION 'only the two parties to this project may move a milestone'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_party';
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such milestone' USING ERRCODE = '23503', CONSTRAINT = 'stage_missing';
  END IF;
  -- E7 (0385): FOR UPDATE, the plan before the milestone — the order plan_save_structure and plan_close take them in —
  -- so a start and plan_close_ask cannot both pass on what the other had not yet written.
  SELECT * INTO p FROM project_plans WHERE request_id = s.plan_id FOR UPDATE;
  IF NOT app_is_etl() AND p.close_asked_at IS NOT NULL THEN
    RAISE EXCEPTION 'the customer asked to close this schedule; the contractor answers that first'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_close_asked';
  END IF;
  IF NOT app_is_etl() AND p_next = 'inProgress' AND s.status = 'pending'
     AND p.accepted_by_contractor_at IS NULL THEN
    RAISE EXCEPTION 'the payment schedule is accepted before a milestone starts'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_unaccepted';
  END IF;
  -- Nothing of the handover moves on a finished project (0060, `mokawlon-2f`); G6: its additions do.
  IF NOT app_is_etl() AND NOT s.after_handover
     AND (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' THEN
    RAISE EXCEPTION 'this project is finished, and its schedule is a record now'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_finished';
  END IF;

  UPDATE plan_stages
     SET status = p_next,
         note = coalesce(left(regexp_replace(app_trim(p_note), '\s+', ' ', 'g'), 280), note)
   WHERE id = p_stage;

  IF p_photos IS NOT NULL THEN
    -- The loader's path only (above). Six slots, https addresses, appended after what is there.
    SELECT coalesce(max(ordinal), 0) INTO n FROM plan_stage_photos WHERE stage_id = p_stage;
    IF n + coalesce(array_length(p_photos, 1), 0) > 6 THEN
      RAISE EXCEPTION 'a milestone carries six photographs, and this one already has %', n
        USING ERRCODE = '23514', CONSTRAINT = 'photos_full';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(p_photos) u
                WHERE u IS NULL OR u !~ '^https://' OR length(u) NOT BETWEEN 1 AND 800) THEN
      RAISE EXCEPTION 'a milestone photograph is an https address' USING ERRCODE = '23514', CONSTRAINT = 'photo_https';
    END IF;
    INSERT INTO plan_stage_photos (stage_id, ordinal, url, added_by)
    SELECT p_stage, (n + o)::smallint, u, app_account_id()
      FROM unnest(p_photos) WITH ORDINALITY AS a(u, o);
  END IF;

  IF app_is_etl() OR s.status = p_next THEN RETURN p_next; END IF;
  excerpt := CASE WHEN length(s.title) > 40 THEN left(s.title, 40) || '...' ELSE s.title END;
  IF p_next = 'submitted' THEN
    SELECT r.customer_id INTO customer FROM requests r WHERE r.id = s.plan_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (customer, 'serviceRequested', 'مرحلة بانتظار الاعتماد',
            'أنهى المقاول مرحلة "' || excerpt || '" وبانتظار اعتمادك', 'request', s.plan_id, app_account_id(), false);
  ELSIF p_next IN ('approved', 'paid') THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (p.contractor_id, 'serviceRequested',
            CASE WHEN p_next = 'approved' THEN 'تم اعتماد المرحلة' ELSE 'تم تأكيد السداد' END,
            CASE WHEN p_next = 'approved' THEN 'اعتمد العميل مرحلة "' || excerpt || '"'
                 ELSE 'أكد العميل سداد دفعة مرحلة "' || excerpt || '"' END,
            'request', s.plan_id, app_account_id(), false);
  -- 0387: the two moves that told nobody. The contractor starts a milestone: the customer is told.
  ELSIF p_next = 'inProgress' AND s.status = 'pending' THEN
    SELECT r.customer_id INTO customer FROM requests r WHERE r.id = s.plan_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (customer, 'serviceRequested', 'بدأ تنفيذ مرحلة',
            'بدأ المقاول تنفيذ مرحلة "' || excerpt || '"', 'request', s.plan_id, app_account_id(), false);
  -- The customer sends a submitted milestone back («لم تكتمل بعد»): the contractor is told, with what this move's note
  -- says is missing. This move's note only: one left unchanged is the contractor's own «ماذا أنجزت؟», not the answer.
  ELSIF p_next = 'inProgress' AND s.status = 'submitted' THEN
    moved_note := nullif(left(regexp_replace(app_trim(p_note), '\s+', ' ', 'g'), 280), '');
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (p.contractor_id, 'serviceRequested', 'المرحلة لم تكتمل بعد',
            'أعاد العميل مرحلة "' || excerpt || '" لاستكمالها' || coalesce('. ما ينقص: ' || moved_note, ''),
            'request', s.plan_id, app_account_id(), false);
  END IF;
  RETURN p_next;
END $$;

-- A replace keeps each function's ACL, but the event trigger `mokawlon_functions_not_public` takes a definer's EXECUTE
-- from the app on every CREATE OR REPLACE (0314): restated, the app only, as 0385 left it.
REVOKE ALL ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) TO mokawlon_app;

CREATE OR REPLACE FUNCTION plan_recount(plan_ uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE total numeric; paid numeric; n_open int;
        done boolean; accepted boolean; floor_ numeric; finished timestamptz;
        completed_now int := 0; actor uuid := app_account_id();
BEGIN
  SELECT coalesce(sum(amount), 0),
         coalesce(sum(amount) FILTER (WHERE status = 'paid'), 0),
         count(*) FILTER (WHERE status <> 'paid')
    INTO total, paid, n_open
    FROM plan_stages WHERE plan_id = plan_;

  -- A SCHEDULE FINISHES A JOB ONLY IF IT IS ONE THE CONTRACTOR AGREED TO, and
  -- «every milestone paid» alone was not that. It was a second completion door
  -- that skipped the first one's guard: a customer who had paid 100,000 of
  -- 300,000 deleted the two unpaid milestones — allowed, neither had started —
  -- and the plan completed itself, crediting the contractor and closing the job
  -- 200,000 short while `request_complete` refused the same thing (`mokawlon-e6`,
  -- HIGH). A redraft clears the contractor's acceptance, so asking for it here
  -- is what makes a shrunk schedule wait for them.
  --
  -- OR it pays at least the figure they last agreed to: the total they accepted,
  -- or the hire's price where they never accepted one. That is
  -- the exit the same reviewer asked for: without it, a contractor who stops
  -- answering after being paid in full leaves the customer a project that can
  -- never finish, which is YOUR-STEPS S with a new way in before S has a way
  -- out. A shrink cannot reach this branch, because a shrunk schedule totals
  -- less than the last accepted one and a paid milestone's amount is frozen.
  --
  -- The last acceptance, not the larger of the two, which was the first
  -- version: that stranded a customer who had paid every riyal of a schedule
  -- agreed below the quote — 250,000 accepted on a 300,000 hire — until the
  -- contractor came back (`mokawlon-e6`). A deal renegotiated down is normal,
  -- and `accepted_total` is written only by the contractor's own acceptance,
  -- so it cannot be lowered without them.
  --
  -- THE FLOOR HAS TO BE ABOVE ZERO, and the first version of this rule, which
  -- used the hire's price alone, missed that before it landed. A quote priced
  -- «after the site visit» is filed at 0 and hired at `agreed_price` 0, so
  -- «pays at least what the hire agreed» was true from the first riyal and the
  -- shrink came straight back for every unpriced hire — a normal path here, and
  -- the one where the plan is the only record of the money (`mokawlon-e6`).
  -- The accepted total is what closes it THROUGH THE DOORS: a milestone cannot
  -- start without an acceptance, so any plan whose money moved through a door
  -- carries one. That bound is the whole of it, and an earlier version of this
  -- comment did not have it — "any plan with money paid carries one" is false off
  -- the doors. `app_is_etl()` exempts the stage matrix, and `plan_totals` is an
  -- ORDINARY trigger, so it fires outside replica: an ETL-role write in NORMAL
  -- mode can mark an unpriced, never-accepted plan fully paid and `plan_recount`
  -- runs on it.
  --
  -- SO THE TWO FRAGMENTS ARE NOT EQUALS. This comment used to say "removing
  -- either alone leaves the unpriced test green, because the other still holds —
  -- so drop neither", which is true of that test and invites the wrong reason.
  -- Measured in three trees, state BUILT rather than reasoned about, controls in
  -- both arms:
  --
  --     drop the accepted total   caught — "a deal agreed below the quote
  --                               finishes when its schedule is paid" reds
  --     remove `> 0`              red NOTHING anywhere before ad06c33; the test
  --                               named below is the only thing that reds for it
  --     with `> 0` gone           an unpriced, never-accepted plan holding a paid
  --                               stage COMPLETES ITSELF — completed_at NULL with
  --                               the fragment, SET without it, and the control
  --                               reads total/paid recomputed OFF THE STAGES in
  --                               BOTH arms, so plan_recount really ran
  --
  -- `mokawlon-e6` found this, then reversed their own first reading of it twice —
  -- "unreachable", then "the test would pass by absence" — and was corrected both
  -- times by building the state and watching the recount run rather than by
  -- reading further. Reproduced by `mokawlon-2f` and here. That is the lesson
  -- this file keeps teaching: everything else here can be re-derived from the
  -- source, and reachability cannot.
  --
  -- So `> 0` is neither defence-in-depth against something unreachable nor inert:
  -- it is a live guard on a reachable state. Until ad06c33 nothing in the suite
  -- exercised it, which is why removing it came back green. It is covered now, by
  -- `0060_plans.test.mjs`, "and the ETL role can pay an unpriced, never-accepted
  -- plan to zero without finishing it" (`mokawlon-e6`). Measured against the whole
  -- suite at that commit: baseline 1077/1077, and with `> 0` removed exactly ONE
  -- leaf reds — that test and nothing else — with a catalogue control confirming
  -- the fragment had actually gone.
  --
  -- The red lands on the GUARD assertion, not on one of the test's four
  -- preconditions (`mokawlon-2f`, who read which one fired). That distinction is
  -- the point rather than a detail: a precondition firing would mean a fixture
  -- that never reached the state, which counts identically to a caught guard and
  -- means the opposite of it. The test also asserts the recount RAN before it
  -- asserts the plan did not finish, so it cannot pass by the state never having
  -- been built. If you are removing `> 0`, that test is what should stop you.
  --
  -- What the rule means, re-derived rather than re-run (`mokawlon-e6`): a
  -- pending milestone cannot start without a current acceptance, a paid one is
  -- frozen, and a started one cannot be removed — so «every milestone paid, no
  -- current acceptance, and a total at least the last accepted one» can only
  -- describe a contractor paid what they last agreed to.
  SELECT p.accepted_by_contractor_at IS NOT NULL,
         coalesce(p.accepted_total,
                  (SELECT e.agreed_price FROM engagements e WHERE e.id = p.engagement_id), 0)
    INTO accepted, floor_
    FROM project_plans p WHERE p.request_id = plan_;
  done := n_open = 0 AND total > 0 AND (accepted OR (floor_ > 0 AND total >= floor_));

  -- WHEN IT FINISHED (0329). Live, the moment it does — the payment, the acceptance or the redraft that
  -- finishes it — which is now. The load replays a schedule its document already recorded, so there it
  -- is the last payment the document dates: the latest milestone `updated_at`, which the loader writes
  -- from each one's `updatedAt` in the statement that marks it paid, and its stand-in, 1 January 2000,
  -- Riyadh, for one with none readable. `now()` there was the load's one instant: the migration's day as
  -- when the work finished, on the schedule, the hire, the request and the contractor's completed job
  -- (mokawlon-2a's reviewer, LB-6c R4). Used only when `done`, when there is a milestone and every one
  -- of them is paid.
  finished := CASE WHEN app_is_etl()
                   THEN (SELECT max(s.updated_at) FROM plan_stages s WHERE s.plan_id = plan_)
                   ELSE now() END;

  UPDATE project_plans
     SET total_amount = total, paid_amount = paid,
         completed_at = CASE WHEN done THEN coalesce(completed_at, finished) END
   WHERE request_id = plan_;

  -- A finished schedule finishes the work, on the request and on the hire.
  IF done THEN
    UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, finished)
     WHERE id = plan_ AND status = 'inProgress';
    -- 0387: whether THIS recount finished the project, read before anything else runs.
    GET DIAGNOSTICS completed_now = ROW_COUNT;
    -- FROM THE ENGAGEMENT, THE WAY `request_complete` DOES IT. The previous
    -- version of this joined on `(request_id, contractor_id)` and said that
    -- «cannot be detached». `mokawlon-2f` showed that was false for exactly the
    -- case it was written for. After a wrong-contractor correction the plan
    -- still said X while the engagement said Y, the pair matched nothing, and
    -- the hire stayed open. The older link join worked there; mine did not.
    --
    -- The two doors that finish a job — this one and the customer's
    -- `request_complete` — must not disagree about who finished it.
    -- `request_complete` reads the contractor and the engagement from
    -- `engagements`, so this does too. The composite foreign key above keeps
    -- the plan's own contractor from drifting away from it.
    UPDATE engagements e SET completed_at = coalesce(e.completed_at, finished)
     WHERE e.request_id = plan_ AND e.cancelled_at IS NULL;
    INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
    -- `job_key`, not a key of this door's own: the customer's «تم إنجاز
    -- المشروع» button finishes the same project, and two keys would count it
    -- twice on the contractor's public completed count.
    -- Credited to the ENGAGEMENT's contractor and id, not the plan's: the
    -- plan-side version wrote a row naming account X with engagement E2, which
    -- belongs to Y — a record that contradicted itself.
    SELECT e.contractor_id, job_key(e.request_id),
           left(coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                          WHERE rt.request_id = e.request_id ORDER BY rt.ordinal LIMIT 1), 'مشروع'), 200),
           finished, e.id
      FROM engagements e JOIN requests r ON r.id = e.request_id
     WHERE e.request_id = plan_ AND e.cancelled_at IS NULL
       AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
    ON CONFLICT (account_id, legacy_job_id) DO NOTHING;

    -- 0387: THE LAST PAYMENT FINISHES THE PROJECT, AND BOTH PARTIES ARE TOLD, asked to rate each other. Once: only the
    -- recount that moved the project to completed tells (an addition paid after the handover, G6, moves nothing; and
    -- request_complete, the other door that finishes a job, refuses one already finished), and never the loader's. After the job is recorded above, so «وأضيف إلى أعمالك المنجزة» is said only where its row is.
    -- The actor is whoever's move finished it: the customer's payment, or plan_accept's recount. A notice never names
    -- its own reader as actor, so the contractor's is the system's when the contractor's own acceptance finished it.
    IF completed_now > 0 AND NOT app_is_etl() THEN
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
      SELECT e.contractor_id, 'requestUpdate', 'تم إنجاز المشروع',
             'سُددت كل دفعات المشروع فاكتمل'
               || CASE WHEN EXISTS (SELECT 1 FROM contractor_jobs_done j
                                     WHERE j.account_id = e.contractor_id AND j.legacy_job_id = job_key(plan_))
                       THEN '، وأضيف إلى أعمالك المنجزة' ELSE '' END
               || '. قيّم تعاملك مع العميل.',
             'request', plan_, nullif(actor, e.contractor_id), actor IS NULL OR actor = e.contractor_id
        FROM engagements e
       WHERE e.request_id = plan_ AND e.cancelled_at IS NULL;
      INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
      SELECT r.customer_id, 'requestUpdate', 'اكتمل المشروع',
             'سُددت كل دفعات المشروع فاكتمل. قيّم تعاملك مع المقاول.', 'request', plan_, NULL, true
        FROM requests r WHERE r.id = plan_;
    END IF;
  END IF;
END $$;
-- Internal, as 0060 left it: a definer that writes five tables (0387: notifications), called by other definers only.
REVOKE ALL ON FUNCTION plan_recount(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- N4: the reporter, told their report was looked at. report_tells_owner's (0377) shape: by the system, no actor, the
-- reported thing's page as the target where it has one. A page that is gone (taken down, deleted) opens on the
-- clients' «لم يعد هذا العنصر متاحا», which is the truth. A worker page is a contractor's: a report about anyone else's
-- profile, or a target the row no longer names, opens the account page.
--
-- Once per report: a report put back in the queue and closed again tells nobody again. A notice carries no report id,
-- so "again" is a «راجعنا بلاغك» to this reporter on this target since the report was filed; two reports of one thing
-- by one person are told once.
CREATE FUNCTION report_tells_reporter(p_report uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r reports%ROWTYPE; v_what text; v_place notification_place;
        v_target notification_target; v_target_id uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.reporter_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلان عقاري'; v_target := 'property'; v_target_id := r.content_id;
    WHEN 'good' THEN v_what := 'إعلان في سوق المواد'; v_target := 'listing'; v_target_id := r.content_id;
    WHEN 'sponsoredAd' THEN v_what := 'إعلان ممول'; v_target := 'sponsoredAd'; v_target_id := r.content_id;
    WHEN 'askedService' THEN v_what := 'طلب مشروع'; v_target := 'request'; v_target_id := r.content_id;
    WHEN 'offer' THEN v_what := 'عرض سعر'; v_target := 'request';
      SELECT a.request_id INTO v_target_id FROM applications a WHERE a.id = r.content_id;
    WHEN 'profile' THEN v_what := 'حساب'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'ideaPhoto' THEN v_what := 'عمل في الأعمال السابقة'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'review' THEN v_what := 'تقييم'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v WHERE v.id = r.content_id;
    WHEN 'chatMessage' THEN v_what := 'رسالة'; v_place := 'myChats';
    WHEN 'comment' THEN v_what := 'تعليق'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  IF v_target IS NOT NULL AND (v_target_id IS NULL OR (v_target = 'worker' AND NOT EXISTS (
       SELECT 1 FROM contractor_profiles c WHERE c.account_id = v_target_id))) THEN
    v_target := NULL; v_target_id := NULL; v_place := 'account';
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, 'system', 'راجعنا بلاغك', 'راجع فريق مقاولون بلاغك عن ' || v_what || '. شكرًا لك.',
         v_target, v_target_id, v_place, true
    FROM accounts a
   WHERE a.id = r.reporter_id AND a.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = a.id AND n.title = 'راجعنا بلاغك' AND n.created_at >= r.filed_at
                        AND n.target_type IS NOT DISTINCT FROM v_target
                        AND n.target_id IS NOT DISTINCT FROM v_target_id
                        AND n.opens IS NOT DISTINCT FROM v_place);
END $$;
COMMENT ON FUNCTION report_tells_reporter(uuid) IS
  'NOTIFY-ALL N4 (0387): a report leaving the queue tells its reporter it was looked at; called by report_resolve only.';
REVOKE ALL ON FUNCTION report_tells_reporter(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;


-- 0377's body, change for change, with the reporter's notice. And `p_takedown` defaults to NULL rather than false, which
-- is no change: the body has only ever read it as `IF p_takedown`, so NULL and false are one answer, no takedown, and
-- the default now says so. It matters because the reporter's notice is written whichever is passed, with a fresh id
-- each time, so the null probe (test/null-probe-hook.mjs) checksumming a NULL against an omitted `false` would see two
-- different rows for the same act; a DEFAULT NULL is the declaration that NULL is the omitted answer, as `p_note`'s is.
CREATE OR REPLACE FUNCTION public.report_resolve(p_report uuid, p_status report_status, p_note text DEFAULT NULL::text, p_takedown boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE; hidden int := 0; owner uuid;
        v_now timestamptz := now();
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a report is closed by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no report is filed under that id' USING ERRCODE = '23503', CONSTRAINT = 'report_missing';
  END IF;
  -- DECISION W: a moderator does not decide a case they are part of. The rule,
  -- its direction and why both parties are checked live above `accounts_related`
  -- in 0165 — including the invariant this line depends on: `app_account_id()`
  -- is ALWAYS the first argument, so only arms the MODERATOR created can bar.
  -- Reversed, it would count arms the other party created and hand them a veto.
  --
  -- Calling forward into 0165 from here works because this body is plpgsql and
  -- resolves its names when it RUNS, not when it is created; 0165's header
  -- explains why the same call from a `LANGUAGE sql` body would not.
  --
  -- BOTH parties. Barring only on the reported side leaves protect-my-side open:
  -- a moderator tied to the REPORTER who upholds the report has favoured their
  -- own counterparty, which is the same fault mirrored. Either id may be NULL —
  -- both are ON DELETE SET NULL — and relatedness to nobody is false, so a
  -- departed party cannot bar.
  IF accounts_related(app_account_id(), r.reported_id)
     OR accounts_related(app_account_id(), r.reporter_id) THEN
    RAISE EXCEPTION 'this report is routed to a moderator without a connection to either party' USING ERRCODE = '42501', CONSTRAINT = 'report_routed';
  END IF;

  IF p_takedown THEN
    SELECT * INTO t FROM report_targets WHERE kind = r.kind;
    IF num_nonnulls(t.hide_at_column, t.hide_flag_column) = 0 THEN
      RAISE EXCEPTION 'a % report is acted on through the account, not a takedown',
        r.kind USING ERRCODE = '23514', CONSTRAINT = 'takedown_unavailable';
    END IF;
    IF r.content_id IS NULL THEN
      RAISE EXCEPTION 'this report points at no content'
        USING ERRCODE = '23514', CONSTRAINT = 'takedown_target_required';
    END IF;
    -- The reporter chose both the party and the row. They have to be the same
    -- person, or a takedown is a way to remove anybody's content by naming its
    -- owner in one field and their rival's row in the other.
    IF t.owner_column IS NOT NULL THEN
      EXECUTE format('SELECT %I FROM %I WHERE id = $1', t.owner_column, t.target_table)
        INTO owner USING r.content_id;
      IF owner IS DISTINCT FROM r.reported_id THEN
        RAISE EXCEPTION 'the content named is somebody else''s, not the reported party''s'
          USING ERRCODE = '42501', CONSTRAINT = 'takedown_not_theirs';
      END IF;
    END IF;
    EXECUTE format('UPDATE %I SET %I = %s%s WHERE id = $2 AND %I IS %s',
                   t.target_table,
                   coalesce(t.hide_at_column, t.hide_flag_column),
                   CASE WHEN t.hide_at_column IS NOT NULL THEN quote_literal(v_now) ELSE 'true' END,
                   CASE WHEN t.actor_column IS NOT NULL
                        THEN format(', %I = $1', t.actor_column) ELSE '' END,
                   coalesce(t.hide_at_column, t.hide_flag_column),
                   CASE WHEN t.hide_at_column IS NOT NULL THEN 'NULL' ELSE 'FALSE' END)
      USING app_account_id(), r.content_id;
    GET DIAGNOSTICS hidden = ROW_COUNT;
  END IF;

  UPDATE reports
     SET status = p_status,
         resolution_note = coalesce(left(p_note, 300), ''),
         resolved_by = CASE WHEN p_status = 'pending' THEN NULL ELSE app_account_id() END,
         resolved_at = CASE WHEN p_status = 'pending' THEN NULL ELSE now() END,
         took_down = took_down OR hidden > 0,
         took_down_at = CASE WHEN hidden > 0 THEN v_now ELSE took_down_at END
   WHERE id = p_report;
  -- NOTIFY-ALL C2 (0377): a takedown that hid something tells its owner. A second report on content already hidden
  -- hides nothing (hidden = 0) and tells nobody again.
  IF hidden > 0 THEN PERFORM report_tells_owner(p_report, false); END IF;
  -- 0387: the reporter is told the report was looked at, when it leaves the queue (not when it is put back in it).
  IF r.status = 'pending' AND p_status IS DISTINCT FROM 'pending' THEN PERFORM report_tells_reporter(p_report); END IF;
END $function$;
REVOKE ALL ON FUNCTION report_resolve(uuid, report_status, text, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION report_resolve(uuid, report_status, text, boolean) TO mokawlon_app;
