-- Up Migration
-- منصة مقاولون — 0510: an offer the customer refused, and an offer its contractor withdrew, are closed for good: neither is edited nor sent again on that project.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand: «if the offer is refused the contractor can't edit it anymore and send other offers, you
-- have to tell the user this in alert when they press refuse», and of a withdrawal: «show alert for the contractor to tell them
-- that they will not be able to apply again for this». The latest word wins over the two picks 0485 kept (18 Nov: a quote refused
-- on its own is re-filed while the project is open; and since 0257 a withdrawn one is put back by re-filing it).
--
-- ONE QUOTE PER CONTRACTOR PER PROJECT (applications' (request_id, contractor_id) key), so «send other offers» is the re-file
-- door and nothing else: a contractor whose quote on a project is refused or withdrawn holds that row, and a new quote on the
-- same project is that row filed again. Closing the door closes both.
--
-- 1. application_requote — 0485's, with the two answers it now gives by name, about the quote itself and so before the project's
--    state (as 0485 asks `quote_not_picked`): a quote the customer refused on its own is `quote_refused`, a withdrawn one is
--    `quote_withdrawn`. Every quote it was asked about is now refused: pending and approved by `quote_refilable` as before, a
--    turned-out one by `quote_not_picked`, and the two kept here. So the door moves nothing any more, and the project's read and
--    the move back to pending after them are gone with what they served. It keeps its locks in its order (0444): the quote FOR
--    UPDATE, then the contractor's account FOR SHARE and its refusal, so a leaver's question still waits for the leaving. It stays
--    the app's door, and no caller is left in core (fileQuote answers the same two names before it would reach it): a refusal
--    that lives where the row is, rather than in the one caller there is today.
--
-- 2. application_decide — 0503's, with the refusal's notice saying what the refusal now means: «… وأُغلق العرض، فلا يمكن تعديله
--    أو إرسال عرض آخر على هذا الطلب». Nothing else in it changes.
--
-- 6. NOR IS ITS CONTRACTOR INVITED TO THAT PROJECT AGAIN. The owner, 23 Nov 2026, first-hand: «if the user rjected an offer on a
--    project the user cna't reinvite and the contractor can't edit or apply again». request_invite (0454's, restated) refuses by
--    name, before anything is metered or written and before "invited already", an invitation of a contractor whose quote on that
--    project is refused (on its own, or turned out by a hire): `invitation_quote_refused`; or withdrawn:
--    `invitation_quote_withdrawn` (the contractor cannot apply again either way, so an invitation would ask what cannot be done).
--    The app says so in those words. A contractor with no quote, or a live one, is invited as before.
--
-- WHAT STILL MOVES A REFUSED QUOTE is the customer's own reconsidering (application_decide rejected -> pending; not on the API),
-- unchanged: the customer's decision to reconsider, not the contractor's to send again. A withdrawn quote nobody moves.
-- NOTICES: a refused re-file, and a refused invitation (6), change nothing and tell nobody. The withdrawal's own notice to the customer (0307) is unchanged.
-- COST: none on a read. The answers read columns of the row the door already locked; the trigger (3) compares a row already in
-- hand, and fires only on a closed quote's update; request_invite (6) locks the project's row
-- and one quote's (by the (request, contractor) key) for the rest of its short transaction, as its insert already held the first.

CREATE OR REPLACE FUNCTION application_requote(p_application uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 're-filing needs a quote'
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
  -- 0444: the contractor's account row FOR SHARE, then AN ACCOUNT THAT HAS LEFT RE-FILES NO QUOTE (the gate's two statements).
  -- After the quote's own lock and the check that it is the caller's, so only one's own quote reaches the refusal.
  PERFORM 1 FROM accounts WHERE id = a.contractor_id FOR SHARE;
  IF NOT app_is_etl() AND EXISTS (SELECT 1 FROM accounts WHERE id = a.contractor_id AND deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'session_invalid: this sign-in has ended' USING ERRCODE = '42501', CONSTRAINT = 'quote_contractor_here';
  END IF;
  IF a.status NOT IN ('rejected', 'withdrawn') THEN
    RAISE EXCEPTION 'only a rejected or withdrawn quote is re-filed; this one is %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_refilable';
  END IF;
  -- 0485: A QUOTE ANOTHER WAS PICKED OVER STAYS CLOSED (the owner, 18 Nov 2026).
  IF a.lost_to_hire_at IS NOT NULL THEN
    RAISE EXCEPTION 'the customer picked another quote on this project; this one is closed'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_not_picked';
  END IF;
  -- 0510: A QUOTE THE CUSTOMER REFUSED STAYS CLOSED, AND SO DOES ONE ITS CONTRACTOR WITHDREW (the owner, 23 Nov 2026).
  IF a.status = 'withdrawn' THEN
    RAISE EXCEPTION 'this quote was withdrawn; no other quote is sent on this project'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_withdrawn';
  END IF;
  RAISE EXCEPTION 'the customer refused this quote; it is closed and no other quote is sent on this project'
    USING ERRCODE = '23514', CONSTRAINT = 'quote_refused';
END $$;
-- As installed (0257): the app's door, and nobody else's.
REVOKE ALL ON FUNCTION application_requote(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_requote(uuid) TO mokawlon_app;

-- 3. THE TERMS OF A CLOSED QUOTE DO NOT CHANGE, held where the row is: a quote refused (on its own or by a hire of another) or
--    withdrawn keeps the terms it was closed on, as a hired one keeps the terms it was hired on (0040's applications_hired_terms,
--    restated by 0501 with the same sixteen columns, compared the same way here). fileQuote answers `quote_refused` and
--    `quote_withdrawn` before it would write, so this is the layer under it: a save that reached the row anyway is refused by
--    name rather than editing a closed offer in silence. A move of the status (the customer's reconsidering, rejected ->
--    pending) changes no term and passes; so does a visit or a talk, which are not terms; the loader is exempt (app_is_etl).
CREATE FUNCTION trg_applications_closed_terms() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_etl()
     AND (NEW.message, NEW.price, NEW.cost_labour, NEW.cost_materials, NEW.cost_equipment,
          NEW.cost_other, NEW.materials, NEW.vat, NEW.vat_rate, NEW.duration_days, NEW.valid_days,
          NEW.price_mode, NEW.starts_on, NEW.ends_on, NEW.filed_price, NEW.warranty)
         IS DISTINCT FROM
         (OLD.message, OLD.price, OLD.cost_labour, OLD.cost_materials, OLD.cost_equipment,
          OLD.cost_other, OLD.materials, OLD.vat, OLD.vat_rate, OLD.duration_days, OLD.valid_days,
          OLD.price_mode, OLD.starts_on, OLD.ends_on, OLD.filed_price, OLD.warranty) THEN
    RAISE EXCEPTION 'a refused or withdrawn quote is closed, and its terms no longer change'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_closed';
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_applications_closed_terms() IS
  '0510: a refused or withdrawn quote keeps the terms it was closed on (the owner, 23 Nov 2026): quote_closed on any change of them, outside ETL.';
REVOKE ALL ON FUNCTION trg_applications_closed_terms() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER applications_closed_terms BEFORE UPDATE ON applications
  FOR EACH ROW WHEN (OLD.status IN ('rejected', 'withdrawn')) EXECUTE FUNCTION trg_applications_closed_terms();

-- 4. AND ITS MILESTONES (the review of this migration, 23 Nov 2026): the app role writes proposed_stages directly, and the only
--    guard on them (0040's trg_proposed_stages_offer) froze a hired quote's alone, so a closed quote's milestones could still be
--    inserted under quote_stages_set, which refuses anything not pending. 0040's function, restated, with a closed quote's
--    milestones refused by the same name as its terms.
CREATE OR REPLACE FUNCTION trg_proposed_stages_offer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_etl() THEN
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.id IN (OLD.application_id, NEW.application_id)
                  AND a.contractor_id IS DISTINCT FROM app_account_id()) THEN
      RAISE EXCEPTION 'a quote''s milestones are the contractor''s offer; a counter-offer is a negotiation round'
        USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.status = 'approved'
                  AND a.id IN (OLD.application_id, NEW.application_id)) THEN
      RAISE EXCEPTION 'a hired quote''s milestones are the schedule that was agreed, and no longer change'
        USING ERRCODE = '23514';
    END IF;
    -- 0510: a refused or withdrawn quote is closed, its milestones with its terms.
    IF EXISTS (SELECT 1 FROM applications a
                WHERE a.status IN ('rejected', 'withdrawn')
                  AND a.id IN (OLD.application_id, NEW.application_id)) THEN
      RAISE EXCEPTION 'a refused or withdrawn quote is closed, and its milestones no longer change'
        USING ERRCODE = '23514', CONSTRAINT = 'quote_closed';
    END IF;
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;

-- 5. 0489's re-offer notice keeps its words and loses its caller: a withdrawn quote is never filed again (1).
COMMENT ON FUNCTION quote_reoffered_tells_customer(uuid) IS
  '0489 (B9): a quote filed again after its contractor withdrew it told the customer as a new offer. No caller since 0510: a '
  'withdrawn quote is closed for good and never filed again.';

-- application_decide: 0503's, with the refusal's notice saying the refused quote is closed (2). Nothing else in it changes.
CREATE OR REPLACE FUNCTION application_decide(p_application uuid, p_status application_status)
 RETURNS application_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE;
  decider_name text; opened uuid;
  label_ text; place_ text; visits_ uuid[] := '{}';
  eng_ engagements%ROWTYPE; seeded_ boolean := false; first_ milestones%ROWTYPE; card_ text; msg_ uuid;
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
    -- NOT ON THE ETL PATH (0261, Elsaid's decision). A block is 2026 policy; a loaded hire
    -- is 2024 history — it happened, Firebase told both people, and a block set since then
    -- protects nobody by refusing the row. Refusing would also abort the whole load at the
    -- first such pair (batch 20: one load transaction). The other guards stay on every path:
    -- two live hires on one project, or a withdrawn quote moving to approved, is corrupt data
    -- wherever it comes from.
    IF NOT app_is_etl() AND blocked_between(r.customer_id, a.contractor_id) THEN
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

  -- 0479: the rivals holding a visit still proposed or confirmed, read before the hire ends it, for the one line each is
  -- told. Under the project's lock, which the visit door takes first too, so none moves between this read and the hire.
  IF p_status = 'approved' THEN
    SELECT coalesce(array_agg(o.id), '{}') INTO visits_
      FROM applications o
     WHERE o.request_id = a.request_id AND o.id <> a.id AND o.status = 'pending'
       AND o.visit_status IN ('proposed', 'confirmed');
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

  -- 0479: the project in a notice's words, «مشروع "<its details cut at 40, at a word>"», or «هذا المشروع» when blank.
  label_ := notice_cut(app_trim(r.details), 40);
  place_ := CASE WHEN nullif(label_, '') IS NULL THEN 'هذا المشروع' ELSE 'مشروع "' || label_ || '"' END;

  IF p_status = 'approved' THEN
    -- The thread FIRST (0479), so the winner's notice can open it. A blocked pair never reaches here
    -- (refused above), so the promise in the notice is always kept. `conversation_open`
    -- derives its caller, which is the customer here; returns the existing thread if the
    -- two already have one. Marked told: the winner's notice is its news, so 0477's sweep
    -- says nothing of it ten minutes on.
    IF app_account_id() IS NOT NULL THEN
      opened := conversation_open(a.contractor_id, left(r.details, 200), r.id);
      UPDATE conversations SET opened_told_at = now() WHERE id = opened AND opened_told_at IS NULL;
    END IF;
    -- 0503: the hire this decision made. Its milestones from the offer, when this hire seeded them (made in this transaction:
    -- now() is its moment; a re-hire that kept older ones seeded none), are a card in the chat it opened (3): sent by the
    -- customer, the caller (0448's message_sender), where an ordinary message could be (0481's three questions).
    SELECT * INTO eng_ FROM engagements e WHERE e.application_id = a.id;
    seeded_ := opened IS NOT NULL
               AND EXISTS (SELECT 1 FROM milestones m WHERE m.engagement_id = eng_.id AND m.from_offer AND m.created_at = now());
    IF seeded_ AND NOT conversation_blocked(opened) AND NOT conversation_other_gone(opened)
       AND NOT conversation_read_only(opened) THEN
      SELECT * INTO first_ FROM milestones m WHERE m.engagement_id = eng_.id AND m.from_offer
       ORDER BY m.starts_on, m.created_at, m.id LIMIT 1;
      -- One sentence naming the first: what a build without the card draws, and the chats list's preview. No count.
      card_ := CASE WHEN EXISTS (SELECT 1 FROM milestones m WHERE m.engagement_id = eng_.id AND m.from_offer AND m.id <> first_.id)
                    THEN 'مراحل المشروع من العرض المقبول، أولها "' ELSE 'مرحلة المشروع من العرض المقبول: "' END
               || notice_cut(first_.title, 40) || '" حتى ' || notice_day(first_.ends_on);
      INSERT INTO messages (conversation_id, sender_id, text, offer_hire_id)
      VALUES (opened, app_account_id(), card_, eng_.id) RETURNING id INTO msg_;
      PERFORM pg_notify('realtime', json_build_object('t', 'message', 'conv', opened, 'id', msg_)::text);
    END IF;
    -- The winner, opening that chat (0479; with no session there is none, and it opens the project).
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'تم قبول عرضك',
            decider_name || ' قبل عرضك على ' || place_
              -- 0503 (4): the offer's milestones are in the chat, and the dates the hire moved.
              || CASE WHEN seeded_ THEN '، وأُضيفت مراحل عرضك إلى المحادثة' ELSE '' END
              || CASE WHEN eng_.offer_shift_days > 0
                      THEN '، ونُقلت مواعيده لأن العرض قُبل في ' || notice_day((eng_.hired_at AT TIME ZONE 'Asia/Riyadh')::date)
                      ELSE '' END
              || '، ابدأ المراسلة الآن',
            (CASE WHEN opened IS NULL THEN 'request' ELSE 'chat' END)::notification_target, coalesce(opened, r.id),
            r.customer_id, false);
    -- The rivals: everyone THIS hire turned out. `lost_to_hire_at = now()` is this transaction's
    -- stamp; a quote rejected earlier, on its own or by an earlier hire, keeps its own and is not
    -- told twice. Not picked, which is not refused (0479): the winner is not named to them, and a
    -- visit the hire ended is said in the same line.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT o.contractor_id, 'applicationUpdate', 'لم يتم اختيار عرضك',
           'اختار ' || decider_name || ' عرضًا آخر ل' || place_
             || CASE WHEN o.id = ANY (visits_) THEN ' وأُلغيت المعاينة' ELSE '' END || '، شكرًا لك على عرضك',
           'request', r.id, r.customer_id, false
      FROM applications o
     WHERE o.request_id = r.id AND o.id <> a.id
       AND o.status = 'rejected' AND o.lost_to_hire_at = now();
    -- And every contractor invited to quote who never did, 0469's set (an invitation and no quote at
    -- all): the project they were asked to price has its contractor (0479).
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT i.contractor_id, 'requestUpdate', 'تم اختيار مقاول للمشروع',
           'اختار ' || decider_name || ' مقاولًا ل' || place_ || ' الذي دُعيت إليه، ولم يعد يستقبل عروضًا',
           'request', r.id, r.customer_id, false
      FROM request_invitations i
     WHERE i.request_id = r.id AND i.contractor_id <> r.customer_id
       AND NOT EXISTS (SELECT 1 FROM applications o WHERE o.request_id = r.id AND o.contractor_id = i.contractor_id);
  ELSIF p_status = 'rejected' THEN
    -- One quote turned down on its own, and closed for good with it (0510; the owner, 23 Nov 2026): said in the notice.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'لم يتم قبول عرضك',
            'اعتذر ' || decider_name || ' عن عرضك على هذا الطلب، وأُغلق العرض، فلا يمكن تعديله أو إرسال عرض آخر على هذا الطلب',
            'request', r.id, r.customer_id, false);
  END IF;
  -- Back to `pending` tells nobody: it is the customer changing their mind before anyone is
  -- owed an answer, and the un-hire's own consequences are the trigger's.
  RETURN p_status;
END $$
;

REVOKE ALL ON FUNCTION application_decide(uuid, application_status) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_decide(uuid, application_status) TO mokawlon_app;

-- 6. request_invite: 0454's, with the closed quote's refusal asked after the pair's lock and before "invited already" and the
--    meter: nothing is written, spent or told. THE PROJECT, THEN THE QUOTE, each locked before it is read: the project FOR KEY
--    SHARE (the lock this door's insert takes through its key anyway, taken earlier), then the quote FOR SHARE. A refusal
--    (application_decide) locks the project FOR UPDATE and then the quote, so it either finishes first, and this door waits at
--    the project and then reads the quote refused, or it waits for this door; a withdrawal (0307) locks the quote alone, so this
--    door waits at the quote and reads it withdrawn. Every door that locks both takes the project first (decide, the price talk,
--    the hire); a withdrawal touches a pending quote only, so no hire trigger runs under it; an account that leaves locks its own
--    quotes and then its own projects, never the project its contractor is invited to. Read unlocked, as 0454 read it, a quote
--    refused or withdrawn while this door ran was invited anyway. The project's state is asked again under its lock: a hire that
--    landed while this door waited is `invitation_request_open`, as it is when it landed before.
CREATE OR REPLACE FUNCTION public.request_invite(p_request uuid, p_contractor uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); r requests%ROWTYPE; my_name text; place text; summary text;
  q_status application_status;
BEGIN
  IF app_is_etl() THEN RETURN false; END IF;
  SELECT * INTO r FROM requests WHERE id = p_request;
  -- ONE ANSWER for not-yours, not-there and withdrawn, and for a caller with no session, who owns nothing.
  IF NOT FOUND OR me IS NULL OR r.customer_id IS DISTINCT FROM me OR r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'no such project of yours' USING ERRCODE = '23503', CONSTRAINT = 'invitation_request_yours';
  END IF;
  IF r.status IS DISTINCT FROM 'open' OR r.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'only an open project takes an invitation' USING ERRCODE = '23514', CONSTRAINT = 'invitation_request_open';
  END IF;
  IF p_contractor IS NOT DISTINCT FROM me THEN
    RAISE EXCEPTION 'a customer does not invite themself' USING ERRCODE = '23514', CONSTRAINT = 'invitation_not_self';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM contractor_directory d WHERE d.id = p_contractor AND d.owner_visible) THEN
    RAISE EXCEPTION 'no such contractor' USING ERRCODE = '23503', CONSTRAINT = 'invitation_contractor_shown';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('request_invite ' || p_request::text || ' ' || p_contractor::text, 0));
  -- 0510 (6): the project as it stands once locked (above: the project, then the quote).
  SELECT * INTO r FROM requests WHERE id = p_request FOR KEY SHARE;
  IF r.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'no such project of yours' USING ERRCODE = '23503', CONSTRAINT = 'invitation_request_yours';
  END IF;
  IF r.status IS DISTINCT FROM 'open' OR r.owner_visible IS NOT TRUE THEN
    RAISE EXCEPTION 'only an open project takes an invitation' USING ERRCODE = '23514', CONSTRAINT = 'invitation_request_open';
  END IF;
  -- 0510 (6): THE CONTRACTOR'S QUOTE ON THIS PROJECT IS CLOSED, so they are not invited to it again (the owner, 23 Nov 2026:
  -- «the user cna't reinvite»). No quote: q_status is NULL, and NULL IN (...) is not true.
  SELECT a.status INTO q_status
    FROM applications a WHERE a.request_id = p_request AND a.contractor_id = p_contractor FOR SHARE;
  IF q_status IN ('rejected', 'withdrawn') THEN
    IF q_status = 'withdrawn' THEN
      RAISE EXCEPTION 'this contractor withdrew their quote on this project, and is not invited to it again'
        USING ERRCODE = '23514', CONSTRAINT = 'invitation_quote_withdrawn';
    END IF;
    RAISE EXCEPTION 'this contractor''s quote on this project was refused, and they are not invited to it again'
      USING ERRCODE = '23514', CONSTRAINT = 'invitation_quote_refused';
  END IF;
  -- Invited already: false, and nothing spent.
  IF EXISTS (SELECT 1 FROM request_invitations i WHERE i.request_id = p_request AND i.contractor_id = p_contractor) THEN
    RETURN false;
  END IF;
  IF NOT rate_limit_take('invitation', me::text, 10, interval '1 hour', 30) THEN
    RAISE EXCEPTION 'too many invitations' USING ERRCODE = '54000', CONSTRAINT = 'invitation_metered';
  END IF;
  -- The pair's lock above makes a second ask wait and then answer false at the check; the key refuses a duplicate outright
  -- rather than passing over it, should anything ever write the table but this door.
  INSERT INTO request_invitations (request_id, contractor_id) VALUES (p_request, p_contractor);
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
  summary := app_trim(r.details);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_contractor, 'serviceRequested', 'دعوة لتقديم عرض',
          'دعاك ' || coalesce(my_name, 'أحد المستخدمين') || ' لتقديم عرض على مشروع'
            || CASE WHEN nullif(app_trim(place), '') IS NULL THEN '' ELSE ' في ' || app_trim(place) END
            || ': ' || notice_cut(summary, 50),
          'request', p_request, me, false);
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION request_invite(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_invite(uuid, uuid) TO mokawlon_app;
