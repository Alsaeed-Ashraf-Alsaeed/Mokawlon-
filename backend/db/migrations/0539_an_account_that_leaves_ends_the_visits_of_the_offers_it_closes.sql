-- Up Migration
-- منصة مقاولون — 0539 (offrw D, R8): an account that leaves ENDS the live visits of the offers it withdraws or closes, and the notice the other person already gets says so.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. THE OWNER, 6 Dec 2026, first-hand, «2-a»: when an account is deleted, the live visits of the offers it withdraws or closes END, and the notice the other person already gets says so: the clause
-- «وأُلغيت المعاينة» is added to it; where one notice covers more than one ended visit, «وأُلغيت المعاينات». The clause is the owner's (approved at 0521, 27 Nov, and 0533, 30 Nov); a notice about
-- an offer with no live visit says exactly what it says today. A deletion marks and keeps every row (17 Sep), so until now two states stayed LIVE after it, found by the follow-up survey (R8):
--   * 6a, the leaver is a CONTRACTOR: 0428 withdraws his pending offers (status only). 0530's `application_withdraw` ends a live visit in the same statement, so his own withdrawal ended it and his
--     deletion did not: a withdrawn offer kept a proposed or confirmed visit. The customer's notice (one per project, «سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة») now says
--     « وأُلغيت المعاينة» when that project's withdrawn offer had a live visit, and carries the offer's id as the withdrawal's own notice does (0530).
--   * 6b, the leaver is a CUSTOMER: 0398 closes his open projects and tells each contractor with a pending offer once («أُغلق الطلب الذي قدّمت عليه» one project, «أُغلقت الطلبات التي قدّمت عليها» several).
--     Those offers kept any live visit. They end it now, and each contractor's one notice says « وأُلغيت المعاينة» when exactly one of his visits ended, « وأُلغيت المعاينات» when two or more did,
--     nothing when none did.
--
-- WHAT. `account_delete(uuid)` is RESTATED FROM ITS LIVE TEXT (`pg_get_functiondef` on a database built through 0537, the last migration at the base: byte for byte 0454's statement), with three counted changes and nothing else:
--   1. the `withdrawn` statement sets `visit_status` to `none` on a quote whose visit is proposed or confirmed (`visit_at` is kept: the table's CHECK `visit_status = 'none' OR visit_at IS NOT NULL` needs it),
--      outside the loader's mode, and reads the OLD status in the same UPDATE (`RETURNING old.visit_status`, PostgreSQL 18), so the clause is exact for the row the UPDATE really changed even when a visit
--      was proposed in the moment between; the notice joins the withdrawn rows and gains the clause and `application_id`;
--   2. in the branch that already tells the leaver's applicants (not in the loader's mode, after the leaver's open projects are locked in id order), ONE statement ends the live visits of the pending
--      quotes on those projects and keeps the ids it ended;
--   3. the contractor's one notice gains the clause from those ids.
-- A hired (approved) quote is not touched (its project is under way, not open; the notice says nothing of it); a declined visit or none stays as it is. No new notice and no new type: the receivers, the
-- type, the target and the place each notice opens are 0454's. In the loader's mode the quote is withdrawn and the project closed as before and NO visit is ended: a loaded row keeps its source state
-- (0521). The lock order is the house one: the account, then the leaver's projects (id order), then the quotes by the statement that changes them.
--
-- GRANTS. `REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro`, as 0454 restated it; no GRANT: the app calls `account_delete_confirm`, which runs it as the owner.
-- COST. One more column in the UPDATE the 6a statement already runs, and one UPDATE of the pending quotes on the projects the leaver closes (read by `applications_request_id_contractor_id_key`'s leading column,
-- as the notice's own read is), only for a customer who has open projects. No index, no table, no trigger.

-- account_delete: 0454's statement, with the visit of a quote it withdraws or closes ended and said (0539)
CREATE OR REPLACE FUNCTION public.account_delete(p_account uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE subject accounts%ROWTYPE; ended_ uuid[] := '{}';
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
  -- 0539 (offrw D, R8; the owner, 6 Dec 2026, «2-a»): a withdrawn quote ENDS ITS LIVE VISIT as the contractor's own withdrawal does (0530: `visit_status` to none, `visit_at` kept, the table's CHECK
  -- needs it), in the same statement, and the notice says so: « وأُلغيت المعاينة» is added to the body only for the project whose withdrawn quote had a live visit (proposed or confirmed).
  -- The old status is read by the UPDATE itself (`RETURNING old.…`, the row version it really changed, so a visit proposed in the same moment is not missed), never by a second read.
  -- The loader's rows keep their source state (0521): `NOT app_is_etl()` stands in the SET and in the answer. The notice carries the quote's id (0530): one quote per project and contractor.
  -- ONE statement: the UPDATE runs to its end whatever the INSERT reads, so in ETL mode (no news) the quotes are withdrawn all the same.
  WITH withdrawn AS (
    UPDATE applications SET status = 'withdrawn', withdrawn_at = now(),
           visit_status = CASE WHEN NOT app_is_etl() AND visit_status IN ('proposed', 'confirmed') THEN 'none'::visit_status ELSE visit_status END
     WHERE contractor_id = p_account AND status = 'pending'
    RETURNING id, request_id, NOT app_is_etl() AND old.visit_status IN ('proposed', 'confirmed') AS visit_ended)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system, application_id)
  SELECT r.customer_id, 'applicationUpdate'::notification_type, 'تم سحب أحد العروض',
         'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة' || CASE WHEN w.visit_ended THEN ' وأُلغيت المعاينة' ELSE '' END,
         'request'::notification_target, r.id, true, w.id
    FROM withdrawn w
    JOIN requests r ON r.id = w.request_id
    JOIN accounts c ON c.id = r.customer_id AND c.deleted_at IS NULL
   WHERE r.status = 'open' AND r.deleted_at IS NULL AND r.customer_id <> p_account
     AND NOT app_is_etl()
   ORDER BY r.id;

  -- 0435 (NOTIFY-ALL item 12, G2): the proposals waiting for the leaver's «نعم». Each one still open that names the leaver, on a
  -- property or a good, is voided as a void voids it (0396, 0413): nobody is left to answer it, and its ad is free for another
  -- proposal at once. The publisher of each is told once per ad, by the system, and a tap opens the chat: 0398's words for the other
  -- side of a leaver, and no name. A publisher who has left is not told. The leaver as a PUBLISHER is 0434's: the closing UPDATE of
  -- `accounts` takes their ads off the boards, and the void triggers tell each person named.
  -- 0452: the chat is the one the deal is shown in (deal_conversation, as 0450's void triggers read it), whose room says the
  -- leaver is gone (0442); a pair with no chat keeps the ad, the target until 0452.
  -- ONE statement: both UPDATEs run to their end whatever the INSERT reads, so in ETL mode (no news) the proposals are voided all the same.
  WITH voided_properties AS (
    UPDATE property_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, property_id, property_title, deal_conversation(owner_id, taker_id, 'property', property_id) AS chat),
  voided_listings AS (
    UPDATE listing_deals SET state = 'voided', answered_at = now()
     WHERE taker_id = p_account AND state = 'proposed'
    RETURNING owner_id, listing_id, listing_title, deal_conversation(owner_id, taker_id, 'listing', listing_id) AS chat),
  voided (owner_id, target_type, target_id, title, chat) AS (
    SELECT owner_id, 'property'::notification_target, property_id, property_title, chat FROM voided_properties
    UNION ALL
    SELECT owner_id, 'listing'::notification_target, listing_id, listing_title, chat FROM voided_listings)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT v.owner_id, 'system'::notification_type, 'أُلغي طلب التأكيد',
         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «' || notice_cut(v.title, 40) || '». يمكنك اختيار شخص آخر.',
         CASE WHEN v.chat IS NULL THEN v.target_type ELSE 'chat'::notification_target END, coalesce(v.chat, v.target_id), true
    FROM voided v
    JOIN accounts o ON o.id = v.owner_id AND o.deleted_at IS NULL
   WHERE NOT app_is_etl()
   ORDER BY v.target_type, v.target_id;

  -- 0441 (NOTIFY-ALL item 12; the owner, 13 Nov 2026): each case against the leaver that is still open tells its complainant once,
  -- by the system, and a tap opens the case (0375). The complainant is the live account whose phone filed it (0373), never the
  -- leaver. The case does not move. A complainant who leaves tells the respondent nothing (the owner's choice: the register never
  -- says who complained). A case filed in the same moment waits at this account's row (complaint_register, 0441): it is seen
  -- here, or it is filed after this commits, against nobody.
  INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
  SELECT a.id, 'moderation'::notification_type, 'تحديث على الشكوى ' || chr(8294) || c.case_number || chr(8297),
         'لم يعد الحساب الذي قدّمت الشكوى بحقه متاحًا على المنصة، والشكوى ما زالت قائمة.', true, 'complaint'::notification_place, c.id
    FROM complaints c
    JOIN complaint_statuses s ON s.status = c.status AND s.is_open
    JOIN accounts a ON a.phone = c.complainant_phone AND a.deleted_at IS NULL AND a.id <> p_account
   WHERE c.against_id = p_account
     AND NOT app_is_etl()
   ORDER BY c.id;

  -- 0398 (NOTIFY-ALL C): whoever this leaves mid-way is told, in this transaction, BEFORE the projects are closed, because the
  -- quotes are read as they stand now. The retry above has returned already, so it tells nobody twice. The loader writes
  -- history, not news (0393, 0301): in ETL mode none of this runs, and the projects are closed all the same.
  IF NOT app_is_etl() THEN
    -- The account is locked above; its open projects are locked now, in id order, so a door that locks a project (a decision,
    -- a reopen) waits for this one and then finds it closed, and the set told is the set closed.
    PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;
    -- 0539 (offrw D, R8; the owner, 6 Dec 2026, «2-a»): the projects are closed below, and a pending quote on a closed project ends its LIVE VISIT (`visit_status` to none, `visit_at` kept) as a closing ends
    -- it everywhere (0521). The projects are locked above and the quotes by this statement (the house order); the status is read by the UPDATE on the row it changes, and the ids it ended are kept for the
    -- notice below. A hired quote is not named here (a project with a hire is under way, not open); a declined visit or none stays as it is.
    WITH e AS (
      UPDATE applications o SET visit_status = 'none'
        FROM requests r
       WHERE r.id = o.request_id AND r.customer_id = p_account AND r.status = 'open'
         AND o.status = 'pending' AND o.visit_status IN ('proposed', 'confirmed')
      RETURNING o.id)
    SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
    -- ONE notice per contractor however many of these projects they quoted on. A pending quote only (a rejected, withdrawn or
    -- hired one has been answered), on a project still shown (not withdrawn), to an account that can read it. It opens
    -- «عروضي» (0452: `myOffers`, 0451), the contractor's own quotes, where each stays listed: the project is hidden from them now.
    -- 0539: « وأُلغيت المعاينة» is added when exactly one of that contractor's visits ended just above, « وأُلغيت المعاينات» when two or more did, nothing when none did (the owner's words, 0521 and 0533).
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT q.contractor_id, 'requestUpdate'::notification_type,
           CASE WHEN q.projects = 1 THEN 'تم إغلاق الطلب' ELSE 'تم إغلاق الطلبات' END,
           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END
             || CASE WHEN q.visits = 1 THEN ' وأُلغيت المعاينة' WHEN q.visits > 1 THEN ' وأُلغيت المعاينات' ELSE '' END,
           'myOffers'::notification_place, true
      FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects, count(DISTINCT o.id) FILTER (WHERE o.id = ANY (ended_)) AS visits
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
