-- Up Migration
-- منصة مقاولون — 0512: a price talk carries its new amounts in one door that locks the project first, names the talk it read, and a first send queues behind its project; one terms check.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand: «the offer should be done once and the edit should be in the offer card only», and that in a price
-- talk the milestones and the parts follow the price («وزّع تلقائيًا»). This is batch B1 of that plan (.git/mokawlon-2a/offrw-plan/PLAN-v2.md
-- §13.1 B1 with §14's additions): the SERVER half that every later batch stands on. Every new argument is optional, and a round a build of
-- today sends in a state it draws is answered as before: a parts-priced offer's milestones re-split WITHOUT line amounts (all today's app can
-- send) is not held to its lines (the review's HIGH-1: core asks the lines' sum only of a round that sent lineAmounts). What is new is refused
-- only in a state a page reaches by being stale (talk_moved, stages_changed, lines_changed), by a rule the owner chose (the twentieth round is
-- an answer; a suspended contractor is not countered), or for a project nobody may see.
--
-- 1. application_round — 0489's, restated, DROPPED and made again because its arguments grow (the 0501 pattern for
--    quote_refiled_tells_customer: a five-argument caller still resolves, so the previous API runs against this schema):
--    p_stage_amounts jsonb, p_line_amounts jsonb, p_seen_rounds int, all DEFAULT NULL. In 0489's order, with:
--      a. THE PROJECT, THEN THE QUOTE, AND THE LISTS INSIDE THE DOOR (H1). 0510's comment on request_invite said «every door that locks
--         both takes the project first (decide, the price talk, the hire)». For the price talk that was false: core's fileRound called
--         quote_stages_set FIRST, which locks the QUOTE alone (0501), and only then this door, which locks the project: a re-split round
--         and a hire or a refusal (project, then quote) met in a cycle and one of them died of 40P01, a 500. The amounts now come in as
--         arguments and are written here, after both locks; core no longer calls the list doors before the round.
--      b. project_open also asks owner_visible (0341's reading of fileQuote): a project whose customer is deleted or suspended takes
--         no round, where it took one until now.
--      c. THE CAP: a counter is refused at the twentieth ordinal (`rounds_full`), so the twentieth round is only ever an answer and a
--         talk cannot end on a counter nobody can answer (0489 refused EVERY kind at the twenty-first, which left a twentieth counter
--         unanswerable). An answer at the twentieth passes; the twenty-first is refused whatever it is.
--      d. A DECLINE CARRIES NO NUMBER (H2). 0489 took `rec_price := greatest(p_price, 0)` for every kind but an acceptance, and its UPDATE
--         moved the quote's price when the actor was the contractor: a crafted decline moved the price. A decline stores 0 and moves
--         nothing, whatever it was sent, and the lists it carries are ignored (ignored, not refused: a client may echo them).
--      e. THE AMOUNTS, BY KEY. p_stage_amounts [{stageKey, amount}] and p_line_amounts [{ordinal, amount}] come from the CONTRACTOR on a
--         counter or an acceptance: the key set must equal the stored one exactly (`stages_changed`, `lines_changed`: a stale page, or a
--         build that re-filed meanwhile), and ONLY `amount` is written, by key, so a title, a date, a note or a name can never be
--         overwritten by a re-split. A customer sending lists gets the one «no such quote» answer (`quote_is_yours`). A quote with no
--         price-line rows (the old four-way cost_* shape, read as lines by core) ignores p_line_amounts: nothing is required of it, so
--         the sheet's read-only lines can never loop on `lines_changed` (case 2.7).
--      f. THE MILESTONES ADD UP TO THE PRICE for a CONTRACTOR's counter or acceptance only (0489 asked an acceptance of anyone): a
--         customer accepting a row whose milestones do not add up cannot fix it, and was refused for something only the contractor can
--         mend (case 1.1 of the cases review). The sum is read AFTER the amounts above are written.
--      g. THE ACCEPTANCE'S MESSAGE REACHES THE NOTICE (0489 built `said` for a counter and a decline only; the route and the door already
--         accepted and stored the note on an acceptance).
--      h. THE COMMENT CORRECTS 0510's: see (a).
--      And, new from the reviews:
--      i. `rec_days` IS 0 ALWAYS (case 2.6): the door never writes a round's days and a client's days never move the quote's
--         `duration_days`, which the period trigger (0501) owns once there are dates. (A site build still sends durationDays; it is
--         accepted and ignored. An acceptance that carries days different from the counter it answers is still refused as before.)
--         ONE EXCEPTION, the review's LOW-2: a counter LOADED from the old store may carry days (the door never writes them, so no
--         counter filed since this migration does). Its acceptance, on an offer that has NO period (no start and no end date), sets the
--         offer's `duration_days` to them, as 0489's acceptance did: nothing else owns the length of such an offer, the thread still
--         shows «60 days» on the accepted counter, and the hire's agreed days follow the offer. With dates the period trigger owns the
--         length and the accepted counter's days are not applied.
--      j. p_seen_rounds (case 1.2): the number of rounds the caller's page had read. When given and not equal to the rounds read under
--         the locks, `talk_moved`: nothing is written, nobody is told, and the page reads again. A build that sends none is not asked.
--      k. contractor_away (Q14a, the owner: «you pick is good»): the CUSTOMER's counter and acceptance are refused `contractor_away`
--         while the contractor's account is suspended. A decline passes (saying no costs nobody anything); the contractor's own moves
--         are refused already by a suspended account's own doors. (The hire's half is a later batch.)
--      l. `at` IS clock_timestamp() READ AFTER THE LOCKS: a row's moment is the moment it took the project, not the moment its
--         transaction began, so a door that waited behind a hire is written after what it waited for and the path's order is the
--         order of the locks.
--      m. THE NOTICES say the price through notice_money and quote the message through notice_quote (below), and carry the OFFER's id
--         in `notifications.application_id` (case 1.7), so a tap can open the offer that changed and not only the list.
--
-- 2. notice_money(numeric), notice_quote(text) — two immutable helpers every notice that says a price or quotes a message uses (cases
--    5.6 and 5.7): money with two decimals only when they are not zero, grouped, and the unit («1,000.50 ريال», «1,000 ريال»), where 0489's
--    to_char(round()) said «1,001 ريال» in the push and «1,000.50 ريال» on the card; and a quoted message wrapped in U+2068 … U+2069 (first-strong
--    isolate … pop), so a message that starts with Latin text or a number does not garble inside an Arabic sentence.
--
-- 3. notifications.application_id — the offer a notice is about, NULL for every other notice. THE PLAN SAID «in its payload»; a notice has none:
--    `target_id` is the PROJECT (every client opens it as one), so the offer needs a column of its own. No foreign key and no index, as
--    target_id has none: it is read with the row, never searched by. Granted to the app by name (0308's rule for a new column). ONLY the
--    round door writes it here; every later batch's offer notice does. A client that does not know the field ignores it.
--
-- 4. quote_terms_check — 0501's, DROPPED and made again (ONE function in pg_proc: an added parameter without a drop would leave two
--    overloads, and a call with the old arguments would be ambiguous or pick the stale body), with two parameters:
--      p_amounts_changed (default false): the parts price's lines are compared with the STANDING price (not coalesce(filed_price, price), which
--        was the price as it was SENT, so a round that re-split the lines to its new price was refused `lines_mismatch` by the check that was to
--        bless it), and only when the call changed an amount, so a write of text on a legacy row whose lines never added up is not refused.
--      p_dates_only (default false): the date rules alone, never the sums — the start, inside the period, distinct ends, undated — for the schedule
--        talk's accept, which must not refuse a legacy row for sums its customer cannot fix. It skips the lines rules, stage_unpriced,
--        stages_mismatch and the price half of period_required. This batch adds the parameter and tests it; its first caller is a later batch.
--    Callers with the old arguments resolve to the same function with the defaults.
--
-- 5. quote_send_lock(request) — a LOCK-ONLY definer, the first-send door's first statement (H-5, live today). A first send is an INSERT: its
--    BEFORE trigger (0444) reads the project FOR SHARE and its AFTER trigger (0324) UPDATEs it, so two first sends on one project, by two
--    contractors or by one on two devices, each held FOR SHARE and waited on the other's UPDATE: 40P01, a 500. The fix takes the caller's own
--    account FOR SHARE (accounts first, 0444) and then the PROJECT FOR NO KEY UPDATE before the INSERT, so every first send queues behind the
--    project row and the loser reads the winner's committed row. (FOR NO KEY UPDATE, the review's LOW-4: it conflicts with the gate's FOR SHARE,
--    the count trigger's UPDATE, another send's lock and the round door's and the hire's FOR UPDATE, which is every lock this ordering needs, and
--    it does not hold up the foreign-key checks of saved_requests, conversations, request_invitations and request_photos, which FOR UPDATE does.) IT IS A DEFINER because the app role cannot take that lock itself: `requests_own` is a
--    FOR ALL policy on the customer's own rows, so a contractor's SELECT … FOR UPDATE on someone else's project returns no row and locks nothing
--    (measured: SELECT sees the project, FOR UPDATE and FOR SHARE see none). It locks any project that is not deleted and not the caller's own,
--    WHATEVER ITS STATUS (the review's LOW-4: a project its customer reopens between this statement and core's read would otherwise be sent
--    on with no lock, the microsecond window back), the very row the gate trigger locks FOR SHARE for a first send already. It writes nothing
--    and answers nothing.
--
-- NOTICES: a refused round tells nobody and writes nothing, as before; the person who acted, a deleted account and ETL mode are told
-- nothing, as before. COST: the lists read proposed_stages and quote_price_lines by their keys (at most twelve and twenty rows) and only when
-- they are sent; the suspension read is one probe of the contractor's account by its key; nothing else is new.

