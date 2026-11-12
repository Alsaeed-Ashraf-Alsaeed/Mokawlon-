-- منصة مقاولون — 0435 (NOTIFY-ALL item 12, G2): an account that leaves takes the deal proposals waiting for its «نعم» with it. Each
-- proposal that names the leaving account and is still open, on a property or a good, is voided, and its publisher is told, once per ad.
--
-- WHY. A publisher proposes «تم الاتفاق مع فلان», and only the person named can answer it (0396, 0413). When the person named deleted
-- their account, nothing ended the proposal: it stayed `proposed` with nobody left to answer, and it held its ad's one open proposal
-- (`property_deals_one_open`, `listing_deals_one_open`), so the publisher could name nobody else until they thought to withdraw it, and
-- nobody told them why it never moved. That is against the owner's rule (10 Nov 2026, first-hand: «every single action should send a
-- notification»; 12 Nov, relayed: «EVERY ACTION SHOULD PUSH A NOTIFICATION»). 0398 wrote it down as not done: «nor an open deal
-- proposal (the deal's state machine is its own)».
--
-- WHAT IT DOES, in `account_delete`, after 0428's statement and BEFORE 0398's block, in ONE statement:
--   - every proposal that names the leaving account (`taker_id`) and is still `proposed`, on either board, is voided as a void voids it
--     (`state = 'voided'`, `answered_at = now()`, 0396): the ad is free for a new proposal at once;
--   - the publisher of each is told, ONCE PER AD (an ad has one open proposal, so one notice per proposal), unless the publisher's own
--     account is deleted: «أُلغي طلب التأكيد» (0434's title for the same event, seen from the other side) / «لم يعد الطرف الآخر متاحًا
--     على المنصة، فأُلغي طلب تأكيد أخذ «X». يمكنك اختيار شخص آخر.» — 0398's words for the other side of a leaver, the ad named as every
--     deal notice names it (`left(title, 40)` of the title kept on the deal), and the leaver not named (0398: a deletion names nobody).
--     Type `system`, as 0434's void and the withdrawal are (0396: the four deal types are one set, and «the question is gone» needs no type
--     of its own). Its TARGET is the ad (`property` or `listing`, with its id), as the answer doors' notices to the publisher are, so a tap
--     opens the publisher's own page of it. The system's (`by_system`, no actor, as every notice of a deletion is: 0398), so a block
--     between the two has no say.
--   Not told: the leaver; a publisher whose account is deleted (nobody to read it); a proposal that was not open (confirmed, declined,
--   withdrawn or voided already: none of them is touched); a retry (the early return stands before this); anything in ETL mode (the loader
--   writes history, not news: 0393, 0301). A SUSPENDED publisher is told, and reads it when the suspension ends (as 0434 tells a
--   suspended person named).
--
-- ONE STATEMENT, so the set voided and the set told are the same set. Both UPDATEs are data-modifying WITHs: they run to their end
-- whatever the INSERT reads, so in ETL mode, where the INSERT's `NOT app_is_etl()` lets nothing through, the proposals are voided all the
-- same (0428's method).
--
-- THE OTHER SIDE IS NOT HERE. A leaver who is the PUBLISHER takes their ads off both boards (`trg_owner_visibility` turns `owner_visible`
-- off at the closing UPDATE of `accounts`), and the void triggers then void those proposals and tell each person named (0434).
--
-- LOCKS. The account is locked first (FOR NO KEY UPDATE, 0412). This statement then locks the proposals' rows, which stand on OTHER
-- publishers' ads, without locking those ads: it changes no ad, and it does not change `property_id` or `listing_id`, so no foreign-key
-- check reaches the ad's row. Its INSERT takes each publisher's account row FOR KEY SHARE, which none of the locks the account paths
-- take conflicts with (FOR NO KEY UPDATE since 0412). A door on the same proposal in the same moment (a withdrawal or an answer: each locks the ad's row, then the deal's; 0396, 0406,
-- 0413) either holds the deal's row first, and this UPDATE waits, reads the row again no longer `proposed` and leaves it, so nobody is told
-- of a void that did not happen; or it waits for this one and reads `voided` («not_open»). A change of the ad that voids it (0434's
-- triggers) is the same race, and the first to write the row decides who is told. Nothing after this statement locks another publisher's
-- ad, so neither side can end up waiting on the other.
--
-- A PROPOSAL MADE IN THE SAME MOMENT as the deletion: the propose doors read `account_is_live(taker)` and then insert, and a row that
-- commits after this statement read the table is not among the rows it voids. It stays `proposed`, naming an account that has gone, as
-- every such proposal did before this file, and its publisher can still withdraw it (the withdraw doors ask nothing about the person
-- named). The window is one transaction long and needs two people acting at once; closing it is a lock the propose doors would take on the
-- person named's account row, a change to two more doors, and it is not built here.
--
-- COST. Two UPDATEs per deletion, each over the leaver's own open proposals, which the board's partial index of open proposals by
-- person named holds (`property_deals_taker_proposed`, 0410; `listing_deals_taker_proposed`, 0426), and one notice per proposal voided.
--
-- WHAT WAS ALREADY THERE. Accounts deleted before this migration may still be named in open proposals (on the shared test server, any
-- deleted there). They are voided here too, at the moment each account left, or at the proposal if that came after (`answered_at` is
-- never before `proposed_at`), and nobody is told: those deletions happened before this rule (0428's way).
--
-- NOT HERE. A SUSPENDED person named keeps their proposals: a suspension ends, and they can answer when it does; the publisher can
-- withdraw meanwhile. What a suspension tells the people around it belongs to the batch that brings suspension to the app.
--
-- `account_delete` is 0428's statement with ONE counted insertion, which the test applies to 0428's text (0301's method); its grant is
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

  -- 0435 (NOTIFY-ALL item 12, G2): the proposals waiting for the leaver's «نعم». Each one still open that names the leaver, on a
  -- property or a good, is voided as a void voids it (0396, 0413): nobody is left to answer it, and its ad is free for another
  -- proposal at once. The publisher of each is told once per ad, by the system, and a tap opens the ad: 0398's words for the other
  -- side of a leaver, and no name. A publisher who has left is not told. The leaver as a PUBLISHER is 0434's: the closing UPDATE of
  -- `accounts` takes their ads off the boards, and the void triggers tell each person named.
  -- ONE statement: both UPDATEs run to their end whatever the INSERT reads, so in ETL mode (no news) the proposals are voided all the same.
  WITH voided_properties AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, property_id, property_title),
  voided_listings AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, listing_id, listing_title),
  voided (owner_id, target_type, target_id, title) AS (
    SELECT owner_id, 'property'::notification_target, property_id, property_title FROM voided_properties
    UNION ALL
    SELECT owner_id, 'listing'::notification_target, listing_id, listing_title FROM voided_listings)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT v.owner_id, 'system'::notification_type, 'أُلغي طلب التأكيد',
         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «' || left(v.title, 40) || '». يمكنك اختيار شخص آخر.',
         v.target_type, v.target_id, true
    FROM voided v
    JOIN accounts o ON o.id = v.owner_id AND o.deleted_at IS NULL
   WHERE NOT app_is_etl()
   ORDER BY v.target_type, v.target_id;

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
REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- WHAT WAS ALREADY THERE: the open proposals that name an account deleted before this migration, voided at the moment it left (or at the
-- proposal, if that came after). Nobody is told: those deletions happened before this rule (history, not news).
UPDATE property_deals d
   SET state = 'voided', answered_at = greatest(c.deleted_at, d.proposed_at)
  FROM accounts c
 WHERE c.id = d.taker_id AND c.deleted_at IS NOT NULL AND d.state = 'proposed';
UPDATE listing_deals d
   SET state = 'voided', answered_at = greatest(c.deleted_at, d.proposed_at)
  FROM accounts c
 WHERE c.id = d.taker_id AND c.deleted_at IS NOT NULL AND d.state = 'proposed';
