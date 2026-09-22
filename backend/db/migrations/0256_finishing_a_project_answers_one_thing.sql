-- منصة مقاولون — finishing a project answers one thing, and every refusal has a name.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- D6/D7. `request_complete` has existed since 0040 and NOTHING HAS EVER CALLED IT — batch 29
-- is the route, and giving it one makes two things reachable that were not.
--
-- ## 1. IT TOLD A STRANGER WHICH PROJECT IDS ARE REAL
--
-- Measured, as a signed-in account that owns nothing:
--
--     a project that EXISTS but is not mine   ->  42501
--     a project that does not exist           ->  23503
--
-- Two codes, so a caller could walk uuids and learn which ones are projects. Every other door
-- in this family collapses that deliberately — `listing_withdraw`, `property_withdraw`,
-- `ad_withdraw` and all three `*_review` doors answer `unknown` to both, and 0244 made the
-- listings decision door do the same after batch 23. This one predates the rule and never got
-- it, because nothing could call it.
--
-- Both now raise 23503 with the same words and the same `CONSTRAINT`.
--
-- ## 2. AND EVERY REFUSAL NOW CARRIES A NAME, so a caller need not read English
--
-- The API maps no PostgreSQL error codes at all — measured, there is no `23503` anywhere in
-- `backend/api/src`. So a raise that reaches a route unhandled is a 500, and core has to
-- catch each refusal and name it. Matching on the MESSAGE would be a denylist over spellings
-- (batch 22), so each raise carries `CONSTRAINT` the way 0250 gave the licence rule a name:
--
--     request_is_yours          no such project, or not the caller's — ONE answer, 404
--     request_in_progress       only a project in progress finishes
--     request_plan_unpaid       a milestone is still unpaid
--     request_plan_unaccepted   the plan has not finished
--
-- None of these is a row in `pg_constraint` and a test asserts they are not, which doubles as
-- a collision detector (batch 25).
--
-- ## THE BODY IS 0040'S, TRANSFORMED RATHER THAN RETYPED
--
-- Five substitutions, each asserted to occur exactly once, and the installed `prosrc` diffed
-- against this file afterwards. That matters more here than anywhere it has been used before:
-- this function carries TWO findings from other sessions in its own comments — `mokawlon-e6`
-- on a plan whose milestones were unpaid, and `mokawlon-2f` on a plan shrunk to make them
-- disappear — and a restatement that lost either would undo a HIGH.
--
-- THE SIGNATURE IS UNCHANGED, on purpose. `CREATE OR REPLACE`, not DROP: the family answers
-- an outcome rather than raising, and this one does not, because changing the signature of a
-- function I cannot prove has no binder is the hazard `mokawlon-a0` named in batch 25. I CAN
-- prove it here — no database body calls it, comments stripped — and the proof is worth
-- stating rather than relying on:
--
--     WITH b AS (SELECT proname, regexp_replace(prosrc, '--[^\n]*', '', 'g') AS src
--                  FROM pg_proc WHERE proname <> 'request_complete')
--     SELECT proname FROM b WHERE src ~ '\mrequest_complete\M';     ->  0 rows
--
-- The UNSTRIPPED version of that query returns `plan_recount`, which only MENTIONS the name in
-- a comment. That is the same false positive the sweep-guard query had in batch 25, found the
-- same way and worth leaving here as the reason the strip is not optional.
--
-- Given the proof, the signature could have changed. It did not, because nothing needs it to:
-- named refusals give core everything an outcome would.

-- Up Migration

