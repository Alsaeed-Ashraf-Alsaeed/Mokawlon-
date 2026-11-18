-- منصة مقاولون — a project's milestones are agreed in its chat: either side proposes one and the other accepts it or refuses it
-- with a reason; an agreed milestone is changed, removed or marked done only when the other side agrees; the project is closed
-- when both agree; and the accepted offer's own milestones are the project's first ones.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 17 Nov 2026, first-hand (the phone lane's PLAN-milestones.md): either side creates a milestone — a title, a
-- description, from and to dates, money — and the other accepts it or rejects it with a reason; only accepted ones count; an
-- accepted milestone is complete only when the other side confirms it; «إغلاق المشروع» is asked by either side and confirmed by
-- the other; closed, both rate each other. And on 18 Nov, first-hand, on the designs: «D is good but miles stones should be
-- sorted latest first , 2-if the contractor added these as milestones from the begining in their offer  the chat starts with
-- these as the first milestones that can be edited,so milestones can be edited too if they are not completed and edit should be
-- accepted by both sides  , 3-yes 4-no 5-user only and the user shoud be warned about canceling a project after accepting an
-- offer» — 3: closing with milestones not done is allowed (with a warning, the app's); 4: no «paid» step; 5: cancelling stays the
-- customer's own door (request_cancel, 0390), untouched here.
--
-- WHAT IS STORED.
--   * `milestones`: one project's milestones, keyed by its HIRE (`engagements`), so they belong to the pair who agreed them.
--     A milestone is `proposed` (its proposal waits for the other side), `active` (agreed), `done` (its completion confirmed by
--     the other side) or `dropped` (refused, withdrawn, or removed by agreement). Nothing is ever deleted (the owner, 17 Sep:
--     delete = mark only). Who created it is `by_contractor`, never an account id: the creator is one of the hire's two people
--     by construction, and no foreign key to `accounts` needs an index of its own.
--   * `project_asks`: every request one side makes of the other, and its answer. `add` (the proposal of a new milestone),
--     `change` (new values for an agreed one, with the values it would replace, so its card can still say «من … إلى …» after it
--     lands), `remove`, `done` and `close` (the project; no milestone). One OPEN ask per milestone at a time, so a change and a
--     completion never cross; one open `close` per hire.
--   * `messages.ask_id` + `ask_step`: the request and each step of its answer is a message in the project's chat, sent by the
--     person who took the step — the owner's design D: «requests and answers are cards in the conversation». The text is a
--     plain sentence, which is what a build that predates the cards shows, and the chat list's preview; a build with the cards
--     draws the card from the ask's live state. A card is written only where an ordinary message could be (the same three
--     predicates trg_messages_insert raises on), so a step is never refused for want of a chat to show it in.
--
-- THE DOORS (definers, the app's; every one tells the other side in the same transaction):
--   milestone_propose(thread, …)        a new milestone, `proposed`, and its `add` ask              -> the other side
--   milestone_change(milestone, …)      a proposed one of mine: revised in place (its ask stays open);
--                                       an agreed one: a `change` ask (the values stay until accepted) -> the other side
--   milestone_ask(milestone, kind)      `done` or `remove` on an agreed milestone                  -> the other side
--   project_close_ask(thread)           `close` on the project                                     -> the other side
--   project_ask_answer(ask, yes, why)   the other side's answer; a «no» carries its reason          -> the asker
--   project_ask_withdraw(ask)           the asker takes an open ask back                            -> the other side
-- Only the hired pair, only while the hire is live (not completed, not cancelled), only while neither of them has left or been
-- suspended, and never across a block. While a close is asked nothing new is asked, so the warning the other side reads is the
-- whole story; answers to what was already asked still go through.
--
-- CLOSING ends the hire as request_complete (0306) does — the project `completed`, the hire's completed_at, the contractor's job
-- credit — without its old-plan refusals: the payment plan is retired in the app (owner, 18 Nov), its rows and doors stay, and
-- two people agreeing to close are not refused by a schedule neither of them can see any more. Ratings follow by themselves:
-- can_review (0389) admits both once the hire has ended. Asks still open when the project closes or is cancelled stay as they
-- are; every door refuses them (`not_live`) and the reads say the project ended.
--
-- THE OFFER'S MILESTONES. A hire (insert, or the re-hire that clears cancelled_at) on a quote with `proposed_stages` (0303) and
-- no milestones yet seeds them, `active`, `from_offer`, by the contractor: the customer accepted the offer that carried them.
-- Dates are laid end to end from the hire's day in Riyadh: each stage starts the day after the last one ends and lasts its
-- duration_days (0 counts as one day). The title (≤ 120) and the note (≤ 280) fit the columns as they are, never cut. ETL mode
-- seeds nothing: a loaded hire is history, and its plan, if any, is the old one.
--
-- NOTICES. Type `projectMilestone` (new). The tap opens the chat (target 'chat'); a hire with no chat of the pair about the
-- project keeps the project as its target. The person told is the other one of the two; nobody is told in ETL mode, and an
-- account that has left or is suspended is told nothing (it can read nothing). A new enum value is usable only inside function
-- bodies in the deploy that adds it: it appears nowhere else in this file.
--
-- LOCKS, one order for every door: the other person's account FOR SHARE (0440: a deletion or suspension still open holds it FOR
-- NO KEY UPDATE, so the liveness read after it is the one the deletion decided), then the project's row, then the hire's, both
-- FOR NO KEY UPDATE (the hire's own doors take the project before the hire: trg_application_approval, request_complete,
-- request_cancel), then the milestone's and the ask's FOR UPDATE, then — inside the card — the chat's (conversation_read_only).
-- NO KEY UPDATE, not UPDATE: a foreign-key check (KEY SHARE) from anything inserted beside them never waits.
--
-- COST. The page and the chat's top card read one hire's milestones (`milestones_engagement`, sorted as the owner asked: latest
-- start first); the cards read one hire's asks (`project_asks_engagement`). Both are bounded: 40 live milestones a hire, and a
-- meter on asking (20 an hour, 60 a day, per person).

ALTER TYPE notification_type ADD VALUE 'projectMilestone';

CREATE TABLE milestones (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  engagement_id uuid NOT NULL REFERENCES engagements ON DELETE CASCADE,
  by_contractor boolean NOT NULL,
  from_offer    boolean NOT NULL DEFAULT false,
  title         text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  details       text NOT NULL DEFAULT '' CHECK (char_length(details) <= 500),
  starts_on     date NOT NULL,
  ends_on       date NOT NULL,
  amount        numeric(12,2) NOT NULL CHECK (amount BETWEEN 0 AND 100000000),
  state         text NOT NULL DEFAULT 'proposed' CHECK (state IN ('proposed', 'active', 'done', 'dropped')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on),
  -- The offer's milestones were the contractor's.
  CHECK (by_contractor OR NOT from_offer)
);
COMMENT ON TABLE milestones IS
  '0481: a project''s milestones, keyed by its hire: proposed, active (agreed), done (confirmed by the other side) or dropped. Written by the milestone doors, by project_ask_answer and project_ask_withdraw, and by the hire''s seeding from the accepted offer (from_offer). The hire''s two people read them.';
-- THE QUERIES THIS SERVES: one hire's milestones, latest start first (the owner, 18 Nov: «latest first»), the cap's count, the
-- seeding's «none yet», and the referencing side of the hire's foreign key.
CREATE INDEX milestones_engagement ON milestones (engagement_id, starts_on DESC, created_at DESC, id DESC);
ALTER TABLE milestones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON milestones FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON milestones TO mokawlon_app;
CREATE POLICY milestones_party ON milestones FOR SELECT
  USING (EXISTS (SELECT 1 FROM engagements e
                  WHERE e.id = milestones.engagement_id AND app_account_id() IN (e.customer_id, e.contractor_id)));

CREATE TABLE project_asks (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  engagement_id uuid NOT NULL REFERENCES engagements ON DELETE CASCADE,
  milestone_id  uuid REFERENCES milestones ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('add', 'change', 'remove', 'done', 'close')),
  by_contractor boolean NOT NULL,
  state         text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'accepted', 'rejected', 'withdrawn')),
  -- A change's new values, and the values in force when it was asked.
  title         text CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 120),
  details       text CHECK (details IS NULL OR char_length(details) <= 500),
  starts_on     date,
  ends_on       date,
  amount        numeric(12,2) CHECK (amount IS NULL OR amount BETWEEN 0 AND 100000000),
  was_title     text CHECK (was_title IS NULL OR char_length(was_title) BETWEEN 1 AND 120),
  was_details   text CHECK (was_details IS NULL OR char_length(was_details) <= 500),
  was_starts_on date,
  was_ends_on   date,
  was_amount    numeric(12,2) CHECK (was_amount IS NULL OR was_amount BETWEEN 0 AND 100000000),
  -- A «no»'s reason, which the asker reads.
  reason        text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 280),
  asked_at      timestamptz NOT NULL DEFAULT now(),
  answered_at   timestamptz,
  CHECK ((kind = 'close') = (milestone_id IS NULL)),
  CHECK ((state = 'open') = (answered_at IS NULL)),
  CHECK ((state = 'rejected') = (reason IS NOT NULL)),
  CHECK ((kind = 'change') = (title IS NOT NULL AND details IS NOT NULL AND starts_on IS NOT NULL AND ends_on IS NOT NULL
                              AND amount IS NOT NULL AND was_title IS NOT NULL AND was_details IS NOT NULL
                              AND was_starts_on IS NOT NULL AND was_ends_on IS NOT NULL AND was_amount IS NOT NULL)),
  CHECK (title IS NULL OR (starts_on IS NOT NULL AND ends_on IS NOT NULL AND ends_on >= starts_on)),
  CHECK (was_title IS NULL OR (was_starts_on IS NOT NULL AND was_ends_on IS NOT NULL AND was_ends_on >= was_starts_on))
);
COMMENT ON TABLE project_asks IS
  '0481: what one side of a hire asks of the other — add, change, remove or done on a milestone, or close the project — and its answer: open, accepted, rejected (with the reason) or withdrawn. Written by the milestone doors, project_close_ask, project_ask_answer and project_ask_withdraw; the hire''s two people read it; each step is a card in their chat (messages.ask_id).';
