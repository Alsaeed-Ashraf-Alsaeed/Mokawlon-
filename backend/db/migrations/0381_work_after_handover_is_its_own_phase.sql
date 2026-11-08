-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0381 — G6 (owner, 7 Nov, first-hand: "Additions as own phase"): work agreed after a project is handed over is its
-- own phase on the same payment schedule, «أعمال إضافية بعد التسليم».
--
-- Before this a finished project's schedule took no edit at all (owner decision U, `plan_finished` in 0060 and 0267),
-- so work asked for after the handover had no record and no payment on the product. The owner's answer keeps U for
-- everything that was there at the handover: those milestones, and what was paid on them, are the record and never
-- change. The customer adds NEW milestones after them; only those start, are approved and are paid, through the same
-- doors, the same matrix and the same acceptance as any milestone.
--
--   * `plan_stages.after_handover` says which phase a milestone is in. Only `plan_save_structure` writes it: a
--     milestone it inserts while the project is completed is an addition. No door takes it from a client.
--   * `plan_save_structure` on a completed project: every milestone of the handover (after_handover false) must come
--     back unchanged — the same place, title, amount and date — and every addition after the last of them
--     (`handover_kept`). Additions are drafted, redrafted and removed by the ordinary rules, and each redraft clears
--     the contractor's acceptance as any redraft does. The contractor's notice says what it is.
--   * `plan_open` on a completed project opens a schedule of additions alone, when the hire stands finished (completed,
--     not cancelled). A project finished without a schedule otherwise had nowhere to put the extra work.
--   * `plan_stage_move` and `plan_stage_photos_set` on a completed project act only on an addition; any other
--     milestone still answers `plan_finished` / 'finished'.
--
-- What does NOT change, and why it is right as it stands:
--   * `plan_recount`: the plan's `completed_at` goes back to NULL while an addition is unpaid and is set again when
--     the last is paid. The REQUEST stays completed (the recount moves it only from inProgress), the hire's
--     completed_at is a coalesce, and the job credit is ON CONFLICT DO NOTHING — so the contractor's public count,
--     the reviews and «مكتمل» are untouched by the extra work. `mokawlon-2f` once measured this flip-off-and-on as a
--     hole (0060's "a finished project's schedule is a record" test); it was one only while nothing said which
--     milestones were the handover's. They now say so, and stay frozen.
--   * `request_complete` is not reachable on a completed project, so it never reads the additions.
--
-- The bodies are the latest of each — 0267's plan_open, 0268's plan_save_structure and plan_stage_move, 0376's
-- plan_stage_photos_set — change for change as listed. 0304's LATER chain declares the photos door's one added text.

-- Up Migration

ALTER TABLE plan_stages ADD COLUMN after_handover boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN plan_stages.after_handover IS
  'G6 (0381): a milestone added after the project was completed — «أعمال إضافية بعد التسليم». Written by plan_save_structure alone.';

CREATE OR REPLACE FUNCTION plan_open(p_request uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE; e engagements%ROWTYPE;
BEGIN
  IF p_request IS NULL THEN
    RAISE EXCEPTION 'opening a schedule needs a project' USING ERRCODE = '22023', CONSTRAINT = 'plan_request_required';
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_request AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR (NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id()) THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF EXISTS (SELECT 1 FROM project_plans WHERE request_id = p_request) THEN
    RAISE EXCEPTION 'this project already has a payment schedule' USING ERRCODE = '23505', CONSTRAINT = 'plan_exists';
  END IF;
  -- A contractor working on it, or (G6) the contractor who finished it, for the work after the handover.
  SELECT * INTO e FROM engagements
   WHERE request_id = p_request AND cancelled_at IS NULL
     AND ((r.status = 'inProgress' AND completed_at IS NULL) OR (r.status = 'completed' AND completed_at IS NOT NULL))
   ORDER BY completed_at DESC NULLS FIRST LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'a payment schedule belongs to a project with a contractor working on it'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_needs_hire';
  END IF;
  INSERT INTO project_plans (request_id, contractor_id, engagement_id)
  VALUES (p_request, e.contractor_id, e.id);
  RETURN p_request;
END $$;

CREATE OR REPLACE FUNCTION plan_save_structure(p_plan uuid, p_stages jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; first_draft boolean; contractor uuid; role_ party_role := plan_role_of(p_plan);
  handed boolean;  -- G6: the project is completed, so what is saved now is work after the handover
BEGIN
  -- A NON-PARTY IS TOLD «no such schedule» (23503), the same answer as a schedule that does not
  -- exist — the party check answered 42501 for both and 23503 for neither, which told a
  -- stranger which projects carry a schedule. The other party gets the real refusal.
  IF NOT app_is_etl() AND role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF NOT app_is_etl() AND role_ IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'drafting the schedule belongs to the customer' USING ERRCODE = '42501', CONSTRAINT = 'plan_customer';
  END IF;
  -- A NULL list is not an empty schedule (0060, `mokawlon-90`).
  IF p_plan IS NULL OR p_stages IS NULL THEN
    RAISE EXCEPTION 'a plan and a list of milestones are both required'
      USING ERRCODE = '22023', CONSTRAINT = 'stages_required';
  END IF;
  IF jsonb_typeof(p_stages) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'the schedule is a list of milestones' USING ERRCODE = '22023', CONSTRAINT = 'stages_list';
  END IF;
  n := jsonb_array_length(p_stages);
  IF n < 1 THEN
    RAISE EXCEPTION 'a schedule has at least one milestone; to drop the schedule, close it'
      USING ERRCODE = '23514', CONSTRAINT = 'stages_min';
  END IF;
  IF n > 30 THEN
    -- A sentence, not the name again: of 36 named raises in 0267 this was the one whose message
    -- was its own constraint, and 0050 records why these doors speak in words (c8, batch 37).
    RAISE EXCEPTION 'a schedule has thirty milestones at most' USING ERRCODE = '23514', CONSTRAINT = 'too_many_stages';
  END IF;
  -- A finished project's schedule is a record (owner decision U) — what was there at the handover. G6: what comes
  -- after it is drafted here, as additions.
  handed := NOT app_is_etl() AND (SELECT r.status FROM requests r WHERE r.id = p_plan) = 'completed';

  DROP TABLE IF EXISTS _in;
  CREATE TEMP TABLE _in ON COMMIT DROP AS
    SELECT o::smallint AS ordinal,
           coalesce(nullif(e->>'id', ''), e->>'title') AS stage_key,
           left(coalesce(nullif(e->>'title', ''), 'مرحلة'), 120) AS title,
           least(greatest(coalesce((e->>'amount')::numeric, 0), 0), 100000000) AS amount,
           nullif(e->>'dueAt', '')::date AS due_at
      FROM jsonb_array_elements(p_stages) WITH ORDINALITY AS a(e, o);

  -- G6: every milestone of the handover comes back as it is, in its place, and every other one comes after them.
  IF handed AND (
       EXISTS (SELECT 1 FROM plan_stages s
                WHERE s.plan_id = p_plan AND NOT s.after_handover
                  AND NOT EXISTS (SELECT 1 FROM _in i
                                   WHERE i.stage_key = s.stage_key AND i.ordinal = s.ordinal AND i.title = s.title
                                     AND round(i.amount, 2) = s.amount AND i.due_at IS NOT DISTINCT FROM s.due_at))
    OR EXISTS (SELECT 1 FROM _in i
                WHERE NOT EXISTS (SELECT 1 FROM plan_stages s
                                   WHERE s.plan_id = p_plan AND NOT s.after_handover AND s.stage_key = i.stage_key)
                  AND i.ordinal <= (SELECT coalesce(max(s.ordinal), 0) FROM plan_stages s
                                     WHERE s.plan_id = p_plan AND NOT s.after_handover))) THEN
    RAISE EXCEPTION 'the milestones of a finished project stay as they were handed over; extra work is added after them'
      USING ERRCODE = '23514', CONSTRAINT = 'handover_kept';
  END IF;

  IF EXISTS (SELECT 1 FROM plan_stages s
              WHERE s.plan_id = p_plan AND s.status <> 'pending'
                AND NOT EXISTS (SELECT 1 FROM _in i WHERE i.stage_key = s.stage_key)) THEN
    RAISE EXCEPTION 'a milestone that has been started cannot be removed'
      USING ERRCODE = '23514', CONSTRAINT = 'stage_started_kept';
  END IF;
  -- Nor rewritten (0060, `mokawlon-90`): what a started milestone was worth is a dispute.
  IF EXISTS (SELECT 1 FROM plan_stages s JOIN _in i ON i.stage_key = s.stage_key
              WHERE s.plan_id = p_plan AND s.status <> 'pending'
                AND (s.amount IS DISTINCT FROM round(i.amount, 2)
                     OR s.title IS DISTINCT FROM i.title
                     OR s.due_at IS DISTINCT FROM i.due_at)) THEN
    RAISE EXCEPTION 'a milestone that has been started keeps the amount, title and date it was started with'
      USING ERRCODE = '23514', CONSTRAINT = 'stage_started_frozen';
  END IF;

  -- A save that changes nothing is not a redraft (0060, `mokawlon-e6`) — and tells nobody.
  IF NOT EXISTS (SELECT stage_key, ordinal, title, round(amount, 2), due_at FROM _in
                 EXCEPT
                 SELECT stage_key, ordinal, title, amount, due_at
                   FROM plan_stages WHERE plan_id = p_plan)
     AND NOT EXISTS (SELECT stage_key, ordinal, title, amount, due_at
                       FROM plan_stages WHERE plan_id = p_plan
                     EXCEPT
                     SELECT stage_key, ordinal, title, round(amount, 2), due_at FROM _in) THEN
    RETURN;
  END IF;
  first_draft := NOT EXISTS (SELECT 1 FROM plan_stages WHERE plan_id = p_plan);

  -- The acceptance goes first (0060: the statement is inert beside `trg_plan_stages_structure`,
  -- and that trigger is the surface — read the argument there before editing either).
  UPDATE project_plans
     SET accepted_by_contractor_at = NULL, structure_version = nextval('plan_structure_version_seq')
   WHERE request_id = p_plan;

  DELETE FROM plan_stages s WHERE s.plan_id = p_plan
     AND NOT EXISTS (SELECT 1 FROM _in i WHERE i.stage_key = s.stage_key);
  UPDATE plan_stages s SET ordinal = i.ordinal, title = i.title,
                           amount = i.amount, due_at = i.due_at
    FROM _in i WHERE s.plan_id = p_plan AND s.stage_key = i.stage_key;
  INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, due_at, after_handover)
  SELECT p_plan, i.ordinal, i.stage_key, i.title, i.amount, i.due_at, handed FROM _in i
   WHERE NOT EXISTS (SELECT 1 FROM plan_stages s
                      WHERE s.plan_id = p_plan AND s.stage_key = i.stage_key);

  -- `NotificationEvents.planProposed`, to the contractor: a first draft, or a redraft that
  -- needs accepting again.
  IF app_is_etl() THEN RETURN; END IF;
  SELECT p.contractor_id INTO contractor FROM project_plans p WHERE p.request_id = p_plan;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (contractor, 'serviceRequested', 'خطة دفعات جديدة',
          CASE WHEN handed THEN 'أضاف العميل أعمالاً إضافية بعد التسليم، بانتظار موافقتك'
               WHEN first_draft THEN 'أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك'
               ELSE 'تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى' END,
          'request', p_plan, app_account_id(), false);
END $$;

CREATE OR REPLACE FUNCTION plan_stage_move(p_stage uuid, p_next stage_status, p_note text DEFAULT NULL,
                                           p_photos text[] DEFAULT NULL)
RETURNS stage_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; role_ party_role; s plan_stages%ROWTYPE; p project_plans%ROWTYPE; customer uuid; excerpt text;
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
  SELECT * INTO p FROM project_plans WHERE request_id = s.plan_id;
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
         note = coalesce(left(regexp_replace(btrim(p_note), '\s+', ' ', 'g'), 280), note)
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
  END IF;
  RETURN p_next;
END $$;

-- G6: the finished check reads the milestone's phase, so an addition's evidence goes in as any milestone's does.
CREATE OR REPLACE FUNCTION plan_stage_photos_set(p_stage uuid, p_uploads uuid[], OUT outcome text, OUT photos integer)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); s plan_stages%ROWTYPE; role_ party_role;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_stage IS NULL OR p_uploads IS NULL THEN
    RAISE EXCEPTION 'a milestone and a list of pictures are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  IF cardinality(p_uploads) > 6 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The milestone, and the caller's role on its plan. Not a party, or no such milestone: ONE
  -- answer, so this cannot be asked whose a milestone is.
  SELECT * INTO s FROM plan_stages WHERE id = p_stage FOR UPDATE;
  IF FOUND THEN role_ := plan_role_of(s.plan_id); END IF;
  IF role_ IS NULL THEN outcome := 'unknown'; RETURN; END IF;
  -- Evidence is the contractor's claim (0060, `attachStagePhotos`): a customer who could write
  -- it could manufacture proof of work they then approved.
  IF role_ <> 'contractor' THEN outcome := 'not_the_contractor'; RETURN; END IF;
  -- A finished project's schedule is a record (0060, owner decision U).
  IF (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' AND NOT s.after_handover THEN
    outcome := 'finished'; RETURN;
  END IF;
  -- So is a milestone the customer approved or paid on (0314): the photographs they accepted it on
  -- are what a dispute about it will look at, and the contractor can no longer replace or remove them.
  IF s.status IN ('approved', 'paid') THEN outcome := 'evidence_frozen'; RETURN; END IF;
  IF cardinality(p_uploads) <> cardinality(ARRAY(SELECT DISTINCT unnest(p_uploads))) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  -- Every picture checked BEFORE anything is written: mine, evidence, completed, not let go.
  IF EXISTS (
    SELECT 1 FROM unnest(p_uploads) AS want(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want.id AND u.account_id = me AND u.kind = 'stage_evidence'
          AND u.completed_at IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM plan_stage_photos i WHERE i.stage_id = p_stage AND i.upload_id IS NOT NULL);
  DELETE FROM plan_stage_photos WHERE stage_id = p_stage;
  -- `url` carries the object KEY: a private object has no address until the API signs one.
  INSERT INTO plan_stage_photos (stage_id, ordinal, url, upload_id, added_by)
  SELECT p_stage, w.n::smallint, u.object_key, u.id, me
    FROM unnest(p_uploads) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  outcome := 'set';
  -- NOTIFY-ALL B4 (0376): the customer is told of new proof on a milestone — once a quarter hour per milestone (its
  -- title is in the body), so a contractor arranging six pictures in six saves is one notice, and a second milestone's
  -- pictures are their own. A save that leaves none is not proof added. (`photos` is this door's own count, set just
  -- above; NULL would be no pictures.)
  IF photos IS NOT NULL AND photos > 0 THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT r.customer_id, 'serviceRequested', 'صور جديدة لمرحلة في مشروعك', t.body, 'request', s.plan_id, me, false
      FROM requests r,
           (SELECT 'أضاف المقاول صورًا لمرحلة "' || CASE WHEN length(s.title) > 40 THEN left(s.title, 40) || '...' ELSE s.title END || '".' AS body) t
     WHERE r.id = s.plan_id AND r.customer_id <> me
       AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = r.customer_id AND n.actor_id = me AND n.title = 'صور جديدة لمرحلة في مشروعك'
                        AND n.body = t.body AND n.target_id = s.plan_id AND n.created_at > now() - interval '15 minutes');
  END IF;
END $function$;

-- A replace keeps each function's ACL, but the event trigger `mokawlon_functions_not_public` takes a definer's EXECUTE
-- from the app on every CREATE OR REPLACE (0314): restated, the app only, as 0267 and 0376 left them.
REVOKE ALL ON FUNCTION plan_open(uuid), plan_save_structure(uuid, jsonb),
                       plan_stage_move(uuid, stage_status, text, text[]), plan_stage_photos_set(uuid, uuid[])
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_open(uuid), plan_save_structure(uuid, jsonb),
                          plan_stage_move(uuid, stage_status, text, text[]), plan_stage_photos_set(uuid, uuid[])
  TO mokawlon_app;
