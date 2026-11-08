-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0385 — E7 (owner, 8 Nov, first-hand to main2: "the contractor should accept it otherwise it should be the same"): a
-- payment schedule the contractor has agreed to is deleted only with the contractor's agreement.
--
-- E6 (0376's plan_close) lets the customer delete a schedule alone while nobody has agreed to it and nothing has
-- started. Once the contractor accepts, `accepted_total` is written, and a redraft keeps it (it is the agreed floor,
-- 0306), so plan_close refuses (`plan_accepted`) from then on — its own words already said closing it "is theirs to agree
-- to as well", and there was no door for that. This is that door, in three:
--
--   * `plan_close_ask` — the customer asks, on a schedule the contractor accepted, with every milestone pending. The
--     contractor is told. Asking twice is the same ask, and tells nobody again.
--   * `plan_close_withdraw` — the customer takes the ask back. The contractor is told, when there was one.
--   * `plan_close_answer` — the contractor agrees, and the schedule is deleted as plan_close deletes it, or refuses, and
--     the ask is cleared and nothing else changes. The customer is told either way (NOTIFY-ALL: whoever it affects).
--
-- WHILE AN ASK STANDS NO MILESTONE MOVES (`plan_close_asked`). An ask needs every milestone pending, and a pending
-- milestone's only move is the contractor's start, so this keeps the schedule all-pending until the ask is answered —
-- the contractor answers first, rather than starting work on a schedule the customer asked to drop. The two doors meet
-- on the plan row: plan_stage_move now takes it FOR UPDATE before the milestone, as plan_save_structure and plan_close
-- already do, so an ask and a start cannot each see the other's state as it was before.
--
-- What does NOT change: a never-accepted schedule is still the customer's alone to delete (plan_close, E6); a redraft
-- (plan_save_structure) and an acceptance (plan_accept) leave the ask standing — the question is the whole schedule's.
-- Nothing reads more: the ask is one column on the row both clients already read (E1).

-- Up Migration

ALTER TABLE project_plans ADD COLUMN close_asked_at timestamptz;
-- An ask exists only on a schedule the contractor agreed to: a never-accepted one is deleted by plan_close instead.
ALTER TABLE project_plans ADD CONSTRAINT project_plans_close_ask_agreed
  CHECK (close_asked_at IS NULL OR accepted_total IS NOT NULL);
COMMENT ON COLUMN project_plans.close_asked_at IS
  'E7 (0385): when the customer asked to delete this agreed schedule; NULL when nobody asks. Only plan_close_ask sets '
  'it; plan_close_withdraw and a refusing plan_close_answer clear it; an agreeing answer deletes the row.';

CREATE FUNCTION plan_close_ask(p_plan uuid) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p project_plans%ROWTYPE; role_ party_role := plan_role_of(p_plan);
BEGIN
  IF p_plan IS NULL THEN
    RAISE EXCEPTION 'asking needs a schedule' USING ERRCODE = '22023', CONSTRAINT = 'plan_required';
  END IF;
  -- A non-party is told what a missing schedule answers (0306); the other party gets the real refusal.
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF role_ IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'a schedule is closed by the customer who opened it' USING ERRCODE = '42501', CONSTRAINT = 'plan_customer';
  END IF;
  SELECT * INTO p FROM project_plans WHERE request_id = p_plan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF p.accepted_total IS NULL THEN
    RAISE EXCEPTION 'nobody has agreed to this schedule, so the customer closes it alone'
      USING ERRCODE = '23514', CONSTRAINT = 'plan_never_accepted';
  END IF;
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_plan AND s.status <> 'pending') THEN
    RAISE EXCEPTION 'a milestone on this schedule has started, and it is a record now'
      USING ERRCODE = '23514', CONSTRAINT = 'stage_started';
  END IF;
  IF p.close_asked_at IS NOT NULL THEN RETURN p.close_asked_at; END IF;
  UPDATE project_plans SET close_asked_at = now() WHERE request_id = p_plan RETURNING close_asked_at INTO p.close_asked_at;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p.contractor_id, 'serviceRequested', 'طلب حذف خطة الدفعات',
          'يطلب العميل حذف خطة المراحل والدفعات، بانتظار موافقتك', 'request', p_plan, app_account_id(), false);
  RETURN p.close_asked_at;
END $$;
COMMENT ON FUNCTION plan_close_ask(uuid) IS
  'E7 (0385): the customer asks to delete a schedule the contractor agreed to, every milestone pending; the contractor '
  'is told. A second ask returns the first one''s time and tells nobody.';