-- THE QUERIES THESE SERVE:
--  (1) one hire's asks, newest first (the cards, the page), and the hire's foreign key      -> project_asks_engagement
--  (2) a milestone's open ask (one at a time), and the milestone's foreign key              -> project_asks_one_open
--  (3) a milestone's asks, newest first (its history line)                                  -> project_asks_milestone
--  (4) the hire's open close (one at a time)                                                -> project_asks_one_close
CREATE INDEX project_asks_engagement ON project_asks (engagement_id, asked_at DESC, id DESC);
CREATE UNIQUE INDEX project_asks_one_open ON project_asks (milestone_id) WHERE state = 'open';
CREATE INDEX project_asks_milestone ON project_asks (milestone_id, asked_at DESC, id DESC);
CREATE UNIQUE INDEX project_asks_one_close ON project_asks (engagement_id) WHERE state = 'open' AND kind = 'close';
ALTER TABLE project_asks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON project_asks FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON project_asks TO mokawlon_app;
CREATE POLICY project_asks_party ON project_asks FOR SELECT
  USING (EXISTS (SELECT 1 FROM engagements e
                  WHERE e.id = project_asks.engagement_id AND app_account_id() IN (e.customer_id, e.contractor_id)));

-- The card: the message a step of an ask is shown in. Both or neither.
ALTER TABLE messages
  ADD COLUMN ask_id uuid REFERENCES project_asks ON DELETE CASCADE,
  ADD COLUMN ask_step text CHECK (ask_step IS NULL OR ask_step IN ('asked', 'revised', 'accepted', 'rejected', 'withdrawn')),
  ADD CONSTRAINT messages_ask_has_step CHECK ((ask_id IS NULL) = (ask_step IS NULL));
