-- 0476: everyone who saved a contractor is told when the contractor leaves the directory, and when they come back (the
-- owner, 16 Nov 2026, first-hand: «tell everyone about evevrything», savers included; 0471 and 0472 are the adverts' and the
-- projects' twins).
--
-- In the directory is contractor_directory's own rule (0338, 0456): not deleted, not a canary, not suspended. Read from the
-- row before and after, with one difference: a suspension counts while its suspended_at is set, its end time aside. The
-- view's account_is_suspended() is time-aware, so a suspension that ran out by the clock already reads as over before
-- suspension_end_sweep clears it; read that way here, the sweep's clearing would cross nothing and a return by time would
-- never be told. Read by the column, the clearing (the sweep's, or a moderator's lifting) is the crossing.
--
-- Who: everyone who saved them (saved_contractors, whose CHECK keeps the contractor out), never whoever acted, once a quarter hour per
-- contractor and direction. What: the contractor's page (target worker, as 0393's notice to a contractor saved), by the
-- system, no actor, and never why: a suspension, a deletion and a test account read the same, «لم يعد ظاهرًا». ETL tells
-- nobody; a deleted account is written nothing (0464). One trigger on the three columns the rule reads by row, so no other
-- update of a busy table runs it (suspended_until moving inside a suspension crosses nothing).
CREATE FUNCTION trg_saved_contractor_tells_savers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  was_ boolean := OLD.deleted_at IS NULL AND NOT OLD.is_canary AND OLD.suspended_at IS NULL;
  now_ boolean := NEW.deleted_at IS NULL AND NOT NEW.is_canary AND NEW.suspended_at IS NULL;
  title_ text;
BEGIN
  IF app_is_etl() OR was_ IS NOT DISTINCT FROM now_ THEN RETURN NULL; END IF;
  title_ := CASE WHEN now_ THEN 'عاد مقاول محفوظ متاحًا' ELSE 'مقاول محفوظ لم يعد متاحًا' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT s.account_id, 'system', title_,
         'المقاول "' || coalesce(notice_cut(nullif(app_trim(NEW.name), ''), 40), 'أحد المقاولين') || '" الذي حفظته '
           || CASE WHEN now_ THEN 'ظاهر من جديد في دليل المقاولين.' ELSE 'لم يعد ظاهرًا في دليل المقاولين.' END,
         'worker', NEW.id, true
    FROM saved_contractors s
   WHERE s.contractor_id = NEW.id
     AND s.account_id IS DISTINCT FROM app_account_id()
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = s.account_id AND n.target_id = NEW.id AND n.title = title_
                        AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_saved_contractor_tells_savers() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER accounts_saved_tells AFTER UPDATE OF deleted_at, is_canary, suspended_at ON accounts
  FOR EACH ROW EXECUTE FUNCTION trg_saved_contractor_tells_savers();
