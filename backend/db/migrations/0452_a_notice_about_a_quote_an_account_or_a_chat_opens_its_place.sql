-- منصة مقاولون — every notice opens its exact place, step 2 of 2: a notice about a quote, an account or a chat opens it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 14 Nov 2026, first-hand: «pressing on any notifcation should redirect the uset to the place of the notfcation , fo
-- example a user declined a confimation the user gets a notifcation if they pressed it you should opne the chat and so on», and
-- «every notifcation should redirect to the exact location». 0450 pointed the deal notices at their chat. These are the rest that
-- opened nothing, or less than their place.
--
-- WHAT A TAP OPENED, AND OPENS NOW.
--   To a contractor whose quote's project went out of their reach, «عروضي» (`myOffers`, 0451): the contractor's own quotes, where
--   that quote is still listed, its project gone or not (core's myOffers, GET /api/v1/me/offers). Each opened nothing:
--     «تم إغلاق الطلب» / «تم إغلاق الطلبات», the customer deleted their account (account_delete);
--     «الطلب غير متاح حاليًا» / «الطلبات غير متاحة حاليًا», the customer was suspended (account_suspended_tells_applicants);
--     «تم حذف الطلب», the customer withdrew the project (request_withdraw_tells_applicants);
--     «لم يعد الطلب متاحًا», a moderator took the project down (report_tells_owner; «عاد الطلب متاحًا» keeps the project).
--   «عاد الطلب», the customer back from a suspension, opens THAT project (target 'request'), on the board again; «عادت الطلبات»,
--   several at once, opens «عروضي» (account_back_tells_counterparties). Both opened nothing.
--   «عاد الطرف الآخر» and «تعذّرت متابعة المشروع», to the other side of a live hire, opened «طلباتي» for a customer and nothing for
--   a contractor; a contractor's now opens «عروضي», where the hired quote is (account_back_tells_counterparties,
--   account_away_tells_hires).
--   «أُلغي طلب التأكيد», a proposal voided because the person named deleted their account, to the publisher: it opened the advert,
--   and opens the deal's chat now, as 0450's void triggers do (deal_conversation, the chat the deal is shown in, whose room says the
--   other party is gone, 0442), and the advert still when the pair has no chat (account_delete).
--   «تم توثيق هويتك عبر نفاذ» and «تعذّر توثيق الهوية», to the account (nafath_bind), and «انتهى إيقاف حسابك» (account_unsuspend,
--   suspension_end_sweep): the account's own page (`account`), as the welcome. Each opened nothing. «هوية نفاذ مكررة», to the
--   moderators, is unchanged and opens nothing: no screen of the app shows a moderator an account, and it names none.
--   A reported chat's notices (report_tells_reporter's «راجعنا بلاغك», report_restore_tells_reporter's «أُعيد النظر في بلاغك»,
--   report_tells_owner's two to the message's owner) opened the chats page and open the chat now: target 'chat' (0449) and the
--   conversation, when it resolves and the receiver is one of its two people; else the chats page, as before.
--
-- WHAT A CHAT'S REPORT NAMES. report_targets says a `chatMessage` report is about a row of `messages` (0140), and a takedown reads
-- it so: report_resolve holds the row's sender to be the party reported, and hides it. But both apps file a chat's report from the
-- room's menu with `contentId` the THREAD's id (the app's chat_room_page, the site's ChatRoom), so the report as filed names a chat,
-- and only a report naming a message can be taken down. So the reporter's notice reads either: the chat a message is in, or the chat
-- content_id names. The owner's notices, and the reporter's on a restore, follow a takedown, so they read the message's chat.
--
-- THE RECEIVER CAN OPEN IT. The voided deal's chat is the publisher's own pair (deal_conversation reads only that pair's chats). A
-- report's chat is named only to one of its two people (conversations_party shows them their pair's chats); a content_id a filer
-- made up names nothing they cannot already open. A project opened by «عاد الطلب» is open, its customer back, and the contractor's
-- quote on it pending. «عروضي» and the account page are the reader's own. Every row stays on notifications_check1's arms: a target
-- with its id and no place, or a place and no target (none here carries the complaint's id).
--
-- EVERYTHING ELSE AS INSTALLED. Each writer is the statement pg_get_functiondef gives of the installed function (its last
-- migration's text, held so by this file's test), its body with counted changes (0301's method): the target and place columns and
-- values, the comments that named them, and for a chat the one read that finds it. Sets, words, dedupe, locks, order, ETL mode,
-- SECURITY DEFINER, owner, search_path and volatility are untouched; the reporter's dedupe compares the target it writes, so it
-- reads the chat where the chat is written. The bootstrap's event trigger strips EXECUTE on every CREATE OR REPLACE of a definer,
-- so each grant is restated as installed: request_withdraw_tells_applicants and account_unsuspend the app's, nafath_bind and
-- suspension_end_sweep the worker's, the other seven nobody's. CREATE OR REPLACE keeps the function comments, and none named a
-- target.
--
-- AND ONE REFUSAL, nafath_bind's. This file's test is the first in the database suite to call it, so the suite's null probe
-- (test/null-probe-hook.mjs: a definer called with one required argument NULL must not write) ran over it for the first time, and
-- found that a call with no sealed identity (p_enc NULL) bound one anyway, with no sealed copy. The settlement already refuses an
-- `ok` without it (nafath_identity_required, 0293) and the worker never sends one, so the binding refuses it by the same name now,
-- before it reads the transaction. Nothing a real call sends is refused.
--
-- COST. account_delete: one probe of conversations_pair_advert per proposal it voids (0450's, measured there). A chat's report: one
-- primary-key read of messages and one of conversations per notice. account_back_tells_counterparties: an array_agg over rows it
-- already reads. Nothing else is read.
--
-- NOT HERE. contractor_contacted («تواصل جديد»): nothing in the app calls it since calls and WhatsApp went. The app half, opening
-- `myOffers`: general's other agent; an app built before it reads a place it does not know and opens nothing. The site: phase 2,
-- untouched.

-- Up Migration

-- account_delete: 0441's statement; the voided proposal opens its chat, the closed projects «عروضي»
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
         'لم يعد الطرف الآخر متاحًا على المنصة، فأُلغي طلب تأكيد أخذ «' || left(v.title, 40) || '». يمكنك اختيار شخص آخر.',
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
    -- ONE notice per contractor however many of these projects they quoted on. A pending quote only (a rejected, withdrawn or
    -- hired one has been answered), on a project still shown (not withdrawn), to an account that can read it. It opens
    -- «عروضي» (0452: `myOffers`, 0451), the contractor's own quotes, where each stays listed: the project is hidden from them now.
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT q.contractor_id, 'requestUpdate'::notification_type,
           CASE WHEN q.projects = 1 THEN 'تم إغلاق الطلب' ELSE 'تم إغلاق الطلبات' END,
           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END,
           'myOffers'::notification_place, true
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

-- account_suspended_tells_applicants: 0414's statement; the hidden projects open «عروضي»
CREATE OR REPLACE FUNCTION public.account_suspended_tells_applicants(p_account uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE told int;
BEGIN
  -- 0452: a tap opens «عروضي» (myOffers, 0451), the contractor's own quotes, where each stays listed while its project is hidden.
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT q.contractor_id, 'requestUpdate'::notification_type,
         CASE WHEN q.projects = 1 THEN 'الطلب غير متاح حاليًا' ELSE 'الطلبات غير متاحة حاليًا' END,
         CASE WHEN q.projects = 1 THEN 'الطلب الذي قدّمت عليه غير متاح حاليًا وقد يعود لاحقًا'
              ELSE 'الطلبات التي قدّمت عليها غير متاحة حاليًا وقد تعود لاحقًا' END,
         'myOffers'::notification_place, true
    FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects
            FROM applications o
            JOIN requests r ON r.id = o.request_id
            JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
           WHERE r.customer_id = p_account AND r.status = 'open' AND r.deleted_at IS NULL
             AND o.status = 'pending' AND o.contractor_id <> p_account
           GROUP BY o.contractor_id) q;
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION account_suspended_tells_applicants(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- request_withdraw_tells_applicants: 0300's statement; the withdrawn project opens «عروضي»
CREATE OR REPLACE FUNCTION public.request_withdraw_tells_applicants(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- No project is left to open (the phone's notice had no target), but the quote is still in «عروضي»: a tap opens that (0452).
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate', 'تم حذف الطلب',
         'حذف ' || my_name || ' الطلب الذي قدّمت عليه', 'myOffers'::notification_place, me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me;
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them.
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION request_withdraw_tells_applicants(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_withdraw_tells_applicants(uuid) TO mokawlon_app;

-- account_back_tells_counterparties: 0414's statement; a contractor's side opens «عروضي»; one project back opens it, several «عروضي»
CREATE OR REPLACE FUNCTION public.account_back_tells_counterparties(p_accounts uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE told int; more int;
BEGIN
  -- 0452: a customer's side opens «طلباتي», a contractor's «عروضي» (myOffers, 0451); until 0452 a contractor's opened nothing.
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT h.counterparty, 'requestUpdate'::notification_type, 'عاد الطرف الآخر', 'يمكنك متابعة المشروع من جديد',
         CASE WHEN bool_or(h.is_customer) THEN 'myRequests' ELSE 'myOffers' END::notification_place, true
    FROM (SELECT x.id AS subject,
                 CASE WHEN e.customer_id = x.id THEN e.contractor_id ELSE e.customer_id END AS counterparty,
                 e.contractor_id = x.id AS is_customer
            FROM unnest(p_accounts) AS x(id)
            JOIN engagements e ON e.customer_id = x.id OR e.contractor_id = x.id
           WHERE e.cancelled_at IS NULL AND e.completed_at IS NULL) h
    JOIN accounts a ON a.id = h.counterparty AND a.deleted_at IS NULL
   WHERE h.counterparty <> h.subject
   GROUP BY h.counterparty;
  GET DIAGNOSTICS told = ROW_COUNT;

  -- 0452: one project opens that project, on the board again; several open «عروضي» (myOffers, 0451), where each is listed.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT q.contractor_id, 'requestUpdate'::notification_type,
         CASE WHEN q.projects = 1 THEN 'عاد الطلب' ELSE 'عادت الطلبات' END,
         CASE WHEN q.projects = 1 THEN 'الطلب الذي قدّمت عليه متاح من جديد'
              ELSE 'الطلبات التي قدّمت عليها متاحة من جديد' END,
         CASE WHEN q.projects = 1 THEN 'request'::notification_target END,
         CASE WHEN q.projects = 1 THEN q.project END,
         CASE WHEN q.projects > 1 THEN 'myOffers'::notification_place END,
         true
    FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects, (array_agg(o.request_id))[1] AS project
            FROM applications o
            JOIN requests r ON r.id = o.request_id
            JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
           WHERE r.customer_id = ANY (p_accounts) AND r.status = 'open' AND r.deleted_at IS NULL
             AND o.status = 'pending' AND o.contractor_id <> r.customer_id
           GROUP BY o.contractor_id) q;
  GET DIAGNOSTICS more = ROW_COUNT;
  RETURN told + more;
END $function$;
REVOKE ALL ON FUNCTION account_back_tells_counterparties(uuid[]) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- account_away_tells_hires: 0398's statement; a contractor's side opens «عروضي»
CREATE OR REPLACE FUNCTION public.account_away_tells_hires(p_account uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE told int;
BEGIN
  -- 0452: a customer's side opens «طلباتي», a contractor's «عروضي» (myOffers, 0451); until 0452 a contractor's opened nothing.
  INSERT INTO notifications (account_id, type, title, body, opens, by_system)
  SELECT h.counterparty, 'requestUpdate'::notification_type, 'تعذّرت متابعة المشروع',
         'لم يعد الطرف الآخر متاحًا على المنصة',
         CASE WHEN bool_or(h.is_customer) THEN 'myRequests' ELSE 'myOffers' END::notification_place, true
    FROM (SELECT CASE WHEN e.customer_id = p_account THEN e.contractor_id ELSE e.customer_id END AS counterparty,
                 e.contractor_id = p_account AS is_customer
            FROM engagements e
           WHERE (e.customer_id = p_account OR e.contractor_id = p_account)
             AND e.cancelled_at IS NULL AND e.completed_at IS NULL) h
    JOIN accounts a ON a.id = h.counterparty AND a.deleted_at IS NULL
   WHERE h.counterparty <> p_account
   GROUP BY h.counterparty;
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION account_away_tells_hires(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- report_tells_owner: 0437's statement; a message's owner opens its chat; a project taken down opens «عروضي» for its contractors
CREATE OR REPLACE FUNCTION public.report_tells_owner(p_report uuid, p_restored boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_type notification_type := 'moderation';
        v_place notification_place; v_target notification_target; v_target_id uuid;
BEGIN
  -- 0437: a caller that lost the flag must not write the takedown's words by default. A NULL reads as «hidden» (a CASE on NULL takes
  -- its ELSE) and would tell the owner, and now the contractors on a project, that something left which did not (the one-NULL probe:
  -- a definer handed NULL in a required position changes nothing; review_tells_subject refuses it the same way, 0400).
  IF p_restored IS NULL THEN
    RAISE EXCEPTION 'a report notice says whether the content was hidden or put back' USING ERRCODE = '22023', CONSTRAINT = 'restored_required';
  END IF;
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.content_id IS NULL OR r.reported_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلانك العقاري';
      IF p_restored THEN v_target := 'property'; v_target_id := r.content_id; ELSE v_place := 'myProperties'; END IF;
    WHEN 'good' THEN v_what := 'إعلانك في سوق المواد';
      IF p_restored THEN v_target := 'listing'; v_target_id := r.content_id; ELSE v_place := 'myListings'; END IF;
    WHEN 'sponsoredAd' THEN v_what := 'إعلانك الممول';
      IF p_restored THEN v_target := 'sponsoredAd'; v_target_id := r.content_id; ELSE v_place := 'myAds'; END IF;
    WHEN 'askedService' THEN v_what := 'طلبك';
      IF p_restored THEN v_target := 'request'; v_target_id := r.content_id; ELSE v_place := 'myRequests'; END IF;
    WHEN 'ideaPhoto' THEN v_what := 'مشروعك في أعمالك السابقة';
      IF p_restored THEN v_target := 'worker'; v_target_id := r.reported_id; ELSE v_place := 'myPortfolio'; END IF;
    -- 0452: the chat the message is in (a takedown names a message, which report_resolve holds to be the owner's), when the owner
    -- is one of its two people; else the chats page, as before.
    WHEN 'chatMessage' THEN v_what := 'رسالتك';
      SELECT c.id INTO v_target_id FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = r.content_id AND r.reported_id IN (c.party_low, c.party_high);
      IF v_target_id IS NULL THEN v_place := 'myChats'; ELSE v_target := 'chat'; END IF;
    WHEN 'review' THEN v_what := 'تقييمك'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v WHERE v.id = r.content_id;
      IF v_target_id IS NULL THEN v_target := NULL; v_place := 'account'; END IF;
    WHEN 'comment' THEN v_what := 'تعليقك'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, v_type,
         CASE WHEN p_restored THEN 'أُعيد محتواك بعد المراجعة' ELSE 'تم إخفاء محتوى لك بعد مراجعة بلاغ' END,
         CASE WHEN p_restored THEN 'أُعيد ' || v_what || ' بعد المراجعة.' ELSE 'أُخفي ' || v_what || ' بعد مراجعة بلاغ عليه.' END,
         v_target, v_target_id, v_place, true
    FROM accounts a WHERE a.id = r.reported_id AND a.deleted_at IS NULL;
  -- 0400 (NOTIFY-ALL D3): a review is about somebody, and their rating moved with it: the reviewed account is told too.
  IF r.kind = 'review' THEN PERFORM review_tells_subject(r.content_id, p_restored); END IF;
  -- 0437 (NOTIFY-ALL item 12, G3): a PROJECT taken down or put back is the business of the contractors with a stake in it too, a
  -- pending quote or the hire (the set the customer's own closing and deletion tell; a rejected or a withdrawn quote has been answered).
  -- Each is told once, in D4's words and type (0400, 0408), by the system: taken down, the tap opens «عروضي», as the page is not there
  -- for them; put back, it opens the project. Only while the project is on the board apart from this report (the statuses and the
  -- customer's visibility `request_shown` asks for): one already out of their view was not taken from them here, and is not given back
  -- here. Not a contractor whose account is deleted. Never the moderator: Decision W has refused, at both doors, a moderator with a
  -- quote on any of the customer's projects (accounts_related).
  IF r.kind = 'askedService' THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           CASE WHEN p_restored THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_restored THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_restored THEN 'request'::notification_target END,
           CASE WHEN p_restored THEN q.id END,
           -- 0452: «عروضي» (myOffers, 0451), the contractor's own quotes, where this one is still listed; until 0452, nothing.
           CASE WHEN NOT p_restored THEN 'myOffers'::notification_place END,
           true
      FROM requests q
      JOIN applications o ON o.request_id = q.id AND o.status IN ('pending', 'approved')
      JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
     WHERE q.id = r.content_id AND q.status IN ('open', 'closed', 'inProgress', 'completed') AND q.owner_visible;
  END IF;
END $function$;
REVOKE ALL ON FUNCTION report_tells_owner(uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- nafath_bind: 0293's statement; the account's notices open its page; nothing is bound without the sealed identity
CREATE OR REPLACE FUNCTION public.nafath_bind(p_transaction uuid, p_hmac bytea, p_enc bytea, p_name text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t nafath_transactions%ROWTYPE; verdict text;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the binding answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- 0452: the sealed identity is the binding's, as the settlement requires it (nafath_identity_required). Without it a call bound
  -- an identity with no sealed copy (the suite's null probe, its first run over this door); the worker never sends one.
  IF p_enc IS NULL THEN
    RAISE EXCEPTION 'a binding carries the sealed identity' USING ERRCODE = '22023', CONSTRAINT = 'nafath_identity_required';
  END IF;
  SELECT * INTO t FROM nafath_transactions WHERE id = p_transaction AND outcome = 'ok' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'nothing'; END IF;
  verdict := nafath_assert(t.account_id, p_hmac, p_enc, p_name);
  UPDATE nafath_transactions SET outcome = CASE verdict WHEN 'verified' THEN 'ok' ELSE verdict END WHERE id = t.id;
  IF verdict = 'verified' THEN
    -- 0452: a tap opens the account's own page (`account`), where its verification shows; the refusal below opens it too.
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    VALUES (t.account_id, 'system', 'تم توثيق هويتك عبر نفاذ', 'اكتمل توثيق هويتك عبر النفاذ الوطني الموحد، ويمكنك الآن نشر الإعلانات العقارية.', 'account', true);
  ELSE
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    VALUES (t.account_id, 'system', 'تعذّر توثيق الهوية',
            CASE verdict WHEN 'identity_taken' THEN 'الهوية التي تم التحقق منها مرتبطة بحساب آخر. تواصل مع الدعم إن كان هذا حسابك.'
                         ELSE 'الهوية التي تم التحقق منها لا تطابق الهوية المسجلة لهذا الحساب.' END, 'account', true);
    -- The moderators hear of either refusal, each in its own words: an identity already
    -- another account's, or an account asserting an identity other than the one it holds.
    -- 0452: it still opens nothing: no screen of the app shows a moderator an account, and the notice names none.
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT m.account_id, 'system', 'هوية نفاذ مكررة',
           CASE verdict WHEN 'identity_taken' THEN 'حاول حساب توثيق هوية مرتبطة بحساب آخر.'
                        ELSE 'حاول حساب توثيق هوية تختلف عن هويته المسجلة.' END, true
      FROM moderators m WHERE m.revoked_at IS NULL;
  END IF;
  RETURN verdict;
END $function$;
REVOKE ALL ON FUNCTION nafath_bind(uuid, bytea, bytea, text) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION nafath_bind(uuid, bytea, bytea, text) TO mokawlon_worker;

-- account_unsuspend: 0414's statement; «انتهى إيقاف حسابك» opens the account's own page
CREATE OR REPLACE FUNCTION public.account_unsuspend(p_account uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id();
        reason text := btrim(coalesce(p_reason, ''));
        subject accounts%ROWTYPE;
        logged uuid; arms text[];
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  IF length(reason) < 3 THEN
    RAISE EXCEPTION 'lifting a suspension is recorded with its reason'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  IF subject.suspended_at IS NULL THEN
    RAISE EXCEPTION 'this account is not suspended' USING ERRCODE = '23514';
  END IF;
  IF accounts_related(me, p_account) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  UPDATE accounts
     SET suspended_at = NULL, suspended_until = NULL,
         suspended_by = NULL, suspension_reason = NULL
   WHERE id = p_account;

  INSERT INTO account_moderation (account_id, action, reason, by_id, conflicts)
  VALUES (p_account, 'unsuspend', left(reason, 500), me,
          accounts_conflict_arms(me, p_account))
  RETURNING id, conflicts INTO logged, arms;

  -- The same words as an automatic end (0211), never the moderator's reason, and
  -- only to an account that is not deleted: nobody is there to tell (0212).
  IF subject.deleted_at IS NULL THEN
    -- 0452: a tap opens the account's own page (`account`), as the end by time does.
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', 'account', true);
    -- 0414 (S2): and the other side of each live hire, and the applicants of their open projects, are told they are back.
    PERFORM account_back_tells_counterparties(ARRAY[p_account]);
  END IF;

  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'unsuspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $function$;
REVOKE ALL ON FUNCTION account_unsuspend(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_unsuspend(uuid, text) TO mokawlon_app;

-- suspension_end_sweep: 0414's statement; «انتهى إيقاف حسابك» opens the account's own page
CREATE OR REPLACE FUNCTION public.suspension_end_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ended int; ids uuid[];
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;

  WITH due AS (
    SELECT a.id FROM accounts a
     WHERE a.suspended_at IS NOT NULL
       AND a.suspended_until IS NOT NULL
       AND a.suspended_until <= now()
       AND a.deleted_at IS NULL
     ORDER BY a.suspended_until, a.id
     LIMIT app_batch(p_limit, 200)
     FOR NO KEY UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE accounts a
       SET suspended_at = NULL, suspended_until = NULL,
           suspended_by = NULL, suspension_reason = NULL
      FROM due WHERE a.id = due.id
    RETURNING a.id
  ), told AS (
    -- 0452: a tap opens the account's own page (`account`), as a lift's does.
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT id, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', 'account', true
      FROM cleared
    RETURNING account_id
  )
  SELECT count(*), array_agg(account_id) INTO ended, ids FROM told;
  -- 0414 (S2): and the other side of each live hire, and the applicants of the open projects, of every account it cleared.
  IF ids IS NOT NULL THEN
    PERFORM account_back_tells_counterparties(ids);
  END IF;
  RETURN ended;
END $function$;
REVOKE ALL ON FUNCTION suspension_end_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION suspension_end_sweep(integer) TO mokawlon_worker;

-- report_tells_reporter: 0407's statement; a chat's report opens that chat
CREATE OR REPLACE FUNCTION public.report_tells_reporter(p_report uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_place notification_place;
        v_target notification_target; v_target_id uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.reporter_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلان عقاري'; v_target := 'property'; v_target_id := r.content_id;
    WHEN 'good' THEN v_what := 'إعلان في سوق المواد'; v_target := 'listing'; v_target_id := r.content_id;
    WHEN 'sponsoredAd' THEN v_what := 'إعلان ممول'; v_target := 'sponsoredAd'; v_target_id := r.content_id;
    WHEN 'askedService' THEN v_what := 'طلب مشروع'; v_target := 'request'; v_target_id := r.content_id;
    WHEN 'offer' THEN v_what := 'عرض سعر'; v_target := 'request';
      SELECT a.request_id INTO v_target_id FROM applications a WHERE a.id = r.content_id;
    WHEN 'profile' THEN v_what := 'حساب'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'ideaPhoto' THEN v_what := 'عمل في الأعمال السابقة'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'review' THEN v_what := 'تقييم'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v WHERE v.id = r.content_id;
    -- 0452: the chat reported, when the reporter is one of its two people: the chat itself, as both apps report one (content_id
    -- is the thread's id), or the chat the message named is in; else the chats page, as before.
    WHEN 'chatMessage' THEN v_what := 'رسالة';
      SELECT c.id INTO v_target_id FROM conversations c
       WHERE c.id = coalesce((SELECT m.conversation_id FROM messages m WHERE m.id = r.content_id), r.content_id)
         AND r.reporter_id IN (c.party_low, c.party_high);
      IF v_target_id IS NULL THEN v_place := 'myChats'; ELSE v_target := 'chat'; END IF;
    WHEN 'comment' THEN v_what := 'تعليق'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  IF v_target IS NOT NULL AND (v_target_id IS NULL OR (v_target = 'worker' AND NOT EXISTS (
       SELECT 1 FROM contractor_profiles c WHERE c.account_id = v_target_id))) THEN
    v_target := NULL; v_target_id := NULL; v_place := 'account';
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, 'moderation', 'راجعنا بلاغك', 'راجع فريق مقاولون بلاغك عن ' || v_what || '. شكرًا لك.',
         v_target, v_target_id, v_place, true
    FROM accounts a
   WHERE a.id = r.reporter_id AND a.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = a.id AND n.title = 'راجعنا بلاغك' AND n.created_at >= r.filed_at
                        AND n.target_type IS NOT DISTINCT FROM v_target
                        AND n.target_id IS NOT DISTINCT FROM v_target_id
                        AND n.opens IS NOT DISTINCT FROM v_place);
END $function$;
REVOKE ALL ON FUNCTION report_tells_reporter(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- report_restore_tells_reporter: 0407's statement; a restored message's report opens its chat
CREATE OR REPLACE FUNCTION public.report_restore_tells_reporter(p_report uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_place notification_place;
        v_target notification_target; v_target_id uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.reporter_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلان عقاري'; v_target := 'property'; v_target_id := r.content_id;
    WHEN 'good' THEN v_what := 'إعلان في سوق المواد'; v_target := 'listing'; v_target_id := r.content_id;
    WHEN 'sponsoredAd' THEN v_what := 'إعلان ممول'; v_target := 'sponsoredAd'; v_target_id := r.content_id;
    WHEN 'askedService' THEN v_what := 'طلب مشروع'; v_target := 'request'; v_target_id := r.content_id;
    WHEN 'ideaPhoto' THEN v_what := 'عمل في الأعمال السابقة'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'review' THEN v_what := 'تقييم'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v WHERE v.id = r.content_id;
    -- 0452: the chat the message is in (a restore undoes a takedown, which names a message), when the reporter is one of its two
    -- people; else the chats page, as before.
    WHEN 'chatMessage' THEN v_what := 'رسالة';
      SELECT c.id INTO v_target_id FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = r.content_id AND r.reporter_id IN (c.party_low, c.party_high);
      IF v_target_id IS NULL THEN v_place := 'myChats'; ELSE v_target := 'chat'; END IF;
    WHEN 'comment' THEN v_what := 'تعليق'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  IF v_target IS NOT NULL AND (v_target_id IS NULL OR (v_target = 'worker' AND NOT EXISTS (
       SELECT 1 FROM contractor_profiles c WHERE c.account_id = v_target_id))) THEN
    v_target := NULL; v_target_id := NULL; v_place := 'account';
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, 'moderation', 'أُعيد النظر في بلاغك', 'أعاد فريق مقاولون النظر في بلاغك عن ' || v_what || '. شكرًا لك.',
         v_target, v_target_id, v_place, true
    FROM accounts a
   WHERE a.id = r.reporter_id AND a.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = a.id AND n.title = 'أُعيد النظر في بلاغك' AND n.created_at >= r.filed_at
                        AND n.target_type IS NOT DISTINCT FROM v_target
                        AND n.target_id IS NOT DISTINCT FROM v_target_id
                        AND n.opens IS NOT DISTINCT FROM v_place);
END $function$;
REVOKE ALL ON FUNCTION report_restore_tells_reporter(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