-- The referencing side of the ask's foreign key; a card is the rare message, so only cards are indexed.
CREATE INDEX messages_ask ON messages (ask_id) WHERE ask_id IS NOT NULL;
GRANT SELECT (ask_id, ask_step) ON messages TO mokawlon_app;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The chat a hire's steps are shown in, and the telling
-- -------------------------------------------------------------------------------------------------------------------------------

CREATE FUNCTION engagement_chat(p_engagement uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.id FROM engagements e
    JOIN conversations c ON c.advert_kind = 'request' AND c.advert_id = e.request_id
                        AND c.party_low = least(e.customer_id, e.contractor_id)
                        AND c.party_high = greatest(e.customer_id, e.contractor_id)
   WHERE e.id = p_engagement
$$;
COMMENT ON FUNCTION engagement_chat(uuid) IS
  '0481: the chat a hire''s milestones are agreed in: the pair''s conversation about the project (advert_kind request, 0436), one by conversations_pair_advert; NULL when they have none. Called by project_ask_tell.';
REVOKE ALL ON FUNCTION engagement_chat(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- One step of an ask, told: the card in the chat, sent by the person who took the step, and the notice to the other one.
CREATE FUNCTION project_ask_tell(p_ask uuid, p_step text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); a project_asks%ROWTYPE; e engagements%ROWTYPE; v_details text; v_chat uuid; v_msg uuid;
        other uuid; by_ text; t text; q text; place_ text; why text; card_ text; head_ text; body_ text;
BEGIN
  IF app_is_etl() OR me IS NULL OR p_ask IS NULL OR p_step IS NULL THEN RETURN; END IF;
  SELECT * INTO a FROM project_asks WHERE id = p_ask;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO e FROM engagements WHERE id = a.engagement_id;
  IF me IS DISTINCT FROM e.customer_id AND me IS DISTINCT FROM e.contractor_id THEN RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  by_ := CASE WHEN me = e.contractor_id THEN 'المقاول' ELSE 'العميل' END;
  t := (SELECT m.title FROM milestones m WHERE m.id = a.milestone_id);
  q := '"' || notice_cut(coalesce(t, ''), 40) || '"';
  SELECT r.details INTO v_details FROM requests r WHERE r.id = e.request_id;
  place_ := CASE WHEN nullif(notice_cut(app_trim(coalesce(v_details, '')), 40), '') IS NULL THEN 'هذا المشروع'
                 ELSE 'مشروع "' || notice_cut(app_trim(v_details), 40) || '"' END;
  why := coalesce(a.reason, '');

  CASE a.kind || ':' || p_step
    WHEN 'add:asked' THEN
      card_ := 'طلب إضافة مرحلة: ' || t; head_ := 'مرحلة جديدة تنتظر موافقتك';
      body_ := 'أضاف ' || by_ || ' مرحلة ' || q || '. وافق عليها أو ارفضها من المحادثة.';
    WHEN 'add:revised' THEN
      card_ := 'تعديل المرحلة المقترحة: ' || t; head_ := 'عُدّلت مرحلة تنتظر موافقتك';
      body_ := 'عدّل ' || by_ || ' المرحلة المقترحة ' || q || '. راجعها ثم وافق عليها أو ارفضها من المحادثة.';
    WHEN 'add:accepted' THEN
      card_ := 'تمت الموافقة على المرحلة: ' || t; head_ := 'تمت الموافقة على المرحلة';
      body_ := 'وافق ' || by_ || ' على مرحلة ' || q || '.';
    WHEN 'add:rejected' THEN
      card_ := 'لم تتم الموافقة على المرحلة: ' || t || E'\nالسبب: ' || why; head_ := 'لم تتم الموافقة على المرحلة';
      body_ := 'رفض ' || by_ || ' مرحلة ' || q || ': ' || notice_cut(why, 120);
    WHEN 'add:withdrawn' THEN
      card_ := 'سُحب طلب المرحلة: ' || t; head_ := 'سُحب طلب مرحلة';
      body_ := 'سحب ' || by_ || ' طلب مرحلة ' || q || '.';
    WHEN 'change:asked' THEN
      card_ := 'طلب تعديل مرحلة: ' || t; head_ := 'طلب تعديل مرحلة';
      body_ := 'يطلب ' || by_ || ' تعديل مرحلة ' || q || '. وافق على التعديل أو ارفضه من المحادثة.';
    WHEN 'change:accepted' THEN
      card_ := 'تم تعديل المرحلة: ' || t; head_ := 'تمت الموافقة على التعديل';
      body_ := 'وافق ' || by_ || ' على تعديل مرحلة ' || q || '.';
    WHEN 'change:rejected' THEN
      card_ := 'لم تتم الموافقة على تعديل المرحلة: ' || t || E'\nالسبب: ' || why; head_ := 'لم تتم الموافقة على التعديل';
      body_ := 'رفض ' || by_ || ' تعديل مرحلة ' || q || ': ' || notice_cut(why, 120);
    WHEN 'change:withdrawn' THEN
      card_ := 'سُحب طلب تعديل المرحلة: ' || t; head_ := 'سُحب طلب تعديل';
      body_ := 'سحب ' || by_ || ' طلب تعديل مرحلة ' || q || '.';
    WHEN 'remove:asked' THEN
      card_ := 'طلب حذف مرحلة: ' || t; head_ := 'طلب حذف مرحلة';
      body_ := 'يطلب ' || by_ || ' حذف مرحلة ' || q || '. وافق على الحذف أو ارفضه من المحادثة.';
    WHEN 'remove:accepted' THEN
      card_ := 'حُذفت المرحلة: ' || t; head_ := 'تمت الموافقة على حذف المرحلة';
      body_ := 'وافق ' || by_ || ' على حذف مرحلة ' || q || '.';
    WHEN 'remove:rejected' THEN
      card_ := 'لم تتم الموافقة على حذف المرحلة: ' || t || E'\nالسبب: ' || why; head_ := 'لم تتم الموافقة على حذف المرحلة';
      body_ := 'رفض ' || by_ || ' حذف مرحلة ' || q || ': ' || notice_cut(why, 120);
    WHEN 'remove:withdrawn' THEN
      card_ := 'سُحب طلب حذف المرحلة: ' || t; head_ := 'سُحب طلب حذف مرحلة';
      body_ := 'سحب ' || by_ || ' طلب حذف مرحلة ' || q || '.';
    WHEN 'done:asked' THEN
      card_ := 'طلب تأكيد إنجاز مرحلة: ' || t; head_ := 'طلب تأكيد إنجاز مرحلة';
      body_ := 'يطلب ' || by_ || ' تأكيد إنجاز مرحلة ' || q || '. أكّد الإنجاز أو ارفضه من المحادثة.';
    WHEN 'done:accepted' THEN
      card_ := 'تم إنجاز المرحلة: ' || t; head_ := 'تم تأكيد إنجاز المرحلة';
      body_ := 'أكّد ' || by_ || ' إنجاز مرحلة ' || q || '.';
    WHEN 'done:rejected' THEN
      card_ := 'لم يُؤكَّد إنجاز المرحلة: ' || t || E'\nالسبب: ' || why; head_ := 'لم يُؤكَّد إنجاز المرحلة';
      body_ := 'رفض ' || by_ || ' تأكيد إنجاز مرحلة ' || q || ': ' || notice_cut(why, 120);
    WHEN 'done:withdrawn' THEN
      card_ := 'سُحب طلب تأكيد الإنجاز: ' || t; head_ := 'سُحب طلب تأكيد إنجاز';
      body_ := 'سحب ' || by_ || ' طلب تأكيد إنجاز مرحلة ' || q || '.';
    WHEN 'close:asked' THEN
      card_ := 'طلب إغلاق المشروع'; head_ := 'طلب إغلاق المشروع';
      body_ := 'يطلب ' || by_ || ' إغلاق ' || place_ || '. الإغلاق نهائي ولا يمكن التراجع عنه. أكّد أو ارفض من المحادثة.';
    WHEN 'close:accepted' THEN
      card_ := 'تم إغلاق المشروع'; head_ := 'تم إغلاق المشروع';
      body_ := 'وافق ' || by_ || ' على إغلاق ' || place_ || '. يمكنك الآن تقييم الطرف الآخر من المحادثة.';
    WHEN 'close:rejected' THEN
      card_ := 'لم تتم الموافقة على إغلاق المشروع' || E'\nالسبب: ' || why; head_ := 'لم تتم الموافقة على إغلاق المشروع';
      body_ := 'رفض ' || by_ || ' إغلاق ' || place_ || ': ' || notice_cut(why, 120);
    WHEN 'close:withdrawn' THEN
      card_ := 'سُحب طلب إغلاق المشروع'; head_ := 'سُحب طلب إغلاق المشروع';
      body_ := 'سحب ' || by_ || ' طلب إغلاق ' || place_ || '.';
    ELSE
      RAISE EXCEPTION 'no words for this step' USING ERRCODE = '22023', CONSTRAINT = 'ask_step_known';
  END CASE;

  v_chat := engagement_chat(e.id);
  -- The card only where an ordinary message could be sent: trg_messages_insert's three refusals, asked the same way.
  IF v_chat IS NOT NULL AND NOT conversation_blocked(v_chat) AND NOT conversation_other_gone(v_chat)
     AND NOT conversation_read_only(v_chat) THEN
    INSERT INTO messages (conversation_id, sender_id, text, ask_id, ask_step)
    VALUES (v_chat, me, card_, a.id, p_step) RETURNING id INTO v_msg;
    PERFORM pg_notify('realtime', json_build_object('t', 'message', 'conv', v_chat, 'id', v_msg)::text);
  END IF;
  IF account_is_live(other) THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (other, 'projectMilestone', head_, body_,
            CASE WHEN v_chat IS NULL THEN 'request' ELSE 'chat' END::notification_target, coalesce(v_chat, e.request_id),
            me, false);
  END IF;
END $$;
COMMENT ON FUNCTION project_ask_tell(uuid, text) IS
  '0481: one step of an ask (asked, revised, accepted, rejected, withdrawn), told: its card in the hire''s chat, sent by the caller, where an ordinary message could be sent; and the projectMilestone notice to the other one of the two, while they are live, opening that chat (the project when there is none). Nothing in ETL mode. Called by the six milestone doors.';
REVOKE ALL ON FUNCTION project_ask_tell(uuid, text) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- A milestone's fields, as a form sends them: the outcome that refuses them, or NULL when they are fine.
CREATE FUNCTION milestone_fields_refusal(p_title text, p_details text, p_starts_on date, p_ends_on date, p_amount numeric)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
BEGIN
  IF p_title IS NULL OR app_trim(regexp_replace(p_title, '\s+', ' ', 'g')) = ''
     OR char_length(app_trim(regexp_replace(p_title, '\s+', ' ', 'g'))) > 120 THEN RETURN 'bad_title'; END IF;
  IF p_details IS NOT NULL AND char_length(app_trim(p_details)) > 500 THEN RETURN 'bad_details'; END IF;
  IF p_starts_on IS NULL OR p_ends_on IS NULL
     OR p_starts_on < today - 3660 OR p_ends_on > today + 3660 THEN RETURN 'bad_dates'; END IF;
  IF p_starts_on IS NOT NULL AND p_ends_on IS NOT NULL AND p_ends_on < p_starts_on THEN RETURN 'dates_reversed'; END IF;
  IF p_amount IS NULL OR p_amount < 0 OR p_amount > 100000000 THEN RETURN 'bad_amount'; END IF;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION milestone_fields_refusal(text, text, date, date, numeric) IS
  '0481: the one check of a milestone''s fields, for milestone_propose and milestone_change: a title of 1 to 120 code points once trimmed and its whitespace folded, details of at most 500, both dates within ten years of today in Riyadh and the end not before the start, an amount from 0 to 100,000,000. Returns the refusal, or NULL.';
REVOKE ALL ON FUNCTION milestone_fields_refusal(text, text, date, date, numeric) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The doors
-- -------------------------------------------------------------------------------------------------------------------------------

CREATE FUNCTION milestone_propose(p_thread uuid, p_title text, p_details text, p_starts_on date, p_ends_on date,
                                  p_amount numeric, OUT outcome text, OUT milestone uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); v_req uuid; lo uuid; hi uuid; e engagements%ROWTYPE; other uuid; v_ask uuid; why text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  milestone := NULL;
  -- The project's chat of the two, and the hire it is about: one answer for none of these. A pair has ONE hire row per project
  -- (UNIQUE (request_id, contractor_id); a re-hire reuses it), so a closed or cancelled one is found too, and answers not_live.
  SELECT c.advert_id, c.party_low, c.party_high INTO v_req, lo, hi
    FROM conversations c WHERE c.id = p_thread AND c.advert_kind = 'request';
  IF NOT FOUND OR me NOT IN (lo, hi) THEN outcome := 'unknown'; RETURN; END IF;
  SELECT x.* INTO e FROM engagements x
   WHERE x.request_id = v_req
     AND least(x.customer_id, x.contractor_id) = lo AND greatest(x.customer_id, x.contractor_id) = hi;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  why := milestone_fields_refusal(p_title, p_details, p_starts_on, p_ends_on, p_amount);
  IF why IS NOT NULL THEN outcome := why; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = other FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(other) THEN outcome := 'other_gone'; RETURN; END IF;
  IF blocked_between(me, other) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM project_asks k WHERE k.engagement_id = e.id AND k.kind = 'close' AND k.state = 'open') THEN
    outcome := 'closing'; RETURN;
  END IF;
  IF (SELECT count(*) FROM milestones m WHERE m.engagement_id = e.id AND m.state <> 'dropped') >= 40 THEN
    outcome := 'too_many'; RETURN;
  END IF;
  -- The meter LAST: a refusal above spent nothing.
  IF NOT rate_limit_take('project_ask', me::text, 20, interval '1 hour', 60) THEN outcome := 'rate_limited'; RETURN; END IF;
  INSERT INTO milestones (engagement_id, by_contractor, title, details, starts_on, ends_on, amount)
  VALUES (e.id, me = e.contractor_id, app_trim(regexp_replace(p_title, '\s+', ' ', 'g')), app_trim(coalesce(p_details, '')),
          p_starts_on, p_ends_on, round(p_amount, 2))
  RETURNING id INTO milestone;
  INSERT INTO project_asks (engagement_id, milestone_id, kind, by_contractor)
  VALUES (e.id, milestone, 'add', me = e.contractor_id) RETURNING id INTO v_ask;
  PERFORM project_ask_tell(v_ask, 'asked');
  outcome := 'proposed';
END $$;
REVOKE ALL ON FUNCTION milestone_propose(uuid, text, text, date, date, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION milestone_propose(uuid, text, text, date, date, numeric) TO mokawlon_app;

-- A milestone of mine still proposed is revised in place, its proposal still waiting; an agreed one gets a change ask, and keeps
-- its values until the other side accepts it.
CREATE FUNCTION milestone_change(p_milestone uuid, p_title text, p_details text, p_starts_on date, p_ends_on date,
                                 p_amount numeric, OUT outcome text, OUT ask uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); m milestones%ROWTYPE; e engagements%ROWTYPE; other uuid; why text;
        v_title text; v_details text; v_amount numeric;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  ask := NULL;
  SELECT x.* INTO e FROM milestones y JOIN engagements x ON x.id = y.engagement_id
   WHERE y.id = p_milestone AND me IN (x.customer_id, x.contractor_id);
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  why := milestone_fields_refusal(p_title, p_details, p_starts_on, p_ends_on, p_amount);
  IF why IS NOT NULL THEN outcome := why; RETURN; END IF;
  v_title := app_trim(regexp_replace(p_title, '\s+', ' ', 'g'));
  v_details := app_trim(coalesce(p_details, ''));
  v_amount := round(p_amount, 2);
  PERFORM 1 FROM accounts WHERE id = other FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  SELECT y.* INTO m FROM milestones y WHERE y.id = p_milestone FOR UPDATE;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(other) THEN outcome := 'other_gone'; RETURN; END IF;
  IF blocked_between(me, other) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM project_asks k WHERE k.engagement_id = e.id AND k.kind = 'close' AND k.state = 'open') THEN
    outcome := 'closing'; RETURN;
  END IF;
  IF m.state = 'proposed' THEN
    -- Only its proposer revises a proposal; the other side answers it.
    IF m.by_contractor IS DISTINCT FROM (me = e.contractor_id) THEN outcome := 'not_yours'; RETURN; END IF;
  ELSIF m.state = 'active' THEN
    IF EXISTS (SELECT 1 FROM project_asks k WHERE k.milestone_id = m.id AND k.state = 'open') THEN
      outcome := 'open_ask'; RETURN;
    END IF;
  ELSE
    outcome := 'not_active'; RETURN;
  END IF;
  IF (m.title, m.details, m.starts_on, m.ends_on, m.amount) = (v_title, v_details, p_starts_on, p_ends_on, v_amount) THEN
    outcome := 'unchanged'; RETURN;
  END IF;
  IF NOT rate_limit_take('project_ask', me::text, 20, interval '1 hour', 60) THEN outcome := 'rate_limited'; RETURN; END IF;
  IF m.state = 'proposed' THEN
    UPDATE milestones SET title = v_title, details = v_details, starts_on = p_starts_on, ends_on = p_ends_on, amount = v_amount
     WHERE id = m.id;
    SELECT k.id INTO ask FROM project_asks k WHERE k.milestone_id = m.id AND k.state = 'open';
    PERFORM project_ask_tell(ask, 'revised');
    outcome := 'revised';
  ELSE
    INSERT INTO project_asks (engagement_id, milestone_id, kind, by_contractor, title, details, starts_on, ends_on, amount,
                              was_title, was_details, was_starts_on, was_ends_on, was_amount)
    VALUES (e.id, m.id, 'change', me = e.contractor_id, v_title, v_details, p_starts_on, p_ends_on, v_amount,
            m.title, m.details, m.starts_on, m.ends_on, m.amount)
    RETURNING id INTO ask;
    PERFORM project_ask_tell(ask, 'asked');
    outcome := 'asked';
  END IF;
END $$;
REVOKE ALL ON FUNCTION milestone_change(uuid, text, text, date, date, numeric) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION milestone_change(uuid, text, text, date, date, numeric) TO mokawlon_app;

-- «تم الإنجاز؟» or «حذف المرحلة» on an agreed milestone: the other side confirms it.
CREATE FUNCTION milestone_ask(p_milestone uuid, p_kind text, OUT outcome text, OUT ask uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); m milestones%ROWTYPE; e engagements%ROWTYPE; other uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  ask := NULL;
  IF p_kind IS NULL OR p_kind NOT IN ('done', 'remove') THEN
    RAISE EXCEPTION 'a milestone is asked to be done or removed' USING ERRCODE = '22023', CONSTRAINT = 'ask_kind_known';
  END IF;
  SELECT x.* INTO e FROM milestones y JOIN engagements x ON x.id = y.engagement_id
   WHERE y.id = p_milestone AND me IN (x.customer_id, x.contractor_id);
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  PERFORM 1 FROM accounts WHERE id = other FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  SELECT y.* INTO m FROM milestones y WHERE y.id = p_milestone FOR UPDATE;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(other) THEN outcome := 'other_gone'; RETURN; END IF;
  IF blocked_between(me, other) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM project_asks k WHERE k.engagement_id = e.id AND k.kind = 'close' AND k.state = 'open') THEN
    outcome := 'closing'; RETURN;
  END IF;
  IF m.state <> 'active' THEN outcome := 'not_active'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM project_asks k WHERE k.milestone_id = m.id AND k.state = 'open') THEN
    outcome := 'open_ask'; RETURN;
  END IF;
  IF NOT rate_limit_take('project_ask', me::text, 20, interval '1 hour', 60) THEN outcome := 'rate_limited'; RETURN; END IF;
  INSERT INTO project_asks (engagement_id, milestone_id, kind, by_contractor)
  VALUES (e.id, m.id, p_kind, me = e.contractor_id) RETURNING id INTO ask;
  PERFORM project_ask_tell(ask, 'asked');
  outcome := 'asked';
