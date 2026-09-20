-- منصة مقاولون — what the worker needs to send a push, and a queue it can claim by kind.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## `push_job`
--
-- The worker has no privilege on `notifications` or `push_tokens`, and should not: it would
-- be a login that can read every inbox and every device. So the database hands it one job
-- at a time — the words to send and the devices to send them to — and applies, inside, the
-- three rules Firebase's `onNotificationCreated` applied:
--
--   * the recipient's account is live (a deleted one is pushed nothing);
--   * `push_allowed(actor, recipient)` — a block stops a push, and it FAILS CLOSED;
--   * `push_quota_take(actor, 60, bySystem)` — sixty a day per actor, and the product's own
--     notices (`by_system`) are exempt, as `bySystem` was there.
--
-- The quota is charged only when there is a device to send to: a ceiling spent on nothing
-- silences a later push that had somewhere to go. Newest twenty devices, as the plan says.
-- An already-read notification is not pushed: the queue can be minutes behind, and a buzz
-- for something the person has already read on another device is noise Firebase never had
-- the chance to avoid (it pushed within the second).
--
-- ## `outbox_claim_kinds`
--
-- `outbox_claim` takes whatever is due, and four event kinds exist: `notification.created`
-- and three moderator alerts with no handler yet. A worker that claims an event it cannot
-- handle either burns its attempts towards `dead` or holds a lease for nothing, and either
-- way the queue's order works against it. So the worker claims BY KIND, and an event whose
-- handler does not exist is simply left alone until it does.

-- Up Migration

CREATE FUNCTION outbox_claim_kinds(p_kinds text[], p_limit int DEFAULT 10,
                                   p_lease interval DEFAULT interval '60 seconds')
RETURNS SETOF outbox LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the queue is the worker''s' USING ERRCODE = '42501';
  END IF;
  IF p_kinds IS NULL OR cardinality(p_kinds) = 0 THEN
    RAISE EXCEPTION 'a claim names the kinds it can handle' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  UPDATE outbox o
     SET status = 'processing', attempts = o.attempts + 1,
         locked_until = now() + p_lease
   WHERE o.id IN (
     SELECT q.id FROM outbox q
      WHERE q.status IN ('pending', 'processing')
        AND q.event_type = ANY(p_kinds)
        AND q.run_after <= now()
        AND (q.locked_until IS NULL OR q.locked_until <= now())
      ORDER BY q.run_after, q.id
      LIMIT app_batch(p_limit, 100)
      FOR UPDATE SKIP LOCKED)
  RETURNING o.*;
END $$;

CREATE FUNCTION push_job(p_notification uuid)
RETURNS TABLE (recipient uuid, token text, platform device_platform,
               title text, body text, target_type notification_target, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n notifications%ROWTYPE; devices int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'a push answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_notification IS NULL THEN
    RAISE EXCEPTION 'a notification id is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO n FROM notifications WHERE id = p_notification;
  -- Gone, or read before the queue reached it: nothing to send, and not an error.
  IF NOT FOUND OR n.read THEN RETURN; END IF;
  IF NOT account_is_live(n.account_id) THEN RETURN; END IF;
  -- The block, which fails closed inside `push_allowed`.
  IF NOT push_allowed(n.actor_id, n.account_id) THEN RETURN; END IF;
  SELECT count(*) INTO devices FROM push_tokens t
   WHERE t.account_id = n.account_id AND t.dead_at IS NULL;
  IF devices = 0 THEN RETURN; END IF;
  -- Charged only now: a ceiling spent on an account with no device silences a later push.
  IF NOT push_quota_take(n.actor_id, 60, n.by_system) THEN RETURN; END IF;
  RETURN QUERY
  SELECT n.account_id, t.token, t.platform, n.title, n.body, n.target_type, n.target_id
    FROM push_tokens t
   WHERE t.account_id = n.account_id AND t.dead_at IS NULL
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;

-- The worker's alone: the app sends no pushes and reads no inboxes but its own.
REVOKE ALL ON FUNCTION outbox_claim_kinds(text[], int, interval) FROM PUBLIC, mokawlon_app, mokawlon_ro;
REVOKE ALL ON FUNCTION push_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION outbox_claim_kinds(text[], int, interval) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;
