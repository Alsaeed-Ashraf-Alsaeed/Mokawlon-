-- منصة مقاولون — an edit tells the applicants (H4g-1c).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H4g.
--
-- D4 replaces a project's content, and every contractor with a stake in it — a pending quote, or
-- the hire — priced that quote against the old content. The app told them itself:
-- `NotificationEvents.requestEdited`, written from the phone into each applicant's inbox after
-- `updateAskedService` (`_notifyApplicants` in user_cubit). On the API that write has nowhere to
-- live — a client does not write another account's inbox — so the door tells them, the way
-- `request_set_open` (0264) tells the same people of a closure.
--
-- ONE NOTICE PER APPLICANT PER QUARTER HOUR. A customer who saves three times fixing typos made
-- one edit as far as a contractor is concerned, and three pushes for it would teach them to
-- ignore the fourth. The "told already" check reads (account_id, target_id, created_at) over the
-- requestUpdate notices, which is what the partial index holds — 0298's shape, for 0298's reason:
-- an applicant's inbox is every notice they ever had, and the check must read the few recent ones.
--
-- Called by core `editRequest` after the row, its trades and its galleries are saved, in the same
-- transaction: a refused edit tells nobody. The actor is re-derived here: "not yours" and "not
-- there" are one answer (0256), so the door cannot be used to push at a stranger's applicants.

-- The "told already" check: WHERE account_id = ? AND target_id = ? AND type = 'requestUpdate'
-- AND NOT by_system AND created_at > now() - interval '15 minutes' (request_edit_tells_applicants).
CREATE INDEX notifications_request_edit_recent ON notifications (account_id, target_id, created_at)
  WHERE type = 'requestUpdate' AND NOT by_system;

CREATE FUNCTION request_edit_tells_applicants(p_id uuid) RETURNS int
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
  RETURN told;
END $$;

COMMENT ON FUNCTION request_edit_tells_applicants(uuid) IS
  'D4''s edit tells every contractor with a pending quote or the hire that the project changed '
  '(0299): one notice per applicant per quarter hour, none to the customer, none from the ETL; '
  'not yours and not there are one refusal.';

REVOKE ALL ON FUNCTION request_edit_tells_applicants(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_edit_tells_applicants(uuid) TO mokawlon_app;
