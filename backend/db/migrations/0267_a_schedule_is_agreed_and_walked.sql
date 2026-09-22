-- Up Migration

-- 0267 — batch 37 (E1–E4, E6): the payment schedule's five doors, named, and each move told.
--
-- 0060's doors carried 32 raises and not one CONSTRAINT name, so the API could have mapped
-- none of them; and none told anybody anything, while the Flutter cubit sent five notices
-- itself (`planProposed`, `planAccepted`, `stageSubmitted`, `stageApproved`, `stagePaid`).
-- The bodies are 0060's, guard for guard — every rule those comments argue for is kept and
-- the long arguments stay in 0060 — with three changes:
--
--   * every refusal is named, and the oracles collapse: a NON-PARTY gets the answer a missing
--     schedule gets (23503 `request_is_yours` on opening, `plan_missing` on drafting, accepting
--     and closing, `plan_party` on a move — with the existence check behind the party check),
--     while the OTHER party gets the real 42501 (`plan_customer`, `plan_contractor`). 0060
--     answered 42501 to a stranger and 23503 to nobody, which told a stranger which projects
--     carry a schedule; and `plan_stage_move` answered P0002 for a missing milestone.
--   * the other side is told, in the cubit's words, inside the transaction, and the ETL path
--     tells nobody (`app_is_etl()`, as every door since 0259);
--   * a redraft that changes nothing already returned early (0060); it also tells nobody —
--     «تم تعديل خطة المراحل» on an untouched save would be a lie.
--
-- Photographs (E5) are NOT on the wire in this batch: `plan_stage_move` still takes https
-- addresses, and the API passes NULL. The checked-upload version (`stage_evidence` uploads,
-- a `plan_stage_photos.upload_id` the sweep guard must learn) is its own batch.

