-- منصة مقاولون — 0416 (P1): a push carries the TYPE of its notice again, as the Firebase sender's did.
--
-- The app reads `data.type` on every push that arrives while it is open (mobile-app/lib/logic/push/push_service.dart,
-- _handleForeground): the switch a person turned off in the notification settings keeps that type's banner away, and a
-- deal push (dealProposed, dealConfirmed, dealDeclined, propertyRated) makes the deal strip at the top of the home shell
-- read again. The Firebase sender put the inbox document's type in the data (backend/functions/index.js, the callers of
-- pushToUser). The new one sent only targetType and targetId, because `push_job` (0374) never answered the type, so every
-- push read as `system`: a muted type's banner still dropped in, and a deal push left the strip as it was.
--
-- `push_job` now answers the notice's type too, as its last column. The worker passes it on (a chat message, which comes
-- from `push_message_job`, is `newMessage`, the type the clients give a chat push) and the FCM sender puts it in the data
-- as a string. Nothing else changes: the same rows for the same reasons, the same single grant. The row type changes, so
-- the function is dropped and made again, as 0374 did. It is 0374's statement with two counted changes, which the test
-- applies to 0374's text and compares with this file and with the installed function.
DROP FUNCTION push_job(uuid);
CREATE FUNCTION push_job(p_notification uuid)
 RETURNS TABLE(recipient uuid, actor uuid, by_system boolean, token text, platform device_platform, title text, body text,
               target_type notification_target, target_id uuid, opens notification_place, type notification_type)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n notifications%ROWTYPE; legacy_until timestamptz;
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
  legacy_until := push_legacy_until();
  -- 0416 (P1): and the notice's type, which the push carries in its data (the app's mute and its deal-strip refresh read it).
  RETURN QUERY
  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id, n.opens, n.type
    FROM push_tokens t
   WHERE t.account_id = n.account_id AND t.dead_at IS NULL
     -- Only where a sign-in still lives, or inside the legacy window (0294).
     AND push_token_deliverable(t.legacy, t.family_id, legacy_until)
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION push_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;
