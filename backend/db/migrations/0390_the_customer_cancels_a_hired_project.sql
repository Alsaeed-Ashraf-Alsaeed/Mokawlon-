-- منصة مقاولون — «إلغاء المشروع»: the customer cancels their hired project, and a hired project is deleted only once cancelled.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 9 Nov, first-hand to main2 (owner-answers-2026-11-09 items 14 and 16), answering what a customer does with a
-- hired project that stalls — after 0389 a hire is rated only once it has ended, and a plan with a milestone unpaid never
-- completes (request_plan_unpaid), so a stalled contractor held the customer's review back for good:
--   14. A «إلغاء» button for a hired project, on the CUSTOMER's side only, not the contractor's. However a project is
--       cancelled, both sides may rate each other (0389's ENDED: `cancelled_at` counts).
--   16. Deleting a project deletes it, and a HIRED project's delete is refused until the customer cancels it.
--
-- request_cancel(project), a definer, the customer's alone:
--   * Not signed in: 42501. Not the caller's, not there, or deleted: ONE answer, `request_is_yours` (0256's).
--   * Only `inProgress` is cancelled, `request_cancellable`: a project open or closed has no hire to end (it is closed or
--     deleted instead), and a completed one has ended already. A second cancel is this refusal: the project is closed.
--   * Every live hire on it ends: `cancelled_at`, `cancelled_by` the customer, `cancel_reason` said. A completed hire is
--     not touched (engagements_check1: done and cancelled are exclusive). Work started does not stop it — the owner's
--     "in any case"; the un-hire's `plan_started` refusal stays the un-hire's, since that path re-hires and this one ends.
--     Paid milestones stay recorded against whoever was paid; nothing is erased. The plan's doors already act only on a
--     live hire (`e.cancelled_at IS NULL`), so the schedule is read-only from here.
--   * The project goes `closed` and records `requests.cancelled_at`: closed is what every reader already handles — the
--     board, request_shown, both clients' unknown-state rule — and the column says why, to the customer's own reads
--     (D9/D10's `cancelledAt`). The public page says «مغلق», as before; who cancelled what is the parties' to know.
--   * Each hired contractor is told, in the server's copy, once: «تم إلغاء المشروع» / «ألغى <name> المشروع الذي تعمل
--     عليه، ويمكنك الآن تقييمه». Returns how many were told.
--   * No meter: it cannot be undone, so it cannot be repeated.
--
-- request_set_open: a cancelled project is not reopened, `request_cancelled`, asked before the flip budget (so a spent
-- budget does not answer for it). A refusal writes nothing either way: the raise rolls the take back.
-- request_withdraw: `inProgress` answers 'hired' and writes nothing — exactly the state request_cancel takes, so what the
-- delete refuses the cancel accepts. core's withdrawRequest rolls back the applicants' notices with it.
--
-- Both replaced functions are generated from their installed definitions (0301's set_open, 0256/H4i-3's withdraw) with
-- asserted replacements, not retyped. A replace keeps an invoker's grants; these are definers, and the event trigger
-- mokawlon_functions_not_public takes a definer's EXECUTE on replace, so each is granted to the app again.
--
-- Read cost: none new. request_set_open and request_withdraw read the row they already lock; request_cancel reads the
-- project by its key and its hires by `engagements (request_id, contractor_id)`'s unique index.

-- Up Migration

ALTER TABLE requests ADD COLUMN cancelled_at timestamptz;
COMMENT ON COLUMN requests.cancelled_at IS
  'When the customer cancelled this hired project (0390, request_cancel; owner, 9 Nov, item 14). Set with status closed; '
  'a cancelled project is not reopened. Null for every other project.';
-- The app reads it through its table-wide SELECT and writes it through no column grant: request_cancel is the only writer.
-- The read-only role reads what it reads of `completed_at`, its sibling.
GRANT SELECT (cancelled_at) ON requests TO mokawlon_ro;

CREATE FUNCTION request_cancel(p_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a project is named' USING ERRCODE = '22023', CONSTRAINT = 'request_required';
  END IF;
  -- The project first and locked: one lock order everywhere (0223). ONE ANSWER for not-yours and not-there (0256).
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND OR r.customer_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF r.status <> 'inProgress' THEN
    RAISE EXCEPTION 'only a hired project in progress is cancelled; this one is %', r.status
      USING ERRCODE = '23514', CONSTRAINT = 'request_cancellable';
  END IF;

  UPDATE requests SET status = 'closed', cancelled_at = now() WHERE id = p_id;
  -- The name trimmed as either client trims it (0339's app_trim), so a name of only invisible blanks reads «أحد العملاء».
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد العملاء') INTO my_name FROM accounts WHERE id = me;
  WITH ended AS (
    UPDATE engagements e
       SET cancelled_at = now(), cancelled_by = me, cancel_reason = 'the customer cancelled the project'
     WHERE e.request_id = p_id AND e.cancelled_at IS NULL AND e.completed_at IS NULL
    RETURNING e.contractor_id)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT DISTINCT x.contractor_id, 'requestUpdate'::notification_type, 'تم إلغاء المشروع',
         'ألغى ' || my_name || ' المشروع الذي تعمل عليه، ويمكنك الآن تقييمه',
         'request'::notification_target, p_id, me, false
    FROM ended x
   WHERE x.contractor_id <> me;
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
COMMENT ON FUNCTION request_cancel(uuid) IS
  '«إلغاء المشروع» (0390; owner, 9 Nov, item 14): the customer ends their hired project. Every live hire is cancelled, the '
  'project closed with cancelled_at, each hired contractor told once. Not the customer''s or not there: request_is_yours; '
  'not inProgress: request_cancellable. Returns how many were told.';
REVOKE ALL ON FUNCTION request_cancel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_cancel(uuid) TO mokawlon_app;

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
  RETURN next_;
END $function$;

CREATE OR REPLACE FUNCTION request_withdraw(p_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); mine uuid; st request_status;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a request id is required' USING ERRCODE = '22023';
  END IF;
  -- The project first and locked: one lock order everywhere (0223).
  SELECT customer_id, status INTO mine, st FROM requests
   WHERE id = p_id AND customer_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;
  -- A HIRED PROJECT IS NOT DELETED (0390; owner, 9 Nov, item 16): «إلغاء المشروع» first, then the delete. Exactly the
  -- state request_cancel takes, so what one refuses the other accepts. Before anything is written: nothing changes.
  IF st = 'inProgress' THEN RETURN 'hired'; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload another row still holds stays; only
  -- one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM request_photos i WHERE i.request_id = p_id AND i.upload_id IS NOT NULL);
  -- The rows lose their claim — the soft delete keeps the record, but nothing shows these
  -- photographs again — and then each upload nothing else holds is let go (0304).
  UPDATE request_photos SET upload_id = NULL WHERE request_id = p_id;
  PERFORM uploads_release(was);

  UPDATE requests SET deleted_at = now() WHERE id = p_id;
  RETURN 'withdrawn';
END $function$;

REVOKE ALL ON FUNCTION request_set_open(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_set_open(uuid, boolean) TO mokawlon_app;
REVOKE ALL ON FUNCTION request_withdraw(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_withdraw(uuid) TO mokawlon_app;
