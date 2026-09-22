-- Up Migration

-- 0268 — batch 38 (E5): a milestone's photographs are pictures the contractor uploaded.
--
-- `plan_stage_photos.url` was free text checked to begin with `https://` (0060, `mokawlon-2f`),
-- and `plan_stage_move` took the list. From here the evidence comes from the caller's own
-- completed `stage_evidence` uploads — the PRIVATE kind (0230: `stages/<account>/…`, never
-- served anonymously; a party reaches it through a signed GET from the API) — `upload_id`
-- records which, and THE SWEEP'S GUARD GAINS ITS SEVENTH MEMBER (`backend/db/README.md`).
--
-- Not a fifth member of the photo-door family pin (0254 says why the fourth was not): this
-- door is keyed by the MILESTONE, the caller is a ROLE on the plan rather than an owner
-- column, and the picture is private, so `url` records the object KEY and not an address.
-- What it keeps from the family, deliberately: the caller is derived inside, the parent is
-- located first and by party, a row that is not the caller's answers `unknown`, every picture
-- is checked before anything is written, and the pictures that fall out are DETACHED.
--
-- And `plan_stage_move` stops taking photographs from the app: with a checked door beside
-- it, an https-checked list is a second, weaker door to the same rows. The ETL keeps it —
-- a legacy stage's Firebase addresses are loaded that way, with no upload behind them.

ALTER TABLE plan_stage_photos ADD COLUMN upload_id uuid REFERENCES uploads ON DELETE SET NULL;
-- The child side of a foreign key is never indexed automatically (0254).
CREATE INDEX plan_stage_photos_upload ON plan_stage_photos (upload_id);

-- A CASCADE THAT COULD FAIL, measured. A photo row now has THREE paths out of an account
-- delete: its stage (accounts → requests → project_plans → plan_stages → this row, CASCADE),
-- its upload (accounts → uploads → SET NULL here) and `added_by` (accounts → SET NULL here).
-- When the CUSTOMER is deleted and a row on their project carries their own upload and their
-- own `added_by`, the SET NULL updates land on the row while its stage is mid-cascade, the
-- update's re-check of `stage_id` finds no stage, and the whole delete fails with 23503:
--
--     customer's upload + added_by customer, delete the customer (alone or with others)  FAILS
--     contractor's upload + added_by contractor, either delete                            ok
--     legacy row (no upload), added_by contractor                                         ok
--     the failing shape with this constraint DEFERRABLE INITIALLY DEFERRED                ok
--
-- The door below writes only the contractor's upload with the contractor's `added_by`, so
-- the failing shape is not one it produces — it was reached by a mutant that let the customer
-- attach, and it left a fixture nobody could delete. Deferred, the re-check runs at commit,
-- when the row is gone with its stage. Same instrument as `plan_stages`' ordinal (0060).
ALTER TABLE plan_stage_photos ALTER CONSTRAINT plan_stage_photos_stage_id_fkey DEFERRABLE INITIALLY DEFERRED;

-- THE GUARD IS A LIST (0238, README). Seventh member; `0246_property_photos.test.mjs` walks
-- every column referencing `uploads` and asks that the guard name it in a CLAUSE.
CREATE OR REPLACE FUNCTION uploads_detached(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.object_key FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM sponsored_ad_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM request_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM plan_stage_photos i WHERE i.upload_id = u.id)
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- THE WHOLE SET, replaced: the app's screen sends the evidence as it now stands (Firebase's
-- `attachStagePhotos` wrote `{...stage, photos}` the same way).
CREATE FUNCTION plan_stage_photos_set(p_stage uuid, p_uploads uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); s plan_stages%ROWTYPE; role_ party_role;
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
  IF (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' THEN
    outcome := 'finished'; RETURN;
  END IF;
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

  -- The ones that are going let their objects go, unless the same picture is being kept.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM plan_stage_photos i
                 WHERE i.stage_id = p_stage AND i.upload_id IS NOT NULL
                   AND NOT (i.upload_id = ANY (p_uploads)))
     AND detached_at IS NULL;
  DELETE FROM plan_stage_photos WHERE stage_id = p_stage;
  -- `url` carries the object KEY: a private object has no address until the API signs one.
  INSERT INTO plan_stage_photos (stage_id, ordinal, url, upload_id, added_by)
  SELECT p_stage, w.n::smallint, u.object_key, u.id, me
    FROM unnest(p_uploads) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

-- The move no longer carries photographs for the app. Body is 0267's with one refusal added.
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

-- 0267's `plan_save_structure`, one message changed (c8's finding on batch 37): `too_many_stages`
-- was the one raise in the schema whose message is its own constraint name. Body otherwise 0267's.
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
    -- A sentence, not the name again: of 36 named raises in 0267 this was the one whose message
    -- was its own constraint, and 0050 records why these doors speak in words (c8, batch 37).
    RAISE EXCEPTION 'a schedule has thirty milestones at most' USING ERRCODE = '23514', CONSTRAINT = 'too_many_stages';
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

UPDATE app_write_surface
   SET why = 'the contractor''s evidence, attached through plan_stage_photos_set as checked stage_evidence uploads (0268); the loader''s legacy addresses through plan_stage_move'
 WHERE table_name = 'plan_stage_photos';

REVOKE ALL ON FUNCTION plan_stage_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_photos_set(uuid, uuid[]) TO mokawlon_app;
REVOKE ALL ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]), plan_save_structure(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]), plan_save_structure(uuid, jsonb) TO mokawlon_app;
-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