CREATE OR REPLACE FUNCTION request_complete(p_id uuid, p_title text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE;
BEGIN
  SELECT * INTO r FROM requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked whether a project exists. It said 42501 here and
    -- 23503 above, which told a stranger the difference between an id that is somebody
    -- else's and an id that is nobody's — the oracle every other door in this family
    -- collapses. Same code, same words, same `CONSTRAINT`.
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF r.status <> 'inProgress' THEN
    RAISE EXCEPTION 'only a project in progress finishes'
      USING ERRCODE = '23514', CONSTRAINT = 'request_in_progress';
  END IF;
  -- A PLAN IS THE COMPLETION DOOR WHEN THERE IS ONE. This button is for the
  -- hire that never had a payment schedule; `plan_recount` finishes the one
  -- that did, when its last milestone is paid. They disagreed, and this door
  -- won. Measured with three milestones, one paid (100,000 of 300,000):
  --
  --     request_complete  -> accepted
  --     request completed, engagement completed, one jobs-done credit
  --     plan paid 100000 of 300000, completed_at NULL
  --     the contractor then starts milestone 2 on the «completed» project -> accepted
  --
  -- The hire and the contractor's public count said finished while the plan
  -- said 200,000 was still owed, and the customer had closed out the job — and
  -- opened the review — before paying the rest. It refuses on a milestone that
  -- is not `paid`, not on the existence of a plan, so an empty plan header does
  -- not strand a lump-sum hire. One tap away from the commit that granted this
  -- function to the app, which is this one. (`mokawlon-e6`.)
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_id AND s.status <> 'paid') THEN
    RAISE EXCEPTION 'this project has a payment plan with milestones still to pay; it finishes when the last one is paid'
      USING ERRCODE = '23514', CONSTRAINT = 'request_plan_unpaid';
  END IF;
  -- AND A PLAN THAT HAS NOT FINISHED IS NOT FINISHED BY THIS BUTTON. The check
  -- above asks only whether a milestone is unpaid, and after a shrink none is.
  -- A customer who had paid 100,000 of 300,000 deleted the rest; the plan
  -- rightly refused to complete on that, because the contractor had not agreed
  -- to the smaller schedule; and then «تم إنجاز المشروع» completed the request,
  -- the hire and the credit anyway, 200,000 short (`mokawlon-2f`, HIGH). Two
  -- copies of «may this job finish», disagreeing. So once a plan has
  -- milestones the plan is the completion path: a plan that met its rule has
  -- already completed the request, and this door then answers «only a project
  -- in progress finishes». An empty header still lets a lump-sum hire finish.
  IF EXISTS (SELECT 1 FROM project_plans p
              WHERE p.request_id = p_id AND p.completed_at IS NULL
                AND EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p.request_id)) THEN
    RAISE EXCEPTION 'this project''s payment plan has not finished: the contractor has not accepted the schedule as it now stands'
      USING ERRCODE = '23514', CONSTRAINT = 'request_plan_unaccepted';
  END IF;

  UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
   WHERE id = p_id;
  UPDATE engagements e SET completed_at = coalesce(e.completed_at, now())
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL;
  INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
  SELECT e.contractor_id, job_key(p_id),
         left(coalesce(nullif(btrim(coalesce(p_title, '')), ''), r.details), 200),
         now(), e.id
    FROM engagements e
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL
     AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
  ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
END $$;
-- Restated: a function can come back from a replace without its grants (batch 5e).
GRANT EXECUTE ON FUNCTION request_complete(uuid, text) TO mokawlon_app, mokawlon_worker;

-- ---------------------------------------------------------------------------------------
-- D7 — the customer takes their project down.
--
-- The fourth withdrawal door, and it IS one of the family: same body, same answers, the
-- ownership column the only difference (`customer_id`). It joins the three-way pin.
--
-- SOFT, like its siblings: applications, negotiation rounds and an engagement may hang off
-- this row, and a hard delete would cascade a contractor's work away. `requests_board`
-- already filters nothing on `deleted_at` — the board filters on status — so the withdrawal
-- also has to leave the project off it, which `deleted_at` does through every core reader.
-- ---------------------------------------------------------------------------------------
CREATE FUNCTION request_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a request id is required' USING ERRCODE = '22023';
  END IF;
  -- The project first and locked: one lock order everywhere (0223).
  SELECT customer_id INTO mine FROM requests
   WHERE id = p_id AND customer_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- THE PHOTOGRAPHS GO FIRST, both galleries, and the rows lose their claim — or the sweep's
  -- guard would hold the objects alive against the detach that was just made (0254).
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM request_photos i
                 WHERE i.request_id = p_id AND i.upload_id IS NOT NULL)
     AND detached_at IS NULL;
  UPDATE request_photos SET upload_id = NULL WHERE request_id = p_id;

  UPDATE requests SET deleted_at = now() WHERE id = p_id;
  RETURN 'withdrawn';
END $$;

REVOKE ALL ON FUNCTION request_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_withdraw(uuid) TO mokawlon_app;

-- The door is soft BECAUSE a hard delete cascades applications, rounds and an engagement
-- away. Same shape as 0242, 0248 and 0252.
REVOKE DELETE ON requests FROM mokawlon_app;

UPDATE app_write_surface
   SET del = false,
       why = 'a customer edits their own project; status is locked and the lifecycle is '
             || 'request_review, request_complete and request_withdraw (0256) because a hard '
             || 'delete cascades a contractor''s applications away'
 WHERE table_name = 'requests';
