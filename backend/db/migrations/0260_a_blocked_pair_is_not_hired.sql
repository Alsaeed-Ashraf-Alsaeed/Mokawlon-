-- منصة مقاولون — a blocked pair is not hired.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- 0259 took a default: when the customer and the contractor had blocked each other, the
-- hire went through and only the thread was withheld. `mokawlon-c8` built the half nobody
-- had named — the winner is still told, verbatim, «قبل عرضك، يمكنك الآن التواصل معه مباشرة»,
-- a promise of a channel the same transaction declined to open, and one the send would
-- refuse anyway. Three ways out were put to the owner; he chose the third: THE HIRE IS
-- REFUSED. Named `hire_blocked`, 23514, so core answers it as a 409 with a reason rather
-- than a 500, and asked in BOTH directions because `blocked_between` is symmetric and the
-- block a real contractor sets is the one that lands here.
--
-- The body is 0259's, generated from the installed function with each substitution asserted
-- to occur exactly once; only the refusal and the now-unconditional thread change.

-- Up Migration

CREATE OR REPLACE FUNCTION application_decide(p_application uuid, p_status application_status)
 RETURNS application_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE;
  decider_name text; opened uuid;
BEGIN
  IF p_application IS NULL OR p_status IS NULL THEN
    RAISE EXCEPTION 'a decision needs a quote and a status'
      USING ERRCODE = '22023', CONSTRAINT = 'decision_required';
  END IF;
  -- THE PROJECT IS LOCKED FIRST, THEN THE QUOTE — the one lock order (0223), and here it
  -- is what makes two customers' taps serialise instead of deadlock. 0040 locked the quote
  -- first: two approvals of two quotes on one project each held its own quote's row and
  -- waited for the other's, because the winner's trigger rejects every rival IN THE SAME
  -- STATEMENT and needs their rows. MEASURED, and the measurement needed lining up: two
  -- taps fired together never collided in three runs — the window is a few microseconds —
  -- so the test holds the request row from a third connection until both decisions have
  -- taken their first lock, then lets go. Under 0040's order that is a deadlock, 40P01, a
  -- 500 to a customer who did nothing wrong; under this order the second reads a quote the
  -- first has already rejected and is told «this project already has a hired contractor».
  -- Reading the quote unlocked to learn its project, then locking the project, then locking
  -- the quote means every decision on one project queues behind the request row, holding
  -- nothing while it waits.
  SELECT * INTO a FROM applications WHERE id = p_application;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR UPDATE;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  -- ONE ANSWER for "not yours" and "not there" (0256), so this cannot be walked for ids.
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  -- HIRING NEEDS A PROJECT THAT CAN HIRE (`mokawlon-2f`, `mokawlon-e6` — see 0040/0050 for
  -- the two live bugs these guards closed). Rejecting stays allowed on a closed or deleted
  -- project, because a rejection creates nothing.
  --
  -- ASKED BEFORE THE MOVE CHECK, deliberately: the customer whose second tap lost the race
  -- above is told «this project already has a hired contractor», which is what happened —
  -- not «a quote cannot move from rejected to approved», which is how it happened.
  IF p_status = 'approved' THEN
    IF EXISTS (SELECT 1 FROM applications o
                WHERE o.request_id = a.request_id AND o.status = 'approved' AND o.id <> a.id) THEN
      RAISE EXCEPTION 'this project already has a hired contractor; un-hire them before hiring another'
        USING ERRCODE = '23505', CONSTRAINT = 'request_already_hired';
    END IF;
    IF r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'only an open project can hire'
        USING ERRCODE = '23514', CONSTRAINT = 'project_open';
    END IF;
    -- A BLOCKED PAIR IS NOT HIRED (0260, Elsaid's decision). Either direction: the block is
    -- symmetric, and the one a real contractor sets is the one that lands here. 0259 hired
    -- and withheld the thread, which left the winner told «يمكنك الآن التواصل معه مباشرة»
    -- about a channel the same transaction had declined to open (`mokawlon-c8`).
    IF blocked_between(r.customer_id, a.contractor_id) THEN
      RAISE EXCEPTION 'one of you has blocked the other; this quote cannot be hired'
        USING ERRCODE = '23514', CONSTRAINT = 'hire_blocked';
    END IF;
  END IF;
  -- The four moves a customer makes. Withdrawing is the contractor's, and nothing moves a
  -- withdrawn quote.
  IF NOT ((a.status = 'pending'  AND p_status IN ('approved', 'rejected'))
       OR (a.status = 'approved' AND p_status = 'pending')
       OR (a.status = 'rejected' AND p_status = 'pending')) THEN
    RAISE EXCEPTION 'a quote cannot move from % to %', a.status, p_status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_move';
  END IF;

  -- THE DECISION. `trg_application_approval` fires on this statement and does the rest of
  -- the hire — rivals, request, engagement, parties, plan — before control returns here.
  UPDATE applications
     SET status = p_status,
         decided_at = CASE WHEN p_status IN ('approved', 'rejected') THEN now() END
   WHERE id = p_application;

  -- THE NEWS. Not on the ETL path: those decisions happened months ago and Firebase told
  -- those people then. Everything below is one transaction with the UPDATE above.
  IF app_is_etl() THEN RETURN p_status; END IF;
  -- Firebase's `_name()`: the customer's name, or «أحد المستخدمين» when there is none.
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO decider_name
    FROM accounts WHERE id = r.customer_id;

  IF p_status = 'approved' THEN
    -- The winner: `NotificationEvents.applicationApproved`, verbatim.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'تم قبول عرضك',
            decider_name || ' قبل عرضك، يمكنك الآن التواصل معه مباشرة',
            'request', r.id, r.customer_id, false);
    -- The losers: everyone THIS decision rejected. `decided_at = now()` is this transaction's
    -- stamp; a rival rejected in an earlier decision keeps an earlier one and is not told
    -- twice. `NotificationEvents.applicationRejected`, verbatim.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT o.contractor_id, 'applicationUpdate', 'لم يتم قبول عرضك',
           'اعتذر ' || decider_name || ' عن عرضك على هذا الطلب',
           'request', r.id, r.customer_id, false
      FROM applications o
     WHERE o.request_id = r.id AND o.id <> a.id
       AND o.status = 'rejected' AND o.decided_at = now();
    -- The thread the winner was just told they can use. A blocked pair never reaches here
    -- (refused above), so the promise in the notice is always kept. `conversation_open`
    -- derives its caller, which is the customer here; returns the existing thread if the
    -- two already have one.
    IF app_account_id() IS NOT NULL THEN
      opened := conversation_open(a.contractor_id, left(r.details, 200), r.id);
    END IF;
  ELSIF p_status = 'rejected' THEN
    -- One quote turned down on its own: the same words the losers get.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'لم يتم قبول عرضك',
            'اعتذر ' || decider_name || ' عن عرضك على هذا الطلب',
            'request', r.id, r.customer_id, false);
  END IF;
  -- Back to `pending` tells nobody: it is the customer changing their mind before anyone is
  -- owed an answer, and the un-hire's own consequences are the trigger's.
  RETURN p_status;
END $$
;

-- Restated: a definer can come back from a replace without its grants.
REVOKE ALL ON FUNCTION application_decide(uuid, application_status) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_decide(uuid, application_status) TO mokawlon_app;
