-- 0469: a contractor invited to quote who never did is told what the quote holders are told (the owner, 16 Nov 2026,
-- first-hand: «tell eveyone about everything yes», then «tell everyone about evevrything»; server-actions.md 3a-4). A project
-- withdrawn, closed or reopened, or edited told only the contractors with a pending quote or the hire, and the one holding
-- «دعوة لتقديم عرض» heard nothing. Each of the three writers keeps its statement (0452, 0299, 0390) and gains one INSERT
-- after its own, over request_invitations with no quote of theirs; never the customer; the withdrawal's count (the door's
-- evidence) is still the quote holders'. Grants restated (a replace drops EXECUTE here).

CREATE OR REPLACE FUNCTION public.request_withdraw_tells_applicants(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a project is named' USING ERRCODE = '22023', CONSTRAINT = 'request_required';
  END IF;
  -- The project first and locked: one lock order everywhere (0223). `request_withdraw` takes the
  -- same lock next, in the same transaction.
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  -- ONE ANSWER for not-yours, not-there and already-withdrawn (0256).
  IF NOT FOUND OR (NOT app_is_etl() AND r.customer_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد العملاء') INTO my_name FROM accounts WHERE id = me;
  -- `NotificationEvents.requestWithdrawn`, to every contractor with a stake: a pending quote, or
  -- the hire — the set `request_set_open` tells (0264). A withdrawn or rejected quote has none.
  -- No project is left to open (the phone's notice had no target), but the quote is still in «عروضي»: a tap opens that (0452).
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate', 'تم حذف الطلب',
         'حذف ' || my_name || ' الطلب الذي قدّمت عليه', 'myOffers'::notification_place, me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me;
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them.
  GET DIAGNOSTICS told = ROW_COUNT;
  -- And every contractor invited to quote who never did (0469; the owner, 16 Nov 2026: «tell everyone about everything»).
  -- Not counted in `told` (the quote holders, the door's evidence); no place: the project is gone and they hold no quote.
  INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)
  SELECT i.contractor_id, 'requestUpdate', 'تم حذف الطلب',
         'حذف ' || my_name || ' الطلب الذي دُعيت إليه', me, false
    FROM request_invitations i
   WHERE i.request_id = p_id AND i.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = p_id AND a.contractor_id = i.contractor_id);
  RETURN told;
END $function$;

CREATE OR REPLACE FUNCTION request_edit_tells_applicants(p_id uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a project is named' USING ERRCODE = '22023', CONSTRAINT = 'request_required';
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL;
  -- ONE ANSWER for not-yours and not-there (0256, request_complete).
  IF NOT FOUND OR (NOT app_is_etl() AND r.customer_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  -- The ETL's load is not an edit anybody made.
  IF app_is_etl() THEN RETURN 0; END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد العملاء') INTO my_name FROM accounts WHERE id = me;
  -- `NotificationEvents.requestEdited`, to every contractor with a stake: a pending quote, or
  -- the hire. A withdrawn or rejected quote has none. Never the customer, never twice in a
  -- quarter hour.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate', 'تم تعديل تفاصيل الطلب',
         'عدّل ' || my_name || ' تفاصيل الطلب الذي قدّمت عليه، راجع العرض الذي أرسلته',
         'request', p_id, me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = o.contractor_id AND n.target_id = p_id
                        AND n.type = 'requestUpdate' AND NOT n.by_system
                        AND n.title = 'تم تعديل تفاصيل الطلب'
                        AND n.created_at > now() - interval '15 minutes');
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them.
  GET DIAGNOSTICS told = ROW_COUNT;
  -- And every contractor invited to quote who never did (0469), opening the project, with the same quiet quarter hour.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT i.contractor_id, 'requestUpdate', 'تم تعديل تفاصيل الطلب',
         'عدّل ' || my_name || ' تفاصيل الطلب الذي دُعيت إليه', 'request', p_id, me, false
    FROM request_invitations i
   WHERE i.request_id = p_id AND i.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = p_id AND a.contractor_id = i.contractor_id)
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = i.contractor_id AND n.target_id = p_id
                        AND n.type = 'requestUpdate' AND NOT n.by_system
                        AND n.title = 'تم تعديل تفاصيل الطلب'
                        AND n.created_at > now() - interval '15 minutes');
  RETURN told;
END $$;

CREATE OR REPLACE FUNCTION request_set_open(p_id uuid, p_open boolean)
 RETURNS request_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r requests%ROWTYPE; me uuid := app_account_id(); next_ request_status; my_name text;
BEGIN
  IF p_id IS NULL OR p_open IS NULL THEN
    RAISE EXCEPTION 'a project is opened or closed' USING ERRCODE = '22023', CONSTRAINT = 'open_required';
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  -- ONE ANSWER for not-yours and not-there (0256, request_complete).
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF r.status NOT IN ('open', 'closed') THEN
    RAISE EXCEPTION 'a project is closed or reopened only while it is open or closed; this one is %', r.status
      USING ERRCODE = '23514', CONSTRAINT = 'request_toggleable';
  END IF;
  -- A CANCELLED PROJECT STAYS CLOSED (0390; owner, 9 Nov, item 14). Its hire ended by the customer's «إلغاء المشروع»,
  -- and a reopen would put a project back on the board beside a hire that is over. Asked before the flip budget, so a
  -- cancelled project whose flips are spent is told it is cancelled, not to wait. Closing it again is the same state,
  -- answered just below.
  IF p_open AND r.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'this project was cancelled, and a cancelled project is not reopened'
      USING ERRCODE = '23514', CONSTRAINT = 'request_cancelled';
  END IF;
  next_ := CASE WHEN p_open THEN 'open'::request_status ELSE 'closed'::request_status END;
  -- The same state again: nothing to do and nobody to tell.
  IF r.status = next_ THEN RETURN next_; END IF;
  -- THE FLIP BUDGET (0301, rev): four flips an hour and twelve a day per project, charged only for
  -- a flip that happens — the same state again returned just above — and before anything is
  -- written, so a refused flip changes nothing and tells nobody. Every flip that does happen is
  -- told: nothing is coalesced, because a suppressed state flip would leave an applicant's latest
  -- notice contradicting the project. Closing by mistake and reopening always fits.
  IF NOT app_is_etl() AND NOT rate_limit_take('request_flip', p_id::text, 4, interval '1 hour', 12) THEN
    RAISE EXCEPTION 'this project was opened and closed too often; try again later'
      USING ERRCODE = '54000', CONSTRAINT = 'toggle_limit';
  END IF;
  UPDATE requests SET status = next_ WHERE id = p_id;

  IF app_is_etl() THEN RETURN next_; END IF;
  -- `NotificationEvents.requestOpenChanged`, to every contractor with a stake: a pending
  -- quote, or the hire. A withdrawn or rejected quote has none.
  SELECT coalesce(nullif(btrim(name), ''), 'أحد العملاء') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate',
         CASE WHEN p_open THEN 'تم إعادة فتح الطلب' ELSE 'تم إغلاق الطلب' END,
         CASE WHEN p_open THEN 'أعاد ' || my_name || ' فتح الطلب الذي قدّمت عليه'
                          ELSE 'أغلق ' || my_name || ' الطلب الذي قدّمت عليه' END,
         'request', p_id, me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me;
  -- And every contractor invited to quote who never did (0469), opening the project.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT i.contractor_id, 'requestUpdate',
         CASE WHEN p_open THEN 'تم إعادة فتح الطلب' ELSE 'تم إغلاق الطلب' END,
         CASE WHEN p_open THEN 'أعاد ' || my_name || ' فتح الطلب الذي دُعيت إليه'
                          ELSE 'أغلق ' || my_name || ' الطلب الذي دُعيت إليه' END,
         'request', p_id, me, false
    FROM request_invitations i
   WHERE i.request_id = p_id AND i.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = p_id AND a.contractor_id = i.contractor_id);
  RETURN next_;
END $function$;

REVOKE ALL ON FUNCTION request_withdraw_tells_applicants(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_withdraw_tells_applicants(uuid) TO mokawlon_app;
REVOKE ALL ON FUNCTION request_edit_tells_applicants(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_edit_tells_applicants(uuid) TO mokawlon_app;
REVOKE ALL ON FUNCTION request_set_open(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_set_open(uuid, boolean) TO mokawlon_app;
