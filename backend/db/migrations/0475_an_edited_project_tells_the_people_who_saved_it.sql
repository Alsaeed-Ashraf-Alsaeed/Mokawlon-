-- 0475: a customer's edit of a project tells the people who saved it (the owner, 16 Nov 2026, first-hand: «tell everyone
-- about evevrything», savers included; .git/mokawlon-2a/e2e-notify PLAN, «savers of an EDITED project»). 0472 tells them when
-- the project leaves the board or comes back; an edit changed what they saved and told them nothing.
--
-- Who: everyone who saved it, never the customer, never twice in a quarter hour. The saver branch runs last under the same
-- quiet window, so a saver the first two branches reached in this same call (a live quote, pending or the hire; an
-- invitation with no quote) is told once, in their words. A saver whose quote was withdrawn or turned down is told here.
-- What: the project, which opens its page, from the customer who edited it, as the other two say. The loader's history tells
-- nobody (ETL returns before every branch); a deleted account is written nothing (0464); a saver who blocked the customer is
-- written the row and not shown it (0337). Nothing else moves: the same refusals, the same count returned (the quote
-- holders told, the caller's evidence), the same grant.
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
  -- And everyone who saved it (0475). LAST, and under the same quiet quarter hour, which is what keeps a saver the two
  -- branches above just told (a quote holder, an invited contractor) from a second notice of the same edit: their rows,
  -- written a statement ago in this transaction, are the ones it finds.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT s.account_id, 'requestUpdate', 'تم تعديل تفاصيل الطلب',
         'عدّل ' || my_name || ' تفاصيل المشروع الذي حفظته', 'request', p_id, me, false
    FROM saved_requests s
   WHERE s.request_id = p_id AND s.account_id <> me
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = s.account_id AND n.target_id = p_id
                        AND n.type = 'requestUpdate' AND NOT n.by_system
                        AND n.title = 'تم تعديل تفاصيل الطلب'
                        AND n.created_at > now() - interval '15 minutes');
  RETURN told;
END $$;
REVOKE ALL ON FUNCTION request_edit_tells_applicants(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_edit_tells_applicants(uuid) TO mokawlon_app;
