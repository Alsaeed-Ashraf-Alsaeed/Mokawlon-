-- Up Migration
-- منصة مقاولون — 0521: a visit is proposed in its turn and its meter, a refusal, a withdrawal, a closed project and a block each end the visit they close and say so in the notice the other side already gets, the hire of a suspended contractor is refused and a hire names the offer's steps it read, the customer is named to a contractor by his first name in every notice that names him, and no notice puts a name before a verb that must agree with it.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand: «make sure to handle all the cases around it and the loops» (the visit and the block), the owner's Q12 c («keep the current implementation»: the customer's
-- FIRST name to the contractor on the offer and every project or offer notice), Q14 a («you pick is good»: a suspended contractor is refused the customer's moves), and Q11 («the user should
-- approve it as the money»). This is batch B7 of that plan (.git/mokawlon-2a/offrw-plan/PLAN-v2.md §13.1 B7 as §14.7 cuts it): the last batch of the offer feature. Every function below is
-- RESTATED FROM ITS LIVE TEXT (`pg_get_functiondef` on a database built from every migration before this one), and each restatement is diffed against that text in the batch's notes.
--
-- 1. THE VISIT LOOP, in `application_visit` (0263's text). Until now a visit was proposed, confirmed and declined without end, and every move pushed.
--      * `project_open`: a visit is arranged on a pending offer of an OPEN project, or on the hired offer of a project under way; not on a deleted one, one its customer cannot see, or a
--        closed, completed or cancelled one. `visit_blocked`: no block between the two. Both asked of a proposal and of a confirmation, NEVER of a decline: a visit can always be turned down.
--      * `visit_waiting`: a proposer proposes again only after an answer, or once the proposal has expired (its moment passed). The other side's open proposal is theirs to answer, and
--        mine to counter with one of my own, as before.
--      * `visit_limit` (54000): four proposals an hour and twelve a day, keyed by the SIDE and the quote («side:quote», as the schedule's meter is). A key of the quote alone is one count
--        two people share, and either could spend it to lock the other out of proposing (the lesson of 0222: a protective cap can be spent against the person it protects). Proposals only,
--        taken after every refusal, so a refused call charges nothing; an answer and a decline are never metered.
--      * `visit_in_past`: a confirmation of a proposal whose moment has passed. A decline of one passes.
--      None of these is asked of the loader (a loaded visit is history, 0261).
--
-- 2. A CLOSING ENDS THE VISIT IT CLOSES (case 5.3): `visit_status` to `none`, `visit_at` kept, in the statement that closes the offer or the project, and the notice the other side ALREADY gets
--    says «وأُلغيت المعاينة» in the same line (the block is the one exception, below). No second notice. A visit is live when it is proposed or confirmed, on an offer that is pending or hired.
--      * a refusal: `application_decide`, the rejected branch (the contractor's notice);
--      * a withdrawal: `application_withdraw` (the customer's notice);
--      * closing the project: `request_set_open` (each contractor with a stake), taking it down: `request_withdraw_tells_applicants` (each contractor with a stake), cancelling a hired
--        project: `request_cancel` (the hired contractor);
--      * a block: `trg_blocks_tell` (0467's text), which ends every live visit between the pair in either direction, whoever is the customer. THE BLOCKED PERSON'S NOTICE STAYS ANONYMOUS AND SAYS NOTHING OF
--        THE VISIT (exactly as 0467 had it). THE VISIT JUST ENDS FOR THE BLOCKED PERSON: no notice and no card tells them. Only the card of the person who MADE the block shows it
--        cancelled (the customer's path through his own list, the contractor's through `customerBlockedByCaller`); the blocked person's card does NOT (review B's recheck, NEW-1: the confirmed visit
--        disappears from it). The owner's block rules of 27 Nov 2026 (a blocked contractor cannot apply; a block ends his PENDING offer and both sides are told; a customer cannot block the contractor of a
--        HIRED offer) REPLACE this behaviour in the coming block batch; until then 0521 keeps 0467's anonymous text. Why the trigger and not a definer core calls beside the INSERT: every writer of
--        `blocks` (M2 and M2b both insert through core's block()) reaches it, so the visits end in the block's own transaction whichever door wrote it. It takes the pair's projects FIRST (the house order,
--        FOR NO KEY UPDATE in id order), every one of them and not only those with a visit on them: a visit being proposed at this moment holds its project's row, so the block waits for it
--        and the statement after reads what it wrote, where a set chosen by the visits visible now would miss it.
--    The hire keeps the hired offer's own visit; the rivals' were ended by the hire (0479). A reopen ends nothing. The loader's rows keep their source state, in every function above.
--
-- 3. `application_decide` (0510's text, with the 0261/0479/0503 changes it already carries): it takes a THIRD ARGUMENT, `p_seen_changes`, and refuses a hire `offer_moved` when the offer has a
--    different number of rows in `offer_changes` (the visible ones: a step a change back made void is carried by no reader, so the page never counted it) than the page read (LOW-3 of the review of 0515: a «حدد السعر» landing between the page's last read and the hire was hired over, at a price the
--    customer never saw). NULL, what an older caller sends, is not asked. The signature changes, so the old one is DROPPED first (the 0501 pattern: a two-argument caller still resolves, by the
--    default). Counted under both locks. Rows only: a details save inside the merge window UPDATEs its row and moves no count, and says words only; a «حدد السعر» and a re-split are never
--    merged into, and they are what moves the money and the dates.
--    And `contractor_away` (Q14a): the hire of a suspended contractor is refused, asked after the project's own questions (already hired, `project_open`, `hire_blocked`) and before the move,
--    so the order at the database is: not yours, already hired, project_open, hire_blocked, contractor_away, quote_move, offer_moved; then, at the move, the trigger's Nafath gate and
--    `answer_first` (0515). A refusal is never asked this.
--
-- 4. THE CUSTOMER IS NAMED TO A CONTRACTOR BY HIS FIRST NAME (Q12 c), `notice_first_name(requests.poster_first_name)` («العميل» when there is none to publish; the bubble's source too), in the
--    seven functions the plan keeps: `application_visit` (the customer acting), `application_decide` (the hire's winner, the rivals, the invited, the refused), `request_invite`,
--    `request_cancel`, `request_complete_tells_contractor`, `request_withdraw_tells_applicants` (both inserts), `request_set_open` (both inserts). `request_edit_tells_applicants` is not
--    restated: nobody holds an offer on a project that is not yet published, and the plan's §14.7 cuts it. A contractor is named to the customer by his name, as ever.
--
-- 5. NO NOTICE PUTS A NAME BEFORE A VERB THAT MUST AGREE WITH IT (the owner approved this wording on 27 Nov 2026, «1-yes 2-yes»; the block's notice is not among the words he changed: it is 0467's own text). «X يقترح», «وافق X», «لم يوافق X», «أكد X», «ألغى X», «حذف X»
--    are wrong for a woman's name and for a company's («مؤسسة …»). Every offer-talk and customer-named notice body the functions above write is a noun phrase or a passive, the name after «من»
--    where the person SENT it (a price, a schedule, an invitation, an apology) and after «من قبل» where the person DID it to something of the receiver's (a hire, a cancellation, a closing).
--    The titles were verb-free already and are unchanged; so is who is told. The round's, the schedule's and «حدد السعر»'s notices (0515's and 0514's functions, restated for this) change in
--    their words only; so do «تحديث التفاصيل»'s and the re-split's (0513's: the same defect in the same family of notices on the same card, restated here so the card's doors do not
--    disagree). The words, old and new, are listed in the batch's notes and in the site half.
--
-- 6. `request_replace` (0511's text, B7 review A MEDIUM-1): a project a moderator TOOK DOWN and its customer replaced told the contractors of the old project in 0511's own words («حذف {full name}
--    الطلب…») with no clause for a live visit, though every other deletion now names the customer by his first name and says «وأُلغيت المعاينة». Its takedown branch is restated: the same two
--    notices as `request_withdraw_tells_applicants`, and the live visits of the old project's offers ended in a visit-only statement before them. The status move after the branch is 0511's.
--
-- NOTICES: a refusal tells nobody and writes nothing, as before. The notices carry what they carried (type, target, actor, the offer's id where they had it). A deleted account is written
-- nothing (0464), and the loader writes none. COST: the visit door reads nothing new but the meter's row (one INSERT … ON CONFLICT on a key); the hire reads the offer's steps once, by the key
-- of `offer_changes`, only when the page sent a count; the close, the delete and the cancel each add ONE UPDATE of the project's offers that have a live visit (the project's offers are read
-- by `applications_request_id_contractor_id_key`'s leading column, as the notice's own read is); the block's trigger reads the pair's offers by the contractor's index and the project's key.
-- No index is added.

-- (1) The decision door)
DROP FUNCTION application_decide(uuid, application_status);
CREATE FUNCTION public.application_decide(p_application uuid, p_status application_status, p_seen_changes integer DEFAULT NULL::integer)
 RETURNS application_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE;
  decider_name text; opened uuid;
  label_ text; place_ text; visits_ uuid[] := '{}';
  eng_ engagements%ROWTYPE; seeded_ boolean := false; first_ milestones%ROWTYPE; card_ text; msg_ uuid;
  n_changes int; visit_live_ boolean;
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
    -- 0521 (Q14a, the owner: «you pick is good»): A SUSPENDED CONTRACTOR IS NOT HIRED, as 0512 holds the customer's counter and acceptance and 0514 the customer's schedule
    -- moves. Asked after the project's own questions (already hired, project_open, hire_blocked) and before the offer's own move (`quote_move`, below), so a refusal
    -- names the project's state first, then the contractor's account, then the offer's own move; the trigger's Nafath and `answer_first` come after it (they fire at the move). A REFUSAL is never asked this: a customer can always turn an
    -- offer down. Not asked of the loader.
    IF NOT app_is_etl() AND EXISTS (SELECT 1 FROM accounts c WHERE c.id = a.contractor_id AND account_is_suspended(c)) THEN
      RAISE EXCEPTION 'the contractor is not available now' USING ERRCODE = '23514', CONSTRAINT = 'contractor_away';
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
  -- 0521 (LOW-3 of the review of 0515; the owner's Q11: the customer approves the money): THE HIRE NAMES THE OFFER'S STEPS THE PAGE READ. A «حدد السعر», a «تحديث التفاصيل» or a
  -- re-split that landed after the page read the offer is `offer_moved`: nothing is hired, and the customer reads the offer again. `p_seen_changes` is the number of rows the page
  -- read in offer_changes, as the round door's `p_seen_rounds` is of the talk; asked under both locks (this function holds the project's and the quote's), so a step cannot land
  -- between the count and the hire. NULL, what an older caller sends, is not asked. Rows only: a details save inside the merge window UPDATEs its row and moves no count, and says
  -- words only (a «حدد السعر» and a re-split are never merged into, and move the money and the dates). The count is the READERS' (a void step is not carried by any reader of the offer,
  -- which is what the page counted), so a details save that a change back voided moves it, as it moves what the page draws. Not asked of the loader.
  IF p_status = 'approved' AND p_seen_changes IS NOT NULL AND NOT app_is_etl() THEN
    SELECT count(*) INTO n_changes FROM offer_changes WHERE application_id = a.id AND NOT void;
    IF p_seen_changes IS NOT NULL AND n_changes <> p_seen_changes THEN
      RAISE EXCEPTION 'the offer changed after the page was read: % steps read, % now', p_seen_changes, n_changes
        USING ERRCODE = '23514', CONSTRAINT = 'offer_moved';
    END IF;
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
  -- 0521 (case 5.3): A REFUSAL ENDS A LIVE VISIT on the offer it closes (`visit_status` to none, `visit_at` kept), in the statement that closes it, and the refusal's notice says so
  -- in the same line. The hire keeps its own visit (the offer is the one hired), and the rivals' are ended by the trigger (0479). Not on the loader's path: a loaded row keeps its
  -- source state, not a consequence of the product.
  visit_live_ := p_status = 'rejected' AND NOT app_is_etl() AND a.visit_status IN ('proposed', 'confirmed');
  UPDATE applications
     SET status = p_status,
         decided_at = CASE WHEN p_status IN ('approved', 'rejected') THEN now() END,
         visit_status = CASE WHEN visit_live_ THEN 'none'::visit_status ELSE visit_status END
   WHERE id = p_application;

  -- THE NEWS. Not on the ETL path: those decisions happened months ago and Firebase told
  -- those people then. Everything below is one transaction with the UPDATE above.
  IF app_is_etl() THEN RETURN p_status; END IF;
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED BY HIS FIRST NAME in all four notices below, the project's stored
  -- `poster_first_name` through notice_first_name («العميل» when there is none to publish; the bubble's source too). THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (drafts
  -- for the owner): «قبل X» is wrong for a woman's name and for a company's.
  decider_name := notice_first_name(r.poster_first_name);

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
            'تم قبول عرضك على ' || place_
              -- 0503 (4): the offer's milestones are in the chat, and the dates the hire moved.
              || CASE WHEN seeded_ THEN '، وأُضيفت مراحل عرضك إلى المحادثة' ELSE '' END
              || CASE WHEN eng_.offer_shift_days > 0
                      THEN '، ونُقلت مواعيده لأن العرض قُبل في ' || notice_day((eng_.hired_at AT TIME ZONE 'Asia/Riyadh')::date)
                      ELSE '' END
              || ' من قبل ' || decider_name || '، ابدأ المراسلة الآن',
            (CASE WHEN opened IS NULL THEN 'request' ELSE 'chat' END)::notification_target, coalesce(opened, r.id),
            r.customer_id, false);
    -- The rivals: everyone THIS hire turned out. `lost_to_hire_at = now()` is this transaction's
    -- stamp; a quote rejected earlier, on its own or by an earlier hire, keeps its own and is not
    -- told twice. Not picked, which is not refused (0479): the winner is not named to them, and a
    -- visit the hire ended is said in the same line.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT o.contractor_id, 'applicationUpdate', 'لم يتم اختيار عرضك',
           'تم اختيار عرض آخر ل' || place_ || ' من قبل ' || decider_name
             || CASE WHEN o.id = ANY (visits_) THEN ' وأُلغيت المعاينة' ELSE '' END || '، شكرًا لك على عرضك',
           'request', r.id, r.customer_id, false
      FROM applications o
     WHERE o.request_id = r.id AND o.id <> a.id
       AND o.status = 'rejected' AND o.lost_to_hire_at = now();
    -- And every contractor invited to quote who never did, 0469's set (an invitation and no quote at
    -- all): the project they were asked to price has its contractor (0479).
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    SELECT i.contractor_id, 'requestUpdate', 'تم اختيار مقاول للمشروع',
           'تم اختيار مقاول من قبل ' || decider_name || ' ل' || place_ || ' الذي دُعيت إليه، ولم يعد يستقبل عروضًا',
           'request', r.id, r.customer_id, false
      FROM request_invitations i
     WHERE i.request_id = r.id AND i.contractor_id <> r.customer_id
       AND NOT EXISTS (SELECT 1 FROM applications o WHERE o.request_id = r.id AND o.contractor_id = i.contractor_id);
  ELSIF p_status = 'rejected' THEN
    -- One quote turned down on its own, and closed for good with it (0510; the owner, 23 Nov 2026): said in the notice.
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (a.contractor_id, 'applicationUpdate', 'لم يتم قبول عرضك',
            'اعتذار من ' || decider_name || ' عن عرضك على هذا الطلب، وأُغلق العرض'
              || CASE WHEN visit_live_ THEN ' وأُلغيت المعاينة' ELSE '' END
              || '، فلا يمكن تعديله أو إرسال عرض آخر على هذا الطلب',
            'request', r.id, r.customer_id, false);
  END IF;
  -- Back to `pending` tells nobody: it is the customer changing their mind before anyone is
  -- owed an answer, and the un-hire's own consequences are the trigger's.
  RETURN p_status;
END $function$;
COMMENT ON FUNCTION application_decide(uuid, application_status, integer) IS
  '0259, 0260, 0261, 0479, 0503, 0510, 0521: the customer decides a quote (approved, rejected, or back to pending). Locks the project, then the quote; refuses by name and writes and tells nothing: quote_is_yours, request_already_hired, project_open, hire_blocked, then for a hire contractor_away (0521: a suspended contractor is not hired), quote_move, offer_moved (0521: p_seen_changes names the offer_changes rows the page read; NULL is not asked), and at the move the Nafath gate and answer_first (0515). A refusal ends a live visit on the offer it closes and says so in its notice (0521). The customer is named to the contractor by his first name, in words with no verb that agrees with the name (0521). Nothing is asked of the loader.';
REVOKE ALL ON FUNCTION application_decide(uuid, application_status, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_decide(uuid, application_status, integer) TO mokawlon_app;


-- (2) The visit door)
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
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (other, 'applicationUpdate',
          CASE p_status WHEN 'proposed'  THEN 'طلب معاينة للموقع'
                        WHEN 'confirmed' THEN 'تم تأكيد موعد المعاينة'
                        ELSE 'تعذر موعد المعاينة' END,
          CASE p_status WHEN 'proposed'  THEN 'موعد المعاينة المقترح من ' || my_name || ': ' || visit_moment_label(at_)
                        WHEN 'confirmed' THEN 'تأكيد من ' || my_name || ' لموعد المعاينة: ' || visit_moment_label(at_)
                        ELSE 'اعتذار من ' || my_name || ' عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر' END,
          'request', r.id, me, false);
  RETURN p_status;
END $function$;
COMMENT ON FUNCTION application_visit(uuid, visit_status, timestamp with time zone) IS
  '0262, 0263, 0521: a site visit on a live offer, by either of its two parties: proposed (a moment still to come), confirmed or declined (the other side''s open proposal only). Locks the project, then the quote. Refuses by name and writes and tells nothing: quote_is_yours, visit_quote_live, then for a proposal or a confirmation project_open (a pending offer in an open project, or the hired offer in a project under way) and visit_blocked, then for a proposal visit_in_future, visit_waiting (the caller''s own open proposal that has not expired) and visit_limit (four an hour and twelve a day per side and quote, proposals only), and for an answer visit_proposed, visit_answered_by_other, and for a confirmation visit_in_past. A DECLINE passes every 0521 check. The customer is named to the contractor by his first name, in words with no verb that agrees with the name.';
REVOKE ALL ON FUNCTION application_visit(uuid, visit_status, timestamp with time zone) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_visit(uuid, visit_status, timestamp with time zone) TO mokawlon_app;


-- (3) A project's invitation, cancellation, completion, deletion and closing)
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
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED BY HIS FIRST NAME, the project's stored `poster_first_name` through
  -- notice_first_name («العميل» when there is none to publish). THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «دعاك X» is wrong for a woman's name.
  my_name := notice_first_name(r.poster_first_name);
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
  summary := app_trim(r.details);
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_contractor, 'serviceRequested', 'دعوة لتقديم عرض',
          'دعوة من ' || my_name || ' لتقديم عرض على مشروع'
            || CASE WHEN nullif(app_trim(place), '') IS NULL THEN '' ELSE ' في ' || app_trim(place) END
            || ': ' || notice_cut(summary, 50),
          'request', p_request, me, false);
  RETURN true;
END $function$;
REVOKE ALL ON FUNCTION request_invite(uuid, uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_invite(uuid, uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.request_cancel(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests%ROWTYPE; me uuid := app_account_id(); my_name text; told int; ended_ uuid[] := '{}';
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
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED BY HIS FIRST NAME, the project's stored `poster_first_name` through
  -- notice_first_name («العميل» when there is none to publish). THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «ألغى X» is wrong for a woman's name.
  my_name := notice_first_name(r.poster_first_name);
  -- 0521 (case 5.3): CLOSING THE PROJECT ENDS A LIVE VISIT on the hired offer (`visit_status` to none, `visit_at` kept), and the notice the contractor gets says so in the same line.
  -- The project is locked (above), then each offer's row by this statement.
  -- Not on the loader's path: a loaded row keeps its source state.
  IF NOT app_is_etl() THEN
    WITH e AS (
      UPDATE applications o SET visit_status = 'none'
       WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.visit_status IN ('proposed', 'confirmed')
      RETURNING o.id)
    SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
  END IF;
  WITH ended AS (
    UPDATE engagements e
       SET cancelled_at = now(), cancelled_by = me, cancel_reason = 'the customer cancelled the project'
     WHERE e.request_id = p_id AND e.cancelled_at IS NULL AND e.completed_at IS NULL
    RETURNING e.contractor_id, e.application_id)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT DISTINCT x.contractor_id, 'requestUpdate'::notification_type, 'تم إلغاء المشروع',
         'تم إلغاء مشروع ' || my_name || ' الذي تعمل عليه'
           || CASE WHEN x.application_id = ANY (ended_) THEN '، وأُلغيت المعاينة' ELSE '' END
           || '، ويمكنك الآن تقييمه',
         'request'::notification_target, p_id, me, false
    FROM ended x
   WHERE x.contractor_id <> me;
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION request_cancel(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_cancel(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.request_complete_tells_contractor(p_id uuid)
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
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL;
  -- ONE ANSWER for not-yours and not-there (0256).
  IF NOT FOUND OR (NOT app_is_etl() AND r.customer_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  -- Only a finished project is announced as finished. Unreachable from core, which calls this
  -- after `request_complete` succeeded; refused by name so a future caller cannot announce a
  -- completion that did not happen.
  IF r.status <> 'completed' THEN
    RAISE EXCEPTION 'only a completed project is announced as completed'
      USING ERRCODE = '23514', CONSTRAINT = 'request_completed';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED BY HIS FIRST NAME, the project's stored `poster_first_name` through
  -- notice_first_name («العميل» when there is none to publish). THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «أكد X» is wrong for a woman's name.
  my_name := notice_first_name(r.poster_first_name);
  -- `NotificationEvents.projectCompleted`, to the hire — the engagement `request_complete` just
  -- closed, never a cancelled one. ONCE PER CONTRACTOR PER PROJECT: the check is one probe of
  -- notifications_request_told, on (account_id, target_id, title).
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT e.contractor_id, 'requestUpdate', 'تم إنجاز المشروع',
         'تأكيد من ' || my_name || ' لإنجاز المشروع الذي عملت عليه، وأضيف إلى أعمالك المنجزة',
         'request', p_id, me, false
    FROM engagements e
   WHERE e.request_id = p_id AND e.cancelled_at IS NULL AND e.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = e.contractor_id AND n.target_id = p_id
                        AND n.type = 'requestUpdate' AND NOT n.by_system
                        AND n.title = 'تم إنجاز المشروع');
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION request_complete_tells_contractor(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_complete_tells_contractor(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.request_withdraw_tells_applicants(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r requests%ROWTYPE; me uuid := app_account_id(); my_name text; told int; ended_ uuid[] := '{}';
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
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED BY HIS FIRST NAME, the project's stored `poster_first_name` through
  -- notice_first_name («العميل» when there is none to publish). THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «حذف X» is wrong for a woman's name.
  my_name := notice_first_name(r.poster_first_name);
  -- 0521 (case 5.3): TAKING THE PROJECT DOWN ENDS EVERY LIVE VISIT on its offers (`visit_status` to none, `visit_at` kept), and the notice each contractor gets says so in the same
  -- line. The project is locked (above), then each offer's row by this statement.
  WITH e AS (
    UPDATE applications o SET visit_status = 'none'
     WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.visit_status IN ('proposed', 'confirmed')
    RETURNING o.id)
  SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
  -- `NotificationEvents.requestWithdrawn`, to every contractor with a stake: a pending quote, or
  -- the hire — the set `request_set_open` tells (0264). A withdrawn or rejected quote has none.
  -- No project is left to open (the phone's notice had no target), but the quote is still in «عروضي»: a tap opens that (0452).
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate', 'تم حذف الطلب',
         'تم حذف طلب ' || my_name || ' الذي قدّمت عليه' || CASE WHEN o.id = ANY (ended_) THEN '، وأُلغيت المعاينة' ELSE '' END,
         'myOffers'::notification_place, me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me;
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them.
  GET DIAGNOSTICS told = ROW_COUNT;
  -- And every contractor invited to quote who never did (0469; the owner, 16 Nov 2026: «tell everyone about everything»).
  -- Not counted in `told` (the quote holders, the door's evidence); no place: the project is gone and they hold no quote.
  INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)
  SELECT i.contractor_id, 'requestUpdate', 'تم حذف الطلب',
         'تم حذف طلب ' || my_name || ' الذي دُعيت إليه', me, false
    FROM request_invitations i
   WHERE i.request_id = p_id AND i.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = p_id AND a.contractor_id = i.contractor_id);
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION request_withdraw_tells_applicants(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_withdraw_tells_applicants(uuid) TO mokawlon_app;

-- 0521 (B7 review A, MEDIUM-1): `request_replace`, RESTATED FROM ITS LIVE TEXT (0511's), its takedown branch changed. A project a moderator took down and its customer replaced was told to its
-- contractors in 0511's old words («حذف {full name} الطلب…»), which agree with no woman's name and name the customer in full where every other deletion names him by his first name, and a
-- live visit on its offers was not ended by it. Both are as `request_withdraw_tells_applicants`'s now. Nothing else of the function moves; the status UPDATE after the branch is 0511's.
CREATE OR REPLACE FUNCTION public.request_replace(p_old uuid, p_slug text, p_draft jsonb, p_trades smallint[], p_site jsonb, p_inspiration jsonb, OUT outcome text, OUT new_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id();
  o requests%ROWTYPE;
  v_was uuid[];
  v_trades smallint[];
  v_photos text;
  v_withdrawn text;
  v_refused text;
  v_constraint text;
  v_name text;
  ended_ uuid[] := '{}';
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_old IS NULL OR p_slug IS NULL OR p_draft IS NULL OR p_trades IS NULL OR p_site IS NULL OR p_inspiration IS NULL
     OR jsonb_typeof(p_draft) <> 'object' OR jsonb_typeof(p_site) <> 'array' OR jsonb_typeof(p_inspiration) <> 'array' THEN
    RAISE EXCEPTION 'a project, its address, its draft, its trades and both picture lists are required' USING ERRCODE = '22023';
  END IF;

  -- 0. THE CALLER'S ACCOUNT, FOR SHARE, BEFORE ANY PROJECT (6c): account_delete's order. A caller that has left is not there.
  PERFORM 1 FROM accounts WHERE id = me AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;

  -- a. The old project first and locked: one lock order everywhere (0223). Deleted rows are read too: a takedown is one.
  SELECT * INTO o FROM requests WHERE id = p_old AND customer_id = me FOR UPDATE;
  -- Not the caller's, or no such project: one answer, so this cannot be asked whose a project is.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- A replacement exists already: the double tap, or the retry after a timeout, meets the first one's row.
  SELECT n.id INTO new_id FROM requests n WHERE n.replaces = p_old;
  IF FOUND THEN outcome := 'already_replaced'; RETURN; END IF;
  -- Deleted by its owner, and no takedown standing: not there.
  IF o.deleted_at IS NOT NULL AND NOT my_content_taken_down('askedService', o.id, o.deleted_at) THEN
    outcome := 'unknown'; RETURN;
  END IF;
  -- Hired (in progress, completed, or cancelled after a hire, 0390): its own sentence.
  IF o.status IN ('inProgress', 'completed') OR o.cancelled_at IS NOT NULL THEN outcome := 'edit_hired'; RETURN; END IF;
  -- Replaceable: refused by a moderator and live, or hidden by a report's takedown that still stands.
  IF NOT (o.deleted_at IS NOT NULL OR o.status = 'rejected') THEN outcome := 'edit_locked'; RETURN; END IF;

  BEGIN
    -- b. The meter, after the checks and inside this block: a refusal below rolls its take back with the rest.
    IF NOT rate_limit_take('request_replace', me::text, 4, interval '1 hour', 12) THEN
      outcome := 'replace_limit'; RETURN;
    END IF;

    -- c. The new project. The duplicate check is createRequest's, without the project this one replaces.
    v_trades := ARRAY(SELECT t FROM unnest(p_trades) t ORDER BY t);
    IF EXISTS (SELECT 1 FROM requests r
                WHERE r.customer_id = me AND r.deleted_at IS NULL AND r.id <> p_old
                  AND r.posted_at > now() - interval '24 hours'
                  AND similarity(r.details, p_draft->>'details') > 0.85
                  AND coalesce((SELECT array_agg(t.trade_id ORDER BY t.trade_id)
                                  FROM request_trades t WHERE t.request_id = r.id), '{}') = v_trades) THEN
      RAISE EXCEPTION 'replace refused' USING ERRCODE = 'MK001', DETAIL = 'duplicate_request';
    END IF;
    INSERT INTO requests (customer_id, slug, details, city_id, region_id, district_id, location_raw, location, location_url,
                          project_type_key, contract_scope, budget_min, budget_max, is_urgent, specs, replaces)
    VALUES (me, p_slug, p_draft->>'details',
            (p_draft->>'cityId')::smallint, (p_draft->>'regionId')::smallint, (p_draft->>'districtId')::int,
            -- A loaded project's place that no city matched: kept when the draft names no city (requests_check: one or the other).
            CASE WHEN p_draft->>'cityId' IS NULL THEN o.location_raw END,
            CASE WHEN p_draft->>'lat' IS NULL OR p_draft->>'lng' IS NULL THEN NULL
                 ELSE point((p_draft->>'lng')::float8, (p_draft->>'lat')::float8) END,
            coalesce(p_draft->>'locationUrl', ''), p_draft->>'projectTypeKey', p_draft->>'contractScope',
            coalesce((p_draft->>'budgetMin')::numeric, 0), coalesce((p_draft->>'budgetMax')::numeric, 0),
            coalesce((p_draft->>'isUrgent')::boolean, false),
            CASE WHEN jsonb_typeof(p_draft->'specs') = 'object' THEN p_draft->'specs' ELSE '{}'::jsonb END,
            p_old)
    RETURNING id INTO new_id;

    -- d. Its trades, then its photographs.
    INSERT INTO request_trades (request_id, trade_id, ordinal)
    SELECT new_id, t.id, t.n::smallint FROM unnest(p_trades) WITH ORDINALITY AS t(id, n);
    IF jsonb_array_length(p_site) + jsonb_array_length(p_inspiration) > 0 THEN
      -- An UPLOADED photograph sent as an address is refused by its own name, as the door does (0304): copied across it would
      -- re-enter as an address with no upload behind it, and the upload's lifecycle and its moderation would be bypassed.
      IF EXISTS (SELECT 1 FROM request_photos o2
                  WHERE o2.request_id = p_old AND o2.upload_id IS NOT NULL
                    AND EXISTS (SELECT 1 FROM (VALUES ('site'::request_photo_kind, p_site),
                                                      ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, list)
                                       CROSS JOIN LATERAL jsonb_array_elements(k.list) AS e(v)
                                 WHERE e.v ? 'keep' AND e.v->>'keep' = o2.url)) THEN
        RAISE EXCEPTION 'replace refused' USING ERRCODE = 'MK001', DETAIL = 'photo_has_upload';
      END IF;
      -- A kept address is one THIS project holds with no upload behind it: the old project's migrated photographs the form kept
      -- are copied across first, in their own gallery and at their own place (request_photos_put then lays the whole list).
      INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id)
      SELECT new_id, o2.kind, o2.ordinal, o2.url, NULL
        FROM request_photos o2
       WHERE o2.request_id = p_old AND o2.upload_id IS NULL
         AND EXISTS (SELECT 1 FROM (VALUES ('site'::request_photo_kind, p_site),
                                           ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, list)
                            CROSS JOIN LATERAL jsonb_array_elements(k.list) AS e(v)
                      WHERE k.kind = o2.kind AND e.v ? 'keep' AND e.v->>'keep' = o2.url);
      SELECT s.outcome INTO v_photos FROM request_photos_put(new_id, p_site, p_inspiration) s;
      IF v_photos IS DISTINCT FROM 'set' THEN
        -- Only a photograph's own refusals: the same names the door answers, and `unknown` (not reachable) as an unknown photo.
        RAISE EXCEPTION 'replace refused'
          USING ERRCODE = 'MK001', DETAIL = CASE WHEN v_photos = 'unknown' OR v_photos IS NULL THEN 'unknown_photo' ELSE v_photos END;
      END IF;
    END IF;

    -- e. The old project's contractors are told once, then its live offers are ended. The telling reads the offers, so it comes first.
    IF o.deleted_at IS NULL THEN
      PERFORM request_withdraw_tells_applicants(p_old);
    ELSE
      -- Hidden by a takedown already: the door above refuses a deleted project, so the same two notices, in the same words as request_withdraw_tells_applicants
      -- (0521, B7 review A, MEDIUM-1: the customer is named by his first name, with no verb for the name to agree with; the takedown said «حذف {full name} الطلب…» with no
      -- clause for a visit it ended).
      v_name := notice_first_name(o.poster_first_name);
      -- 0521: THE REPLACEMENT ENDS EVERY LIVE VISIT on the old project's offers (`visit_status` to none, `visit_at` kept), as the taking down it stands in for does, and the
      -- notice each contractor gets says so in the same line. A visit-only statement beside the status move below (which is the old text, unmoved): the old project is locked (a.).
      WITH e AS (
        UPDATE applications v SET visit_status = 'none'
         WHERE v.request_id = p_old AND v.status IN ('pending', 'approved') AND v.visit_status IN ('proposed', 'confirmed')
        RETURNING v.id)
      SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
      INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
      SELECT a.contractor_id, 'requestUpdate', 'تم حذف الطلب',
             'تم حذف طلب ' || v_name || ' الذي قدّمت عليه' || CASE WHEN a.id = ANY (ended_) THEN '، وأُلغيت المعاينة' ELSE '' END,
             'myOffers'::notification_place, me, false
        FROM applications a
       WHERE a.request_id = p_old AND a.status IN ('pending', 'approved') AND a.contractor_id <> me;
      INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)
      SELECT i.contractor_id, 'requestUpdate', 'تم حذف الطلب',
             'تم حذف طلب ' || v_name || ' الذي دُعيت إليه', me, false
        FROM request_invitations i
       WHERE i.request_id = p_old AND i.contractor_id <> me
         AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = p_old AND a.contractor_id = i.contractor_id);
    END IF;
    UPDATE applications
       SET status = 'rejected', decided_at = now(),
           visit_status = CASE WHEN visit_status IN ('proposed', 'confirmed') THEN 'none'::visit_status ELSE visit_status END
     WHERE request_id = p_old AND status = 'pending';

    -- f. The old project is deleted, once its photographs are held by the new rows.
    IF o.deleted_at IS NULL THEN
      SELECT request_withdraw(p_old) INTO v_withdrawn;
      IF v_withdrawn IS DISTINCT FROM 'withdrawn' THEN
        RAISE EXCEPTION 'request_withdraw answered %', coalesce(v_withdrawn, 'NULL');
      END IF;
    ELSE
      -- Hidden by a takedown: request_withdraw refuses a deleted project, so its release is done here, the same way (6b): the old rows lose
      -- their claim and each upload nothing else holds is let go; the ones the new rows claim are held and stay.
      v_was := ARRAY(SELECT i.upload_id FROM request_photos i WHERE i.request_id = p_old AND i.upload_id IS NOT NULL);
      UPDATE request_photos SET upload_id = NULL WHERE request_id = p_old;
      PERFORM uploads_release(v_was);
    END IF;
    outcome := 'replaced';
    RETURN;
  EXCEPTION
    WHEN SQLSTATE 'MK001' THEN
      GET STACKED DIAGNOSTICS v_refused = PG_EXCEPTION_DETAIL;
      outcome := v_refused; new_id := NULL;
      RETURN;
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      -- Only the link's own key is an answer (a second replacement of the same project); a slug taken is core's to retry.
      IF v_constraint IS DISTINCT FROM 'requests_replaces_key' THEN RAISE; END IF;
      SELECT n.id INTO new_id FROM requests n WHERE n.replaces = p_old;
      outcome := 'already_replaced';
      RETURN;
  END;
END $function$;
REVOKE ALL ON FUNCTION request_replace(uuid, text, jsonb, smallint[], jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_replace(uuid, text, jsonb, smallint[], jsonb, jsonb) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.request_set_open(p_id uuid, p_open boolean)
 RETURNS request_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r requests%ROWTYPE; me uuid := app_account_id(); next_ request_status; my_name text; ended_ uuid[] := '{}';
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
  -- 0521 (Q12, the owner: first name on every project and offer notice): THE CUSTOMER IS NAMED BY HIS FIRST NAME, the project's stored `poster_first_name` through
  -- notice_first_name («العميل» when there is none to publish). THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «أغلق X» and «أعاد X» are wrong for a
  -- woman's name.
  my_name := notice_first_name(r.poster_first_name);
  -- 0521 (case 5.3): CLOSING THE PROJECT ENDS A LIVE VISIT on its offers (`visit_status` to none, `visit_at` kept), and the notice each contractor gets says so in the same line.
  -- Reopening ends nothing. The project is locked (above), then each offer's row by this statement.
  IF NOT p_open THEN
    WITH e AS (
      UPDATE applications o SET visit_status = 'none'
       WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.visit_status IN ('proposed', 'confirmed')
      RETURNING o.id)
    SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate',
         CASE WHEN p_open THEN 'تم إعادة فتح الطلب' ELSE 'تم إغلاق الطلب' END,
         CASE WHEN p_open THEN 'تمت إعادة فتح طلب ' || my_name || ' الذي قدّمت عليه'
                          ELSE 'تم إغلاق طلب ' || my_name || ' الذي قدّمت عليه'
                               || CASE WHEN o.id = ANY (ended_) THEN '، وأُلغيت المعاينة' ELSE '' END END,
         'request', p_id, me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me;
  -- And every contractor invited to quote who never did (0469), opening the project.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT i.contractor_id, 'requestUpdate',
         CASE WHEN p_open THEN 'تم إعادة فتح الطلب' ELSE 'تم إغلاق الطلب' END,
         CASE WHEN p_open THEN 'تمت إعادة فتح طلب ' || my_name || ' الذي دُعيت إليه'
                          ELSE 'تم إغلاق طلب ' || my_name || ' الذي دُعيت إليه' END,
         'request', p_id, me, false
    FROM request_invitations i
   WHERE i.request_id = p_id AND i.contractor_id <> me
     AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = p_id AND a.contractor_id = i.contractor_id);
  RETURN next_;
END $function$;
REVOKE ALL ON FUNCTION request_set_open(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_set_open(uuid, boolean) TO mokawlon_app;


-- (4) The withdrawal)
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
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT r.customer_id, 'applicationUpdate', 'تم سحب أحد العروض',
         -- 0521: THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «سحب X عرضه» is wrong for a woman's name and for a company's.
         'تم سحب عرض ' || coalesce(nullif(app_trim(c.name), ''), 'أحد المستخدمين') || ' على طلبك'
           || CASE WHEN visit_live_ THEN ' وأُلغيت المعاينة' ELSE '' END,
         'request', a.request_id, a.contractor_id, false
    FROM requests r JOIN accounts c ON c.id = a.contractor_id
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> a.contractor_id;
END $function$;
REVOKE ALL ON FUNCTION application_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_withdraw(uuid) TO mokawlon_app;


-- (5) The price talk, the schedule talk and «حدد السعر»: the words)
CREATE OR REPLACE FUNCTION public.application_round(p_application uuid, p_kind round_kind, p_price numeric, p_duration_days integer, p_note text, p_stage_amounts jsonb DEFAULT NULL::jsonb, p_line_amounts jsonb DEFAULT NULL::jsonb, p_seen_rounds integer DEFAULT NULL::integer)
 RETURNS negotiation_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE; me uuid := app_account_id();
  role_ party_role; other uuid; next_ negotiation_status; nth int; my_name text;
  rec_price numeric; counter_nth int; counter_days int;
  latest negotiation_rounds%ROWTYPE; standing numeric; note_ text := coalesce(p_note, '');
  st_count int; st_sum numeric; n_stored int;
  stages_ jsonb := p_stage_amounts; lines_ jsonb := p_line_amounts;
  want_keys text[]; have_keys text[]; want_ords int[]; have_ords int[];
  money text; said text; n_lines int; lines_sum numeric;
BEGIN
  IF p_application IS NULL OR p_kind IS NULL THEN
    RAISE EXCEPTION 'a round needs a quote and a kind' USING ERRCODE = '22023', CONSTRAINT = 'round_required';
  END IF;
  -- THE LOCKS, IN THE HOUSE ORDER: the quote read unlocked only to find its project; the PROJECT FOR UPDATE; then the QUOTE FOR UPDATE and
  -- read again; every list is written after both (1a). The hire and the refusal (0510) take the same two in the same order.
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
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'the negotiation closed when the quote was %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_negotiable';
  END IF;
  -- 0489 (1) and 0512 (1b): the project still takes offers (open, not deleted, its customer visible), and nobody has blocked the other.
  IF NOT app_is_etl() AND (r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL OR r.owner_visible IS NOT TRUE) THEN
    RAISE EXCEPTION 'that project takes no offers now, so its offers are not haggled over'
      USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  IF NOT app_is_etl() AND blocked_between(r.customer_id, a.contractor_id) THEN
    RAISE EXCEPTION 'one of you has blocked the other' USING ERRCODE = '23514', CONSTRAINT = 'round_blocked';
  END IF;
  -- 0512 (1k): a suspended contractor is not answered or countered by the customer until it ends (Q14a). A decline passes.
  IF NOT app_is_etl() AND role_ = 'customer' AND p_kind IN ('counter', 'accepted')
     AND EXISTS (SELECT 1 FROM accounts c WHERE c.id = a.contractor_id AND account_is_suspended(c)) THEN
    RAISE EXCEPTION 'the contractor is not available now' USING ERRCODE = '23514', CONSTRAINT = 'contractor_away';
  END IF;
  SELECT coalesce(max(ordinal), 0) + 1 INTO nth FROM negotiation_rounds WHERE application_id = a.id;
  -- 0512 (1j): the page that sent this read some number of rounds; the talk has moved when it is another.
  IF p_seen_rounds IS NOT NULL AND p_seen_rounds <> nth - 1 THEN
    RAISE EXCEPTION 'the talk moved after the page was read: % rounds read, % now', p_seen_rounds, nth - 1
      USING ERRCODE = '23514', CONSTRAINT = 'talk_moved';
  END IF;
  -- 0512 (1c): nothing is filed at the twenty-first ordinal, and a COUNTER is not filed at the twentieth: the twentieth round is an answer.
  IF nth > 20 OR (p_kind = 'counter' AND nth >= 20) THEN
    RAISE EXCEPTION 'twenty rounds is the most a quote is haggled over, and the last is an answer'
      USING ERRCODE = '23514', CONSTRAINT = 'rounds_full';
  END IF;
  SELECT * INTO latest FROM negotiation_rounds WHERE application_id = a.id ORDER BY ordinal DESC LIMIT 1;
  -- 0489 (3): an agreement ends the talk.
  IF coalesce(latest.kind = 'accepted', false) THEN
    RAISE EXCEPTION 'the price is agreed; the talk has ended'
      USING ERRCODE = '23514', CONSTRAINT = 'round_agreed';
  END IF;
  -- 0489 (4): every message within 280 characters, refused rather than cut.
  IF char_length(note_) > 280 THEN
    RAISE EXCEPTION 'a message is at most 280 characters' USING ERRCODE = '22023', CONSTRAINT = 'round_note_long';
  END IF;
  IF p_kind = 'counter' AND coalesce(latest.kind = 'counter' AND latest.by_role = role_, false) THEN
    RAISE EXCEPTION 'a counter waits for the other side''s answer to the last one, which was yours'
      USING ERRCODE = '23514', CONSTRAINT = 'round_turn';
  END IF;
  -- 0515 (1b; the owner, Q13a: «no»): a COUNTER needs a price on the table. An offer sent with no price («السعر بعد المعاينة») is priced by its contractor's «حدد السعر», not
  -- haggled over: a counter from EITHER side is refused while the offer's price stands at zero. An ANSWER is not asked: a counter filed before this migration on a priceless
  -- offer (the deployed D13 re-file could leave one) is still accepted or declined, and an acceptance is what gives that offer its price.
  IF NOT app_is_etl() AND p_kind = 'counter' AND a.price <= 0 THEN
    RAISE EXCEPTION 'the offer has no price yet, so there is none to counter' USING ERRCODE = '23514', CONSTRAINT = 'price_not_set';
  END IF;

  -- coalesce: with no round yet `latest` is all NULL, and NOT NULL would let the move through.
  IF p_kind = 'declined' AND NOT coalesce(latest.kind = 'counter' AND latest.by_role <> role_, false) THEN
    RAISE EXCEPTION 'a decline answers the other side''s latest counter, and the latest round is not one'
      USING ERRCODE = '23514', CONSTRAINT = 'decline_answers_counter';
  END IF;

  -- coalesce: with no round yet `latest` is all NULL, and NOT NULL would let the move through.
  IF p_kind = 'accepted' AND NOT coalesce(latest.kind = 'counter' AND latest.by_role <> role_, false) THEN
    RAISE EXCEPTION 'an acceptance answers the other side''s latest counter, and the latest round is not one'
      USING ERRCODE = '23514', CONSTRAINT = 'accept_answers_counter';
  END IF;

  IF p_kind = 'accepted' THEN
    SELECT ordinal, price, duration_days INTO counter_nth, rec_price, counter_days
      FROM negotiation_rounds
     WHERE application_id = a.id AND by_role <> role_ AND kind = 'counter'
     ORDER BY ordinal DESC LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'an acceptance answers a counter, and the other side has made none'
        USING ERRCODE = '23514', CONSTRAINT = 'accept_answers_counter';
    END IF;
    -- The days a LEGACY counter carried (a round filed before 0512 could) are still what an acceptance may name; the round it writes
    -- carries none (1i).
    IF (coalesce(p_price, 0) > 0 AND p_price <> rec_price)
       OR (coalesce(p_duration_days, 0) > 0 AND p_duration_days <> counter_days) THEN
      RAISE EXCEPTION 'an acceptance carries no number of its own: the counter''s % / % days is what is accepted',
        rec_price, counter_days USING ERRCODE = '22023', CONSTRAINT = 'accept_carries_no_number';
    END IF;
  ELSIF p_kind = 'declined' THEN
    -- 0512 (1d): a decline carries no number, whatever it was sent.
    rec_price := 0;
  ELSE
    rec_price := greatest(coalesce(p_price, 0), 0);
  END IF;

  -- 0489 (4): a new price, above zero, not the one on the table, with a message.
  IF p_kind = 'counter' AND NOT app_is_etl() THEN
    IF rec_price <= 0 THEN
      RAISE EXCEPTION 'a new price is a number above zero' USING ERRCODE = '22023', CONSTRAINT = 'round_needs_price';
    END IF;
    -- The price on the table: the latest counter's, either side's (a declined one included: proposing it again is no news),
    -- else the offer's own.
    SELECT price INTO standing FROM negotiation_rounds
     WHERE application_id = a.id AND kind = 'counter' ORDER BY ordinal DESC LIMIT 1;
    IF rec_price = coalesce(standing, a.price) THEN
      RAISE EXCEPTION 'that is the price already on the table' USING ERRCODE = '23514', CONSTRAINT = 'same_price';
    END IF;
    IF app_trim(note_) = '' THEN
      RAISE EXCEPTION 'a new price comes with a message' USING ERRCODE = '22023', CONSTRAINT = 'round_needs_note';
    END IF;
  END IF;

  -- 0512 (1d, 1e): THE AMOUNTS. A decline ignores the lists; any other kind takes them from the contractor alone.
  IF p_kind = 'declined' THEN stages_ := NULL; lines_ := NULL; END IF;
  IF stages_ IS NOT NULL OR lines_ IS NOT NULL THEN
    IF role_ <> 'contractor' THEN
      RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
    END IF;
    -- The shape, said again here because this is the door (the route's schema says it first): arrays of objects, a key and an amount in
    -- range, at most twelve milestones and twenty lines.
    IF stages_ IS NOT NULL THEN
      IF jsonb_typeof(stages_) <> 'array' OR jsonb_array_length(stages_) > 12 THEN
        RAISE EXCEPTION 'milestone amounts are a list of at most twelve' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(stages_) AS e(v)
                  WHERE jsonb_typeof(e.v) <> 'object'
                     OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                     OR jsonb_typeof(e.v->'amount') IS DISTINCT FROM 'number') THEN
        RAISE EXCEPTION 'each milestone amount is an object with a key and an amount' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(stages_) AS e(v)
                  WHERE (e.v->>'amount')::numeric < 0 OR (e.v->>'amount')::numeric > 100000000) THEN
        RAISE EXCEPTION 'a milestone amount is between zero and 100,000,000' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
      END IF;
    END IF;
    IF lines_ IS NOT NULL THEN
      IF jsonb_typeof(lines_) <> 'array' OR jsonb_array_length(lines_) > 20 THEN
        RAISE EXCEPTION 'line amounts are a list of at most twenty' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(lines_) AS e(v)
                  WHERE jsonb_typeof(e.v) <> 'object'
                     OR jsonb_typeof(e.v->'ordinal') IS DISTINCT FROM 'number'
                     OR jsonb_typeof(e.v->'amount') IS DISTINCT FROM 'number') THEN
        RAISE EXCEPTION 'each line amount is an object with an ordinal and an amount' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(lines_) AS e(v)
                  WHERE (e.v->>'ordinal')::numeric <> trunc((e.v->>'ordinal')::numeric)
                     OR (e.v->>'ordinal')::numeric NOT BETWEEN 1 AND 20) THEN
        RAISE EXCEPTION 'a line''s place is a whole number from 1 to 20' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(lines_) AS e(v)
                  WHERE round((e.v->>'amount')::numeric, 2) <= 0 OR (e.v->>'amount')::numeric > 100000000) THEN
        RAISE EXCEPTION 'a line''s amount is above zero and at most 100,000,000' USING ERRCODE = '22023', CONSTRAINT = 'line_amount';
      END IF;
      -- 0512 (1e): a quote with NO line rows (the old cost_* shape, read as lines by core) has nothing to re-split: ignored, not refused.
      SELECT count(*) INTO n_stored FROM quote_price_lines WHERE application_id = a.id;
      IF n_stored = 0 THEN lines_ := NULL; END IF;
    END IF;
    IF stages_ IS NOT NULL THEN
      SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys FROM jsonb_array_elements(stages_) AS e(v);
      SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = a.id;
      IF want_keys IS DISTINCT FROM have_keys THEN
        RAISE EXCEPTION 'the offer''s milestones are not the ones the amounts were written for' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
      END IF;
    END IF;
    IF lines_ IS NOT NULL THEN
      SELECT coalesce(array_agg((e.v->>'ordinal')::int ORDER BY (e.v->>'ordinal')::int), '{}') INTO want_ords FROM jsonb_array_elements(lines_) AS e(v);
      SELECT coalesce(array_agg(ordinal::int ORDER BY ordinal), '{}') INTO have_ords FROM quote_price_lines WHERE application_id = a.id;
      IF want_ords IS DISTINCT FROM have_ords THEN
        RAISE EXCEPTION 'the offer''s price lines are not the ones the amounts were written for' USING ERRCODE = '23514', CONSTRAINT = 'lines_changed';
      END IF;
    END IF;
    -- THE WRITE, by key and only the amount: a title, an end date, a note or a name is never touched by a re-split.
    IF stages_ IS NOT NULL THEN
      UPDATE proposed_stages s SET amount = round((e.v->>'amount')::numeric, 2)
        FROM jsonb_array_elements(stages_) AS e(v)
       WHERE s.application_id = a.id AND s.stage_key = e.v->>'stageKey';
    END IF;
    IF lines_ IS NOT NULL THEN
      UPDATE quote_price_lines l SET amount = round((e.v->>'amount')::numeric, 2)
        FROM jsonb_array_elements(lines_) AS e(v)
       WHERE l.application_id = a.id AND l.ordinal = (e.v->>'ordinal')::int;
    END IF;
  END IF;

  -- 0489 (5), 0512 (1f): a staged offer's milestones add up to the price a CONTRACTOR proposes or accepts. A customer accepting a row
  -- whose milestones do not add up is not refused: it is the contractor's to mend. Read after the amounts above.
  IF NOT app_is_etl() AND role_ = 'contractor' AND p_kind IN ('accepted', 'counter') THEN
    SELECT count(*), coalesce(sum(amount), 0) INTO st_count, st_sum FROM proposed_stages WHERE application_id = a.id;
    IF st_count > 0 AND st_sum > 0 AND st_sum <> rec_price THEN
      RAISE EXCEPTION 'the offer''s milestones add up to % and the price is %: re-split them first', st_sum, rec_price
        USING ERRCODE = '23514', CONSTRAINT = 'stages_mismatch';
    END IF;
  END IF;
  -- 0515 (1a): AND A PARTS PRICE'S LINES ADD UP to the price a CONTRACTOR proposes or accepts, asked of the lines the offer holds after the amounts above were written
  -- (`lines_mismatch`, the name quote_terms_check raises, so every layer says it alike). Asked only of an offer priced in parts that HAS line rows: a total with lines that
  -- explain it is not held to them, and the old cost_* shape has no rows to add up. A CUSTOMER is never asked (accepting an offer whose lines do not add up is not his to
  -- mend), and a decline carries no number. Until this migration only a round that sent lineAmounts was held to its lines (core's second argument of the terms check).
  IF NOT app_is_etl() AND role_ = 'contractor' AND p_kind IN ('accepted', 'counter') AND a.price_mode = 'parts' THEN
    SELECT count(*), coalesce(sum(amount), 0) INTO n_lines, lines_sum FROM quote_price_lines WHERE application_id = a.id;
    IF n_lines > 0 AND lines_sum <> round(rec_price, 2) THEN
      RAISE EXCEPTION 'the offer''s parts add up to % and the price is %: re-split them first', lines_sum, rec_price
        USING ERRCODE = '23514', CONSTRAINT = 'lines_mismatch';
    END IF;
  END IF;

  -- 0512 (1i, 1l): the row carries no days; its moment is read now, after every lock.
  INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note, at)
  VALUES (a.id, nth, me, role_, p_kind, rec_price, 0, note_, clock_timestamp());

  next_ := CASE p_kind WHEN 'counter' THEN 'countered'::negotiation_status
                       WHEN 'accepted' THEN 'agreed'::negotiation_status
                       ELSE 'declined'::negotiation_status END;
  -- The quote's price moves with the contractor's counter and with any acceptance (a decline's rec_price is 0). Its `duration_days` is the
  -- period trigger's, never a client's: the one case this door writes it is an acceptance of a LOADED counter that carried days, on an
  -- offer with no period (1i, the review's LOW-2); with dates the period trigger (which fires on this UPDATE) sets it from them.
  UPDATE applications
     SET negotiation = next_,
         price = CASE WHEN (p_kind = 'accepted' OR role_ = 'contractor') AND coalesce(rec_price, 0) > 0
                      THEN rec_price ELSE price END,
         duration_days = CASE WHEN p_kind = 'accepted' AND coalesce(counter_days, 0) > 0
                                   AND a.starts_on IS NULL AND a.ends_on IS NULL
                              THEN counter_days ELSE duration_days END
   WHERE id = a.id;

  IF app_is_etl() THEN RETURN next_; END IF;
  other := CASE WHEN role_ = 'contractor' THEN r.customer_id ELSE a.contractor_id END;
  -- 0515 (1c; the owner, Q12: first name on every project and offer notice): a CONTRACTOR is named to the customer by his name, as every notice has named him; THE
  -- CUSTOMER IS NAMED TO A CONTRACTOR BY HIS FIRST NAME, the project's stored `poster_first_name` through notice_first_name («العميل» when there is none to publish).
  IF role_ = 'contractor' THEN
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  ELSE
    my_name := notice_first_name(r.poster_first_name);
  END IF;
  -- 0489 (6), 0512 (1g, 1m): the price and the message, on every kind including an acceptance. A decline names the price it turned down:
  -- the latest counter's.
  money := notice_money(CASE p_kind WHEN 'declined' THEN latest.price ELSE rec_price END);
  said := CASE WHEN app_trim(note_) = '' THEN '' ELSE ' — "' || notice_quote(notice_cut(app_trim(note_), 60)) || '"' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  VALUES (other, 'applicationUpdate',
          CASE p_kind WHEN 'counter'  THEN 'عرض مقابل جديد'
                      WHEN 'accepted' THEN 'تم قبول العرض المقابل'
                      ELSE 'تم رفض العرض المقابل' END,
          -- 0521: THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «X يقترح» and «X وافق» are wrong for a woman's name and for a company's («مؤسسة …»).
          CASE p_kind WHEN 'counter'  THEN 'سعر جديد من ' || my_name || ': ' || money || said
                      WHEN 'accepted' THEN 'موافقة من ' || my_name || ' على سعرك: ' || money || said
                      ELSE 'رفض من ' || my_name || ' للسعر المقترح: ' || money || said END,
          'request', r.id, me, false, a.id);
  RETURN next_;
END $function$;
REVOKE ALL ON FUNCTION application_round(uuid, round_kind, numeric, integer, text, jsonb, jsonb, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_round(uuid, round_kind, numeric, integer, text, jsonb, jsonb, integer) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.application_schedule(p_application uuid, p_kind text, p_starts_on date DEFAULT NULL::date, p_ends_on date DEFAULT NULL::date, p_stage_dates jsonb DEFAULT NULL::jsonb, p_note text DEFAULT NULL::text, p_seen_rounds integer DEFAULT NULL::integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); a applications%ROWTYPE; r requests%ROWTYPE; cust uuid; role_ text; other uuid;
  latest schedule_rounds%ROWTYPE; n_rows int; nth int; note_ text := app_trim(coalesce(p_note, ''));
  today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  n_st int; have_keys text[]; want_keys text[]; src jsonb; new_start date; new_end date; delay int := 0; moved boolean;
  adopted jsonb; same_dates boolean; counter boolean; my_name text; title_ text; body_ text; said text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_application IS NULL OR p_kind IS NULL OR p_kind NOT IN ('proposed', 'accepted', 'refused') THEN
    RAISE EXCEPTION 'a schedule move needs a quote and a kind' USING ERRCODE = '22023', CONSTRAINT = 'schedule_required';
  END IF;
  -- NAFATH FIRST (0498): every move writes to the other side, so every move asks, as the round door does. Core asks first too.
  PERFORM nafath_gate();

  -- THE LOCKS, IN THE HOUSE ORDER: the quote read unlocked only to find its project and to know the caller is a party (a stranger takes no lock); the PROJECT FOR
  -- UPDATE; then the QUOTE FOR UPDATE; both read again. Every row written below is written after both.
  SELECT * INTO a FROM applications WHERE id = p_application;
  SELECT customer_id INTO cust FROM requests WHERE id = a.request_id;
  IF a.id IS NULL OR (me IS DISTINCT FROM a.contractor_id AND me IS DISTINCT FROM cust) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR UPDATE;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  role_ := CASE WHEN me = a.contractor_id THEN 'contractor' WHEN me = r.customer_id THEN 'customer' END;
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  other := CASE WHEN role_ = 'contractor' THEN r.customer_id ELSE a.contractor_id END;

  -- THE STATE, then the talk, then the dates.
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'the offer closed when the quote was %, so its schedule is not talked over', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'schedule_ended';
  END IF;
  IF NOT app_is_etl() AND (r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL OR r.owner_visible IS NOT TRUE) THEN
    RAISE EXCEPTION 'that project takes no offers now, so the schedule of its offers is not talked over'
      USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  IF NOT app_is_etl() AND blocked_between(r.customer_id, a.contractor_id) THEN
    RAISE EXCEPTION 'one of you has blocked the other' USING ERRCODE = '23514', CONSTRAINT = 'schedule_blocked';
  END IF;
  IF NOT app_is_etl() AND role_ = 'customer' AND p_kind IN ('proposed', 'accepted')
     AND EXISTS (SELECT 1 FROM accounts c WHERE c.id = a.contractor_id AND account_is_suspended(c)) THEN
    RAISE EXCEPTION 'the contractor is not available now' USING ERRCODE = '23514', CONSTRAINT = 'contractor_away';
  END IF;
  -- The talk exists on an offer that has a price AND a period (LOW-1; Q11.8): «حدد السعر» sets what is missing first.
  -- A REFUSAL passes: it moves nothing, and the offer may have lost its price (or its dates) while a proposal waited; the customer must be able to say no.
  IF p_kind <> 'refused' AND (a.price <= 0 OR a.starts_on IS NULL OR a.ends_on IS NULL) THEN
    RAISE EXCEPTION 'the offer has no price or no dates, so it has no schedule to talk over' USING ERRCODE = '23514', CONSTRAINT = 'schedule_needs_terms';
  END IF;
  SELECT count(*) INTO n_rows FROM schedule_rounds WHERE application_id = a.id;
  nth := n_rows + 1;
  IF p_seen_rounds IS NOT NULL AND p_seen_rounds <> n_rows THEN
    RAISE EXCEPTION 'the talk moved after the page was read: % rows read, % now', p_seen_rounds, n_rows
      USING ERRCODE = '23514', CONSTRAINT = 'schedule_moved';
  END IF;
  SELECT * INTO latest FROM schedule_rounds WHERE application_id = a.id ORDER BY ordinal DESC LIMIT 1;
  -- An agreement is FINAL, as an agreed price is: any later move, an answer too, is refused.
  IF coalesce(latest.kind = 'accepted', false) THEN
    RAISE EXCEPTION 'the schedule is agreed' USING ERRCODE = '23514', CONSTRAINT = 'schedule_agreed';
  END IF;
  IF p_kind = 'proposed' AND coalesce(latest.kind = 'proposed' AND latest.by_role = role_, false) THEN
    RAISE EXCEPTION 'a proposal waits for the other side''s answer to the last one, which was yours'
      USING ERRCODE = '23514', CONSTRAINT = 'schedule_not_your_turn';
  END IF;
  -- Ten rows, the tenth an answer only: nothing is written at the eleventh, and a proposal is not written at the tenth.
  IF nth > 10 OR (p_kind = 'proposed' AND nth >= 10) THEN
    RAISE EXCEPTION 'ten rows is the most a schedule is talked over, and the last is an answer' USING ERRCODE = '23514', CONSTRAINT = 'schedule_rounds_full';
  END IF;
  IF p_kind IN ('accepted', 'refused') AND NOT coalesce(latest.kind = 'proposed' AND latest.by_role <> role_, false) THEN
    RAISE EXCEPTION 'an answer is to the other side''s waiting proposal, and there is none' USING ERRCODE = '23514', CONSTRAINT = 'schedule_nothing_waiting';
  END IF;
  IF char_length(note_) > 280 THEN
    RAISE EXCEPTION 'a message is at most 280 characters' USING ERRCODE = '22023', CONSTRAINT = 'schedule_note_long';
  END IF;

  SELECT count(*) INTO n_st FROM proposed_stages WHERE application_id = a.id;
  SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = a.id;

  -- THE MILESTONE DATES a move carries, as the door is given them (the route's schema says the shape first): a contractor's proposal and a contractor's
  -- acceptance carry them; the customer's proposal and the answers by the other side carry none (what is sent there is ignored, so a client that sends them
  -- by mistake cannot write them). `src` is the list the move is about: the call's, or, for the customer's acceptance, the proposal's own.
  IF role_ = 'contractor' AND p_kind IN ('proposed', 'accepted') THEN
    src := p_stage_dates;
  ELSIF role_ = 'customer' AND p_kind = 'accepted' THEN
    src := latest.stage_dates;
  END IF;
  IF src IS NOT NULL AND p_kind IN ('proposed', 'accepted') THEN
    IF jsonb_typeof(src) <> 'array' OR jsonb_array_length(src) > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(src) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                      OR jsonb_typeof(e.v->'endsOn') IS DISTINCT FROM 'string' OR (e.v->>'endsOn') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') THEN
      RAISE EXCEPTION 'milestone dates are a list of at most twelve, a key and a day each' USING ERRCODE = '22023', CONSTRAINT = 'schedule_shape';
    END IF;
    IF jsonb_array_length(src) = 0 THEN src := NULL; END IF;
  END IF;
  IF (role_ = 'contractor' AND p_kind IN ('proposed', 'accepted')) OR (role_ = 'customer' AND p_kind = 'accepted') THEN
    IF n_st > 0 AND src IS NULL THEN
      -- The customer's acceptance of a proposal that carried none (an offer that gained milestones since): it cannot be applied, and it reads closed.
      RAISE EXCEPTION 'every milestone is dated in a schedule' USING ERRCODE = '23514',
        CONSTRAINT = CASE WHEN role_ = 'customer' THEN 'stages_changed' ELSE 'stages_undated' END;
    END IF;
    IF src IS NOT NULL THEN
      SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys FROM jsonb_array_elements(src) AS e(v);
      IF want_keys IS DISTINCT FROM have_keys THEN
        RAISE EXCEPTION 'the offer''s milestones are not the ones the dates were written for' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
      END IF;
    END IF;
  END IF;

  IF p_kind = 'proposed' THEN
    IF p_starts_on IS NULL OR p_ends_on IS NULL THEN
      RAISE EXCEPTION 'a proposal names a start and an end' USING ERRCODE = '22023', CONSTRAINT = 'period_incomplete';
    END IF;
    IF note_ = '' THEN
      RAISE EXCEPTION 'a new schedule comes with a message' USING ERRCODE = '22023', CONSTRAINT = 'schedule_note_required';
    END IF;
    IF p_ends_on < p_starts_on THEN
      RAISE EXCEPTION 'the end is before the start' USING ERRCODE = '23514', CONSTRAINT = 'applications_period_order';
    END IF;
    IF p_ends_on - p_starts_on >= 3650 THEN
      RAISE EXCEPTION 'the period is ten years or more' USING ERRCODE = '23514', CONSTRAINT = 'applications_period_length';
    END IF;
    -- An END before today in Riyadh is a schedule that is already over (an end-only proposal on a lapsed start passes the start rules below).
    IF p_ends_on < today THEN
      RAISE EXCEPTION 'the end date % has passed', p_ends_on USING ERRCODE = '23514', CONSTRAINT = 'end_in_past';
    END IF;
    moved := p_starts_on IS DISTINCT FROM a.starts_on;
    -- Something must change: the period, or (a contractor's) a milestone's date.
    same_dates := p_starts_on = a.starts_on AND p_ends_on = a.ends_on
                  AND (src IS NULL OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(src) AS e(v) JOIN proposed_stages s ON s.application_id = a.id AND s.stage_key = e.v->>'stageKey'
                                                   WHERE s.ends_on IS DISTINCT FROM (e.v->>'endsOn')::date));
    IF same_dates THEN
      RAISE EXCEPTION 'that is the schedule already on the offer' USING ERRCODE = '23514', CONSTRAINT = 'schedule_unchanged';
    END IF;
    IF role_ = 'customer' THEN
      -- The customer moves the period only; the start rules are asked when he moves the start (quote_terms_check's own, for a rule set that is the same).
      IF moved AND p_starts_on < today THEN
        RAISE EXCEPTION 'the start date % has passed', p_starts_on USING ERRCODE = '23514', CONSTRAINT = 'start_in_past';
      END IF;
      IF moved AND p_starts_on > (today + interval '1 year')::date THEN
        RAISE EXCEPTION 'the start date % is more than a year ahead', p_starts_on USING ERRCODE = '23514', CONSTRAINT = 'start_too_far';
      END IF;
      IF n_st > p_ends_on - p_starts_on + 1 THEN
        RAISE EXCEPTION 'the period has fewer days than the offer has milestones' USING ERRCODE = '23514', CONSTRAINT = 'period_too_short';
      END IF;
    ELSE
      -- THE SAME RULES AS THE OFFER ITSELF: apply the proposal, check the terms (dates only: the amounts are not a schedule's), and unwind. The sentinel is the
      -- block's own; any other refusal leaves the block under its own constraint name, and the rows return in both cases.
      BEGIN
        UPDATE applications SET starts_on = p_starts_on, ends_on = p_ends_on WHERE id = a.id;
        IF n_st > 0 THEN
          UPDATE proposed_stages s SET ends_on = (e.v->>'endsOn')::date
            FROM jsonb_array_elements(src) AS e(v)
           WHERE s.application_id = a.id AND s.stage_key = e.v->>'stageKey';
        END IF;
        PERFORM quote_terms_check(a.id, moved, false, true);
        RAISE EXCEPTION 'the proposal passes the terms' USING ERRCODE = 'P0514';
      EXCEPTION WHEN SQLSTATE 'P0514' THEN
        NULL;
      END;
    END IF;
    -- THE METER, PROPOSALS ONLY (the review's M1): keyed by the side and the quote (scope `schedule`, key «side:quote»; the scope's own check allows letters and underscores only), after every refusal, so a refused call charges nothing. An answer passes.
    IF NOT app_is_etl() AND NOT rate_limit_take('schedule', role_ || ':' || a.id::text, 4, interval '1 hour', 12) THEN
      RAISE EXCEPTION 'the schedule was proposed too often; try again later' USING ERRCODE = '54000', CONSTRAINT = 'schedule_limit';
    END IF;
    counter := coalesce(latest.kind = 'proposed' AND latest.by_role <> role_, false);
    INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, starts_on, ends_on, stage_dates, note, at)
    VALUES (a.id, nth, 'proposed', role_, p_starts_on, p_ends_on, CASE WHEN role_ = 'contractor' THEN src END, note_, clock_timestamp());
  ELSIF p_kind = 'accepted' THEN
    new_start := latest.starts_on; new_end := latest.ends_on;
    moved := new_start IS DISTINCT FROM a.starts_on;
    -- A proposal accepted after its START has passed moves the whole schedule forward, the length kept (the owner's 20 Nov rule). A start the proposal did not
    -- move is the offer's own: the hire's shift (0503) is for it, not this one.
    IF moved AND new_start < today THEN delay := today - new_start; END IF;
    new_start := new_start + delay; new_end := new_end + delay;
    IF src IS NOT NULL THEN
      SELECT jsonb_agg(jsonb_build_object('stageKey', p.stage_key, 'endsOn', to_char((e.v->>'endsOn')::date + delay, 'YYYY-MM-DD')) ORDER BY p.ordinal)
        INTO adopted
        FROM proposed_stages p JOIN jsonb_array_elements(src) AS e(v) ON e.v->>'stageKey' = p.stage_key
       WHERE p.application_id = a.id;
    END IF;
    -- THE ROW FIRST: the customer's milestone write below is exempt only in the transaction that wrote his accepted row.
    INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, starts_on, ends_on, was_starts_on, was_ends_on, shift_days, stage_dates, note, at)
    VALUES (a.id, nth, 'accepted', role_, new_start, new_end, a.starts_on, a.ends_on, delay, adopted, note_, clock_timestamp());
    UPDATE applications SET starts_on = new_start, ends_on = new_end WHERE id = a.id;
    IF adopted IS NOT NULL THEN
      UPDATE proposed_stages s SET ends_on = w.d, duration_days = w.dd
        FROM (SELECT p.stage_key, x.d,
                     least(greatest(x.d - coalesce(lag(x.d) OVER (ORDER BY p.ordinal), new_start - 1), 0), 3650)::smallint AS dd
                FROM proposed_stages p JOIN (SELECT e.v->>'stageKey' AS k, (e.v->>'endsOn')::date AS d FROM jsonb_array_elements(adopted) AS e(v)) x ON x.k = p.stage_key
               WHERE p.application_id = a.id) w
       WHERE s.application_id = a.id AND s.stage_key = w.stage_key;
    END IF;
    -- Only the DATE rules, never the sums (the review's M5): the start (a shifted start is today; one beyond a year is refused), every milestone dated, inside the
    -- period, on its own day.
    PERFORM quote_terms_check(a.id, moved, false, true);
  ELSE
    INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, note, at)
    VALUES (a.id, nth, 'refused', role_, note_, clock_timestamp());
  END IF;

  IF app_is_etl() THEN RETURN nth; END IF;
  -- THE OTHER SIDE IS TOLD, in this transaction: the contractor by his name, the customer to a contractor by his FIRST name.
  IF role_ = 'contractor' THEN
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  ELSE
    my_name := notice_first_name(r.poster_first_name);
  END IF;
  said := CASE WHEN note_ = '' THEN '' ELSE ': "' || notice_quote(notice_cut(note_, 60)) || '"' END;
  IF p_kind = 'proposed' THEN
    title_ := CASE WHEN counter THEN 'موعد جديد مقابل' ELSE 'اقتراح موعد جديد' END;
    -- 0521: THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «يقترح X» and «وافق X» are wrong for a woman's name and for a company's («مؤسسة …»).
    body_ := 'موعد جديد للتنفيذ مقترح من ' || my_name || ': من ' || notice_day(p_starts_on) || ' إلى ' || notice_day(p_ends_on) || said;
  ELSIF p_kind = 'accepted' THEN
    title_ := 'تم قبول الموعد الجديد';
    body_ := 'موافقة من ' || my_name || ' على الموعد الجديد: من ' || notice_day(new_start) || ' إلى ' || notice_day(new_end)
             || CASE WHEN delay > 0 THEN '، ونُقلت المواعيد لأن الموعد قُبل في ' || notice_day(today) ELSE '' END || said;
  ELSE
    title_ := 'تم رفض الموعد الجديد';
    body_ := 'رفض من ' || my_name || ' للموعد الجديد' || said;
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  VALUES (other, 'applicationUpdate', title_, body_, 'request', r.id, me, false, a.id);
  RETURN nth;
END $function$;
REVOKE ALL ON FUNCTION application_schedule(uuid, text, date, date, jsonb, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_schedule(uuid, text, date, date, jsonb, text, integer) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.quote_price_set(p_request uuid, p_price numeric DEFAULT NULL::numeric, p_price_mode text DEFAULT NULL::text, p_lines jsonb DEFAULT NULL::jsonb, p_starts_on date DEFAULT NULL::date, p_ends_on date DEFAULT NULL::date, p_stages jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); qid uuid; a applications%ROWTYPE; r requests%ROWTYPE;
  price_blank boolean; dates_blank boolean; new_price numeric := round(p_price, 2);
  latest negotiation_rounds%ROWTYPE; waiting boolean;
  out_ text; changed_ text[] := '{}'; nth int; my_name text;
  want_keys text[]; have_keys text[]; norm jsonb; n_stored int; title_ text; body_ text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  qid := offer_edit_lock(p_request);
  SELECT * INTO a FROM applications WHERE id = qid;
  SELECT * INTO r FROM requests WHERE id = p_request;

  -- What is missing. Price: at zero. Dates: none (a length of days with no dates is no period: case 2.5, so such an offer may be given dates).
  price_blank := a.price <= 0;
  dates_blank := a.starts_on IS NULL;
  IF NOT price_blank AND NOT dates_blank THEN
    RAISE EXCEPTION 'the offer has its price and its period' USING ERRCODE = '23514', CONSTRAINT = 'already_priced';
  END IF;
  -- NO «ONCE BY ITS ROW» RULE (0513 had one, the review's MEDIUM-3; 0515 drops it, the lead's decision on the review of this batch, LOW-2). The door's «once» is the OFFER's state: it
  -- refuses only while the price AND the period are both set (above), and never changes a value that exists (below). The deployed D13 re-file could put a PRICED offer back to
  -- price 0, or clear its period: such an offer is STUCK (a counter is refused price_not_set, a schedule proposal schedule_needs_terms), and «حدد السعر» is its only way out, so a
  -- `priced` step that exists must not end the door. The `priced` rows stay at most TWO an offer: 0513 allowed one, and after this batch nothing blanks a price or a period again
  -- (D13 no longer re-files; the round door keeps the price above zero; a schedule row never writes NULL dates). The ordinal CHECK is 1..23 for that: see (3) below.
  -- A value that exists is never changed here.
  IF NOT price_blank AND (p_price IS NOT NULL OR p_price_mode IS NOT NULL OR p_lines IS NOT NULL) THEN
    RAISE EXCEPTION 'the offer has its price' USING ERRCODE = '23514', CONSTRAINT = 'already_priced';
  END IF;
  IF NOT dates_blank AND (p_starts_on IS NOT NULL OR p_ends_on IS NOT NULL) THEN
    RAISE EXCEPTION 'the offer has its period' USING ERRCODE = '23514', CONSTRAINT = 'already_priced';
  END IF;
  -- Everything missing is set in this one call: so there is one `priced` row, and no half-way.
  IF price_blank AND (new_price IS NULL OR new_price <= 0) THEN
    RAISE EXCEPTION 'the price is missing' USING ERRCODE = '22023', CONSTRAINT = 'set_price_required';
  END IF;
  IF price_blank AND new_price > 100000000 THEN
    RAISE EXCEPTION 'the price is above the limit' USING ERRCODE = '22023', CONSTRAINT = 'set_price_required';
  END IF;
  IF dates_blank AND (p_starts_on IS NULL OR p_ends_on IS NULL) THEN
    RAISE EXCEPTION 'the period is missing or half given' USING ERRCODE = '22023', CONSTRAINT = 'period_incomplete';
  END IF;
  IF p_price_mode IS NOT NULL AND p_price_mode NOT IN ('total', 'parts') THEN
    RAISE EXCEPTION 'a price is a total or in parts' USING ERRCODE = '23514', CONSTRAINT = 'applications_price_mode';
  END IF;

  -- A counter waiting on a priceless offer holds the price (legacy only: a customer's counter on a priceless offer is refused from a later batch on).
  SELECT * INTO latest FROM negotiation_rounds WHERE application_id = a.id ORDER BY ordinal DESC LIMIT 1;
  waiting := coalesce(latest.kind = 'counter', false);
  IF waiting AND price_blank THEN
    RAISE EXCEPTION 'a counter waits for its answer' USING ERRCODE = '23514', CONSTRAINT = 'round_open';
  END IF;
  -- WHERE THE PRICE STANDS THE MONEY SPLIT STANDS (the owner, Q11: the customer approves the money; the review's HIGH-2). The milestones sent with the period are
  -- the offer's OWN: the same keys, and for each key its current amount, title and note, compared PER KEY (a multiset of amounts swaps them between keys), and only the
  -- end dates are new. A different key set (or none: `[]` would delete them) is `stages_changed`; a different amount is `stages_changed`, or `round_open` while a counter
  -- waits (the talk holds the amounts). The list written below is the STORED one with the sent dates, never the caller's, so nothing else can ride in.
  IF NOT price_blank AND p_stages IS NOT NULL THEN
    IF jsonb_typeof(p_stages) <> 'array' OR jsonb_array_length(p_stages) > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_stages) AS e(v) WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string') THEN
      RAISE EXCEPTION 'the milestones are a list of at most twelve, a key each' USING ERRCODE = '22023', CONSTRAINT = 'details_shape';
    END IF;
    SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys FROM jsonb_array_elements(p_stages) AS e(v);
    SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = a.id;
    IF want_keys IS DISTINCT FROM have_keys THEN
      RAISE EXCEPTION 'the offer''s milestones are not the ones the dates were written for' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_stages) AS e(v) JOIN proposed_stages s ON s.application_id = a.id AND s.stage_key = e.v->>'stageKey'
                WHERE round(coalesce((e.v->>'amount')::numeric, 0), 2) <> s.amount) THEN
      RAISE EXCEPTION 'a milestone''s amount is the price''s, and the price stands' USING ERRCODE = '23514',
        CONSTRAINT = CASE WHEN waiting THEN 'round_open' ELSE 'stages_changed' END;
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_stages) AS e(v) JOIN proposed_stages s ON s.application_id = a.id AND s.stage_key = e.v->>'stageKey'
                WHERE app_trim(e.v->>'title') IS DISTINCT FROM app_trim(s.title) OR (e.v ? 'note' AND e.v->>'note' IS DISTINCT FROM s.note)) THEN
      RAISE EXCEPTION 'a milestone''s name is «تحديث التفاصيل»''s, not this door''s' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
    END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('stageKey', s.stage_key, 'title', s.title, 'amount', s.amount, 'durationDays', s.duration_days,
                                                 'note', s.note, 'endsOn', CASE WHEN e.v ? 'endsOn' THEN e.v->'endsOn' ELSE to_jsonb(s.ends_on) END)
                              ORDER BY s.ordinal), '[]'::jsonb)
      INTO norm FROM proposed_stages s JOIN jsonb_array_elements(p_stages) AS e(v) ON e.v->>'stageKey' = s.stage_key WHERE s.application_id = a.id;
  END IF;

  -- THE WRITES, after both locks. The quote's own columns, then its two lists through the doors that own them.
  UPDATE applications
     SET price       = CASE WHEN price_blank THEN new_price ELSE price END,
         price_mode  = CASE WHEN price_blank THEN coalesce(p_price_mode, price_mode) ELSE price_mode END,
         filed_price = CASE WHEN price_blank THEN new_price ELSE filed_price END,
         starts_on   = CASE WHEN dates_blank THEN p_starts_on ELSE starts_on END,
         ends_on     = CASE WHEN dates_blank THEN p_ends_on ELSE ends_on END
   WHERE id = a.id;
  IF price_blank THEN changed_ := array_append(changed_, 'price'); END IF;
  IF dates_blank THEN changed_ := array_append(changed_, 'period'); END IF;
  IF p_stages IS NOT NULL THEN
    -- 0303's door, nested: it writes the whole list and takes the dates that came with it. Where the price is blank the caller's list; where it stands, the stored one.
    SELECT count(*) INTO n_stored FROM proposed_stages WHERE application_id = a.id;
    SELECT s.outcome INTO out_ FROM quote_stages_set(p_request, CASE WHEN price_blank THEN p_stages ELSE norm END) s;
    IF out_ IS DISTINCT FROM 'set' THEN
      RAISE EXCEPTION 'the milestones were refused: %', out_ USING ERRCODE = '22023', CONSTRAINT = CASE out_ WHEN 'duplicate_stage' THEN 'duplicate_stage'
                                                                                                          WHEN 'too_many_stages' THEN 'too_many_stages' ELSE 'quote_is_yours' END;
    END IF;
    -- `stages` says a list was written: any list, an empty one too, where the price was blank; where it stands, the offer's own milestones, now dated.
    IF price_blank OR n_stored > 0 THEN changed_ := array_append(changed_, 'stages'); END IF;
  END IF;
  IF p_lines IS NOT NULL THEN
    SELECT s.outcome INTO out_ FROM quote_price_lines_set(p_request, p_lines) s;
    IF out_ IS DISTINCT FROM 'set' THEN
      RAISE EXCEPTION 'the price lines were refused: %', out_ USING ERRCODE = '22023', CONSTRAINT = CASE out_ WHEN 'too_many_lines' THEN 'too_many_lines'
                                                                                                              WHEN 'line_unnamed' THEN 'line_unnamed'
                                                                                                              WHEN 'line_amount' THEN 'line_amount' ELSE 'quote_is_yours' END;
    END IF;
    IF jsonb_array_length(p_lines) > 0 THEN changed_ := array_append(changed_, 'lines'); END IF;
  END IF;

  -- THE TERMS, once, inside the door (2.1): the start-date rules only of dates THIS call set, the lines' sum only of a call that set the price. Where the price
  -- STANDS the amounts are not this call's to mend (they are the talk's and the re-split's), so only the DATE rules are asked (0512's p_dates_only): an offer whose
  -- milestones never added up to its price (a loaded one) is given its period all the same, and its sums are what they were.
  PERFORM quote_terms_check(a.id, dates_blank, price_blank, NOT price_blank);

  -- THE STEP. `at` is read now, after the locks. The cap counts details rows only, so there is always room (ordinal 1..23).
  SELECT coalesce(max(ordinal), 0) + 1 INTO nth FROM offer_changes WHERE application_id = a.id;
  INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, price, starts_on, ends_on)
  VALUES (a.id, nth, 'priced', changed_, clock_timestamp(),
          CASE WHEN price_blank THEN new_price END,
          CASE WHEN dates_blank THEN p_starts_on END, CASE WHEN dates_blank THEN p_ends_on END);

  -- THE CUSTOMER IS TOLD, in this transaction. Not the contractor who acted, not a deleted account (0464), nobody in ETL mode.
  IF NOT app_is_etl() THEN
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
    title_ := CASE WHEN price_blank AND dates_blank THEN 'تم تحديد سعر العرض ومدته'
                   WHEN price_blank THEN 'تم تحديد سعر العرض' ELSE 'تم تحديد مدة العرض' END;
    -- 0521: THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «حدّد X» is wrong for a woman's name and for a company's («مؤسسة …»).
    body_ := CASE WHEN price_blank AND dates_blank
                    THEN 'تم تحديد سعر عرض ' || my_name || ': ' || notice_money(new_price) || '، ومدة التنفيذ من ' || notice_day(p_starts_on) || ' إلى ' || notice_day(p_ends_on)
                  WHEN price_blank
                    THEN 'تم تحديد سعر عرض ' || my_name || ': ' || notice_money(new_price)
                  ELSE 'تم تحديد مدة تنفيذ عرض ' || my_name || ': من ' || notice_day(p_starts_on) || ' إلى ' || notice_day(p_ends_on) END;
    -- The milestones the call wrote are said too (the review's HIGH-2: a notice that names the period alone hid what else the call did).
    IF 'stages' = ANY(changed_) THEN body_ := body_ || '، مع المراحل'; END IF;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    VALUES (r.customer_id, 'applicationUpdate', title_, body_, 'request', r.id, me, false, a.id);
  END IF;
  RETURN a.id;
END $function$;
REVOKE ALL ON FUNCTION quote_price_set(uuid, numeric, text, jsonb, date, date, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_price_set(uuid, numeric, text, jsonb, date, date, jsonb) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.quote_details_set(p_request uuid, p_message text DEFAULT NULL::text, p_warranty text DEFAULT NULL::text, p_stage_titles jsonb DEFAULT NULL::jsonb, p_line_labels jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); qid uuid; a applications%ROWTYPE; r requests%ROWTYPE;
  msg text := app_trim(p_message); wty text := app_trim(p_warranty);
  n_stored int; want_keys text[]; have_keys text[]; want_ords int[]; have_ords int[];
  msg_chg boolean; wty_chg boolean; tit_chg boolean; lab_chg boolean; n_said int;
  b_titles jsonb; b_labels jsonb; cur_titles jsonb; cur_labels jsonb; cur_msg text; cur_wty text;
  lastc offer_changes%ROWTYPE; have_last boolean; last_round timestamptz; last_sched timestamptz; merging boolean; now_ timestamptz;
  n_details int; base_changed text[]; base_before jsonb; final_ text[]; nth int;
  my_name text; what text[] := '{}'; title_ text; body_ text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  qid := offer_edit_lock(p_request);
  SELECT * INTO a FROM applications WHERE id = qid;
  SELECT * INTO r FROM requests WHERE id = p_request;

  -- THE FIELDS, as the door says them again (the route's schema says them first). Each is checked only when it is SENT, so a legacy offer's
  -- 900-character message does not refuse a save of its warranty (case 2.8).
  IF p_message IS NOT NULL THEN
    IF char_length(msg) < 10 THEN RAISE EXCEPTION 'the message is too short' USING ERRCODE = '22023', CONSTRAINT = 'message_short'; END IF;
    IF char_length(msg) > 500 THEN RAISE EXCEPTION 'the message is longer than 500' USING ERRCODE = '22023', CONSTRAINT = 'message_long'; END IF;
  END IF;
  IF p_warranty IS NOT NULL AND char_length(wty) > 120 THEN
    RAISE EXCEPTION 'the warranty is longer than 120' USING ERRCODE = '23514', CONSTRAINT = 'applications_warranty_length';
  END IF;
  IF p_stage_titles IS NOT NULL THEN
    IF jsonb_typeof(p_stage_titles) <> 'array' OR jsonb_array_length(p_stage_titles) > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_stage_titles) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                      OR jsonb_typeof(e.v->'title') IS DISTINCT FROM 'string' OR char_length(app_trim(e.v->>'title')) > 120) THEN
      RAISE EXCEPTION 'the milestones'' names are a list of at most twelve, a key and a name each' USING ERRCODE = '22023', CONSTRAINT = 'details_shape';
    END IF;
    SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys FROM jsonb_array_elements(p_stage_titles) AS e(v);
    SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = a.id;
    IF want_keys IS DISTINCT FROM have_keys THEN
      RAISE EXCEPTION 'the offer''s milestones are not the ones the names were written for' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_stage_titles) AS e(v) WHERE app_trim(e.v->>'title') = '') THEN
      RAISE EXCEPTION 'every milestone has a name' USING ERRCODE = '22023', CONSTRAINT = 'stage_unnamed';
    END IF;
  END IF;
  IF p_line_labels IS NOT NULL THEN
    IF jsonb_typeof(p_line_labels) <> 'array' OR jsonb_array_length(p_line_labels) > 20
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_line_labels) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'ordinal') IS DISTINCT FROM 'number'
                      OR jsonb_typeof(e.v->'label') IS DISTINCT FROM 'string' OR char_length(app_trim(e.v->>'label')) > 60
                      OR (e.v->>'ordinal')::numeric <> trunc((e.v->>'ordinal')::numeric) OR (e.v->>'ordinal')::numeric NOT BETWEEN 1 AND 20) THEN
      RAISE EXCEPTION 'the parts'' names are a list of at most twenty, a place and a name each' USING ERRCODE = '22023', CONSTRAINT = 'details_shape';
    END IF;
    -- An offer with NO line rows (the old four-way cost_* shape, read as lines by core) has nothing to name: ignored, so a sheet that draws
    -- those lines read-only can never loop on `lines_changed` (case 2.7).
    SELECT count(*) INTO n_stored FROM quote_price_lines WHERE application_id = a.id;
    IF n_stored = 0 THEN
      p_line_labels := NULL;
    ELSE
      SELECT coalesce(array_agg((e.v->>'ordinal')::int ORDER BY (e.v->>'ordinal')::int), '{}') INTO want_ords FROM jsonb_array_elements(p_line_labels) AS e(v);
      SELECT coalesce(array_agg(ordinal::int ORDER BY ordinal), '{}') INTO have_ords FROM quote_price_lines WHERE application_id = a.id;
      IF want_ords IS DISTINCT FROM have_ords THEN
        RAISE EXCEPTION 'the offer''s price lines are not the ones the names were written for' USING ERRCODE = '23514', CONSTRAINT = 'lines_changed';
      END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_line_labels) AS e(v) WHERE app_trim(e.v->>'label') = '') THEN
        RAISE EXCEPTION 'every part has a name' USING ERRCODE = '22023', CONSTRAINT = 'line_unnamed';
      END IF;
    END IF;
  END IF;

  -- WHAT THIS SAVE CHANGES, against what is stored (a trimmed value equal to the stored one is no change).
  msg_chg := p_message IS NOT NULL AND msg <> app_trim(a.message);
  wty_chg := p_warranty IS NOT NULL AND wty <> app_trim(a.warranty);
  tit_chg := p_stage_titles IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_stage_titles) AS e(v)
      JOIN proposed_stages s ON s.application_id = a.id AND s.stage_key = e.v->>'stageKey'
     WHERE app_trim(s.title) <> app_trim(e.v->>'title'));
  lab_chg := p_line_labels IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_line_labels) AS e(v)
      JOIN quote_price_lines l ON l.application_id = a.id AND l.ordinal = (e.v->>'ordinal')::int
     WHERE app_trim(l.label) <> app_trim(e.v->>'label'));
  IF NOT (msg_chg OR wty_chg OR tit_chg OR lab_chg) THEN
    RAISE EXCEPTION 'nothing was changed' USING ERRCODE = '23514', CONSTRAINT = 'nothing_changed';
  END IF;

  -- MERGE, OR A NEW ROW. The path sorts by `at`, and a visit by its own moment: a row moved to now leaps over a step whose moment falls between the row's and
  -- now, and over none that sorts after now (a visit still to come stays after it). So a save merges only when the latest VISIBLE step of ANY kind is this
  -- contractor's own details row, under fifteen minutes old: no round after it, and no visit whose moment is between its moment and now (cases 8.4, 9.4; the
  -- review's LOW-6). A void row is no step: the latest row that is not void is the one asked.
  now_ := clock_timestamp();
  SELECT * INTO lastc FROM offer_changes WHERE application_id = a.id AND NOT void ORDER BY ordinal DESC LIMIT 1;
  have_last := lastc.application_id IS NOT NULL;
  SELECT max(at) INTO last_round FROM negotiation_rounds WHERE application_id = a.id;
  -- 0514 (the review's LOW-4): a schedule row is an event of the path too: the merge would move the step to now and leap over it.
  SELECT max(at) INTO last_sched FROM schedule_rounds WHERE application_id = a.id;
  merging := have_last AND lastc.kind = 'details' AND lastc.at > now_ - interval '15 minutes'
             AND (last_round IS NULL OR last_round < lastc.at)
             AND (last_sched IS NULL OR last_sched < lastc.at)
             AND NOT (a.visit_status <> 'none' AND a.visit_at IS NOT NULL AND a.visit_at > lastc.at AND a.visit_at <= now_);
  IF NOT merging THEN
    -- A VOID row is a row: the cap counts every details row, the hidden ones too.
    SELECT count(*) INTO n_details FROM offer_changes WHERE application_id = a.id AND kind = 'details';
    IF n_details >= 20 THEN
      RAISE EXCEPTION 'twenty updates is the most an offer takes' USING ERRCODE = '23514', CONSTRAINT = 'details_full';
    END IF;
  END IF;
  -- THE MESSAGES a moderator reads: sixty an offer, and the sixty-first message change is refused rather than one written over (HIGH-1; the meter's twelve a day for
  -- five days). Asked of a save that changes the MESSAGE only, and before the meter, so a refused save is not charged.
  IF msg_chg THEN
    SELECT count(*) INTO n_said FROM offer_message_log WHERE application_id = a.id;
    IF n_said >= 60 THEN
      RAISE EXCEPTION 'sixty messages is the most an offer''s record takes' USING ERRCODE = '23514', CONSTRAINT = 'details_full';
    END IF;
  END IF;
  -- THE METER, charged only for a save that happens (0307's way), after every refusal above: four an hour and twelve a day per offer.
  IF NOT app_is_etl() AND NOT rate_limit_take('offer_details', a.id::text, 4, interval '1 hour', 12) THEN
    RAISE EXCEPTION 'this offer was updated too often; try again later' USING ERRCODE = '54000', CONSTRAINT = 'details_limit';
  END IF;

  -- THE VALUES BEFORE this save, of the fields it changes.
  SELECT coalesce(jsonb_object_agg(stage_key, app_trim(title)), '{}'::jsonb) INTO b_titles FROM proposed_stages WHERE application_id = a.id;
  SELECT coalesce(jsonb_agg(app_trim(label) ORDER BY ordinal), '[]'::jsonb) INTO b_labels FROM quote_price_lines WHERE application_id = a.id;

  -- THE WRITES: the offer's columns, then the names by key and by place (only the name: an amount, a date or a note is never touched here).
  IF msg_chg OR wty_chg THEN
    UPDATE applications SET message = CASE WHEN msg_chg THEN msg ELSE message END,
                            warranty = CASE WHEN wty_chg THEN wty ELSE warranty END WHERE id = a.id;
  END IF;
  IF tit_chg THEN
    UPDATE proposed_stages s SET title = app_trim(e.v->>'title')
      FROM jsonb_array_elements(p_stage_titles) AS e(v)
     WHERE s.application_id = a.id AND s.stage_key = e.v->>'stageKey';
  END IF;
  IF lab_chg THEN
    UPDATE quote_price_lines l SET label = app_trim(e.v->>'label')
      FROM jsonb_array_elements(p_line_labels) AS e(v)
     WHERE l.application_id = a.id AND l.ordinal = (e.v->>'ordinal')::int;
  END IF;
  -- EVERY MESSAGE WRITTEN is appended to the moderators' record, whatever the merge below does to the row the parties see.
  IF msg_chg THEN
    INSERT INTO offer_message_log (application_id, ordinal, message, at) VALUES (a.id, n_said + 1, msg, now_);
  END IF;
  cur_msg := CASE WHEN msg_chg THEN msg ELSE app_trim(a.message) END;
  cur_wty := CASE WHEN wty_chg THEN wty ELSE app_trim(a.warranty) END;
  SELECT coalesce(jsonb_object_agg(stage_key, app_trim(title)), '{}'::jsonb) INTO cur_titles FROM proposed_stages WHERE application_id = a.id;
  SELECT coalesce(jsonb_agg(app_trim(label) ORDER BY ordinal), '[]'::jsonb) INTO cur_labels FROM quote_price_lines WHERE application_id = a.id;

  -- THE ROW'S FIELDS: the merged row's (or none), plus what this save changed, each with the value it had before ITS FIRST CHANGE in the row.
  base_changed := CASE WHEN merging THEN lastc.changed ELSE '{}' END;
  base_before := CASE WHEN merging THEN coalesce(lastc.before, '{}'::jsonb) ELSE '{}'::jsonb END;
  IF msg_chg AND NOT ('message' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'message'); base_before := base_before || jsonb_build_object('message', a.message);
  END IF;
  IF wty_chg AND NOT ('warranty' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'warranty'); base_before := base_before || jsonb_build_object('warranty', app_trim(a.warranty));
  END IF;
  IF tit_chg AND NOT ('stage_titles' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'stage_titles'); base_before := base_before || jsonb_build_object('stage_titles', b_titles);
  END IF;
  IF lab_chg AND NOT ('line_labels' = ANY(base_changed)) THEN
    base_changed := array_append(base_changed, 'line_labels'); base_before := base_before || jsonb_build_object('line_labels', b_labels);
  END IF;
  -- A CHANGE AND A CHANGE BACK cancel (case 5.5): a field that is back at its value before the row's first save is dropped.
  IF 'message' = ANY(base_changed) AND cur_msg = app_trim(base_before->>'message') THEN
    base_changed := array_remove(base_changed, 'message'); base_before := base_before - 'message';
  END IF;
  IF 'warranty' = ANY(base_changed) AND cur_wty = app_trim(base_before->>'warranty') THEN
    base_changed := array_remove(base_changed, 'warranty'); base_before := base_before - 'warranty';
  END IF;
  IF 'stage_titles' = ANY(base_changed) AND cur_titles = base_before->'stage_titles' THEN
    base_changed := array_remove(base_changed, 'stage_titles'); base_before := base_before - 'stage_titles';
  END IF;
  IF 'line_labels' = ANY(base_changed) AND cur_labels = base_before->'line_labels' THEN
    base_changed := array_remove(base_changed, 'line_labels'); base_before := base_before - 'line_labels';
  END IF;
  final_ := ARRAY(SELECT u.f FROM unnest(ARRAY['message', 'warranty', 'stage_titles', 'line_labels']) WITH ORDINALITY AS u(f, n)
                   WHERE u.f = ANY(base_changed) ORDER BY u.n);
  IF cardinality(final_) = 0 THEN
    -- Nothing is left of the row it merged into for the parties (the notices already sent stand): the row is made VOID, not deleted. It keeps what it last said
    -- (the message the customer read, and `before`), hidden from them and read by a moderator (HIGH-1).
    IF merging THEN UPDATE offer_changes SET void = true WHERE application_id = a.id AND ordinal = lastc.ordinal; END IF;
  ELSIF merging THEN
    UPDATE offer_changes
       SET changed = final_, at = now_, before = base_before,
           message = CASE WHEN 'message' = ANY(final_) THEN cur_msg END,
           warranty = CASE WHEN 'warranty' = ANY(final_) THEN cur_wty END
     WHERE application_id = a.id AND ordinal = lastc.ordinal;
  ELSE
    SELECT coalesce(max(ordinal), 0) + 1 INTO nth FROM offer_changes WHERE application_id = a.id;
    INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, message, warranty, before)
    VALUES (a.id, nth, 'details', final_, now_,
            CASE WHEN 'message' = ANY(final_) THEN cur_msg END, CASE WHEN 'warranty' = ANY(final_) THEN cur_wty END, base_before);
  END IF;

  -- THE CUSTOMER IS TOLD EACH TIME, what THIS save changed. Not the actor, not a deleted account, nobody in ETL mode.
  IF NOT app_is_etl() THEN
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
    IF msg_chg THEN what := array_append(what, 'الرسالة'); END IF;
    IF wty_chg THEN what := array_append(what, 'الضمان'); END IF;
    IF tit_chg THEN what := array_append(what, 'أسماء المراحل'); END IF;
    IF lab_chg THEN what := array_append(what, 'أسماء البنود'); END IF;
    title_ := 'تم تحديث تفاصيل العرض';
    -- 0521: THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «عدّل X» and «حذف X» are wrong for a woman's name and for a company's («مؤسسة …»).
    body_ := CASE
      WHEN cardinality(what) > 1 THEN 'تم تحديث تفاصيل عرض ' || my_name || ': ' || array_to_string(what, ' و')
      WHEN msg_chg THEN 'تم تحديث رسالة عرض ' || my_name
      WHEN wty_chg AND wty = '' THEN 'تم حذف الضمان من عرض ' || my_name
      WHEN wty_chg THEN 'تم تحديث ضمان عرض ' || my_name
      WHEN tit_chg THEN 'تم تحديث أسماء المراحل في عرض ' || my_name
      ELSE 'تم تحديث أسماء البنود في عرض ' || my_name END;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    VALUES (r.customer_id, 'applicationUpdate', title_, body_, 'request', r.id, me, false, a.id);
  END IF;
  RETURN a.id;
END $function$;
REVOKE ALL ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.quote_amounts_resplit(p_request uuid, p_stage_amounts jsonb DEFAULT NULL::jsonb, p_line_amounts jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); qid uuid; a applications%ROWTYPE; r requests%ROWTYPE;
  stages_ jsonb := p_stage_amounts; lines_ jsonb := p_line_amounts; latest negotiation_rounds%ROWTYPE;
  st_count int; st_sum numeric; ln_count int; ln_sum numeric; n_stored int;
  want_keys text[]; have_keys text[]; want_ords int[]; have_ords int[];
  changed_ text[] := '{}'; nth int; my_name text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  qid := offer_edit_lock(p_request);
  SELECT * INTO a FROM applications WHERE id = qid;
  SELECT * INTO r FROM requests WHERE id = p_request;

  -- AGREED, ONCE, AND ONLY WHEN THE AMOUNTS DO NOT ADD UP to the agreed price (case 8.2).
  SELECT * INTO latest FROM negotiation_rounds WHERE application_id = a.id ORDER BY ordinal DESC LIMIT 1;
  IF NOT coalesce(latest.kind = 'accepted', false) THEN
    RAISE EXCEPTION 'the price is not agreed' USING ERRCODE = '23514', CONSTRAINT = 'not_agreed';
  END IF;
  IF EXISTS (SELECT 1 FROM offer_changes WHERE application_id = a.id AND kind = 'resplit') THEN
    RAISE EXCEPTION 'the amounts were re-split once already' USING ERRCODE = '23514', CONSTRAINT = 'already_resplit';
  END IF;
  SELECT count(*), coalesce(sum(amount), 0) INTO st_count, st_sum FROM proposed_stages WHERE application_id = a.id;
  SELECT count(*), coalesce(sum(amount), 0) INTO ln_count, ln_sum FROM quote_price_lines WHERE application_id = a.id;
  IF NOT ((st_count > 0 AND st_sum <> a.price) OR (a.price_mode = 'parts' AND ln_count > 0 AND ln_sum <> a.price)) THEN
    RAISE EXCEPTION 'the amounts add up to the agreed price' USING ERRCODE = '23514', CONSTRAINT = 'nothing_to_resplit';
  END IF;

  -- THE LISTS, as 0512's round door takes them: by key and by place, only `amount`; the key set is the offer's own; the shape said again here.
  IF stages_ IS NULL AND lines_ IS NULL THEN
    RAISE EXCEPTION 'a re-split carries the new amounts' USING ERRCODE = '22023', CONSTRAINT = 'amounts_required';
  END IF;
  IF stages_ IS NOT NULL THEN
    IF jsonb_typeof(stages_) <> 'array' OR jsonb_array_length(stages_) > 12
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(stages_) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'stageKey') IS DISTINCT FROM 'string'
                      OR jsonb_typeof(e.v->'amount') IS DISTINCT FROM 'number') THEN
      RAISE EXCEPTION 'milestone amounts are a list of at most twelve, a key and an amount each' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(stages_) AS e(v) WHERE (e.v->>'amount')::numeric < 0 OR (e.v->>'amount')::numeric > 100000000) THEN
      RAISE EXCEPTION 'a milestone amount is between zero and 100,000,000' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
    END IF;
  END IF;
  IF lines_ IS NOT NULL THEN
    IF jsonb_typeof(lines_) <> 'array' OR jsonb_array_length(lines_) > 20
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(lines_) AS e(v)
                   WHERE jsonb_typeof(e.v) <> 'object' OR jsonb_typeof(e.v->'ordinal') IS DISTINCT FROM 'number'
                      OR jsonb_typeof(e.v->'amount') IS DISTINCT FROM 'number') THEN
      RAISE EXCEPTION 'line amounts are a list of at most twenty, a place and an amount each' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(lines_) AS e(v)
                WHERE (e.v->>'ordinal')::numeric <> trunc((e.v->>'ordinal')::numeric) OR (e.v->>'ordinal')::numeric NOT BETWEEN 1 AND 20) THEN
      RAISE EXCEPTION 'a line''s place is a whole number from 1 to 20' USING ERRCODE = '22023', CONSTRAINT = 'round_lists_shape';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(lines_) AS e(v) WHERE round((e.v->>'amount')::numeric, 2) <= 0 OR (e.v->>'amount')::numeric > 100000000) THEN
      RAISE EXCEPTION 'a line''s amount is above zero and at most 100,000,000' USING ERRCODE = '22023', CONSTRAINT = 'line_amount';
    END IF;
    -- No line rows (the old cost_* shape): nothing to re-split, ignored as 0512's door ignores it (case 2.7).
    SELECT count(*) INTO n_stored FROM quote_price_lines WHERE application_id = a.id;
    IF n_stored = 0 THEN lines_ := NULL; END IF;
  END IF;
  IF stages_ IS NOT NULL THEN
    SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys FROM jsonb_array_elements(stages_) AS e(v);
    SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = a.id;
    IF want_keys IS DISTINCT FROM have_keys THEN
      RAISE EXCEPTION 'the offer''s milestones are not the ones the amounts were written for' USING ERRCODE = '23514', CONSTRAINT = 'stages_changed';
    END IF;
  END IF;
  IF lines_ IS NOT NULL THEN
    SELECT coalesce(array_agg((e.v->>'ordinal')::int ORDER BY (e.v->>'ordinal')::int), '{}') INTO want_ords FROM jsonb_array_elements(lines_) AS e(v);
    SELECT coalesce(array_agg(ordinal::int ORDER BY ordinal), '{}') INTO have_ords FROM quote_price_lines WHERE application_id = a.id;
    IF want_ords IS DISTINCT FROM have_ords THEN
      RAISE EXCEPTION 'the offer''s price lines are not the ones the amounts were written for' USING ERRCODE = '23514', CONSTRAINT = 'lines_changed';
    END IF;
  END IF;

  -- THE WRITE, by key and only the amount; then the sums, which must be the agreed price. Raised, so a refused call has written nothing.
  IF stages_ IS NOT NULL THEN
    UPDATE proposed_stages s SET amount = round((e.v->>'amount')::numeric, 2)
      FROM jsonb_array_elements(stages_) AS e(v)
     WHERE s.application_id = a.id AND s.stage_key = e.v->>'stageKey';
    changed_ := array_append(changed_, 'stages');
  END IF;
  IF lines_ IS NOT NULL THEN
    UPDATE quote_price_lines l SET amount = round((e.v->>'amount')::numeric, 2)
      FROM jsonb_array_elements(lines_) AS e(v)
     WHERE l.application_id = a.id AND l.ordinal = (e.v->>'ordinal')::int;
    changed_ := array_append(changed_, 'lines');
  END IF;
  SELECT count(*), coalesce(sum(amount), 0) INTO st_count, st_sum FROM proposed_stages WHERE application_id = a.id;
  SELECT count(*), coalesce(sum(amount), 0) INTO ln_count, ln_sum FROM quote_price_lines WHERE application_id = a.id;
  IF st_count > 0 AND EXISTS (SELECT 1 FROM proposed_stages WHERE application_id = a.id AND amount <= 0) THEN
    RAISE EXCEPTION 'every milestone has a price' USING ERRCODE = '23514', CONSTRAINT = 'stage_unpriced';
  END IF;
  IF st_count > 0 AND st_sum <> a.price THEN
    RAISE EXCEPTION 'the milestones add up to % and the agreed price is %', st_sum, a.price USING ERRCODE = '23514', CONSTRAINT = 'stages_mismatch';
  END IF;
  IF a.price_mode = 'parts' AND ln_count > 0 AND ln_sum <> a.price THEN
    RAISE EXCEPTION 'the lines add up to % and the agreed price is %', ln_sum, a.price USING ERRCODE = '23514', CONSTRAINT = 'lines_mismatch';
  END IF;
  IF cardinality(changed_) = 0 THEN
    RAISE EXCEPTION 'a re-split carries the new amounts' USING ERRCODE = '22023', CONSTRAINT = 'amounts_required';
  END IF;

  -- THE STEP, and the customer told.
  SELECT coalesce(max(ordinal), 0) + 1 INTO nth FROM offer_changes WHERE application_id = a.id;
  INSERT INTO offer_changes (application_id, ordinal, kind, changed, at, price)
  VALUES (a.id, nth, 'resplit', changed_, clock_timestamp(), a.price);
  IF NOT app_is_etl() THEN
    SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    VALUES (r.customer_id, 'applicationUpdate', 'تم تحديث مبالغ العرض',
            -- 0521: THE WORDS HAVE NO VERB THAT AGREES WITH THE NAME (the owner approved these words on 27 Nov 2026): «أعاد X» is wrong for a woman's name and for a company's («مؤسسة …»).
            'تم توزيع مبالغ عرض ' || my_name || ' من جديد على السعر المتفق عليه ' || notice_money(a.price),
            'request', r.id, me, false, a.id);
  END IF;
  RETURN a.id;