-- (3) The offer a notice is about. NULL: the notice is not about one.
ALTER TABLE notifications ADD COLUMN application_id uuid;
COMMENT ON COLUMN notifications.application_id IS
  '0512: the offer (applications.id) a notice about an offer is about, NULL for every other notice; target_id stays the PROJECT, which every client opens as one. Written only by the definer that writes the notice; no foreign key and no index (target_id has none): read with the row, never searched by. Not a payload: the push opens the notifications page, and the page opens the offer.';
GRANT SELECT (application_id) ON notifications TO mokawlon_app;

-- (2) The helpers. IMMUTABLE and not definers: they read nothing. chr(8296) is U+2068 (FSI), chr(8297) is U+2069 (PDI): written as
-- code points rather than typed, so no editor or tool can turn them into the invisible characters they name.
CREATE FUNCTION notice_money(p_amount numeric) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public AS $$
  SELECT CASE
           WHEN p_amount IS NULL THEN NULL
           WHEN round(p_amount, 2) = trunc(round(p_amount, 2))
             THEN to_char(round(p_amount, 2), 'FM999,999,999,999') || ' ريال'
           ELSE to_char(round(p_amount, 2), 'FM999,999,999,990.00') || ' ريال'
         END
$$;
COMMENT ON FUNCTION notice_money(numeric) IS
  '0512 (case 5.7): an amount as every notice says it: grouped, two decimals only when they are not zero, WITH the unit: 1000.50 is «1,000.50 ريال», 1000 is «1,000 ريال». One format with the card, which shows the halalas. The unit is part of the answer: a caller adds nothing after it.';
