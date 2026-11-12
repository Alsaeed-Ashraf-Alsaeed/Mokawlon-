-- منصة مقاولون — 0428 (NOTIFY-ALL E): a contractor who deletes their account takes their undecided quotes with them. Each quote of
-- theirs that is still PENDING is withdrawn, and the customer of each OPEN project one stood on is told, once per project.
--
-- WHY. 0398 told the people a leaving CUSTOMER leaves mid-way, and wrote down what it did not do: «It does not touch the leaver's OWN
-- quotes on other customers' projects». Those stayed `pending`. The customer's list (D11, `listQuotes`) kept drawing them as live
-- offers, with the leaver's name (the read policy on `accounts` lets a customer read whoever quoted on their project, deleted or not),
-- and `application_decide` hired one: it asks whether the project is open, already hired or blocked, never whether the contractor is
-- still here. So a customer could hire an account nobody answers for, and nobody told them the offer had gone, against the owner's rule
-- (10 Nov 2026, first-hand: «every single action should send a notification»; 12 Nov, relayed: «EVERY ACTION SHOULD PUSH A
-- NOTIFICATION»).
--
-- WHAT IT DOES, in `account_delete`, after the retry's early return and BEFORE 0398's block, in ONE statement:
--   - every quote of the leaving account that is still `pending`, on any project, is withdrawn as the contractor's own withdrawal
--     withdraws it (`status = 'withdrawn'`, `withdrawn_at = now()`, 0307). D11 still lists it, and the app's card reads «سحب المقاول
--     عرضه» with no accept button; and nothing moves a withdrawn quote: it can no longer be hired (`application_decide`), countered
--     (`application_round`) or given a visit (`application_visit`), and only its own contractor could re-file it;
--   - the customer of each project where one was withdrawn is told, ONCE per project, when that quote could have been hired: the
--     project is OPEN and its customer has not withdrawn it (the one state `application_decide` hires in), and the customer's own
--     account is not deleted. «تم سحب أحد العروض» (0307's title for a withdrawal) / «سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا
--     على المنصة». No name: the one who withdrew it is gone (0398's rule for what a deletion says). «لم يعد … متاحًا على المنصة» is the
--     phrase 0398 already gives the other side of a hire, the same for a deletion and a suspension. Type `applicationUpdate` (a
--     withdrawal's type: the app's mute and its badges treat it as one); target the project, so a tap opens the page the card is on;
--     the system's (`by_system`, no actor, as every notice of a deletion is, 0398), so a block between the two has no say, and its push
--     spends no sender's ceiling (`push_quota_take` lets a system or actorless notice through without counting it).
--   Not told: the customer of a project that is closed, waiting for a review, rejected, in progress or completed, or that they withdrew
--   (the quote is withdrawn all the same: a project that reopens must not show a live offer from somebody who has left); a quote that
--   was not pending (rejected or withdrawn already; the hired one is a hire, which 0398's «تعذّرت متابعة المشروع» covers); the leaver; a
--   retry (the early return stands before this); anything in ETL mode (the loader writes history, not news: 0393, 0301).
--
-- ONE STATEMENT, so the set withdrawn and the set told are the same set. The UPDATE … RETURNING is a data-modifying WITH: it runs to its
-- end whatever the INSERT reads, so in ETL mode, where the INSERT's `NOT app_is_etl()` lets nothing through, the quotes are withdrawn
-- all the same, as the projects are closed all the same.
--
-- WHERE IT STANDS, AND THE LOCKS. The account is locked first (FOR NO KEY UPDATE, 0412); this UPDATE then locks the leaver's pending
-- quotes, rows on OTHER customers' projects, whose project rows it does not lock (it changes no project); then 0398 locks the leaver's
-- own open projects in id order. It stands BEFORE 0398's block, because of a hire made in the same moment: `application_decide` locks
-- the project, then the quote. If the decision holds the quote first, this UPDATE waits for it, finds it `approved` when it goes on, and
-- leaves it; 0398's statements run after this one and read the hire that now exists, and its customer is told by them. If this holds
-- the quote first, the decision waits and then reads `withdrawn`: «a quote cannot move from withdrawn to approved». Placed after 0398's
-- block, a hire made between the two would be told by nobody. A rival rejected by another contractor's hire in the same moment: the
-- first to lock the row wins, and the other finds it no longer pending.
--
-- WHAT WAS ALREADY THERE. Accounts deleted before this migration may still hold pending quotes (on the shared test server, any deleted there).
-- They are withdrawn here too, at the moment each account left (`withdrawn_at` = its `deleted_at`), and nobody is told: those deletions
-- happened before this rule.
--
-- NOT HERE. A REJECTED quote of a deleted contractor can still be put back to pending and then hired by its customer
-- (`application_decide` allows rejected → pending and asks nothing about the contractor): a guard in that door, a batch of its own. A
-- SUSPENDED contractor's quotes stay as they are: a suspension ends. A deal on a property or a good has its own states.
--
-- `account_delete` is 0412's statement with ONE counted insertion, which the test applies to 0412's text (0301's method); its grant is
-- restated as installed: the owner's alone (the app reaches it only through `account_delete_confirm`, 0224).

-- account_delete
CREATE OR REPLACE FUNCTION public.account_delete(p_account uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE subject accounts%ROWTYPE;
BEGIN
  -- Self-service, as before: removing somebody else's account is a suspension.
  IF NOT app_is_etl() AND app_account_id() IS DISTINCT FROM p_account THEN
    RAISE EXCEPTION 'an account is deleted by the person who owns it'
      USING ERRCODE = '42501';
  END IF;

  -- `accounts` first, the lock order every account path uses.
  SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  -- Idempotent: B6 answers {done: true}, and a retry is the ordinary case.
  IF subject.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  -- 0428 (NOTIFY-ALL E): the leaver's own quotes. Each one still pending, on any project, is withdrawn as the contractor's own
  -- withdrawal withdraws it (0307): nothing moves a withdrawn quote, so nobody hires it. The customer of each project where one was
  -- withdrawn is told once, while that quote could have been hired: an open project its customer has not withdrawn, a customer still
  -- here. No name and no actor: whoever withdrew it is gone, and the notice is the system's (0398). It stands before 0398's block: a
  -- hire of one of these quotes either waits for this row and reads 'withdrawn', or was made first, and 0398's hires below read it.
  -- ONE statement: the UPDATE runs to its end whatever the INSERT reads, so in ETL mode (no news) the quotes are withdrawn all the same.
  WITH withdrawn AS (
    UPDATE applications SET status = 'withdrawn', withdrawn_at = now()
     WHERE contractor_id = p_account AND status = 'pending'
    RETURNING request_id)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT r.customer_id, 'applicationUpdate'::notification_type, 'تم سحب أحد العروض',
         'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة', 'request'::notification_target, r.id, true
    FROM requests r
    JOIN accounts c ON c.id = r.customer_id AND c.deleted_at IS NULL
   WHERE r.id IN (SELECT request_id FROM withdrawn)
     AND r.status = 'open' AND r.deleted_at IS NULL AND r.customer_id <> p_account
     AND NOT app_is_etl()
   ORDER BY r.id;

  -- 0398 (NOTIFY-ALL C): whoever this leaves mid-way is told, in this transaction, BEFORE the projects are closed, because the
  -- quotes are read as they stand now. The retry above has returned already, so it tells nobody twice. The loader writes
  -- history, not news (0393, 0301): in ETL mode none of this runs, and the projects are closed all the same.
  IF NOT app_is_etl() THEN
    -- The account is locked above; its open projects are locked now, in id order, so a door that locks a project (a decision,
    -- a reopen) waits for this one and then finds it closed, and the set told is the set closed.
    PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;
    -- ONE notice per contractor however many of these projects they quoted on. A pending quote only (a rejected, withdrawn or
    -- hired one has been answered), on a project still shown (not withdrawn), to an account that can read it. It opens
    -- nothing: the places have no list of a contractor's own quotes, and the project is hidden from them now.
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT q.contractor_id, 'requestUpdate'::notification_type,
           CASE WHEN q.projects = 1 THEN 'تم إغلاق الطلب' ELSE 'تم إغلاق الطلبات' END,
           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END,
           true
      FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects
              FROM applications o
              JOIN requests r ON r.id = o.request_id
              JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
             WHERE r.customer_id = p_account AND r.status = 'open' AND r.deleted_at IS NULL
               AND o.status = 'pending' AND o.contractor_id <> p_account
             GROUP BY o.contractor_id) q;
    -- And the other side of each live hire, in the words a suspension uses too.
    PERFORM account_away_tells_hires(p_account);
  END IF;

  UPDATE requests SET status = 'closed'
   WHERE customer_id = p_account AND status = 'open';

  UPDATE sessions SET revoked_at = now(), revoked_reason = 'deleted'
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE push_tokens SET dead_at = now(), dead_reason = 'account deleted'
   WHERE account_id = p_account AND dead_at IS NULL;

  UPDATE moderators SET revoked_at = now()
   WHERE account_id = p_account AND revoked_at IS NULL;

  UPDATE accounts SET deleted_at = now(), updated_at = now()
   WHERE id = p_account;
END $function$;
REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC;

-- WHAT WAS ALREADY THERE: the pending quotes of accounts deleted before this migration, withdrawn at the moment each account left. Nobody
-- is told: those deletions happened before this rule (history, not news).
UPDATE applications a
   SET status = 'withdrawn', withdrawn_at = c.deleted_at
  FROM accounts c
 WHERE c.id = a.contractor_id AND c.deleted_at IS NOT NULL AND a.status = 'pending';
