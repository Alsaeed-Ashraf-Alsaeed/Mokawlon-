-- منصة مقاولون — the push ceiling is spent on a push that goes out, and on nothing else.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 18b, built: 0228's `push_job` charged `push_quota_take` before the
-- worker decided whether to send, so the sixty-a-day ceiling was spent on pushes nobody
-- received:
--   * ten notices to one recipient with the round's cap of three: three sent, seven
--     coalesced away — and all ten charged;
--   * one notice against a refusing gateway: four rounds, four charges, one notification.
-- With the meter at sixty, the next real notice comes back "nothing" and is finished: the
-- push is gone, not deferred.
--
-- So the meter LEAVES the job. `push_job` now answers who the actor is and whether the
-- notice is the product's own, and the worker takes the meter itself — after the cap, after
-- the devices are known, and only on an event's FIRST attempt, so a retry never charges
-- twice for one notification. `push_quota_take` is already the worker's to call.
--
-- Unchanged, and worth saying because a0 asked: a SUSPENDED recipient's push is dropped and
-- the event finished. `account_is_live` is false while a suspension runs, and the notice
-- stays in the inbox, which is where they read it when the suspension ends (0211, 0227).
-- Deferring the push instead would buzz them about something days old.

-- Up Migration

-- DROPPED and recreated, not replaced: the answer gains two columns, and Postgres refuses
-- to change a function's row type in place ("Use DROP FUNCTION first"). A drop takes the
-- grants with it, which is why they are restated at the end.
DROP FUNCTION push_job(uuid);
CREATE FUNCTION push_job(p_notification uuid)
RETURNS TABLE (recipient uuid, actor uuid, by_system boolean, token text, platform device_platform,
               title text, body text, target_type notification_target, target_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n notifications%ROWTYPE;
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
  -- The ceiling is NOT taken here (0229): the worker takes it when a push is about to go.
  RETURN QUERY
  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id
    FROM push_tokens t
   WHERE t.account_id = n.account_id AND t.dead_at IS NULL
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION push_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;
