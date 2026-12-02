-- Up Migration
-- منصة مقاولون — 0530 (offrw, S2): the visit, the withdrawal and the new-offer notices say which offer they are about (`notifications.application_id`).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE GAP (offrw plan, small/PLAN.md section 7, NIT-3 of the B7 review): 0512 made `notifications.application_id` mean «the offer a notice about an offer is about», and every later offer batch that writes such a notice
-- fills it (the price talk, the schedule talk, «حدد السعر», «تحديث التفاصيل», the re-split, the block). Three definers still write NULL: the visit door, the withdrawal door and the filing door's «عرض جديد على طلبك».
-- WHERE A READER EXISTS: core returns the column on every notification and the app reads it (`notification_model.dart`). Only a CUSTOMER's tap uses it (`opensProjectOffers`: `applicationUpdate`, or `serviceRequested` on an
-- open project): from the INBOX row, the offers list opens scrolled to that offer and marks it (a tap on the tray push opens the list unfocused: the push carries no `application_id`, as for every offer notice since 0512; unchanged here, and a known follow-up). A contractor's tap ignores it (he has one offer per project). So this changes behaviour for the notices that reach the customer: the withdrawal's,
-- the filing's, and the visit's when the contractor is the one who moved. The visit notice a customer sends to his contractor gets the column too, because it is one INSERT and there is no reason for it to be the one that is NULL.
--
-- THREE functions are RESTATED, FROM THEIR LIVE TEXT (`pg_get_functiondef` on a database built from every migration up to and including 0528; one overload each; the latest definition of the first two is 0521's and of the third
-- is 0308's, and no later migration redefines any of them):
--   application_visit(uuid, visit_status, timestamptz)   the notice to the other side of the visit
--   application_withdraw(uuid)                           the notice to the project's customer
--   quote_filed_tells_customer(uuid)                     the notice to the project's customer, «عرض جديد على طلبك»
-- In each, ONE INSERT INTO notifications gains the column `application_id` and the value `a.id` (the offer the function already holds locked). A diff of each body against the live one shows exactly those two lines and nothing
-- else: the title, the body, the type, the target, the actor, the set told, the refusals and their order, the once-for-ever `customer_told_at` of the filing, the meters and the locks are byte for byte as they are.
-- Owner, SECURITY DEFINER, `search_path`, volatility and the signature are unchanged; the REVOKE and GRANT are restated as every restated definer's: a replace keeps the ACL, but the event trigger `mokawlon_functions_not_public` takes a definer's EXECUTE from the app on every CREATE OR REPLACE (0314), so the GRANT is what keeps the door open (without it every app call is «permission denied»: the test's mutant Y4); the app alone may execute.
--
-- LEFT ALONE, ON PURPOSE:
--   * the COMMENTs of the three functions are NOT restated (they survive `CREATE OR REPLACE`; 0452's and 0437's pins read comments, and none of these comments says anything this migration changes);
--   * `application_decide`'s four notices (contractor-bound, no reader; it is the hire door, the largest definer here, and waits for the next batch that restates it anyway);
--   * `quote_reoffered_tells_customer` and `quote_refiled_tells_customer`: no caller in core or the API since 0510 and 0501 (their dead writers are another batch's to drop);
--   * every other contractor-bound offer notice, and the account-level ones (not about an offer).
--
-- NOTHING ELSE MOVES: no table, column, index, trigger or grant (the column and its SELECT grant are 0512's); the loader (ETL) sees nothing new, because each function returns before its INSERT in ETL mode, as before. A row written
-- before this migration keeps NULL (the shared box is erased when the app ships, and the loader loads history as it was). COST: zero reads added; one more column on a row already inserted.

CREATE OR REPLACE FUNCTION public.application_visit(p_application uuid, p_status visit_status, p_visit_at timestamp with time zone)
 RETURNS visit_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE; me uuid := app_account_id();
  role_ party_role; other uuid; my_name text; at_ timestamptz;
BEGIN
  IF p_application IS NULL OR p_status IS NULL OR p_status = 'none' THEN
    RAISE EXCEPTION 'a visit is proposed, confirmed or declined'
      USING ERRCODE = '22023', CONSTRAINT = 'visit_move_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR UPDATE;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  role_ := CASE WHEN me = a.contractor_id THEN 'contractor'::party_role
                WHEN me = r.customer_id  THEN 'customer'::party_role END;
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF a.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'a visit is arranged on a live quote; this one was %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'visit_quote_live';
  END IF;

  -- 0521 (offrw B7; the owner: «make sure to handle all the cases around it and the loops»): THE STATE a visit is arranged in, asked of a proposal and of a
  -- confirmation, NEVER of a decline (a visit can always be turned down, so the person who does not want it is never stuck with it). A visit is arranged while its offer
  -- is live in a project that can still go on with it: a pending offer in an OPEN project, or the hired offer in a project that is under way (`inProgress`); a deleted
  -- project, one its customer cannot see, a closed, completed or cancelled one takes none (`project_open`). And no block stands between the two (`visit_blocked`). Not
  -- asked of the loader: a loaded visit is history, as a loaded hire is (0261).
  IF p_status IN ('proposed', 'confirmed') AND NOT app_is_etl() THEN
    IF r.deleted_at IS NOT NULL OR r.owner_visible IS NOT TRUE
       OR NOT ((a.status = 'pending' AND r.status = 'open') OR (a.status = 'approved' AND r.status = 'inProgress')) THEN
      RAISE EXCEPTION 'that project takes no visits now'
        USING ERRCODE = '23514', CONSTRAINT = 'project_open';
    END IF;
    IF blocked_between(r.customer_id, a.contractor_id) THEN
      RAISE EXCEPTION 'one of you has blocked the other'
        USING ERRCODE = '23514', CONSTRAINT = 'visit_blocked';
    END IF;
  END IF;

  IF p_status = 'proposed' THEN
    IF p_visit_at IS NULL OR p_visit_at <= now() THEN
      RAISE EXCEPTION 'a visit is proposed for a moment still to come'
        USING ERRCODE = '23514', CONSTRAINT = 'visit_in_future';
    END IF;
    -- 0521: A PROPOSER PROPOSES AGAIN ONLY AFTER AN ANSWER, or once the proposal has expired (its moment has passed). The other side's open proposal is theirs to answer, and
    -- mine to counter with a proposal of my own (it replaces theirs, as before); a proposal with no owner on record (the loader's) is nobody's, so either side proposes afresh.
    IF NOT app_is_etl() AND a.visit_status = 'proposed' AND a.visit_proposed_by = me AND a.visit_at > now() THEN
      RAISE EXCEPTION 'your proposed visit still waits for the other side''s answer'
        USING ERRCODE = '23514', CONSTRAINT = 'visit_waiting';
    END IF;
    -- 0521: THE METER, PROPOSALS ONLY (an answer passes, a decline above all), after every refusal so a refused call charges nothing. Keyed by the SIDE and the quote, as the
    -- schedule's is (scope `visit`, key «side:quote»): a key of the quote alone is one count two people share, and either could spend it to lock the other out of proposing.
    IF NOT app_is_etl() AND NOT rate_limit_take('visit', role_::text || ':' || a.id::text, 4, interval '1 hour', 12) THEN
      RAISE EXCEPTION 'a visit was proposed too often; try again later'
        USING ERRCODE = '54000', CONSTRAINT = 'visit_limit';
    END IF;
    at_ := p_visit_at;
    UPDATE applications SET visit_at = at_, visit_status = 'proposed', visit_proposed_by = me WHERE id = a.id;
  ELSE
    -- Confirming and declining ANSWER an open proposal, and the answer is the other side's:
    -- the proposer confirming their own proposal would make both sides believe the other
    -- had agreed.
    IF a.visit_status <> 'proposed' THEN
      RAISE EXCEPTION 'there is no visit proposed on this quote to answer'
        USING ERRCODE = '23514', CONSTRAINT = 'visit_proposed';
    END IF;
    -- A proposal with NO OWNER ON RECORD is unanswerable by either side (0263): `NULL = me`
    -- is neither true nor false, and 0262's guard let such a row through. The loader writes
    -- it — a legacy proposal whose proposer Firebase never recorded, or whose account did
    -- not resolve — and the proposer of a legacy visit is very often the contractor. Propose
    -- afresh; then the proposal is owned and the other side can answer it.
    IF a.visit_proposed_by IS NULL OR a.visit_proposed_by = me THEN
      RAISE EXCEPTION 'a proposed visit is answered by the other side, and this proposal % an owner',
        CASE WHEN a.visit_proposed_by IS NULL THEN 'has no record of' ELSE 'is yours: you are' END
        USING ERRCODE = '23514', CONSTRAINT = 'visit_answered_by_other';
    END IF;
    -- 0521: A CONFIRMATION AFTER THE MOMENT HAS PASSED is refused (`visit_in_past`): nobody confirms a visit that was to be at a time that is gone. The decline of one passes.
    IF p_status = 'confirmed' AND NOT app_is_etl() AND a.visit_at <= now() THEN
      RAISE EXCEPTION 'the proposed moment has passed'
        USING ERRCODE = '23514', CONSTRAINT = 'visit_in_past';
    END IF;
    at_ := a.visit_at;
    UPDATE applications SET visit_status = p_status WHERE id = a.id;
  END IF;

  IF app_is_etl() THEN RETURN p_status; END IF;
  other := CASE WHEN role_ = 'contractor' THEN r.customer_id ELSE a.contractor_id END;
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED TO A CONTRACTOR BY HIS FIRST NAME, the project's stored `poster_first_name`
  -- through notice_first_name («العميل» when there is none to publish); a contractor is named to the customer by his name, as ever.
  -- THE WORDS HAVE NO VERB THAT AGREES WITH THE PERSON (the owner approved these words on 27 Nov 2026): a name before «يقترح» or «أكد» is wrong for a woman's name and for a company's («مؤسسة …»).
  IF role_ = 'customer' THEN
    my_name := notice_first_name(r.poster_first_name);
  ELSE
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  VALUES (other, 'applicationUpdate',
          CASE p_status WHEN 'proposed'  THEN 'طلب معاينة للموقع'
                        WHEN 'confirmed' THEN 'تم تأكيد موعد المعاينة'
                        ELSE 'تعذر موعد المعاينة' END,
          CASE p_status WHEN 'proposed'  THEN 'موعد المعاينة المقترح من ' || my_name || ': ' || visit_moment_label(at_)
                        WHEN 'confirmed' THEN 'تأكيد من ' || my_name || ' لموعد المعاينة: ' || visit_moment_label(at_)
                        ELSE 'اعتذار من ' || my_name || ' عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر' END,
          'request', r.id, me, false, a.id);
  RETURN p_status;
END $function$;
REVOKE ALL ON FUNCTION application_visit(uuid, visit_status, timestamp with time zone) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_visit(uuid, visit_status, timestamp with time zone) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.application_withdraw(p_application uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a applications%ROWTYPE; visit_live_ boolean;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'withdrawing needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM app_account_id() THEN
    -- ONE ANSWER, so this cannot be asked which quote ids are real. It said 42501 here and
    -- 23503 above — the oracle 0256 closed on `request_complete`, in the same family.
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote can be withdrawn'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  -- THE WITHDRAWAL BUDGET (0307): four an hour and twelve a day per quote, charged only for a
  -- withdrawal that happens — a decided quote is refused just above — and before anything is
  -- written, so a refused withdrawal changes nothing and tells nobody. Every withdrawal that does
  -- happen is told, so the cycle of withdraw and re-file is what is bounded (0301's reasoning).
  IF NOT app_is_etl() AND NOT rate_limit_take('quote_withdraw', p_application::text, 4, interval '1 hour', 12) THEN
    RAISE EXCEPTION 'this quote was withdrawn too often; try again later'
      USING ERRCODE = '54000', CONSTRAINT = 'withdraw_limit';
  END IF;
  -- 0521 (case 5.3): A WITHDRAWAL ENDS A LIVE VISIT on the offer it takes back (`visit_status` to none, `visit_at` kept), in the statement that withdraws it, and the notice the
  -- customer gets says so in the same line. The quote is locked above; not on the loader's path (a loaded row keeps its source state).
  visit_live_ := NOT app_is_etl() AND a.visit_status IN ('proposed', 'confirmed');
  UPDATE applications SET status = 'withdrawn', withdrawn_at = now(),
         visit_status = CASE WHEN visit_live_ THEN 'none'::visit_status ELSE visit_status END
   WHERE id = p_application;
  -- `NotificationEvents.offerWithdrawn`, to the project's customer, every withdrawal (0307): the
  -- customer may have been about to accept this price. None from the ETL.
  IF app_is_etl() THEN RETURN; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  SELECT r.customer_id, 'applicationUpdate', 'تم سحب أحد العروض',
         -- 0521: THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «سحب X عرضه» is wrong for a woman's name and for a company's.
         'تم سحب عرض ' || coalesce(nullif(app_trim(c.name), ''), 'أحد المستخدمين') || ' على طلبك'
           || CASE WHEN visit_live_ THEN ' وأُلغيت المعاينة' ELSE '' END,
         'request', a.request_id, a.contractor_id, false, a.id
    FROM requests r JOIN accounts c ON c.id = a.contractor_id
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> a.contractor_id;
END $function$;
REVOKE ALL ON FUNCTION application_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_withdraw(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.quote_filed_tells_customer(p_application uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a applications%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'telling needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  -- Locked: the answer is written back to this row, and one lock order everywhere (0223) — the
  -- quote, then what it points at.
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  -- ONE ANSWER for not-yours and not-there (0257).
  IF NOT FOUND OR (NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  -- Only a quote that stands is announced as filed. Unreachable from core, which calls this right
  -- after the insert; refused by name so a future caller cannot announce a quote that was taken
  -- back or decided.
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote is announced as filed'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  -- ONCE PER QUOTE, FOR EVER (0308): the quote says whether its customer was told. Another door's
  -- notice of the same type about the same pair is not this quote's announcement.
  IF a.customer_told_at IS NOT NULL THEN RETURN 0; END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  -- `NotificationEvents.applicationFiled`, to the project's customer: the price when there is one,
  -- rounded and grouped as the phone printed it («420,000 ريال»), else the invitation to look.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  SELECT r.customer_id, 'serviceRequested', 'عرض جديد على طلبك',
         CASE WHEN a.price > 0
              THEN my_name || ' قدّم عرضًا بـ ' || to_char(round(a.price), 'FM999,999,999,999') || ' ريال على طلبك'
              ELSE my_name || ' قدّم عرضًا على طلبك، اطّلع عليه الآن' END,
         'request', a.request_id, me, false, a.id
    FROM requests r
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> me;
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them. And the answer, kept where the next call reads it.
  GET DIAGNOSTICS told = ROW_COUNT;
  IF told > 0 THEN
    UPDATE applications SET customer_told_at = now() WHERE id = p_application;
  END IF;
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION quote_filed_tells_customer(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_filed_tells_customer(uuid) TO mokawlon_app;