END $$;
REVOKE ALL ON FUNCTION milestone_ask(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION milestone_ask(uuid, text) TO mokawlon_app;

-- «إغلاق المشروع»: either side asks, the other confirms.
CREATE FUNCTION project_close_ask(p_thread uuid, OUT outcome text, OUT ask uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); v_req uuid; lo uuid; hi uuid; e engagements%ROWTYPE; other uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  ask := NULL;
  SELECT c.advert_id, c.party_low, c.party_high INTO v_req, lo, hi
    FROM conversations c WHERE c.id = p_thread AND c.advert_kind = 'request';
  IF NOT FOUND OR me NOT IN (lo, hi) THEN outcome := 'unknown'; RETURN; END IF;
  SELECT x.* INTO e FROM engagements x
   WHERE x.request_id = v_req
     AND least(x.customer_id, x.contractor_id) = lo AND greatest(x.customer_id, x.contractor_id) = hi;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  PERFORM 1 FROM accounts WHERE id = other FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(other) THEN outcome := 'other_gone'; RETURN; END IF;
  IF blocked_between(me, other) THEN outcome := 'blocked'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM project_asks k WHERE k.engagement_id = e.id AND k.kind = 'close' AND k.state = 'open') THEN
    outcome := 'closing'; RETURN;
  END IF;
  IF NOT rate_limit_take('project_ask', me::text, 20, interval '1 hour', 60) THEN outcome := 'rate_limited'; RETURN; END IF;
  INSERT INTO project_asks (engagement_id, kind, by_contractor) VALUES (e.id, 'close', me = e.contractor_id)
  RETURNING id INTO ask;
  PERFORM project_ask_tell(ask, 'asked');
  outcome := 'asked';
