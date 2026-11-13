-- منصة مقاولون — 0441 (NOTIFY-ALL item 12; the owner, 13 Nov 2026): an account that leaves tells whoever filed a complaint against it
-- that is still open, and a complaint filed in the same moment as that account leaves waits for it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. The owner, 13 Nov 2026, first-hand, asked whether the other side of an open complaint is told when one side deletes their
-- account: «yes tell them». Asked the same morning about one direction of it, whether the account a complaint is against is told
-- when the COMPLAINANT leaves: «Don't tell them». The register never tells the respondent who complained (0373: nobody's identity
-- travels; 0375: the respondent reads the case's status only), and a chat with a deleted account now says that the account does not
-- exist (the owner's answer of the same day), so a notice of the complainant's departure would name them. So one direction only: the
-- respondent leaves, and the complainant is told.
--
-- WHAT. account_delete gains ONE statement: each case against the leaver (`against_id`) whose status is open (complaint_statuses.
-- is_open: received, inReview, awaitingComplainant, appealed) tells its complainant once, by the system: type moderation, as every
-- party notice of a case is (0407), the case number in the title inside an LTR isolate (0373), and a tap opens the case (opens
-- 'complaint', the case's id; 0375). The complainant is the live account whose phone filed the case (0373, 0375), never the leaver
-- (a case filed against one's own phone). The case itself does not move: it stays open in the register, the moderators decide it as
-- before, and its timeline gets no line (a line is a step somebody took in the case; leaving the platform is not one).
-- Not told: a complainant with no account (a case is filed by phone, signed in or not, and 0373 tells such a one nothing), a
-- complainant who has left, anybody in ETL mode (history, not news), anybody on a retry (the deletion returns before this on its
-- second run), and the respondent when the COMPLAINANT leaves (the owner's choice above).
--
-- THE SAME MOMENT. A case names its respondent when it is filed: complaint_register reads the account behind `against_phone` as live
-- and writes its id. That read took no lock a deletion waits for (the case's foreign key takes the account row FOR KEY SHARE, an
-- account path holds it FOR NO KEY UPDATE since 0412, and the two never wait for each other). So, in either order, a case filed
-- while the respondent's deletion was open could name an account that had gone, and the deletion's statement above could not see
-- it: its complainant would never be told (0440's lesson: the pair of locks decides both orders). complaint_register now takes that
-- account row FOR SHARE first: ONE statement, before the year's counter, accounts first. A deletion still open is waited for, and
-- the case is then filed against nobody, as for any phone with no live account; a filing still open is waited for by the deletion,
-- which then tells its complainant. A rollback lets the filing go on. SHARE waits only for a path that changes the account's row (a
-- deletion, a suspension, an edit), for the length of one filing; a notice to that account (KEY SHARE) and a deal proposal naming
-- it (SHARE, 0440) never wait for it.
--
-- Both functions are restated from their last text with ONE counted insertion each (0301's method: account_delete from 0435,
-- complaint_register from 0276); the grants are restated as installed (account_delete: the owner's alone, the app reaches it through
-- account_delete_confirm, 0224; complaint_register: the app's).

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

-- complaint_register
CREATE OR REPLACE FUNCTION complaint_register(
  p_name text, p_phone text, p_category complaint_category, p_subject text, p_details text,
  p_email text DEFAULT '', p_national_id_enc bytea DEFAULT NULL, p_against_phone text DEFAULT NULL,
  p_reference text DEFAULT '', p_source text DEFAULT 'web', p_ip inet DEFAULT NULL)
RETURNS TABLE(case_number text, registered_at timestamptz, due_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_phone text := complaint_phone(p_phone);
  v_email text := left(btrim(coalesce(p_email, '')), 120);
  v_subject text := left(btrim(coalesce(p_subject, '')), 120);
  v_details text := left(btrim(coalesce(p_details, '')), 2000);
  v_reference text := left(btrim(coalesce(p_reference, '')), 200);
  v_against text := complaint_phone(p_against_phone);
  v_year smallint := riyadh_year();
  v_seq int; v_id uuid; v_now timestamptz := now();
BEGIN
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'a complainant has a name of two letters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_name';
  END IF;
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'a complainant is reached by a phone number' USING ERRCODE = '23514', CONSTRAINT = 'invalid_phone';
  END IF;
  IF v_email <> '' AND v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-zA-Z]{2,}$' THEN
    RAISE EXCEPTION 'an email address is one or nothing' USING ERRCODE = '23514', CONSTRAINT = 'invalid_email';
  END IF;
  IF length(v_subject) < 5 THEN
    RAISE EXCEPTION 'a subject has five characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_subject';
  END IF;
  IF length(v_details) < 20 THEN
    RAISE EXCEPTION 'the details have twenty characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_details';
  END IF;

  -- 0441: the account the case is against, its row FOR SHARE before it is read as live (the INSERT below names it): a deletion or a
  -- suspension of it still open is waited for, and what it decided is read. Before the year's counter: accounts first.
  PERFORM 1 FROM accounts WHERE phone = v_against AND deleted_at IS NULL FOR SHARE;

  INSERT INTO complaint_counters (reg_year, seq) VALUES (v_year, 1)
  ON CONFLICT (reg_year) DO UPDATE
    SET seq = complaint_counters.seq + 1, updated_at = now()
  RETURNING seq INTO v_seq;

  INSERT INTO complaints (
    reg_year, reg_seq, case_token, complainant_name, complainant_phone,
    complainant_email, complainant_national_id_enc, against_id, against_phone,
    category, subject, details, reference, source, registered_at, due_at,
    intake_ip, source_digest)
  VALUES (
    v_year, v_seq, case_token(), v_name, v_phone, v_email,
    p_national_id_enc,
    (SELECT id FROM accounts WHERE phone = v_against AND deleted_at IS NULL),
    coalesce(v_against, ''),
    p_category, v_subject, v_details, v_reference,
    CASE WHEN p_source = 'app' THEN 'app' ELSE 'web' END,
    v_now, add_business_days(v_now, complaint_sla_days()),
    p_ip,
    complaint_digest(v_name, v_phone, v_email, p_category, v_subject, v_details,
                     v_reference, coalesce(v_against, '')))
  RETURNING id INTO v_id;

  INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, public)
  VALUES (v_id, 1, 'received', 'none', 'platform',
          'تم قيد الشكوى في السجل وإصدار رقم القيد.', true);

  RETURN QUERY SELECT c.case_number, c.registered_at, c.due_at
                 FROM complaints c WHERE c.id = v_id;
END $$;
REVOKE ALL ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet)
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet)
  TO mokawlon_app;