END $function$;
REVOKE ALL ON FUNCTION quote_amounts_resplit(uuid, jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_amounts_resplit(uuid, jsonb, jsonb) TO mokawlon_app;


-- (6) A block ends the visits of the pair)
CREATE OR REPLACE FUNCTION public.trg_blocks_tell()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF TG_OP = 'INSERT' THEN
    -- 0521 (case 5.3): A BLOCK ENDS EVERY LIVE VISIT BETWEEN THE PAIR, in either direction (the blocker as customer and the blocked as contractor, or the other way round), on
    -- every offer still in play (pending, or hired): `visit_status` to none, `visit_at` kept. THE BLOCKED PERSON'S NOTICE STAYS ANONYMOUS AND SAYS NOTHING OF THE VISIT (exactly as 0467 had it): the visit just ends for them, and their card does NOT show it cancelled
    -- (only the card of the person who MADE the block does). The owner's block rules of 27 Nov 2026 (a blocked contractor cannot apply; a block ends his PENDING offer and both sides are told; a customer cannot
    -- block the contractor of a HIRED offer) replace this behaviour in the coming block batch. A BLOCK IS NEVER REFUSED (safety); this only follows it. Here, and not in a definer core calls beside the INSERT, because
    -- every writer of `blocks` (M2 and M2b both insert through core's block()) reaches this trigger, and the visits must end in the block's own transaction, whichever door wrote it.
    -- THE LOCK ORDER IS THE HOUSE'S, project then quote: the pair's projects first (FOR NO KEY UPDATE, in id order, which conflicts with the FOR UPDATE every door of the offer takes
    -- and not with the KEY SHARE a foreign key takes), every one of them, not only those with a live visit: a visit being proposed at this moment holds its project's row, so this
    -- waits for it, and the statement after it reads what it wrote (READ COMMITTED), where a set chosen by the visits visible NOW would miss it. Then the offers' rows, by the UPDATE.
    PERFORM 1 FROM requests q
      WHERE q.id IN (SELECT a.request_id FROM applications a JOIN requests r2 ON r2.id = a.request_id
                      WHERE a.status IN ('pending', 'approved')
                        AND ((r2.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id)
                          OR (r2.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id)))
      ORDER BY q.id FOR NO KEY UPDATE;
    UPDATE applications a SET visit_status = 'none'
      FROM requests r2
     WHERE r2.id = a.request_id AND a.status IN ('pending', 'approved') AND a.visit_status IN ('proposed', 'confirmed')
       AND ((r2.customer_id = NEW.blocker_id AND a.contractor_id = NEW.blocked_id)
         OR (r2.customer_id = NEW.blocked_id AND a.contractor_id = NEW.blocker_id));
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (NEW.blocked_id, 'system', 'تم حظرك',
            'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.', true);
  ELSE
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (OLD.blocked_id, 'system', 'أُلغي حظرك',
            'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد.', true);
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_blocks_tell() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

