-- 0472: a contractor who saved a project is told when it leaves the board, and when it comes back (the owner, 16 Nov 2026,
-- first-hand: «tell everyone about evevrything», savers included; 0471 is the adverts' twin).
--
-- On the board is open, not deleted, shown by its customer (the board's own rule). Crossing it — hired, completed, closed,
-- withdrawn, refused or hidden by a moderator, reopened — tells the savers who hold no quote on it and no invitation to it:
-- those are told by their own paths (request_withdraw_tells_applicants, request_set_open, request_review, 0469), and a second
-- notice for the same change would be noise. Once a quarter hour per project and direction; never the customer or whoever
-- acted; no actor named; the project is the target. ETL tells nobody; a deleted account is written nothing (0464).

CREATE FUNCTION trg_saved_project_tells_savers() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  was_ boolean := OLD.status = 'open' AND OLD.deleted_at IS NULL AND OLD.owner_visible;
  now_ boolean := NEW.status = 'open' AND NEW.deleted_at IS NULL AND NEW.owner_visible;
  title_ text;
BEGIN
  IF app_is_etl() OR was_ IS NOT DISTINCT FROM now_ THEN RETURN NULL; END IF;
  title_ := CASE WHEN now_ THEN 'عاد مشروع محفوظ متاحًا' ELSE 'مشروع محفوظ لم يعد متاحًا' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT s.account_id, 'requestUpdate', title_,
         'المشروع "' || notice_cut(NEW.details, 40) || '" الذي حفظته '
           || CASE WHEN now_ THEN 'معروض من جديد.' ELSE 'لم يعد معروضًا.' END,
         'request', NEW.id, true
    FROM saved_requests s
   WHERE s.request_id = NEW.id
     AND s.account_id IS DISTINCT FROM NEW.customer_id
     AND s.account_id IS DISTINCT FROM app_account_id()
     AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = NEW.id AND a.contractor_id = s.account_id
                      AND a.status IN ('pending', 'approved'))
     AND NOT EXISTS (SELECT 1 FROM request_invitations i WHERE i.request_id = NEW.id AND i.contractor_id = s.account_id)
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = s.account_id AND n.target_id = NEW.id AND n.title = title_
                        AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_saved_project_tells_savers() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER requests_saved_tells AFTER UPDATE ON requests
  FOR EACH ROW EXECUTE FUNCTION trg_saved_project_tells_savers();
