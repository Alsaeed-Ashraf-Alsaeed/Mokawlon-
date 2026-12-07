-- Up Migration
-- منصة مقاولون — 0544 (pathwalk D5, the payment-plan removal's step 4): the payment plan is retired, and every row it wrote is kept.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. THE OWNER, 27 Nov 2026, first-hand: «the payemnt plan remove it , but keep the notifcations as they are». The app's half went in D3 (eb4793728) and the
-- API's in D4 (8cc514b72), so no client and no route calls a plan door any more. This takes the doors away and keeps every row (the owner, 17 Sep: delete =
-- mark only, erase nothing). The plan is pathwalk/plan-r5/D-payment-plan.md, reviewed in REVIEW-D.md.
--   * KEPT: the five tables (project_plans, plan_stages, plan_stage_photos, plan_stage_events, stage_transitions) with every row and constraint, the sequence
--     plan_structure_version_seq and the type stage_status. Readable by the owner role only, behind two walls: RLS stays enabled with NO policy, and no
--     client role (app, ro, worker) and not PUBLIC holds any privilege on them or on the sequence (REVIEW-D S1: the sequence kept the app's grant otherwise).
--   * KEPT ON PURPOSE, three triggers: plan_stage_events_append_only (the history stays append-only), uploads_hold (a kept photo's upload is never let go:
--     uploads_detached still reads plan_stage_photos), project_plans_touch (bookkeeping). Every other trigger on the five tables goes, with its function.
--   * TWO LIVE BODIES lose their plan clauses, so a kept row is inert: request_complete no longer refuses with request_plan_unpaid /
--     request_plan_unaccepted, and trg_application_approval no longer refuses an un-hire with plan_started, nor re-points a kept plan to the next contractor
--     on a re-hire (REVIEW-D S6). Each body is 0491's / 0479's as the catalogue holds it, minus those clauses and the comments that described them.
--   * REPLACING A DEFINER STRIPS ITS GRANTS here (event trigger mokawlon_functions_not_public), so request_complete is granted to the app again, as 0491 did,
--     and trg_application_approval is revoked from everyone, as 0479 did. 0544's test pins both ACLs.
--   * The notices the plan wrote stay in every inbox as they are (the owner's «keep the notifcations»); each is a serviceRequested notice that opens the project.
--   * ONE NAME PER DROP TRIGGER (REVIEW-D S3): the ETL's text witness (trigger-scan.mjs) reads one trigger per statement.
-- ROLLBACK: D4 and D5 roll back as a pair, or not at all. `box.sh rollback` swaps the API image only; an API image from before D4 (8cc514b72) would call the
-- doors this drops.

DROP TRIGGER plan_stage_move ON plan_stages;
DROP TRIGGER plan_stages_structure ON plan_stages;
DROP TRIGGER plan_totals ON plan_stages;
DROP TRIGGER project_plans_version ON project_plans;
DROP FUNCTION trg_plan_stage_move();
DROP FUNCTION trg_plan_stages_structure();
DROP FUNCTION trg_plan_totals();
DROP FUNCTION trg_project_plans_version();

CREATE OR REPLACE FUNCTION public.request_complete(p_id uuid, p_title text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests%ROWTYPE; k uuid; k_now uuid;
BEGIN
  -- Who would answer a close request: the live hire's contractor, on the caller's own project only, read before any lock.
  SELECT e.contractor_id INTO k
    FROM engagements e JOIN requests q ON q.id = e.request_id
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL
     AND (app_is_etl() OR q.customer_id = app_account_id());
  IF k IS NOT NULL THEN
    PERFORM 1 FROM accounts WHERE id = k FOR SHARE;
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked whether a project exists (0256).
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF r.status <> 'inProgress' THEN
    RAISE EXCEPTION 'only a project in progress finishes'
      USING ERRCODE = '23514', CONSTRAINT = 'request_in_progress';
  END IF;
  -- 0491: WHILE THE CONTRACTOR CAN ANSWER, THE CUSTOMER DOES NOT FINISH ALONE. The close request (0481) is the door then; this
  -- one is for a contractor who has left or is suspended. Read again under the project's lock: a contractor this door did not
  -- lock (the hire changed between the reads) is taken as live.
  IF NOT app_is_etl() THEN
    SELECT e.contractor_id INTO k_now FROM engagements e WHERE e.request_id = p_id AND e.cancelled_at IS NULL;
    IF k_now IS NOT NULL AND (k_now IS DISTINCT FROM k OR account_is_live(k_now)) THEN
      RAISE EXCEPTION 'the contractor can still answer: this project closes when both agree, so send them the close request'
        USING ERRCODE = '23514', CONSTRAINT = 'request_close_by_both';
    END IF;
  END IF;
  -- 0544: THE PAYMENT PLAN IS RETIRED (the owner, 27 Nov 2026). Its two refusals (`request_plan_unpaid`, `request_plan_unaccepted`, 0306) are gone: a kept
  -- plan row is history, and it does not hold up finishing a project.

  UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
   WHERE id = p_id;
  UPDATE engagements e SET completed_at = coalesce(e.completed_at, now())
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL;
  INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
  SELECT e.contractor_id, job_key(p_id),
         left(coalesce(nullif(btrim(coalesce(p_title, '')), ''),
                       coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                          WHERE rt.request_id = p_id ORDER BY rt.ordinal LIMIT 1), 'مشروع')), 200),
         now(), e.id
    FROM engagements e
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL
     AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
  ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
END $function$;
-- As 0491:101: the event trigger took the grant with the replacement.
GRANT EXECUTE ON FUNCTION request_complete(uuid, text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.trg_application_approval()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE req requests%ROWTYPE;
BEGIN
  SELECT * INTO req FROM requests WHERE id = NEW.request_id FOR UPDATE;

  IF NEW.status = 'approved' THEN
    -- Every rival loses, in the same breath. When this was three separate
    -- writes the app shipped every combination of them landing without the
    -- others (`users_firestore.dart:1198`).
    --
    -- NOT UNDER THE ETL (0324; rev, LB-3b). The paragraph this replaces said the rivals a loaded hire
    -- rejects would be dated migration day "if a later export carries an approved application", and
    -- that it was where the decision would be made. It is made here: the loader applies each quote's
    -- own status, in file order, which is by the contractor's phone and has nothing to do with who was
    -- hired. A rival still pending in the source, listed before the hire, loaded `rejected` at the
    -- load's clock and L10 refused the commit; listed after, it loaded `pending` beside the hire. Left
    -- alone, every quote loads with the status Firebase showed, in either order, and a pending rival is
    -- inert: `application_decide` refuses a second hire, and any hire on a project that is not open.
    --
    -- AND IT IS SAID WHY (0479): turned out by this hire, `lost_to_hire_at`, which a single «رفض» never writes; and a visit
    -- still proposed or confirmed on the quote ends with it (its door refuses a quote that is not live, so nothing else can).
    IF NOT app_is_etl() THEN
      UPDATE applications
         SET status = 'rejected', decided_at = now(), lost_to_hire_at = now(),
             visit_status = CASE WHEN visit_status IN ('proposed', 'confirmed') THEN 'none'::visit_status
                                 ELSE visit_status END
       WHERE request_id = NEW.request_id AND id <> NEW.id AND status = 'pending';
    END IF;

    UPDATE requests SET status = 'inProgress' WHERE id = req.id AND status = 'open';

    INSERT INTO engagements (request_id, application_id, customer_id, contractor_id,
                             hired_at, agreed_price, agreed_duration_days)
    VALUES (req.id, NEW.id, req.customer_id, NEW.contractor_id,
            coalesce(NEW.decided_at, now()), NEW.price, NEW.duration_days)
    ON CONFLICT (request_id, contractor_id) DO UPDATE
       SET application_id = EXCLUDED.application_id,
           -- A RE-HIRE IS A HIRE, on the deal approved this time. The row is
           -- reused, and it kept the first hire's price, duration and moment
           -- through an un-hire, a renegotiated quote and a re-hire, while the
           -- customer had knowingly hired at the new terms (`mokawlon-2f`).
           -- Whatever reads the agreed figure — a commission, a
           -- dispute — read the stale one. The view counter's
           -- shape again: a derivation written once from a source that moves.
           hired_at = EXCLUDED.hired_at, agreed_price = EXCLUDED.agreed_price,
           agreed_duration_days = EXCLUDED.agreed_duration_days,
           cancelled_at = NULL, cancelled_by = NULL, cancel_reason = NULL;
    -- 0544: a re-hire no longer re-points a kept payment plan to the new contractor (0479's UPDATE): the plan is retired (the
    -- owner, 27 Nov 2026), and a kept row is history, never rewritten.

  ELSIF OLD.status = 'approved' THEN
    -- A FINISHED HIRE IS NOT UN-HIRED. The engagement's own CHECK refused it
    -- already — completed and cancelled cannot both be set — but as «violates
    -- check constraint "engagements_check1"», which is what reached the
    -- customer (`mokawlon-e6`). Said in words.
    IF EXISTS (SELECT 1 FROM engagements e
                WHERE e.request_id = NEW.request_id AND e.contractor_id = NEW.contractor_id
                  AND e.cancelled_at IS NULL AND e.completed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'this hire is finished, and a finished project is not un-hired'
        USING ERRCODE = '23514', CONSTRAINT = 'engagement_finished';
    END IF;
    -- 0544: the payment plan's guard (`plan_started`, YOUR-STEPS item J) is gone with the plan (the owner, 27 Nov 2026): a kept
    -- plan row is history, and it does not hold up an un-hire.
    -- Cancelled, not deleted: a review written against this engagement still
    -- has to resolve, and the composite foreign key would take it with the row.
    UPDATE engagements
       -- WHO DID IT, not who owns the request. This hardcoded the customer, so
       -- when a contractor un-approved their own quote the record said the
       -- customer had cancelled (2f, 90). The status lock now stops that route,
       -- and this makes the record true for any caller that remains: the
       -- deciding customer through `application_decide`, the moderator, or — with
       -- no session, on the owner or ETL path — the customer, as before.
       SET cancelled_at = now(), cancelled_by = coalesce(app_account_id(), req.customer_id),
           cancel_reason = 'the quote was un-approved'
     WHERE request_id = NEW.request_id AND contractor_id = NEW.contractor_id
       AND cancelled_at IS NULL;
    UPDATE requests SET status = 'open'
     WHERE id = req.id AND status = 'inProgress'
       AND NOT EXISTS (SELECT 1 FROM applications a
                        WHERE a.request_id = req.id AND a.status = 'approved');
  END IF;
  RETURN NULL;
END $function$;
-- As 0479:193: a trigger's function is nobody's to call.
REVOKE ALL ON FUNCTION trg_application_approval() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- The doors (0060, 0267, 0268, 0381, 0385, 0386) and the recount the totals trigger called.
DROP FUNCTION plan_open(uuid);
DROP FUNCTION plan_save_structure(uuid, jsonb);
DROP FUNCTION plan_accept(uuid, bigint);
DROP FUNCTION plan_close(uuid);
DROP FUNCTION plan_close_ask(uuid);
DROP FUNCTION plan_close_withdraw(uuid);
DROP FUNCTION plan_close_answer(uuid, boolean, text);
DROP FUNCTION plan_stage_move(uuid, stage_status, text, text[]);
DROP FUNCTION plan_stage_photos_set(uuid, uuid[]);
DROP FUNCTION plan_recount(uuid);

-- The reads: the five policies (stage_transitions' was USING true), the board view, then the party check the policies called.
DROP POLICY project_plans_party ON project_plans;
DROP POLICY plan_stages_party ON plan_stages;
DROP POLICY plan_stage_photos_party ON plan_stage_photos;
DROP POLICY plan_stage_events_party ON plan_stage_events;
DROP POLICY stage_transitions_read ON stage_transitions;
DROP VIEW plan_board;
DROP FUNCTION plan_role_of(uuid);
REVOKE ALL ON TABLE project_plans, plan_stages, plan_stage_photos, plan_stage_events, stage_transitions
  FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;
REVOKE ALL ON SEQUENCE plan_structure_version_seq FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;

-- A partial index for a due-date reminder nothing issues (0060), decided in the plan: it goes. The foreign-key indexes stay with the keys.
DROP INDEX plan_stages_due;
