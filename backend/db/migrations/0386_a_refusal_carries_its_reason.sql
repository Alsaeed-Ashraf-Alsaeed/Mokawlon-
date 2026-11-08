-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0386 — the owner, 8 Nov, first-hand to main2, on the three open questions about the payment schedule: "fix them all
-- the best way". Two of the three are the database's:
--
--   * E7's refusal says why. The contractor who refuses the customer's ask to delete an agreed schedule (0385's
--     plan_close_answer) may give a reason, and the customer's notice carries it: «… فبقيت كما هي. السبب: …». It is
--     optional — an empty one refuses exactly as before — and it rides in the notice alone: the refusal clears the ask
--     and nothing else on the schedule changes, so there is nothing on the row to hang it on. Trimmed, its whitespace
--     collapsed (one line, as a milestone's note is, 0381), at most 300 characters (the API's maxLength; the notice's
--     body holds 500, 0160). An agreement takes none: the schedule is gone and its notice says so.
--   * The schedule is «خطة الدفعات» in every notice. The screens of both clients have always called it that, and its
--     deletion «حذف الخطة»; two notices said «أُغلق جدول الدفعات» — plan_close's to the contractor (0376, B3) and an
--     agreeing plan_close_answer's to the customer (0385). Both now say «حُذفت خطة الدفعات», which is what happened:
--     each deletes the row.
--
-- The third (the stars of the completion card are chosen, then sent, with an optional comment) is the clients': F4
-- already takes `body`.
--
-- plan_close_answer gains a third argument, so it is dropped and created (a CREATE OR REPLACE with another argument list
-- is an overload, and a two-argument call would then match both). The default keeps every two-argument call as it was.
-- Both bodies are their last definitions (0376's plan_close, 0385's plan_close_answer), change for change, with only
-- the notices' words and the reason.

-- Up Migration

DROP FUNCTION plan_close_answer(uuid, boolean);

CREATE FUNCTION plan_close_answer(p_plan uuid, p_agree boolean, p_reason text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p project_plans%ROWTYPE; customer uuid; role_ party_role := plan_role_of(p_plan);
        -- One line, trimmed of what either client trims (0339's app_trim), capped; nothing left is no reason.
        reason_ text := nullif(left(app_trim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), 300), '');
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
    -- A reason is a refusal's: an agreement that sends one is a client confused about what it is saying.
    IF reason_ IS NOT NULL THEN
      RAISE EXCEPTION 'a reason goes with a refusal, not an agreement' USING ERRCODE = '22023', CONSTRAINT = 'reason_on_refusal';
    END IF;
    -- plan_close's own rule for what may go: nothing started. A move cannot start while the ask stands, so this holds
    -- through the doors; the check is for a schedule written around them.
    IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_plan AND s.status <> 'pending') THEN
      RAISE EXCEPTION 'a milestone on this schedule has started, and it is a record now'
        USING ERRCODE = '23514', CONSTRAINT = 'stage_started';
    END IF;
    DELETE FROM project_plans WHERE request_id = p_plan;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (customer, 'serviceRequested', 'حُذفت خطة الدفعات', 'وافق المقاول على حذف خطة الدفعات.',
            'request', p_plan, app_account_id(), false);
    RETURN true;
  END IF;
  -- "otherwise it should be the same": the ask goes, and nothing else on the schedule moves.
  UPDATE project_plans SET close_asked_at = NULL WHERE request_id = p_plan;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (customer, 'serviceRequested', 'رُفض طلب حذف الخطة',
          'رفض المقاول حذف خطة المراحل والدفعات، فبقيت كما هي' || coalesce('. السبب: ' || reason_, ''),
          'request', p_plan, app_account_id(), false);
  RETURN false;
END $$;
COMMENT ON FUNCTION plan_close_answer(uuid, boolean, text) IS
  'E7 (0385): the contractor answers the customer''s ask to delete an agreed schedule: yes deletes it as plan_close '
  'does, no clears the ask and changes nothing else. The customer is told either way; a refusal''s reason, when given, '
  'is in that notice (0386). True when deleted.';

REVOKE ALL ON FUNCTION plan_close_answer(uuid, boolean, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_close_answer(uuid, boolean, text) TO mokawlon_app;

-- 0376's body, change for change, with the notice's words.
CREATE OR REPLACE FUNCTION plan_close(p_plan uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- NOTIFY-ALL B3 (0376): the contractor is told the customer deleted the schedule.
  IF NOT app_is_etl() THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (p.contractor_id, 'serviceRequested', 'حُذفت خطة الدفعات', 'حذف العميل خطة الدفعات.',
            'request', p_plan, app_account_id(), false);
  END IF;
END $function$;
-- A replace keeps the ACL, but the event trigger `mokawlon_functions_not_public` takes a definer's EXECUTE from the app
-- on every CREATE OR REPLACE (0314): restated, the app only, as 0376 left it.
REVOKE ALL ON FUNCTION plan_close(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_close(uuid) TO mokawlon_app;
