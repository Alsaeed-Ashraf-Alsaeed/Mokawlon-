-- Up Migration
-- منصة مقاولون — 0513: an offer sets its missing price and period once («حدد السعر»), updates its details within bounds («تحديث التفاصيل»), and mends its agreed amounts once; each leaves a step both sides read, and tells the other side.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand: «the offer should be done once and the edit should be in the offer card only». An offer is SENT once
-- (0512 and the batch after it); what a contractor may do to it afterwards is three small doors on the offer card, none of them a round of
-- the price talk, all of them the contractor's alone. This is batch B4a of that plan (.git/mokawlon-2a/offrw-plan/PLAN-v2.md §13.1 B4 with
-- §14's and DECISIONS-v3's changes: no start-date field in «تحديث التفاصيل», and the schedule talk is the batch after this one). ADDITIVE: no
-- existing door is restated, nothing existing is refused by it, and an old build, which knows none of this, is not changed.
--
-- 1. offer_changes — the log of what a contractor did to a SENT offer outside the price talk, one row per step the path draws. Three kinds:
--      priced   «حدد السعر» (what was missing: the price, the period, and the milestones and parts written with them);
--      details  «تحديث التفاصيل» (the message, the warranty, the milestones' and the parts' NAMES);
--      resplit  the one amounts-only re-split of an AGREED offer whose milestones or parts do not add up to the agreed price (case 8.2).
--    New values only, plus (details rows) `before`: what each field the row changed was before the row's FIRST save, so a change and a change back
--    inside one merge window cancel FOR THE PARTIES (case 5.5): the row says nothing any more, and the path draws nothing. The row is not DELETED: it is
--    marked `void` and kept (the review of this batch, HIGH-1: «every message it ever carried», the plan's MD3 and §5.3, is a moderator's evidence, and a message
--    the customer was pushed about and could read must not vanish because it was changed back). A void row is read by a moderator and by nobody else (the parties'
--    policy asks `NOT void`, and `changesOf` asks it again). Written by the three doors below and by nobody else: the app role holds SELECT only, behind two
--    policies (the quote's two parties, a void row excepted, and a moderator); a rival contractor reads none. ordinal 1..22 = at most twenty details rows,
--    one priced, one resplit: THE CAP COUNTS DETAILS ROWS ONLY, so «حدد السعر» and the re-split always have room (case 2.4), AND A VOID ROW COUNTS: it is a row,
--    and a cap that did not count it would let a change and a change back, six times a day at the meter, grow the table without end. No index beyond the key: the key is the
--    foreign key's referencing side and the order every reader asks for (the quote_price_lines pattern). message is at most 500 code points, THE
--    ONE LIMIT of the offer's message at every door (the lead's ruling, 23 Nov 2026: 0512's API refuses more at a first send); the column of
--    `applications` keeps 0040's 1000 (a loaded offer may carry that much and a CHECK would refuse every UPDATE of its row), so a legacy long
--    message is untouched by any save that does not send a message.
--
-- 2. offer_edit_lock(request) — the three doors' common first step, ONE place for the lock order and the refusals every one of them shares:
--    the caller's own quote on the project is READ unlocked (only to find what to lock; no quote of theirs is the one answer `quote_is_yours`, so
--    no door can be asked which projects exist, and a contractor with no quote locks nobody's row), then THE PROJECT FOR UPDATE, then THE QUOTE
--    FOR UPDATE (0512's order; the hire and the refusal take the same two the same way), and only then the state: a quote no longer pending
--    (`quote_negotiable`; core says which way it closed), a project that takes no offers (`project_open`: open, not deleted, its customer visible)
--    and a block between the pair (`offer_blocked`). It asks NAFATH FIRST, nafath_gate() (0498: 42501 `nafath_required`, as the round door and the visit door), so
--    the database says it whichever way a door is reached; core asks it first too (the review's MEDIUM-4). An invoker, granted to nobody: only the three definers below reach it, and it runs as their owner,
--    which is what lets it take a row lock the app role's own SELECT … FOR UPDATE could not (under `requests_own` it locks nothing: 0512 measured it).
--    Every list a door writes is written AFTER both locks.
--
-- 3. quote_price_set(request, price, mode, lines, starts_on, ends_on, stages) — «حدد السعر». For an offer sent with its price or its period blank
--    (a price after a site visit): AT LEAST ONE of the price and the dates is missing, else `already_priced`; EVERY MISSING DIMENSION IS SET IN THE ONE
--    CALL (a missing price is `set_price_required`, missing dates are `period_incomplete`), so there is exactly one `priced` row and the offer cannot be
--    priced half-way and again; a value that exists is never changed here (`already_priced`: the price talk's «سعر جديد» changes a price, and a period is
--    the schedule's). It is once BY ITS ROW as well as by its values: a `priced` row that exists is `already_priced` whatever the offer reads (the deployed D13
--    re-file, live until B3, can put a price back to zero, and a second row would break the ordinal count and tell the customer twice: the review's MEDIUM-3).
--    «Period blank» is NO DATES (a length-only offer of 0501's day, `duration_days` > 0 and no dates, may be given dates; the length
--    follows them: case 2.5), and a price is blank at zero. A waiting counter on a priceless offer holds the price: `round_open`. WHERE THE PRICE STANDS THE
--    MONEY SPLIT STANDS (the owner, Q11: the customer approves the money; the review's HIGH-2): `proposedStages`, when sent, is the offer's own key set with each
--    key's current amount, title and note, and only the end dates are new (stages_changed; round_open while a counter waits); the list written is the stored one
--    with those dates, never the caller's, so no title, note or amount can ride in. Where the price is blank the list is the caller's, and `stages` is in `changed`
--    for any list written, an empty one too, and the notice says so. Writes the quote's
--    price, mode, `filed_price` (the price as SENT: the price set here is it), the period (`duration_days` follows by 0501's trigger), the lines through
--    quote_price_lines_set and the milestones through quote_stages_set (the doors that already own those tables, nested), then the terms are checked ONCE,
--    inside the door, so a refused call has written and told nothing: quote_terms_check(quote, DATES = this call set the period, AMOUNTS = this call set
--    the price). The start-date rule is asked ONLY of dates this call set (the review's 2.1: a past start the contractor did not touch never refuses the
--    price), and the lines' sum only of a call that set the price (the review of 0512's HIGH-1: never ask a call what it cannot fix). A period set on an
--    offer with milestones needs every milestone dated in the call (`stages_undated`, the check's own rule). NOT A ROUND: it writes no negotiation_rounds
--    row, never moves `negotiation`, and the talk keeps its nineteen counters. Tells the customer, once, in the same transaction.
--
-- 4. quote_details_set(request, message, warranty, stage_titles, line_labels) — «تحديث التفاصيل». Each field optional; amounts, dates and prices are not
--    here (the owner, 23 Nov 2026: the start date is the schedule's, not a detail). The message is 10..500 code points after app_trim (`message_short`,
--    `message_long`) and is checked only when it is SENT; the warranty is at most 120 (it may clear); the milestones' names are the offer's whole key set
--    with a name each (`stages_changed`, `stage_unnamed`); the parts' names its whole set of places (`lines_changed`, `line_unnamed`), and an offer with no
--    line rows (the old four-way cost_* shape) ignores them (case 2.7). A save that changes nothing is `nothing_changed`. Not blocked by an open round or an
--    agreement (the offer's words are not its price). Bounds: 20 details rows (`details_full`), 4 an hour and 12 a day per offer (`details_limit`, the
--    meter charged only for a save that happens). A save MERGES into the latest VISIBLE row (a void one is not a step) when, and only when, that row is a details
--    row, is under fifteen minutes old, no round was filed after it, and no visit's moment falls between the row's and now (the path sorts a visit by its own
--    moment, so a merge that moves the row to now leaps over exactly the visit whose moment is in between: cases 8.4 and 9.4; a booked visit still to come is
--    not leapt over, and does not stop a merge: the review's LOW-6); on a merge a field that is back at the value it had before the row's first save is dropped,
--    and a row left with no field is made VOID, not deleted (case 5.5; the notices already sent stand). Titles, warranty and parts' names are compared TRIMMED on
--    both sides, as the message is (LOW-7: «ضمان سنة » stored and «ضمان سنة» sent is nothing). EVERY save tells the customer, once, in the same transaction,
--    naming what THIS save changed (no dedupe: the owner's rule of 12 Nov), so at most four notices an hour.
--
-- 4b. offer_message_log(application_id, ordinal, message, at) — EVERY MESSAGE the offer's contractor wrote through «تحديث التفاصيل», in order: a save that changes the
--    message appends the message it wrote, so A → B → A and A → B → C leave B for a moderator whatever the merge did to the row the customers saw (the review's HIGH-1;
--    the original, before the first save, is in the first details row's `before`, void or not). MODERATOR-ONLY: the table has one policy, `app_is_moderator()`, and no
--    party policy at all, so the offer's contractor, its customer, a rival and an account that has left read nothing from it by a SELECT of their own; a column
--    grant could not say it (a moderator reads as the same database role as everyone). BOUNDED: sixty entries an offer, five days of the meter's twelve a day, and
--    the sixty-first message change is refused `details_full` (the existing sentence), because evidence is refused room before it is overwritten; a save that
--    changes only a warranty or a name is not a message and is not asked. The meter still counts every save; the entry's own size is the message's (500 code points).
--
-- 5. quote_amounts_resplit(request, stage_amounts, line_amounts) — the one amounts-only re-split of an AGREED offer (case 8.2): a pending offer whose latest
--    round is an acceptance and whose milestones, or whose parts (in parts mode), do not add up to the agreed price (a loaded offer, or one a customer
--    accepted at a price its milestones had not followed: the customer cannot mend that, 0512 stopped refusing him for it, and until now nobody could).
--    The contractor sends the new amounts by key and by place, exactly 0512's lists; only `amount` is written; both sums must equal the agreed price
--    afterwards (`stages_mismatch`, `lines_mismatch`, `stage_unpriced`). No round, no new price, never twice (`already_resplit`), tells the customer.
--
-- NOT BUILT, ON PURPOSE (the builder's call, the lead's to confirm, with the evidence in .git/mokawlon-2a/offrw-plan/b4/probe-pending-count-deadlock.out): THE MAINTAINED
-- `requests.pending_offers_count`. The plan asked for a counter kept by a trigger on every `applications.status` change. That trigger UPDATEs the project's row, and
-- two of the writers of that status take the QUOTE and never the project: `application_withdraw` (0307) and `account_delete` (0428 … 0454, one
-- statement over every pending quote of the leaver). A withdrawal holds its quote and then waits for the project, while a refusal or a round holds the
-- project and waits for the quote: 40P01, a 500 (measured: the probe's withdrawal and a customer's refusal, 40P01 with the trigger, a named refusal
-- without it). The cure is to restate both writers to take the project first, and `account_delete` is a six-hundred-line definer restated five times:
-- not a thing to touch for a label. «N عروض بانتظار قرارك» reads `pendingOffersCount` instead, COUNTED by a function of its own (core's pendingOffersOf: one
-- grouped query for the page, composed by the owner's two routes), of the OPEN projects only (a project the customer closed shows none: the hire answers
-- `not_open`), so there is nothing to maintain, backfill or load, and it cannot go stale. The wire field is the one the plan names. (The plan the app role gets is
-- measured in core's comment on that function: row security, not the index the owner's plan uses, decides it.)
--
-- NOTICES: the customer, in the same transaction as the step, each time; the person who acted, a deleted account and ETL mode are told nothing.
-- Every notice carries the offer's id (`notifications.application_id`, 0512). COST: a call reads the quote, its project, its two lists (at most twelve and
-- twenty rows) and its change rows (at most twenty-two) by their keys, writes one change row, and takes one meter row for the details; nothing else.

CREATE TABLE offer_changes (
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  ordinal   smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 22),
  kind      text NOT NULL CHECK (kind IN ('priced', 'details', 'resplit')),
  changed   text[] NOT NULL,
  at        timestamptz NOT NULL,
  price     numeric(12,2) CHECK (price > 0 AND price <= 100000000),
  starts_on date,
  ends_on   date,
  message   text CHECK (char_length(message) <= 500),
  warranty  text CHECK (char_length(warranty) <= 120),
  before    jsonb CHECK (octet_length(before::text) <= 20000),
  -- A details row a change and a change back left empty: kept for a moderator, hidden from the parties, still a row for the cap and the ordinals.
  void      boolean NOT NULL DEFAULT false,
  PRIMARY KEY (application_id, ordinal),
  CONSTRAINT offer_changes_void_details CHECK (NOT void OR kind = 'details'),
  -- «حدد السعر»: what was missing and is now set; the columns hold exactly what `changed` names.
  CONSTRAINT offer_changes_priced CHECK (kind <> 'priced' OR (
        changed <@ ARRAY['price', 'period', 'stages', 'lines']::text[] AND cardinality(changed) BETWEEN 1 AND 4
    AND ('price' = ANY(changed)) = (price IS NOT NULL)
    AND ('period' = ANY(changed)) = (starts_on IS NOT NULL) AND (starts_on IS NULL) = (ends_on IS NULL)
    AND message IS NULL AND warranty IS NULL AND before IS NULL)),
  -- «تحديث التفاصيل»: the new message and the new warranty when they are in `changed`; `before` always, the values before the row's first save.
  CONSTRAINT offer_changes_details CHECK (kind <> 'details' OR (
        changed <@ ARRAY['message', 'warranty', 'stage_titles', 'line_labels']::text[] AND cardinality(changed) BETWEEN 1 AND 4
    AND ('message' = ANY(changed)) = (message IS NOT NULL)
    AND ('warranty' = ANY(changed)) = (warranty IS NOT NULL)
    AND price IS NULL AND starts_on IS NULL AND ends_on IS NULL AND before IS NOT NULL)),
  -- the one re-split of an agreed offer: the agreed price it was made at, and which lists it re-split.
  CONSTRAINT offer_changes_resplit CHECK (kind <> 'resplit' OR (
        changed <@ ARRAY['stages', 'lines']::text[] AND cardinality(changed) BETWEEN 1 AND 2
    AND price IS NOT NULL AND starts_on IS NULL AND ends_on IS NULL
    AND message IS NULL AND warranty IS NULL AND before IS NULL))
);
COMMENT ON TABLE offer_changes IS
  '0513: what a contractor did to a SENT offer outside the price talk, one row per step the path draws: priced («حدد السعر», once), details («تحديث التفاصيل», at most twenty rows, merged inside fifteen minutes) and resplit (the one amounts-only re-split of an agreed offer). New values only; `before` holds what each field of a details row was before the row''s first save. Written by quote_price_set, quote_details_set and quote_amounts_resplit alone; read by the offer''s contractor, its project''s customer and moderators.';
COMMENT ON COLUMN offer_changes.at IS
  '0513: clock_timestamp() read AFTER the locks, so a door that waited behind a hire is written after what it waited for; the path sorts by (at, kind, ordinal).';
COMMENT ON COLUMN offer_changes.void IS
  '0513 (the review''s HIGH-1): a details row whose every field a change back cancelled. It keeps what it said at its last save (the message the customer read, and `before`) for a moderator, is hidden from the parties by the policy and by changesOf, is never merged into, and counts toward the cap of twenty details rows and toward the ordinals.';
COMMENT ON COLUMN offer_changes.before IS
  '0513: details rows only: the value each field in `changed` had before this row''s first save (message, warranty, stage_titles as {stageKey: title}, line_labels as [label …]). A field that comes back to it inside the merge window is dropped from the row; a moderator reads every message the offer carried through it.';
ALTER TABLE offer_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON offer_changes FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON offer_changes TO mokawlon_app;
-- The audience of the quote itself (quote_price_lines' shape, 0501): the contractor, the project's customer, and a moderator; a rival reads none. A VOID row is
-- the moderator's alone.
CREATE POLICY offer_changes_party ON offer_changes FOR SELECT
  USING (NOT void AND EXISTS (SELECT 1 FROM applications a JOIN requests q ON q.id = a.request_id
                  WHERE a.id = offer_changes.application_id
                    AND (a.contractor_id = app_account_id() OR q.customer_id = app_account_id())));
CREATE POLICY offer_changes_moderator ON offer_changes FOR SELECT
  USING (app_is_moderator());

-- (1b) The messages the contractor wrote, kept for the moderators. One policy and no other: nobody who is a party to the offer reads a row of it.
CREATE TABLE offer_message_log (
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  ordinal   smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 60),
  message   text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  at        timestamptz NOT NULL,
  PRIMARY KEY (application_id, ordinal)
);
COMMENT ON TABLE offer_message_log IS
  '0513 (the review''s HIGH-1; the plan''s MD3): every message the offer''s contractor wrote through «تحديث التفاصيل», in order, whatever a change back did to the row the parties see. Moderator-only (its one policy is app_is_moderator()); at most sixty an offer, five days of the meter''s twelve a day, the sixty-first message change refused details_full. Written by quote_details_set alone.';
ALTER TABLE offer_message_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON offer_message_log FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON offer_message_log TO mokawlon_app;
CREATE POLICY offer_message_log_moderator ON offer_message_log FOR SELECT
  USING (app_is_moderator());

-- (2) The common first step. An invoker: it runs as whichever definer calls it.
CREATE FUNCTION offer_edit_lock(p_request uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE me uuid := app_account_id(); qid uuid; r requests%ROWTYPE; a applications%ROWTYPE;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- NAFATH FIRST (0498): an unverified contractor, the switch on, is refused before anything is read, as the round door and the visit door refuse. Core asks too.
  PERFORM nafath_gate();
  SELECT id INTO qid FROM applications WHERE request_id = p_request AND contractor_id = me;
  IF qid IS NULL THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  -- THE PROJECT, THEN THE QUOTE (0512): a hire, a refusal and the round door take the same two in the same order.
  SELECT * INTO r FROM requests WHERE id = p_request FOR UPDATE;
  SELECT * INTO a FROM applications WHERE id = qid FOR UPDATE;
  IF a.id IS NULL OR r.id IS NULL OR a.contractor_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'the offer closed when the quote was %', a.status USING ERRCODE = '23514', CONSTRAINT = 'quote_negotiable';
  END IF;
  IF NOT app_is_etl() AND (r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL OR r.owner_visible IS NOT TRUE) THEN
    RAISE EXCEPTION 'that project takes no offers now, so its offers are not edited' USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  IF NOT app_is_etl() AND blocked_between(r.customer_id, a.contractor_id) THEN
    RAISE EXCEPTION 'one of you has blocked the other' USING ERRCODE = '23514', CONSTRAINT = 'offer_blocked';
  END IF;
  RETURN qid;
END $$;
COMMENT ON FUNCTION offer_edit_lock(uuid) IS
  '0513: the first step of every door that edits a SENT offer (quote_price_set, quote_details_set, quote_amounts_resplit): the caller''s own quote on the project is read to find what to lock (none is `quote_is_yours`, one answer), then THE PROJECT FOR UPDATE, then THE QUOTE FOR UPDATE, then the state: the quote still pending (quote_negotiable), the project open and visible (project_open), no block (offer_blocked). Nafath is asked before all of it (nafath_gate: 42501 nafath_required). An invoker that nothing but those three definers may call; it runs as their owner, so its row locks take (the app role''s own FOR UPDATE on another customer''s project locks nothing under requests_own). Returns the quote''s id. Writes nothing.';
REVOKE ALL ON FUNCTION offer_edit_lock(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (3) «حدد السعر».
CREATE FUNCTION quote_price_set(p_request uuid, p_price numeric DEFAULT NULL, p_price_mode text DEFAULT NULL,
                                p_lines jsonb DEFAULT NULL, p_starts_on date DEFAULT NULL, p_ends_on date DEFAULT NULL,
                                p_stages jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  -- ONCE BY ITS ROW as well (the review's MEDIUM-3): a `priced` step that exists is the one «حدد السعر»; the offer's values may read blank again after a re-file
  -- (the deployed D13 puts a price back to zero), and a second step would tell the customer twice and spend an ordinal the cap's count does not have.
  IF EXISTS (SELECT 1 FROM offer_changes WHERE application_id = a.id AND kind = 'priced') THEN
    RAISE EXCEPTION 'the price was set once already' USING ERRCODE = '23514', CONSTRAINT = 'already_priced';
  END IF;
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

  -- THE STEP. `at` is read now, after the locks. The cap counts details rows only, so there is always room (ordinal 1..22).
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
    body_ := CASE WHEN price_blank AND dates_blank
                    THEN 'حدّد ' || my_name || ' سعر عرضه: ' || notice_money(new_price) || '، ومدة التنفيذ من ' || notice_day(p_starts_on) || ' إلى ' || notice_day(p_ends_on)
                  WHEN price_blank
                    THEN 'حدّد ' || my_name || ' سعر عرضه: ' || notice_money(new_price)
                  ELSE 'حدّد ' || my_name || ' مدة تنفيذ عرضه: من ' || notice_day(p_starts_on) || ' إلى ' || notice_day(p_ends_on) END;
    -- The milestones the call wrote are said too (the review's HIGH-2: a notice that names the period alone hid what else the call did).
    IF 'stages' = ANY(changed_) THEN body_ := body_ || '، مع المراحل'; END IF;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    VALUES (r.customer_id, 'applicationUpdate', title_, body_, 'request', r.id, me, false, a.id);
  END IF;
  RETURN a.id;
END $$;
COMMENT ON FUNCTION quote_price_set(uuid, numeric, text, jsonb, date, date, jsonb) IS
  '0513 («حدد السعر», the owner, 23 Nov 2026): the caller''s own PENDING quote on the project, sent with its price or its period blank, takes what is missing, ALL of it in one call (set_price_required, period_incomplete), once (already_priced: a value that exists is never changed here, and a `priced` step that exists ends it; the price talk''s «سعر جديد» changes a price). Where the price stands the milestones are the offer''s own and only their end dates are new (stages_changed, round_open). Locks the project, then the quote (offer_edit_lock), writes the price, the mode, filed_price (the price as sent), the period, the milestones (quote_stages_set) and the lines (quote_price_lines_set), checks the terms once inside (quote_terms_check: the start rules only of dates this call set, the lines'' sum only of a call that set the price), writes ONE `priced` change row, and tells the customer. Not a round: no negotiation row, negotiation unmoved. A waiting counter holds the price (round_open). Refused by name: quote_is_yours, quote_negotiable, project_open, offer_blocked, already_priced, set_price_required, period_incomplete, round_open, and the terms'' own names.';
REVOKE ALL ON FUNCTION quote_price_set(uuid, numeric, text, jsonb, date, date, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_price_set(uuid, numeric, text, jsonb, date, date, jsonb) TO mokawlon_app;

-- (4) «تحديث التفاصيل».
CREATE FUNCTION quote_details_set(p_request uuid, p_message text DEFAULT NULL, p_warranty text DEFAULT NULL,
                                  p_stage_titles jsonb DEFAULT NULL, p_line_labels jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := app_account_id(); qid uuid; a applications%ROWTYPE; r requests%ROWTYPE;
  msg text := app_trim(p_message); wty text := app_trim(p_warranty);
  n_stored int; want_keys text[]; have_keys text[]; want_ords int[]; have_ords int[];
  msg_chg boolean; wty_chg boolean; tit_chg boolean; lab_chg boolean; n_said int;
  b_titles jsonb; b_labels jsonb; cur_titles jsonb; cur_labels jsonb; cur_msg text; cur_wty text;
  lastc offer_changes%ROWTYPE; have_last boolean; last_round timestamptz; merging boolean; now_ timestamptz;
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
  merging := have_last AND lastc.kind = 'details' AND lastc.at > now_ - interval '15 minutes'
             AND (last_round IS NULL OR last_round < lastc.at)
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
    body_ := CASE
      WHEN cardinality(what) > 1 THEN 'عدّل ' || my_name || ' تفاصيل عرضه: ' || array_to_string(what, ' و')
      WHEN msg_chg THEN 'عدّل ' || my_name || ' رسالة عرضه'
      WHEN wty_chg AND wty = '' THEN 'حذف ' || my_name || ' ضمان عرضه'
      WHEN wty_chg THEN 'عدّل ' || my_name || ' ضمان عرضه'
      WHEN tit_chg THEN 'عدّل ' || my_name || ' أسماء المراحل في عرضه'
      ELSE 'عدّل ' || my_name || ' أسماء البنود في عرضه' END;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
    VALUES (r.customer_id, 'applicationUpdate', title_, body_, 'request', r.id, me, false, a.id);
  END IF;
  RETURN a.id;
END $$;
COMMENT ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) IS
  '0513 («تحديث التفاصيل», the owner, 23 Nov 2026): the caller''s own PENDING quote on the project takes a new message (10..500 code points, checked only when sent), a new warranty (at most 120, may clear), the milestones'' names and the parts'' names (the whole key set, a name each); never an amount, a date or a price. Not blocked by an open round or an agreement. A save that changes nothing is nothing_changed; twenty details rows at most (details_full); four an hour and twelve a day (details_limit, charged only for a save that happens). Merges into the latest VISIBLE row only when that row is the contractor''s own details row under fifteen minutes old with no round and no visit booked between that row and now; on a merge a field back at its value before the row''s first save is dropped, and a row left with no field is made VOID (kept, hidden from both parties, counted toward the twenty). Every save that writes a new message appends it to offer_message_log (moderators only, sixty at most: the sixty-first is details_full). Locks the project, then the quote (offer_edit_lock). Tells the customer of every save, naming what it changed. Refused by name: quote_is_yours, quote_negotiable, project_open, offer_blocked, message_short, message_long, applications_warranty_length, stages_changed, lines_changed, stage_unnamed, line_unnamed, nothing_changed, details_full, details_limit.';
REVOKE ALL ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_details_set(uuid, text, text, jsonb, jsonb) TO mokawlon_app;

-- (5) The one re-split of an agreed offer.
CREATE FUNCTION quote_amounts_resplit(p_request uuid, p_stage_amounts jsonb DEFAULT NULL, p_line_amounts jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
            'أعاد ' || my_name || ' توزيع مبالغ عرضه على السعر المتفق عليه ' || notice_money(a.price),
            'request', r.id, me, false, a.id);
  END IF;
  RETURN a.id;
END $$;
COMMENT ON FUNCTION quote_amounts_resplit(uuid, jsonb, jsonb) IS
  '0513 (case 8.2, the cases review): the one amounts-only re-split of an AGREED offer. The caller''s own pending quote whose latest round is an acceptance (not_agreed) and whose milestones, or whose parts in parts mode, do not add up to the agreed price (nothing_to_resplit) takes the new amounts by key and by place (0512''s lists: only `amount` is written; stages_changed, lines_changed), and both sums must be the agreed price afterwards (stages_mismatch, lines_mismatch, stage_unpriced). Once (already_resplit). No round, no new price. Locks the project, then the quote (offer_edit_lock). Writes one `resplit` change row and tells the customer. A quote with no line rows ignores the lines.';
REVOKE ALL ON FUNCTION quote_amounts_resplit(uuid, jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_amounts_resplit(uuid, jsonb, jsonb) TO mokawlon_app;