END $$;
REVOKE ALL ON FUNCTION project_close_ask(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION project_close_ask(uuid) TO mokawlon_app;

-- The other side's answer to any ask. A «no» carries its reason, which the asker reads.
CREATE FUNCTION project_ask_answer(p_ask uuid, p_accept boolean, p_reason text, OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); a project_asks%ROWTYPE; e engagements%ROWTYPE; asker uuid; v_reason text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  SELECT x.* INTO e FROM project_asks k JOIN engagements x ON x.id = k.engagement_id
   WHERE k.id = p_ask AND me IN (x.customer_id, x.contractor_id);
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask;
  -- Whoever asked does not answer.
  IF a.by_contractor = (me = e.contractor_id) THEN outcome := 'yours'; RETURN; END IF;
  asker := CASE WHEN a.by_contractor THEN e.contractor_id ELSE e.customer_id END;
  IF NOT p_accept THEN
    v_reason := app_trim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
    IF v_reason = '' THEN outcome := 'reason_required'; RETURN; END IF;
    IF char_length(v_reason) > 280 THEN outcome := 'reason_too_long'; RETURN; END IF;
  END IF;
  PERFORM 1 FROM accounts WHERE id = asker FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  PERFORM 1 FROM milestones y WHERE y.id = a.milestone_id FOR UPDATE;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask FOR UPDATE;
  IF a.state <> 'open' THEN outcome := 'not_open'; RETURN; END IF;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  IF NOT account_is_live(asker) THEN outcome := 'other_gone'; RETURN; END IF;
  IF blocked_between(me, asker) THEN outcome := 'blocked'; RETURN; END IF;
  IF NOT p_accept THEN
    UPDATE project_asks SET state = 'rejected', reason = v_reason, answered_at = now() WHERE id = a.id;
    IF a.kind = 'add' THEN UPDATE milestones SET state = 'dropped' WHERE id = a.milestone_id; END IF;
    PERFORM project_ask_tell(a.id, 'rejected');
    outcome := 'rejected'; RETURN;
  END IF;
  CASE a.kind
    WHEN 'add' THEN UPDATE milestones SET state = 'active' WHERE id = a.milestone_id AND state = 'proposed';
    WHEN 'change' THEN
      UPDATE milestones SET title = a.title, details = a.details, starts_on = a.starts_on, ends_on = a.ends_on, amount = a.amount
       WHERE id = a.milestone_id AND state = 'active';
    WHEN 'remove' THEN UPDATE milestones SET state = 'dropped' WHERE id = a.milestone_id AND state = 'active';
    WHEN 'done' THEN UPDATE milestones SET state = 'done' WHERE id = a.milestone_id AND state = 'active';
    WHEN 'close' THEN
      -- request_complete's three writes (0306), for a close both sides agreed.
      UPDATE requests SET status = 'completed', completed_at = coalesce(completed_at, now())
       WHERE id = e.request_id AND status = 'inProgress';
      UPDATE engagements SET completed_at = coalesce(completed_at, now()) WHERE id = e.id AND cancelled_at IS NULL;
      INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title, completed_at, engagement_id)
      SELECT e.contractor_id, job_key(e.request_id),
             left(coalesce((SELECT t.label FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
                             WHERE rt.request_id = e.request_id ORDER BY rt.ordinal LIMIT 1), 'مشروع'), 200),
             now(), e.id
       WHERE EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = e.contractor_id)
      ON CONFLICT (account_id, legacy_job_id) DO NOTHING;
  END CASE;
  UPDATE project_asks SET state = 'accepted', answered_at = now() WHERE id = a.id;
  PERFORM project_ask_tell(a.id, 'accepted');
  outcome := 'accepted';
