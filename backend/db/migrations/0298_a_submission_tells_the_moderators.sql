-- منصة مقاولون — a submission tells the moderators it is waiting (H4b).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H4b.
--
-- The app told the moderators itself. After publishing a listing, a property or a sponsored
-- announcement, and after resubmitting one, each cubit wrote a notification to every phone in
-- `Moderators.phones` (`_notifyAdmins` in listings_cubit, properties_cubit and sponsored_cubit).
-- On the API that write has nowhere to live — a client does not write another account's inbox —
-- so the database tells them, the way it tells them of a report (0288, coalesced in 0290).
--
-- ONE NOTICE PER MODERATOR, PER KIND, PER QUARTER HOUR — not one per submission. 0290's reasoning,
-- carried over: a moderator needs to know items are waiting, and each queue (H10, G13, I10) lists
-- them oldest first; and a seller's EDIT sends an approved listing back to pending every time it
-- is saved, so a notice per submission would be a notice per save from the busiest seller. The
-- notice is `system`, by the system, with no actor and no target: it stands for every item that
-- arrived in its quarter hour, so it points at the queue rather than at one of them.
--
-- WHEN: born pending (every insert — `trg_*_publish` refuses any other status), or sent BACK to
-- pending from approved or rejected (a seller's edit, reset by that same trigger). Not a row that
-- is withdrawn, not the ETL's load, and not to the account that DID it (`app_account_id()`): the
-- create and edit doors run as the seller, so a seller who is also a moderator is not told of
-- their own submission, and a moderator putting an item back in the queue is not told of their
-- own doing. (An owner exclusion beside it was dead weight — every submission's actor IS its
-- owner — and a mutant that removed it survived, so it went.)
--
-- NOT `AFTER UPDATE OF status`: an edit's status is reset by a BEFORE trigger, and `UPDATE OF`
-- fires only for columns the STATEMENT names, so the resubmission — half of what this is for —
-- would never fire it. Every update is considered, and the WHEN clause keeps the function from
-- running for the ones that are not a return to the queue.

-- Up Migration

-- notifications_system_recent: "told already within the quarter hour" — this migration's notice and
-- 0290's report notice ask it — answered from the moderator's few system notices, where the inbox
-- index would read every row they were ever sent whenever nothing was sent lately.
-- Ascending: a range for EXISTS, not a page — so no tiebreak is owed (schema-audit's rule is for
-- the ordered indexes keyset pages read).
CREATE INDEX notifications_system_recent ON notifications (account_id, title, created_at)
  WHERE by_system AND type = 'system';

CREATE FUNCTION trg_submission_tells_moderators() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title text; v_body text;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  CASE TG_TABLE_NAME
    WHEN 'listings' THEN
      v_title := 'عروض جديدة بانتظار المراجعة';
      v_body := 'وردت عروض جديدة للسوق بانتظار المراجعة في قائمة العروض.';
    WHEN 'properties' THEN
      v_title := 'عقارات جديدة بانتظار المراجعة';
      v_body := 'وردت عقارات جديدة بانتظار المراجعة في قائمة العقارات.';
    WHEN 'sponsored_ads' THEN
      v_title := 'إعلانات جديدة بانتظار المراجعة';
      v_body := 'وردت إعلانات ممولة جديدة بانتظار المراجعة في قائمة الإعلانات.';
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT m.account_id, 'system', v_title, v_body, true
    FROM moderators m
   WHERE m.revoked_at IS NULL
     AND m.account_id IS DISTINCT FROM app_account_id()
     -- Told already within the quarter hour: this submission rides that notice.
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                        AND n.title = v_title AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_submission_tells_moderators() IS
  'One notice per live moderator per kind per quarter hour when a listing, property or sponsored '
  'announcement is submitted or sent back to pending (0298) — never per submission, as 0290 does for reports.';
REVOKE ALL ON FUNCTION trg_submission_tells_moderators() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER listings_tell_moderators AFTER INSERT ON listings
  FOR EACH ROW WHEN (NEW.status = 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
CREATE TRIGGER listings_tell_moderators_again AFTER UPDATE ON listings
  FOR EACH ROW WHEN (NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
CREATE TRIGGER properties_tell_moderators AFTER INSERT ON properties
  FOR EACH ROW WHEN (NEW.status = 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
CREATE TRIGGER properties_tell_moderators_again AFTER UPDATE ON properties
  FOR EACH ROW WHEN (NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
CREATE TRIGGER sponsored_ads_tell_moderators AFTER INSERT ON sponsored_ads
  FOR EACH ROW WHEN (NEW.status = 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
CREATE TRIGGER sponsored_ads_tell_moderators_again AFTER UPDATE ON sponsored_ads
  FOR EACH ROW WHEN (NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
