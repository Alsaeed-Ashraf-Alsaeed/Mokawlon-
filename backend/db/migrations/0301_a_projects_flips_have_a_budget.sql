-- منصة مقاولون — a project's flips have a budget (H4j, rev's B2 follow-up).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H4j.
--
-- `request_set_open` (0264) writes one notice to every applicant with a stake on every close and
-- every reopen, and nothing bounded how often a customer could flip: alternating toggles filled
-- each applicant's inbox one row per flip. Pushes were capped by push_quota_take; inbox rows were
-- not. H4h-3 made the app's close/reopen reach this door on an API build, so the flood became
-- reachable from the phone.
--
-- THE BOUND IS ON THE FLIPS, NOT ON THE NOTICES. Coalescing the notices inside a window — 0298's
-- and 0299's shape — is lossy for a STATE FLIP: close, then reopen inside the window, and the
-- applicant's latest notice says «تم إغلاق الطلب» about a project that is open. So every flip that
-- happens is still told, and the flips themselves have a budget: `rate_limit_take` keyed by the
-- project, four an hour and twelve a day, refused by name (`toggle_limit`). A strict cooldown
-- would punish the one legitimate burst — close by mistake, reopen at once — and a budget does not.
-- An applicant's inbox gains at most four open/close notices per project per hour.
--
-- THE BODY IS 0264'S, TRANSFORMED RATHER THAN RETYPED: one block inserted after the same-state
-- return, and the test strips exactly that block from the installed body and compares what is left
-- with 0264's text, so a restatement cannot quietly lose the ownership check or the stake filter.

-- Up Migration
CREATE OR REPLACE FUNCTION request_set_open(p_id uuid, p_open boolean)
RETURNS request_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  RETURN next_;
END $$;

-- Restated: a function can come back from a replace without its grants (batch 5e), and the event
-- trigger revokes EXECUTE on a replaced function (rev's instrument note, H4g round).
REVOKE ALL ON FUNCTION request_set_open(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_set_open(uuid, boolean) TO mokawlon_app;
