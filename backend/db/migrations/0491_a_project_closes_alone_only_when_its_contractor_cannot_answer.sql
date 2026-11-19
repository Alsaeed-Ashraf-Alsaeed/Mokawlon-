-- منصة مقاولون — a project closes alone only when its contractor can no longer answer; while they can, it closes when both agree.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 19 Nov 2026, first-hand: «A-a» (the audit of the project journey: «تم إنجاز المشروع» sends the close request the
-- contractor accepts), then «1-yes 2 a»: a contractor who can no longer answer is one whose account is deleted OR suspended,
-- never told apart (account_is_live). The plan: .git/mokawlon-2a/phone/PLAN-audit-decisions.md §2–3, part 2.
--
-- BEFORE: request_complete (0306) — D6, «تم إنجاز المشروع» on the customer's project page — finished the hire ALONE: the project
-- `completed`, the hire's completed_at, the contractor's job credit, refused only by the old payment plan. The chat's «إغلاق
-- المشروع» (0481) is a request the other side accepts, and its acceptance makes the same three writes. Two doors to one end that
-- disagreed on who decides it: a customer could close, and credit, a job its contractor had not agreed was done. A-a's first
-- part (the app) stopped calling this door while the contractor can answer — its card sends the close request instead. This
-- closes the door itself, for every caller.
--
-- NOW: while the live hire's contractor can answer, the door refuses `request_close_by_both` (23514) and writes nothing; the API
-- answers 409 {reason: 'close_by_both'}, and the app says «يُغلق المشروع بموافقة المقاول: أرسل له طلب الإغلاق أولًا». Only once
-- the contractor has left or is suspended does the customer finish alone, as before: they cannot answer a close request (0481
-- refuses one `other_gone`). A close of theirs still open then ends with the hire (0487's trigger). The refusals before it are
-- unchanged and come first (not yours and no such project are one answer, 0256; not in progress); the old plan's two come after
-- it, reachable only when the contractor is gone (the plan is retired in the app; an old-app hire with an unpaid plan and a
-- contractor gone is cancelled instead). A project in progress with no live hire row has nobody to answer, and finishes alone.
-- ETL mode is history and is not refused: the loader finishes what Firebase had finished.
-- A BLOCKED PAIR: the contractor is live, so the finish is refused here, and the close request is refused `blocked` (0481); the
-- customer can still cancel (request_cancel has no block check).
--
-- LOCKS, 0481's one order: the hire's contractor read first (no lock), their account FOR SHARE (0440: a deletion or a suspension
-- in flight holds it FOR NO KEY UPDATE, so the liveness read after it is the one that change decided), then the project FOR UPDATE
-- as before. The contractor is read again under the project's lock: a hire that changed between the two reads (cancelled, another
-- contractor hired) names a contractor whose account this door did not lock, and is refused as live, the safe side — the next tap
-- reads it locked. A stranger's call reads no contractor and locks no account.
-- NOTICES: none new. A refusal writes nothing. A finish alone tells as before (request_complete_tells_contractor, which core calls
-- after this door; a deleted account is written nothing, 0464).
-- COST: the hire read twice through `engagements_one_live` (request_id WHERE cancelled_at IS NULL), and one account by its key.

-- Up Migration

CREATE OR REPLACE FUNCTION request_complete(p_id uuid, p_title text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r requests%ROWTYPE; k uuid; k_now uuid;
BEGIN
  -- Who would answer a close request: the live hire's contractor, on the caller's own project only, read before any lock.
  SELECT e.contractor_id INTO k
    FROM engagements e JOIN requests q ON q.id = e.request_id
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL
     AND (app_is_etl() OR q.customer_id = app_account_id());
  IF k IS NOT NULL THEN
    PERFORM 1 FROM accounts WHERE id = k FOR SHARE;
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked whether a project exists (0256).
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF r.status <> 'inProgress' THEN
    RAISE EXCEPTION 'only a project in progress finishes'
      USING ERRCODE = '23514', CONSTRAINT = 'request_in_progress';
  END IF;
  -- 0491: WHILE THE CONTRACTOR CAN ANSWER, THE CUSTOMER DOES NOT FINISH ALONE. The close request (0481) is the door then; this
  -- one is for a contractor who has left or is suspended. Read again under the project's lock: a contractor this door did not
  -- lock (the hire changed between the reads) is taken as live.
  IF NOT app_is_etl() THEN
    SELECT e.contractor_id INTO k_now FROM engagements e WHERE e.request_id = p_id AND e.cancelled_at IS NULL;
    IF k_now IS NOT NULL AND (k_now IS DISTINCT FROM k OR account_is_live(k_now)) THEN
      RAISE EXCEPTION 'the contractor can still answer: this project closes when both agree, so send them the close request'
        USING ERRCODE = '23514', CONSTRAINT = 'request_close_by_both';
    END IF;
  END IF;
  -- The old payment plan's two refusals, as 0306 left them (`mokawlon-e6`; `mokawlon-2f`, HIGH): a milestone still to pay, and a
  -- plan that has not finished. Reachable now only when the contractor is gone.
  IF EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p_id AND s.status <> 'paid') THEN
    RAISE EXCEPTION 'this project has a payment plan with milestones still to pay; it finishes when the last one is paid'
      USING ERRCODE = '23514', CONSTRAINT = 'request_plan_unpaid';
  END IF;
  IF EXISTS (SELECT 1 FROM project_plans p
              WHERE p.request_id = p_id AND p.completed_at IS NULL
                AND EXISTS (SELECT 1 FROM plan_stages s WHERE s.plan_id = p.request_id)) THEN
    RAISE EXCEPTION 'this project''s payment plan has not finished: the contractor has not accepted the schedule as it now stands'
      USING ERRCODE = '23514', CONSTRAINT = 'request_plan_unaccepted';
  END IF;

  UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
   WHERE id = p_id;
  UPDATE engagements e SET completed_at = coalesce(e.completed_at, now())
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL;
  INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
  SELECT e.contractor_id, job_key(p_id),
         left(coalesce(nullif(btrim(coalesce(p_title, '')), ''),
                       coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                          WHERE rt.request_id = p_id ORDER BY rt.ordinal LIMIT 1), 'مشروع')), 200),
         now(), e.id
    FROM engagements e
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL
     AND EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
  ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
END $$;
-- As it held before this replace: the app, and nobody else.
GRANT EXECUTE ON FUNCTION request_complete(uuid, text) TO mokawlon_app;
