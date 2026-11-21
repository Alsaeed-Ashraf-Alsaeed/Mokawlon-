-- منصة مقاولون — 0503: a hire lays the accepted offer's milestones on the offer's own dates, all moved together when the offer is accepted after its start, keeps the offer's period as the hire's, and lists those milestones in the pair's chat as one card.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 20 Nov 2026, first-hand, on the contractor's sheet «تقديم عرض سعر»: «the milestones should be the name the price and
-- the end date», and «if the user made a milestone and the customer approved the offer these milstoones should be added to the
-- chat because now they can't be upladied»; and, asked what an offer accepted after its start date does: «keep it but add a hint
-- beside it shifted to this date because the offer is accepted at this time». The plan: .git/mokawlon-2a/phone/PLAN-offer-form.md
-- §3.5, with §14.1, §14.4 and §14.11, which override it where they differ. This is batch S2, the server; S1 (0501) gave the offer
-- its period and its milestones their end dates. The app draws what is new here in A3, and keeps working meanwhile: every field
-- is new on the wire, and a build that does not know the card shows its sentence, as it shows a milestone card's.
--
-- 1. THE MILESTONES ON THE OFFER'S DATES. A hire on an offer with a period, whose milestones are all dated, seeds them in end-date
--    order: each starts the day after the one before it ends, the first on the offer's start, and ends on its own end date.
--    Anything else seeds by 0481's rule, as before: end to end from the hire's day in Riyadh, by each stage's days (an offer filed
--    in the old shape; a loaded one seeds nothing at all). S1's checks keep a dated offer's milestones inside its period with no
--    two on one end date; a row that is not (an owner's write) still seeds, a milestone that would start after its end starting
--    on it, rather than failing the hire.
-- 2. ACCEPTED AFTER ITS START, EVERY DATE MOVES TOGETHER. The delay is the hire's day in Riyadh minus the offer's start, when it is
--    above zero. The period and every milestone move forward by it, so the plan keeps its length; hired on the start day or
--    before it, nothing moves. Stored: `engagements.offer_shift_days` (0 = nothing moved), `engagements.agreed_starts_on` and
--    `agreed_ends_on` (the hire's period: the offer's, moved; NULL when the offer had none), and `milestones.offered_ends_on` (the
--    end date as the offer had it; NULL when it did not move). The app draws «نُقل إلى هذا التاريخ لأن العرض قُبل في …» from
--    them, the day being the hire's.
--    The period is the hire's derivation from its quote, written by a BEFORE trigger on the hire's row whenever a hire is made
--    (an insert, and a re-hire's new moment or quote), so no door has to remember it. A milestone's offered date goes with its
--    dates: a change agreed in the chat that moves either date clears it (a BEFORE trigger, as 0479's lost_to_hire_at), and the
--    hint goes with it; a change of its title or amount alone keeps it. A re-hire that keeps the milestones already there (0481)
--    keeps their dates and clears their offered dates: those moved for the hire that was cancelled, not for this one.
--    Hires made before this migration keep what they had: no period, nothing moved.
-- 3. THE CARD. A hire that seeded the offer's milestones writes ONE message into the pair's chat right after it opens it: the card
--    «مراحل المشروع من العرض المقبول». Sent by the CUSTOMER, the person acting: a message is sent under the name of its sender
--    (0448's message_sender), and the hire is the customer's. Only where an ordinary message could be (0481's three questions),
--    and only when this hire seeded them: a re-hire that kept the old ones writes none. The message names the hire
--    (`messages.offer_hire_id`), and the card is drawn LIVE from the hire's milestones from the offer, so a change agreed later
--    shows on it. Its text is one sentence naming the first milestone: what a build without the card draws, and the chats list's
--    preview. No count is said (the owner, 17 Nov: milestones are never numbered). `pg_notify('realtime')` wakes an open chat,
--    and nothing else is pushed: the winner's notice is the hire's news.
-- 4. THE WINNER'S NOTICE says so: «، وأُضيفت مراحل عرضك إلى المحادثة» when this hire seeded milestones into the chat it opened,
--    and «، ونُقلت مواعيده لأن العرض قُبل في <day>» when its dates moved.
--
-- Nothing of this in ETL mode: a loaded hire seeds nothing and tells nobody (0481, 0479). Its period is derived like any other's,
-- and is NULL: the loader writes no offer period.
--
-- COST: the hire reads its quote by its key, its stages by `proposed_stages`' key, and its own new milestones through
-- `milestones_engagement`; the card is one message. A card read in the chat reads its hire by its key and the hire's milestones
-- through `milestones_engagement`, for the card messages of a page alone. The new index `messages_offer_hire` holds the card
-- messages only, and serves the hire's foreign key.

-- Up Migration

-- -------------------------------------------------------------------------------------------------------------------------------
-- 1. What is stored
-- -------------------------------------------------------------------------------------------------------------------------------
ALTER TABLE engagements
  ADD COLUMN agreed_starts_on date,
  ADD COLUMN agreed_ends_on date,
  ADD COLUMN offer_shift_days integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT engagements_agreed_period_both CHECK ((agreed_starts_on IS NULL) = (agreed_ends_on IS NULL)),
  ADD CONSTRAINT engagements_agreed_period_order
    CHECK (agreed_starts_on IS NULL OR agreed_ends_on IS NULL OR agreed_ends_on >= agreed_starts_on),
  ADD CONSTRAINT engagements_offer_shift CHECK (offer_shift_days >= 0),
  ADD CONSTRAINT engagements_offer_shift_has_period CHECK (offer_shift_days = 0 OR agreed_starts_on IS NOT NULL);
COMMENT ON COLUMN engagements.agreed_starts_on IS
  '0503: the hire''s period from: the accepted offer''s start, moved forward by offer_shift_days. NULL when the offer had no period. Written by engagement_period_follows_the_offer.';
COMMENT ON COLUMN engagements.agreed_ends_on IS
  '0503: the hire''s period to: the accepted offer''s end, moved forward by offer_shift_days. NULL when the offer had no period. Written by engagement_period_follows_the_offer.';
COMMENT ON COLUMN engagements.offer_shift_days IS
  '0503: how many days the offer''s dates moved because it was accepted after its start: the hire''s day in Riyadh minus the offer''s start, when above zero; 0 otherwise. Written by engagement_period_follows_the_offer.';

ALTER TABLE milestones
  ADD COLUMN offered_ends_on date,
  ADD CONSTRAINT milestones_offered_end CHECK (offered_ends_on IS NULL OR (from_offer AND offered_ends_on < ends_on));
COMMENT ON COLUMN milestones.offered_ends_on IS
  '0503: a milestone from the offer whose dates the hire moved (the offer was accepted after its start): its end date as the offer had it. NULL when nothing moved, and once a change of its dates is agreed (milestones_offered_end_follows), or a re-hire keeps it.';

ALTER TABLE messages
  ADD COLUMN offer_hire_id uuid REFERENCES engagements ON DELETE CASCADE,
  ADD CONSTRAINT messages_one_card CHECK (offer_hire_id IS NULL OR ask_id IS NULL);
COMMENT ON COLUMN messages.offer_hire_id IS
  '0503: the card «مراحل المشروع من العرض المقبول»: the hire whose milestones from the offer this message lists, drawn live from them. Written by application_decide alone, into the chat the hire opened. NULL on every other message.';
-- The referencing side of the hire's foreign key; a card is the rare message, so only cards are indexed (as messages_ask).
CREATE INDEX messages_offer_hire ON messages (offer_hire_id) WHERE offer_hire_id IS NOT NULL;
GRANT SELECT (offer_hire_id) ON messages TO mokawlon_app;

-- -------------------------------------------------------------------------------------------------------------------------------
-- 2. A day in a notice's words: «10 ديسمبر»
-- -------------------------------------------------------------------------------------------------------------------------------
CREATE FUNCTION notice_day(p_day date) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT extract(day FROM p_day)::int || ' '
      || (ARRAY['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
           [extract(month FROM p_day)::int]
$$;
COMMENT ON FUNCTION notice_day(date) IS
  '0503: a calendar day as a notice says it, «10 ديسمبر» (the month''s name, no year: visit_moment_label''s months). Called by application_decide.';
REVOKE ALL ON FUNCTION notice_day(date) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- -------------------------------------------------------------------------------------------------------------------------------
-- 3. The hire's period follows the offer it accepted (2)
-- -------------------------------------------------------------------------------------------------------------------------------
-- On every insert, and on an update that makes the hire again (a re-hire's new moment, or its new quote): the quote's period,
-- moved forward by the days the hire came after its start. A definer: it reads the quote, which row security guards (schema-audit:
-- a trigger that reads such a table is one), whoever writes the hire.
CREATE FUNCTION trg_engagement_period_follows_the_offer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_start date; v_end date;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.application_id IS NOT DISTINCT FROM OLD.application_id
     AND NEW.hired_at IS NOT DISTINCT FROM OLD.hired_at THEN
    RETURN NEW;
  END IF;
  SELECT a.starts_on, a.ends_on INTO v_start, v_end FROM applications a WHERE a.id = NEW.application_id;
  IF v_start IS NULL OR v_end IS NULL THEN
    NEW.agreed_starts_on := NULL; NEW.agreed_ends_on := NULL; NEW.offer_shift_days := 0;
  ELSE
    NEW.offer_shift_days := greatest((NEW.hired_at AT TIME ZONE 'Asia/Riyadh')::date - v_start, 0);
    NEW.agreed_starts_on := v_start + NEW.offer_shift_days;
    NEW.agreed_ends_on := v_end + NEW.offer_shift_days;
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_engagement_period_follows_the_offer() IS
  '0503: a hire''s period is its quote''s, moved forward by the days the hire''s day in Riyadh came after the quote''s start (offer_shift_days, 0 when none); NULL with no period. On insert, and on an update of the hire''s quote or moment. Fired by engagement_period_follows_the_offer.';
REVOKE ALL ON FUNCTION trg_engagement_period_follows_the_offer() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER engagement_period_follows_the_offer BEFORE INSERT OR UPDATE OF application_id, hired_at ON engagements
  FOR EACH ROW EXECUTE FUNCTION trg_engagement_period_follows_the_offer();

-- -------------------------------------------------------------------------------------------------------------------------------
-- 4. The offer's milestones, on its dates (1, 2): 0481's seeding, with the dated offer's own rule
-- -------------------------------------------------------------------------------------------------------------------------------
-- An AFTER trigger: the hire's row it reads is the one stored, its period and its delay written by the BEFORE trigger above.
CREATE OR REPLACE FUNCTION trg_engagement_seeds_milestones() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE day0 date; v_start date;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF NEW.application_id IS NULL OR NEW.cancelled_at IS NOT NULL OR NEW.completed_at IS NOT NULL THEN RETURN NULL; END IF;
  -- An update seeds only on a re-hire: the one that clears cancelled_at.
  IF TG_OP = 'UPDATE' AND OLD.cancelled_at IS NULL THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM milestones m WHERE m.engagement_id = NEW.id) THEN
    -- 0503: kept, dates and all (0481); a date moved for the hire that was cancelled is not this hire's to explain.
    UPDATE milestones SET offered_ends_on = NULL WHERE engagement_id = NEW.id AND offered_ends_on IS NOT NULL;
    RETURN NULL;
  END IF;
  SELECT a.starts_on INTO v_start FROM applications a WHERE a.id = NEW.application_id;
  IF v_start IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM proposed_stages s WHERE s.application_id = NEW.application_id AND s.ends_on IS NULL) THEN
    -- 0503: a dated offer's milestones, in end-date order: each from the day after the one before it ends (the first from the
    -- offer's start) to its own end, every date moved by the hire's delay; the end the offer had kept when it moved.
    INSERT INTO milestones (engagement_id, by_contractor, from_offer, title, details, starts_on, ends_on, amount, state,
                            offered_ends_on)
    SELECT NEW.id, true, true, d.title, d.note,
           least(coalesce(d.before_end + 1, v_start), d.ends_on) + NEW.offer_shift_days,
           d.ends_on + NEW.offer_shift_days,
           d.amount, 'active',
           CASE WHEN NEW.offer_shift_days > 0 THEN d.ends_on END
      FROM (SELECT s.title, s.note, s.amount, s.ends_on, s.ordinal,
                   lag(s.ends_on) OVER (ORDER BY s.ends_on, s.ordinal) AS before_end
              FROM proposed_stages s
             WHERE s.application_id = NEW.application_id) d
     ORDER BY d.ends_on, d.ordinal;
    RETURN NULL;
  END IF;
  day0 := (NEW.hired_at AT TIME ZONE 'Asia/Riyadh')::date;
  INSERT INTO milestones (engagement_id, by_contractor, from_offer, title, details, starts_on, ends_on, amount, state)
  SELECT NEW.id, true, true, s.title, s.note,
         day0 + (sum(greatest(s.duration_days, 1)) OVER w - greatest(s.duration_days, 1))::int,
         day0 + (sum(greatest(s.duration_days, 1)) OVER w)::int - 1,
         s.amount, 'active'
    FROM proposed_stages s
   WHERE s.application_id = NEW.application_id
  WINDOW w AS (ORDER BY s.ordinal ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
   ORDER BY s.ordinal;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_engagement_seeds_milestones() IS
  '0481, 0503: a hire (insert, or the re-hire that clears cancelled_at) on a quote with proposed_stages, and no milestones yet, seeds them: active, from_offer, by the contractor. A quote with a period whose stages are all dated: in end-date order, each from the day after the one before it ends (the first from the quote''s start) to its own end, every date moved by the hire''s offer_shift_days, offered_ends_on keeping the end when it moved. Any other: end to end from the hire''s day in Riyadh (duration 0 = one day). A re-hire that keeps milestones clears their offered_ends_on. Nothing in ETL mode.';
REVOKE ALL ON FUNCTION trg_engagement_seeds_milestones() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- -------------------------------------------------------------------------------------------------------------------------------
-- 5. A milestone's offered date goes with its dates (2)
-- -------------------------------------------------------------------------------------------------------------------------------
-- Only when a date is written and moves, and only when there is a mark to clear (the WHEN), so every other update pays nothing.
-- Not a definer: it reads nothing, and writes only the row it is given.
CREATE FUNCTION trg_milestones_offered_end_follows() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.offered_ends_on := NULL;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_milestones_offered_end_follows() IS
  '0503: a milestone whose start or end date moves (a change agreed in the chat) no longer keeps the date the offer had: offered_ends_on cleared, and its hint with it. Fired by milestones_offered_end_follows.';
REVOKE ALL ON FUNCTION trg_milestones_offered_end_follows() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER milestones_offered_end_follows BEFORE UPDATE OF starts_on, ends_on ON milestones
  FOR EACH ROW WHEN (NEW.offered_ends_on IS NOT NULL
                     AND (NEW.starts_on IS DISTINCT FROM OLD.starts_on OR NEW.ends_on IS DISTINCT FROM OLD.ends_on))
  EXECUTE FUNCTION trg_milestones_offered_end_follows();

-- -------------------------------------------------------------------------------------------------------------------------------
-- 6. The hire: the card, and the winner told (3, 4)
-- -------------------------------------------------------------------------------------------------------------------------------
-- application_decide: 0479's, with the card of the offer's milestones written into the chat the hire opens, and the winner told of
-- them and of dates the hire moved (3, 4). Nothing else in it changes.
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

REVOKE ALL ON FUNCTION application_decide(uuid, application_status) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_decide(uuid, application_status) TO mokawlon_app;
