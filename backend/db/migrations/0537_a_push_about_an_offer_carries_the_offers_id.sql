-- Up Migration
-- منصة مقاولون — 0537 (offrw C, R1): a push about an OFFER carries the offer's id, so a tap on it opens the offers list at that offer.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. Since 0512 a notice about ONE offer names it: `notifications.application_id` (the new offer, a price round, the visit asked,
-- confirmed or declined, the withdrawal). The app's inbox row reads it and the customer's tap opens the offers list scrolled to that
-- offer and marking it (offrw B2, case CU30). The same notice's PUSH carried none: `push_job` (0416, the last definition) answers the
-- type, the place and the target but not the offer, so a tap on the push in the phone's tray opened the offers list at its top, nothing
-- marked. The push cannot read the offer itself: the API has no read-one-notice route and the held inbox may not be loaded at tap time.
--
-- WHAT. `push_job` answers `application_id` too, as its LAST column (NULL for every notice that names no offer: the answer is the
-- notice's own column, never computed). The worker passes it on (a chat message, which comes from `push_message_job`, has none: null)
-- and the FCM sender puts it in the data only when set. The id is one the receiver can already read in `notifications.application_id`
-- (0512, SELECT granted to the app): no name, no text, no new disclosure.
--
-- NOTHING ELSE MOVES: the same rows for the same reasons (a read notice, a gone or deleted account, a blocked pair, a token with no
-- live sign-in), the same twenty newest devices, the same single grant. The row type changes, so the function is dropped and made
-- again, as 0374 and 0416 did, and the REVOKE and the GRANT are restated as 0416 has them (a dropped function loses both). It is
-- 0416's statement with three counted changes (the new column, its comment, its select item), which the test applies to 0416's text
-- and compares with this file and with the installed function.
--
-- THE COLUMN'S COMMENT is restated, last, because its final sentence stopped being true: 0512 wrote «Not a payload: the push opens the
-- notifications page, and the page opens the offer.» After this migration the push DOES carry the id (its `applicationId`), so the
-- comment says so and keeps what was and is still true. The id is always one of an offer the receiver is a party to (every writer of a
-- notice that names an offer tells only that offer's own two parties), so the push discloses nothing the receiver cannot read in her inbox.

DROP FUNCTION push_job(uuid);
CREATE FUNCTION push_job(p_notification uuid)
 RETURNS TABLE(recipient uuid, actor uuid, by_system boolean, token text, platform device_platform, title text, body text,
               target_type notification_target, target_id uuid, opens notification_place, type notification_type, application_id uuid)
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
  -- 0537 (R1): and the offer the notice is about (NULL for every notice that names none), which the push carries in its data.
  RETURN QUERY
  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id, n.opens, n.type, n.application_id
    FROM push_tokens t
   WHERE t.account_id = n.account_id AND t.dead_at IS NULL
     -- Only where a sign-in still lives, or inside the legacy window (0294).
     AND push_token_deliverable(t.legacy, t.family_id, legacy_until)
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION push_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;

COMMENT ON COLUMN notifications.application_id IS
  '0512: the offer (applications.id) a notice about an offer is about, NULL for every other notice; target_id stays the PROJECT, which every client opens as one. Written only by the definer that writes the notice; no foreign key and no index (target_id has none): read with the row, never searched by. 0537: also carried in the data of the push as applicationId (push_job answers it, the worker and the FCM sender pass it on), so a tap on the push opens the offers list at that offer, as a tap on the inbox row does; it is always the id of an offer the receiver is a party to, so the push says nothing the receiver cannot read here.';
