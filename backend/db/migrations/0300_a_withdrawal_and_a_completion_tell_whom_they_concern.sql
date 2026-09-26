-- منصة مقاولون — a withdrawal and a completion tell the people they concern (H4h-2).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H4h.
--
-- Two more duties the phone did and the API cannot, found where 0299 found the edit's. On
-- Firebase, `deleteAskedService` read the applicants BEFORE the delete and wrote
-- `NotificationEvents.requestWithdrawn` into each inbox after it, and
-- `completeAskedServiceFromCubit` wrote `projectCompleted` to the hired contractor. Through D7 and
-- D6 neither write has anywhere to live — a client does not write another account's inbox — and
-- 0256's two doors tell nobody. So an API build would take a project down under a contractor who
-- had priced it, and close out a job without telling the person who did it.
--
-- NEITHER DOOR'S BODY IS TOUCHED. `request_withdraw` is one of a four-way family pinned body to
-- body (0248's test: listings, properties, announcements, projects), and `request_complete`'s body
-- is diffed against 0256 by its own test, because it carries two findings a restatement could lose.
-- A notice added to either would be a divergence the pins exist to refuse. So each duty is its own
-- door, called by core in the same transaction, in 0299's shape:
--
--   request_withdraw_tells_applicants — called BEFORE the withdrawal, because it tells the people
--   with a stake in a LIVE project of the caller's: a pending quote, or the hire. After the
--   withdrawal there is no live project to be the caller's, so a second DELETE is refused here
--   exactly as `request_withdraw` refuses it — one answer, 404 — and tells nobody twice. The notice
--   points at nothing, as the phone's did: the project is gone.
--
--   request_complete_tells_contractor — called AFTER the completion, because it tells the hire of
--   a project that IS completed. Once per contractor per project, for ever: a completion happens
--   once, and a second call is a caller's mistake, not a second completion.
--
-- Both re-derive the actor: "not yours" and "not there" are one refusal (`request_is_yours`,
-- 0256), so neither can be pointed at a stranger's contractors. Neither tells the customer, and
-- neither tells anybody during the ETL's load.
--
-- AND THE "TOLD ALREADY" INDEX CARRIES THE TITLE (rev, measured against 0299). The edit's check
-- binds `title` by equality and 0299's index did not hold it, so every recent open/close notice on
-- the same applicant and project — same type, same target, by_system false, written by
-- `request_set_open` (0264) — was fetched from the heap and thrown away: with 200 toggles, 200 rows
-- removed per applicant. And the number of toggles is the customer's to choose. With the title in
-- the key each check is one index probe however many there are, and the completion's
-- once-for-ever check below reads the same index.

-- Up Migration

-- The "told already" checks: `request_edit_tells_applicants` (0299) and
-- `request_complete_tells_contractor` (below) — account_id = ?, target_id = ?, title = ?, over
-- type = 'requestUpdate' AND NOT by_system, and for the edit created_at > now() - 15 minutes.
DROP INDEX notifications_request_edit_recent;
CREATE INDEX notifications_request_told ON notifications (account_id, target_id, title, created_at)
  WHERE type = 'requestUpdate' AND NOT by_system;

CREATE FUNCTION request_withdraw_tells_applicants(p_id uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  -- No target, as the phone's notice had none: there is no project left to open.
  INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate', 'تم حذف الطلب',
         'حذف ' || my_name || ' الطلب الذي قدّمت عليه', me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me;
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them.
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;

COMMENT ON FUNCTION request_withdraw_tells_applicants(uuid) IS
  'D7''s withdrawal tells every contractor with a pending quote or the hire that the project was '
  'taken down (0300). Called by core BEFORE request_withdraw, in its transaction; not yours, not '
  'there and already withdrawn are one refusal; none to the customer, none from the ETL.';

CREATE FUNCTION request_complete_tells_contractor(p_id uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a project is named' USING ERRCODE = '22023', CONSTRAINT = 'request_required';
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL;
  -- ONE ANSWER for not-yours and not-there (0256).
  IF NOT FOUND OR (NOT app_is_etl() AND r.customer_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  -- Only a finished project is announced as finished. Unreachable from core, which calls this
  -- after `request_complete` succeeded; refused by name so a future caller cannot announce a
  -- completion that did not happen.
  IF r.status <> 'completed' THEN
    RAISE EXCEPTION 'only a completed project is announced as completed'
      USING ERRCODE = '23514', CONSTRAINT = 'request_completed';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد العملاء') INTO my_name FROM accounts WHERE id = me;
  -- `NotificationEvents.projectCompleted`, to the hire — the engagement `request_complete` just
  -- closed, never a cancelled one. ONCE PER CONTRACTOR PER PROJECT: the check is one probe of
  -- notifications_request_told, on (account_id, target_id, title).
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT e.contractor_id, 'requestUpdate', 'تم إنجاز المشروع',
         'أكد ' || my_name || ' إنجاز المشروع الذي عملت عليه، وأضيف إلى أعمالك المنجزة',
         'request', p_id, me, false
    FROM engagements e
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL AND e.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = e.contractor_id AND n.target_id = p_id
                        AND n.type = 'requestUpdate' AND NOT n.by_system
                        AND n.title = 'تم إنجاز المشروع');
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;

COMMENT ON FUNCTION request_complete_tells_contractor(uuid) IS
  'D6''s completion tells the hired contractor that the project is finished and credited (0300). '
  'Called by core AFTER request_complete, in its transaction; only a completed project, once per '
  'contractor per project; not yours and not there are one refusal; none from the ETL.';

REVOKE ALL ON FUNCTION request_withdraw_tells_applicants(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION request_complete_tells_contractor(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_withdraw_tells_applicants(uuid) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION request_complete_tells_contractor(uuid) TO mokawlon_app;
