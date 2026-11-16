-- 0465: a schedule accepted twice tells the customer once (the owner's 16 Nov end-to-end check of notifications;
-- .git/mokawlon-2a/e2e-notify/server-actions.md 3c-1). plan_accept keeps the first acceptance's stamp (`coalesce`, 0267) and
-- returned it, but wrote «تمت الموافقة على الخطة» on every call, so a double tap or a retry told the customer twice. The
-- statement is 0267's with one line: the notice is written only when this call set the stamp, read without a new lock
-- (the stamp is now() exactly when this transaction wrote it).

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
  -- Told once: `coalesce(accepted_by_contractor_at, now())` stamps now() only when THIS call accepted. An acceptance already
  -- stamped (a double tap, a retry) keeps its first stamp, answers it, and tells nobody again (0465).
  IF at_ <> now() THEN RETURN at_; END IF;
  SELECT r.customer_id INTO customer FROM requests r WHERE r.id = p_plan;
  SELECT coalesce(nullif(btrim(name), ''), 'المقاول') INTO my_name FROM accounts WHERE id = app_account_id();
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (customer, 'serviceRequested', 'تمت الموافقة على الخطة',
          my_name || ' وافق على خطة المراحل والدفعات', 'request', p_plan, app_account_id(), false);
  RETURN at_;
END $$;
REVOKE ALL ON FUNCTION plan_accept(uuid, bigint) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_accept(uuid, bigint) TO mokawlon_app;