CREATE OR REPLACE FUNCTION plan_open(p_request uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE; e engagements%ROWTYPE;
BEGIN
  IF p_request IS NULL THEN
    RAISE EXCEPTION 'opening a schedule needs a project' USING ERRCODE = '22023', CONSTRAINT = 'plan_request_required';
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_request AND deleted_at IS NULL FOR UPDATE;
  -- ONE ANSWER for not-there and not-yours (0256's shape).
  IF NOT FOUND OR (NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id()) THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF EXISTS (SELECT 1 FROM project_plans WHERE request_id = p_request) THEN
    RAISE EXCEPTION 'this project already has a payment schedule' USING ERRCODE = '23505', CONSTRAINT = 'plan_exists';
  END IF;
  -- Not on a finished, closed or deleted project (0060, `mokawlon-2f`, `mokawlon-e6`).
  SELECT * INTO e FROM engagements
   WHERE request_id = p_request AND cancelled_at IS NULL AND completed_at IS NULL;
  IF NOT FOUND OR r.status IS DISTINCT FROM 'inProgress' THEN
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
    RAISE EXCEPTION 'too_many_stages' USING ERRCODE = '23514', CONSTRAINT = 'too_many_stages';
  END IF;
  -- A finished project's schedule is a record (owner decision U).
  IF NOT app_is_etl()
     AND (SELECT r.status FROM requests r WHERE r.id = p_plan) = 'completed' THEN
    RAISE EXCEPTION 'this project is finished, and its schedule is a record now'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_finished';
  END IF;

  DROP TABLE IF EXISTS _in;
  CREATE TEMP TABLE _in ON COMMIT DROP AS
    SELECT o::smallint AS ordinal,
           coalesce(nullif(e->>'id', ''), e->>'title') AS stage_key,
           left(coalesce(nullif(e->>'title', ''), 'مرحلة'), 120) AS title,
           least(greatest(coalesce((e->>'amount')::numeric, 0), 0), 100000000) AS amount,
           nullif(e->>'dueAt', '')::date AS due_at
      FROM jsonb_array_elements(p_stages) WITH ORDINALITY AS a(e, o);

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
  INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, due_at)
  SELECT p_plan, i.ordinal, i.stage_key, i.title, i.amount, i.due_at FROM _in i
   WHERE NOT EXISTS (SELECT 1 FROM plan_stages s
                      WHERE s.plan_id = p_plan AND s.stage_key = i.stage_key);

  -- `NotificationEvents.planProposed`, to the contractor: a first draft, or a redraft that
  -- needs accepting again.
  IF app_is_etl() THEN RETURN; END IF;
  SELECT p.contractor_id INTO contractor FROM project_plans p WHERE p.request_id = p_plan;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (contractor, 'serviceRequested', 'خطة دفعات جديدة',
          CASE WHEN first_draft THEN 'أرسل لك العميل خطة مراحل ودفعات للمشروع، بانتظار موافقتك'
               ELSE 'تم تعديل خطة المراحل والدفعات، بانتظار موافقتك مرة أخرى' END,
          'request', p_plan, app_account_id(), false);
END $$;

CREATE OR REPLACE FUNCTION plan_accept(p_plan uuid, p_version bigint)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE at_ timestamptz; customer uuid; my_name text; role_ party_role := plan_role_of(p_plan);
BEGIN
  IF p_plan IS NULL THEN
    RAISE EXCEPTION 'accepting needs a schedule' USING ERRCODE = '22023', CONSTRAINT = 'plan_required';
  END IF;
  IF NOT app_is_etl() AND role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF NOT app_is_etl() AND role_ IS DISTINCT FROM 'contractor' THEN
    RAISE EXCEPTION 'a schedule is accepted by the contractor it is for'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_contractor';
  END IF;
  -- An acceptance names the schedule it is for (0060, `mokawlon-e6`).
  IF p_version IS NULL THEN
    RAISE EXCEPTION 'accepting needs the version of the schedule being accepted'
      USING ERRCODE = '22023', CONSTRAINT = 'version_required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM plan_stages WHERE plan_id = p_plan) THEN
    RAISE EXCEPTION 'there are no milestones to accept yet' USING ERRCODE = '23514', CONSTRAINT = 'plan_empty';
  END IF;
  UPDATE project_plans
     SET accepted_total = CASE WHEN accepted_by_contractor_at IS NULL THEN total_amount
                               ELSE accepted_total END,
         accepted_by_contractor_at = coalesce(accepted_by_contractor_at, now())
   WHERE request_id = p_plan AND structure_version = p_version
  RETURNING accepted_by_contractor_at INTO at_;
  IF at_ IS NULL THEN
    IF EXISTS (SELECT 1 FROM project_plans WHERE request_id = p_plan) THEN
      -- Not «changed after it was opened»: `verification_decide` raises those words UNNAMED
      -- and its test matches them (the matcher gate). Different words, and a name.
      RAISE EXCEPTION 'the schedule was redrafted since the version being accepted; review it and accept again'
        USING ERRCODE = '23514', CONSTRAINT = 'plan_changed';
    END IF;
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  -- Accepting a schedule whose milestones are already paid is what finishes it.
  PERFORM plan_recount(p_plan);

  -- `NotificationEvents.planAccepted`, to the customer.
  IF app_is_etl() THEN RETURN at_; END IF;
  SELECT r.customer_id INTO customer FROM requests r WHERE r.id = p_plan;
  SELECT coalesce(nullif(btrim(name), ''), 'المقاول') INTO my_name FROM accounts WHERE id = app_account_id();
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (customer, 'serviceRequested', 'تمت الموافقة على الخطة',
          my_name || ' وافق على خطة المراحل والدفعات', 'request', p_plan, app_account_id(), false);
  RETURN at_;
END $$;

CREATE OR REPLACE FUNCTION plan_close(p_plan uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p project_plans%ROWTYPE; role_ party_role := plan_role_of(p_plan);
BEGIN
  IF p_plan IS NULL THEN
    RAISE EXCEPTION 'closing needs a schedule' USING ERRCODE = '22023', CONSTRAINT = 'plan_required';
  END IF;
  IF NOT app_is_etl() AND role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF NOT app_is_etl() AND role_ IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'a schedule is closed by the customer who opened it'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_customer';
  END IF;
  SELECT * INTO p FROM project_plans WHERE request_id = p_plan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF p.accepted_total IS NOT NULL THEN
    RAISE EXCEPTION 'the contractor has accepted this schedule, so closing it is theirs to agree to as well'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_accepted';
  END IF;
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_plan AND s.status <> 'pending') THEN
    RAISE EXCEPTION 'a milestone on this schedule has started, and it is a record now'
      USING ERRCODE = '23514', CONSTRAINT = 'stage_started';
  END IF;
  DELETE FROM project_plans WHERE request_id = p_plan;
END $$;

CREATE OR REPLACE FUNCTION plan_stage_move(p_stage uuid, p_next stage_status, p_note text DEFAULT NULL,
                                           p_photos text[] DEFAULT NULL)
RETURNS stage_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; role_ party_role; s plan_stages%ROWTYPE; p project_plans%ROWTYPE; customer uuid; excerpt text;
BEGIN
  IF p_stage IS NULL OR p_next IS NULL THEN
    RAISE EXCEPTION 'a move needs a milestone and a status' USING ERRCODE = '22023', CONSTRAINT = 'move_required';
  END IF;
  -- The party check is here as well as in the matrix trigger (0060): a move to the status a
  -- milestone already holds does not fire the trigger. NOT FOUND is a refusal with the SAME
  -- answer as not-a-party: a stranger cannot tell a milestone that is not theirs from one
  -- that does not exist.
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
  -- Starting is on an accepted schedule (owner decision T; 0060).
  IF NOT app_is_etl() AND p_next = 'inProgress' AND s.status = 'pending'
     AND p.accepted_by_contractor_at IS NULL THEN
    RAISE EXCEPTION 'the payment schedule is accepted before a milestone starts'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_unaccepted';
  END IF;
  -- And nothing moves on a finished project (0060, `mokawlon-2f`).
  IF NOT app_is_etl()
     AND (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' THEN
    RAISE EXCEPTION 'this project is finished, and its schedule is a record now'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_finished';
  END IF;

  UPDATE plan_stages
     SET status = p_next,
         note = coalesce(left(regexp_replace(btrim(p_note), '\s+', ' ', 'g'), 280), note)
   WHERE id = p_stage;

  IF p_photos IS NOT NULL THEN
    -- Evidence is the contractor's claim (0060, `attachStagePhotos`).
    IF NOT app_is_etl() AND role_ IS DISTINCT FROM 'contractor' THEN
      RAISE EXCEPTION 'the photographs on a milestone are the contractor''s evidence'
        USING ERRCODE = '42501', CONSTRAINT = 'photos_contractor';
    END IF;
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

  -- The cubit's `_notifyStageMove`: submitted → the customer; approved and paid → the
  -- contractor; starting, and sending back, tell nobody. Only on a CHANGE of status.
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

CREATE OR REPLACE FUNCTION trg_plan_stage_move()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE role_ party_role; actor uuid := app_account_id();
BEGIN
  -- The ETL replays history rather than making a move, and keeps its own timestamp (0060).
  IF app_is_etl() THEN RETURN NEW; END IF;
  role_ := plan_role_of(NEW.plan_id);
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'only the two parties to this project may move a milestone'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_party';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM stage_transitions
                  WHERE moved_by = role_ AND from_status = OLD.status
                    AND to_status = NEW.status) THEN
    RAISE EXCEPTION 'a % may not move a milestone from % to %', role_, OLD.status, NEW.status
      USING ERRCODE = '23514', CONSTRAINT = 'stage_move_forbidden';
  END IF;
  NEW.updated_at := now();
  INSERT INTO plan_stage_events (stage_id, ordinal, from_status, to_status, moved_by, actor_id, note)
  SELECT NEW.id, coalesce(max(ordinal), 0) + 1, OLD.status, NEW.status, role_, actor,
         nullif(NEW.note, OLD.note)
    FROM plan_stage_events WHERE stage_id = NEW.id;
  RETURN NEW;
END $$;

-- A replace keeps each function's ACL; restated so the file says what the surface is.
REVOKE ALL ON FUNCTION plan_open(uuid), plan_save_structure(uuid, jsonb), plan_accept(uuid, bigint),
                       plan_close(uuid), plan_stage_move(uuid, stage_status, text, text[])
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_open(uuid), plan_save_structure(uuid, jsonb), plan_accept(uuid, bigint),
                          plan_close(uuid), plan_stage_move(uuid, stage_status, text, text[])
  TO mokawlon_app;