CREATE FUNCTION plan_close_withdraw(p_plan uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p project_plans%ROWTYPE; role_ party_role := plan_role_of(p_plan);
BEGIN
  IF p_plan IS NULL THEN
    RAISE EXCEPTION 'withdrawing needs a schedule' USING ERRCODE = '22023', CONSTRAINT = 'plan_required';
  END IF;
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF role_ IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'a schedule is closed by the customer who opened it' USING ERRCODE = '42501', CONSTRAINT = 'plan_customer';
  END IF;
  SELECT * INTO p FROM project_plans WHERE request_id = p_plan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  -- Nothing asked: nothing to take back, and nobody to tell.
  IF p.close_asked_at IS NULL THEN RETURN false; END IF;
  UPDATE project_plans SET close_asked_at = NULL WHERE request_id = p_plan;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p.contractor_id, 'serviceRequested', 'سُحب طلب حذف الخطة',
          'سحب العميل طلب حذف خطة المراحل والدفعات', 'request', p_plan, app_account_id(), false);
  RETURN true;
END $$;
COMMENT ON FUNCTION plan_close_withdraw(uuid) IS
  'E7 (0385): the customer takes back an ask to delete the schedule; the contractor is told. True when there was one.';

CREATE FUNCTION plan_close_answer(p_plan uuid, p_agree boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p project_plans%ROWTYPE; customer uuid; role_ party_role := plan_role_of(p_plan);
BEGIN
  IF p_plan IS NULL OR p_agree IS NULL THEN
    RAISE EXCEPTION 'an answer needs a schedule and a yes or a no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  -- plan_role_of's contractor needs a live engagement (0306): an un-hired contractor answers nothing.
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  IF role_ IS DISTINCT FROM 'contractor' THEN
    RAISE EXCEPTION 'an ask to close the schedule is answered by its contractor'
      USING ERRCODE = '42501', CONSTRAINT = 'plan_contractor';
  END IF;
  SELECT * INTO p FROM project_plans WHERE request_id = p_plan FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such schedule' USING ERRCODE = '23503', CONSTRAINT = 'plan_missing';
  END IF;
  -- The customer took it back while the contractor's page was open.
  IF p.close_asked_at IS NULL THEN
    RAISE EXCEPTION 'nobody asks to close this schedule now' USING ERRCODE = '23514', CONSTRAINT = 'close_not_asked';
  END IF;
  SELECT r.customer_id INTO customer FROM requests r WHERE r.id = p_plan;
  IF p_agree THEN
    -- plan_close's own rule for what may go: nothing started. A move cannot start while the ask stands, so this holds
    -- through the doors; the check is for a schedule written around them.
    IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_plan AND s.status <> 'pending') THEN
      RAISE EXCEPTION 'a milestone on this schedule has started, and it is a record now'
        USING ERRCODE = '23514', CONSTRAINT = 'stage_started';
    END IF;
    DELETE FROM project_plans WHERE request_id = p_plan;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (customer, 'serviceRequested', 'أُغلق جدول الدفعات', 'وافق المقاول على حذف جدول الدفعات.',
            'request', p_plan, app_account_id(), false);
    RETURN true;
  END IF;
  -- "otherwise it should be the same": the ask goes, and nothing else on the schedule moves.
  UPDATE project_plans SET close_asked_at = NULL WHERE request_id = p_plan;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (customer, 'serviceRequested', 'رُفض طلب حذف الخطة',
          'رفض المقاول حذف خطة المراحل والدفعات، فبقيت كما هي', 'request', p_plan, app_account_id(), false);
  RETURN false;
END $$;
COMMENT ON FUNCTION plan_close_answer(uuid, boolean) IS
  'E7 (0385): the contractor answers the customer''s ask to delete an agreed schedule: yes deletes it as plan_close '
  'does, no clears the ask and changes nothing else. The customer is told either way. True when deleted.';

REVOKE ALL ON FUNCTION plan_close_ask(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_close_ask(uuid) TO mokawlon_app;
REVOKE ALL ON FUNCTION plan_close_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_close_withdraw(uuid) TO mokawlon_app;
REVOKE ALL ON FUNCTION plan_close_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_close_answer(uuid, boolean) TO mokawlon_app;

-- 0381's body, change for change, with two: the plan row is taken FOR UPDATE (it was read unlocked), and an ask to close
-- the schedule stops every move until the contractor answers it.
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

-- A replace keeps each function's ACL, but the event trigger `mokawlon_functions_not_public` takes a definer's EXECUTE
-- from the app on every CREATE OR REPLACE (0314): restated, the app only, as 0381 left it.
REVOKE ALL ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_move(uuid, stage_status, text, text[]) TO mokawlon_app;