END $$;
REVOKE ALL ON FUNCTION project_ask_answer(uuid, boolean, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION project_ask_answer(uuid, boolean, text) TO mokawlon_app;

-- The asker takes an open ask back; a proposal taken back drops its milestone.
CREATE FUNCTION project_ask_withdraw(p_ask uuid, OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); a project_asks%ROWTYPE; e engagements%ROWTYPE; other uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  SELECT x.* INTO e FROM project_asks k JOIN engagements x ON x.id = k.engagement_id
   WHERE k.id = p_ask AND me IN (x.customer_id, x.contractor_id);
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask;
  -- Only whoever asked: to the other side it is not theirs to take back (one answer, as for not there).
  IF a.by_contractor IS DISTINCT FROM (me = e.contractor_id) THEN outcome := 'unknown'; RETURN; END IF;
  other := CASE WHEN me = e.customer_id THEN e.contractor_id ELSE e.customer_id END;
  PERFORM 1 FROM accounts WHERE id = other FOR SHARE;
  PERFORM 1 FROM requests WHERE id = e.request_id FOR NO KEY UPDATE;
  SELECT x.* INTO e FROM engagements x WHERE x.id = e.id FOR NO KEY UPDATE;
  PERFORM 1 FROM milestones y WHERE y.id = a.milestone_id FOR UPDATE;
  SELECT k.* INTO a FROM project_asks k WHERE k.id = p_ask FOR UPDATE;
  IF a.state <> 'open' THEN outcome := 'not_open'; RETURN; END IF;
  IF e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL THEN outcome := 'not_live'; RETURN; END IF;
  UPDATE project_asks SET state = 'withdrawn', answered_at = now() WHERE id = a.id;
  IF a.kind = 'add' THEN UPDATE milestones SET state = 'dropped' WHERE id = a.milestone_id; END IF;
  PERFORM project_ask_tell(a.id, 'withdrawn');
  outcome := 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION project_ask_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION project_ask_withdraw(uuid) TO mokawlon_app;

-- -------------------------------------------------------------------------------------------------------------------------------
-- The offer's milestones become the project's first ones
-- -------------------------------------------------------------------------------------------------------------------------------

CREATE FUNCTION trg_engagement_seeds_milestones() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE day0 date;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  IF NEW.application_id IS NULL OR NEW.cancelled_at IS NOT NULL OR NEW.completed_at IS NOT NULL THEN RETURN NULL; END IF;
  -- An update seeds only on a re-hire: the one that clears cancelled_at.
  IF TG_OP = 'UPDATE' AND OLD.cancelled_at IS NULL THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM milestones m WHERE m.engagement_id = NEW.id) THEN RETURN NULL; END IF;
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
  '0481: a hire (insert, or the re-hire that clears cancelled_at) on a quote with proposed_stages, and no milestones yet, seeds them: active, from_offer, by the contractor, dated end to end from the hire''s day in Riyadh (duration 0 = one day). Nothing in ETL mode.';
REVOKE ALL ON FUNCTION trg_engagement_seeds_milestones() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER engagement_seeds_milestones AFTER INSERT OR UPDATE OF cancelled_at ON engagements
  FOR EACH ROW EXECUTE FUNCTION trg_engagement_seeds_milestones();