REVOKE ALL ON FUNCTION notice_money(numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION notice_money(numeric) TO mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION notice_quote(p_text text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = public AS $$
  SELECT CASE WHEN p_text IS NULL THEN NULL ELSE chr(8296) || p_text || chr(8297) END
$$;
COMMENT ON FUNCTION notice_quote(text) IS
  '0512 (case 5.6): user text quoted inside a notice, wrapped in U+2068 … U+2069 (first-strong isolate, pop) so a message that starts with Latin text or a number keeps its own direction inside an Arabic sentence. The caller cuts the text (notice_cut) and adds the colon and the quotation marks; this adds the isolate.';
REVOKE ALL ON FUNCTION notice_quote(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION notice_quote(text) TO mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (4) The terms, checked together: one function, two more parameters. As the CALLER (no definer), as 0501 made it. Each refusal keeps its
-- constraint name; the rules and their order are 0501's, with the lines rules asked as (4) says.
DROP FUNCTION quote_terms_check(uuid, boolean);
CREATE FUNCTION quote_terms_check(p_application uuid, p_dates_changed boolean DEFAULT false,
                                  p_amounts_changed boolean DEFAULT false, p_dates_only boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE a applications%ROWTYPE; today date := (now() AT TIME ZONE 'Asia/Riyadh')::date;
  n_lines int; sum_lines numeric; n_st int; n_dated int; n_ends int; sum_st numeric;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'checking needs a quote' USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT count(*), coalesce(sum(amount), 0) INTO n_lines, sum_lines FROM quote_price_lines WHERE application_id = a.id;
  SELECT count(*), count(ends_on), count(DISTINCT ends_on), coalesce(sum(amount), 0) INTO n_st, n_dated, n_ends, sum_st
    FROM proposed_stages WHERE application_id = a.id;

  -- The lines rules: never in a dates-only check. lines_required and total_required are asked as 0501 asked them; the sum of a parts
  -- price's lines is compared with the STANDING price and only when this call changed an amount (so text written on a legacy row whose
  -- lines never added up is not refused).
  IF NOT p_dates_only THEN
    IF a.price_mode = 'parts' AND n_lines = 0 THEN
      RAISE EXCEPTION 'a price in parts needs at least one priced line' USING ERRCODE = '23514', CONSTRAINT = 'lines_required';
    END IF;
    IF p_amounts_changed AND a.price_mode = 'parts' AND sum_lines <> a.price THEN
      RAISE EXCEPTION 'the lines add up to % and the price in parts is %', sum_lines, a.price
        USING ERRCODE = '23514', CONSTRAINT = 'lines_mismatch';
    END IF;
    IF a.price_mode = 'total' AND n_lines > 0 AND a.price <= 0 THEN
      RAISE EXCEPTION 'lines explain a total, and there is no total' USING ERRCODE = '23514', CONSTRAINT = 'total_required';
    END IF;
  END IF;

  IF p_dates_changed AND a.starts_on IS NOT NULL THEN
    IF a.starts_on < today THEN
      RAISE EXCEPTION 'the start date % has passed', a.starts_on USING ERRCODE = '23514', CONSTRAINT = 'start_in_past';
    END IF;
    IF a.starts_on > (today + interval '1 year')::date THEN
      RAISE EXCEPTION 'the start date % is more than a year ahead', a.starts_on
        USING ERRCODE = '23514', CONSTRAINT = 'start_too_far';
    END IF;
  END IF;

  IF n_st > 0 AND a.starts_on IS NOT NULL AND n_dated < n_st THEN
    RAISE EXCEPTION 'an offer with a period dates every milestone' USING ERRCODE = '23514', CONSTRAINT = 'stages_undated';
  END IF;
  IF n_dated > 0 THEN
    -- Dated milestones need a period; they need a PRICE to divide only when the sums are being asked.
    IF a.starts_on IS NULL OR (NOT p_dates_only AND a.price <= 0) THEN
      RAISE EXCEPTION 'dated milestones divide a price and a period, and the offer has not both'
        USING ERRCODE = '23514', CONSTRAINT = 'period_required';
    END IF;
    IF NOT p_dates_only AND EXISTS (SELECT 1 FROM proposed_stages s WHERE s.application_id = a.id AND s.amount <= 0) THEN
      RAISE EXCEPTION 'every milestone has a price' USING ERRCODE = '23514', CONSTRAINT = 'stage_unpriced';
    END IF;
    IF EXISTS (SELECT 1 FROM proposed_stages s
                WHERE s.application_id = a.id AND (s.ends_on < a.starts_on OR s.ends_on > a.ends_on)) THEN
      RAISE EXCEPTION 'a milestone ends outside the period' USING ERRCODE = '23514', CONSTRAINT = 'stage_outside_period';
    END IF;
    IF n_ends < n_dated THEN
      RAISE EXCEPTION 'two milestones end on the same day' USING ERRCODE = '23514', CONSTRAINT = 'stage_same_end';
    END IF;
    IF NOT p_dates_only AND sum_st <> a.price THEN
      RAISE EXCEPTION 'the milestones add up to % and the price is %', sum_st, a.price
        USING ERRCODE = '23514', CONSTRAINT = 'stages_mismatch';
    END IF;
  END IF;
END $$;
COMMENT ON FUNCTION quote_terms_check(uuid, boolean, boolean, boolean) IS
  '0501, 0512: the rules that tie an offer''s price, lines, period and milestones together, each raised under its own constraint (lines_required, lines_mismatch, total_required, start_in_past, start_too_far, stages_undated, period_required, stage_unpriced, stage_outside_period, stage_same_end, stages_mismatch). p_dates_changed asks the start rules; p_amounts_changed asks that a parts price''s lines add up to the STANDING price (not the price as sent); p_dates_only asks the date rules and never the sums (no lines rule, no stage_unpriced, no stages_mismatch, no price in period_required). Called by core at the end of D13 and D15, inside their savepoints. Runs as the caller. One function: the two-argument call of 0501 still resolves, with both new parameters false.';
REVOKE ALL ON FUNCTION quote_terms_check(uuid, boolean, boolean, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_terms_check(uuid, boolean, boolean, boolean) TO mokawlon_app;

-- (5) The first send's lock. A definer that only locks.
CREATE FUNCTION quote_send_lock(p_request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- ACCOUNTS FIRST (0444): the caller's own row FOR SHARE, which an edit, a suspension or a deletion of it holds FOR NO KEY UPDATE, so a
  -- send waits for one that is open and reads the account as it left it.
  PERFORM 1 FROM accounts WHERE id = me FOR SHARE;
  -- THEN THE PROJECT FOR NO KEY UPDATE: any project that is not deleted and not the caller's own, whatever its status (a closed one the
  -- customer reopens a moment later must already be held, and a send to it that is refused by name afterwards simply lets go with the
  -- transaction). It conflicts with the gate's FOR SHARE, the count trigger's UPDATE, the round door's and the hire's FOR UPDATE, and itself.
  IF p_request IS NOT NULL THEN
    PERFORM 1 FROM requests
     WHERE id = p_request AND deleted_at IS NULL AND customer_id <> me
       FOR NO KEY UPDATE;
  END IF;
END $$;
COMMENT ON FUNCTION quote_send_lock(uuid) IS
  '0512 (H-5): the first send''s first statement: the caller''s account FOR SHARE, then the project FOR NO KEY UPDATE (any project that is not deleted and not the caller''s own, whatever its status), so every send on a project queues behind its row instead of upgrading a FOR SHARE (the gate, 0444) against another''s UPDATE (the counter, 0324) in a deadlock. A definer because the app role''s SELECT … FOR UPDATE on another customer''s project locks nothing under requests_own. Writes nothing, answers nothing. Called by core''s fileQuote.';
REVOKE ALL ON FUNCTION quote_send_lock(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_send_lock(uuid) TO mokawlon_app;

-- (1) The round door.
DROP FUNCTION application_round(uuid, round_kind, numeric, integer, text);
CREATE FUNCTION application_round(p_application uuid, p_kind round_kind, p_price numeric, p_duration_days int, p_note text,
                                  p_stage_amounts jsonb DEFAULT NULL, p_line_amounts jsonb DEFAULT NULL,
                                  p_seen_rounds int DEFAULT NULL)
RETURNS negotiation_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE; me uuid := app_account_id();
  role_ party_role; other uuid; next_ negotiation_status; nth int; my_name text;
  rec_price numeric; counter_nth int; counter_days int;
  latest negotiation_rounds%ROWTYPE; standing numeric; note_ text := coalesce(p_note, '');
  st_count int; st_sum numeric; n_stored int;
  stages_ jsonb := p_stage_amounts; lines_ jsonb := p_line_amounts;
  want_keys text[]; have_keys text[]; want_ords int[]; have_ords int[];
  money text; said text;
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
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  -- 0489 (6), 0512 (1g, 1m): the price and the message, on every kind including an acceptance. A decline names the price it turned down:
  -- the latest counter's.
  money := notice_money(CASE p_kind WHEN 'declined' THEN latest.price ELSE rec_price END);
  said := CASE WHEN app_trim(note_) = '' THEN '' ELSE ': "' || notice_quote(notice_cut(app_trim(note_), 60)) || '"' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  VALUES (other, 'applicationUpdate',
          CASE p_kind WHEN 'counter'  THEN 'عرض مقابل جديد'
                      WHEN 'accepted' THEN 'تم قبول العرض المقابل'
                      ELSE 'تم رفض العرض المقابل' END,
          CASE p_kind WHEN 'counter'  THEN my_name || ' يقترح ' || money || said
                      WHEN 'accepted' THEN my_name || ' وافق على سعرك ' || money || said
                      ELSE my_name || ' لم يوافق على السعر المقترح ' || money || said END,
          'request', r.id, me, false, a.id);
  RETURN next_;
END $$;

REVOKE ALL ON FUNCTION application_round(uuid, round_kind, numeric, integer, text, jsonb, jsonb, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_round(uuid, round_kind, numeric, integer, text, jsonb, jsonb, integer) TO mokawlon_app;

COMMENT ON FUNCTION application_round(uuid, round_kind, numeric, integer, text, jsonb, jsonb, integer) IS
  'One round of a quote''s negotiation (0262, 0263, 0265, 0356, 0358, 0489, 0512). An acceptance answers the OTHER side''s '
  'latest counter and records that counter''s price; it carries no number of its own (accept_carries_no_number). A decline '
  'carries no number and moves nothing (0512). A counter is filed in its maker''s turn (round_turn, 0356); a decline and an '
  'acceptance answer the other side''s latest counter (0356, 0358). 0489 (the owner, 18 Nov 2026): only while the project takes '
  'offers (project_open, with its customer visible since 0512) and no block stands (round_blocked); twenty rounds, the twentieth an '
  'answer only (rounds_full); an acceptance ends the talk (round_agreed); a counter carries a price above zero '
  '(round_needs_price), not the one on the table (same_price), and a message (round_needs_note); every message at most 280 '
  'characters (round_note_long); a contractor''s counter and acceptance on a staged offer need its milestones to sum to the '
  'price (stages_mismatch); every notice says the price and the message. 0512 (the owner, 23 Nov 2026): locks the project, then '
  'the quote, then writes the contractor''s new amounts by key (p_stage_amounts, p_line_amounts: stages_changed, lines_changed; a '
  'customer sending them is quote_is_yours); p_seen_rounds names the talk the page read (talk_moved); the customer''s counter and '
  'acceptance wait while the contractor is suspended (contractor_away); the row''s days are 0 (an acceptance of a LOADED counter that '
  'carried days sets an offer that has no period to them; with dates the period trigger owns the length) and its moment is read '
  'after the locks; the notice carries the offer''s id. Correcting 0510''s comment on request_invite: the price talk did NOT take the project '
  'first while core called quote_stages_set before it; it does now.';
