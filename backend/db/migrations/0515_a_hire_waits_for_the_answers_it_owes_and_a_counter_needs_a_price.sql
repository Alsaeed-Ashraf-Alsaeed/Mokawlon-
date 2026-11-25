-- Up Migration
-- منصة مقاولون — 0515: a hire waits for the answers the customer owes, a counter needs a price on the table and a parts price's lines add up, the customer is named to a contractor by his first name in the price talk, and «حدد السعر» sets what an offer is missing, its price or its period, whatever steps it already has.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand: «if the offer card has any pending like money request or time change the user had to accept or refuse first to accept the offer», and
-- «the offer should be done once and the edit should be in the offer card only». This is batch B3 of that plan (.git/mokawlon-2a/offrw-plan/PLAN-v2.md §13.1 B3 with §14.3 item 9 and
-- DECISIONS-v3 §H): the ENFORCEMENT half, which only lands once the app that draws the answers is on the owner's phones (B2c, on origin). A build older than B2c meets `answer_first`
-- with no way to answer: the plan's M16, accepted. Three things move here, one trigger and two restated definers; the removal of the re-file is core's (D13 answers `quote_sent_once`).
--
-- 1. THE HIRE IS REFUSED `answer_first` while anything the customer CAN still answer waits on him (H1). A trigger on `applications`, BEFORE UPDATE OF status, WHEN the status becomes
--    `approved`: it fires at the move, so every question the decision door asks first keeps its place by construction (already hired, `project_open`, `hire_blocked`, the move
--    itself: DB-HIRE-REFUSAL-ORDER), and `application_decide` is not restated. It asks Nafath first (0498: the hire is a contact, and core asks it before anything else), then reads, under the project's and the quote's locks the hire already holds, the LATEST row of each talk:
--      the price: the latest `negotiation_rounds` row is a CONTRACTOR's counter at an ordinal below 20. A legacy counter at the twentieth round does not block (H5): the door refuses a
--      twenty-first round of any kind, so it can never be answered and is the standing price, as it is today (DB-HIRE-LEGACY-20TH);
--      the schedule: the latest `schedule_rounds` row is a CONTRACTOR's `proposed` that is not closed. A proposal reads closed (PLAN-v2 §14.3.8, derived, nothing written) when the
--      customer's acceptance would be refused by the offer itself: its milestone dates are for another set of milestones than the offer has now (`stages_changed`), or the offer
--      has no price or no dates (`schedule_needs_terms`). The app draws no buttons on such a proposal, so it must not block the hire (the app's `scheduleWaitsOnCustomer` is the same rule).
--    The customer's OWN waiting price or schedule proposal does not block (H2: he cannot answer himself, and nothing can be taken back): the hire goes on at the current price and
--    schedule and the proposal stays unanswered. A contractor's waiting VISIT proposal does not block either (LOW-9). The loader (ETL) is never asked: a loaded hire is history.
--
-- 2. application_round — 0512's, restated (the signature is the same, so a caller of today resolves):
--      a. `lines_mismatch`: a CONTRACTOR's counter or acceptance on an offer priced in PARTS that holds line rows is refused unless the lines add up to the round's price, read AFTER the
--         amounts the call carries were written. Until now only a round that sent line amounts was held to its lines (core's second argument of quote_terms_check; the review of 0512,
--         HIGH-1). A total with lines that explain it, the old cost_* shape (no rows), a customer, and a decline are not asked.
--      b. `price_not_set`: a COUNTER from either side is refused while the offer's price is zero (the owner's Q13a: the customer waits for the contractor's «حدد السعر»). An ANSWER is
--         not asked: a counter filed on a priceless offer before this migration is still accepted or declined.
--      c. THE CUSTOMER'S NAME in the round's notices to the contractor is his FIRST name (`notice_first_name(requests.poster_first_name)`, «العميل» when there is none to publish; the
--         owner's Q12). The contractor's name to the customer is unchanged.
--
-- 3. quote_price_set — 0513's, restated for ONE change (LOW-2 of the review of 0513, the lead's decision; widened to the period by the review of this batch): 0513's «ONCE BY ITS
--    ROW» rule is DROPPED, the one that refused «حدد السعر» for good once a `priced` step existed. `already_priced` now means the price AND the period are BOTH set, and the
--    «a value that exists is never changed here» refusals stay: a price sent while the price stands, dates sent while the period stands. The deployed D13 re-file could put a priced
--    offer back to price 0, or clear its period (`startsOn: null`), and such an offer was STUCK: a counter refused price_not_set, a schedule proposal refused schedule_needs_terms,
--    and «حدد السعر» refused already_priced although one half was missing. Now «حدد السعر» sets what is missing, either half, and writes another `priced` step. Everything else in it
--    is 0513's.
--
-- 4. offer_changes' ordinal CHECK is 1..23 now (it was 1..22): twenty details rows, TWO priced steps (3) and one resplit. Why two and no more: 0513's row rule allowed ONE `priced`
--    step an offer; after this batch nothing blanks a price or a period again (the re-file is gone: D13 answers `quote_sent_once` and no longer UPDATEs; the round door keeps the price
--    above zero; a schedule row never writes NULL dates), so an offer that had its step before can be given what it lacks once more and then both halves stand for good.
--
-- NOTICES: a refused hire, round or price tells nobody and writes nothing, as before. The round's notices carry the offer's id, as before. COST: the trigger reads two rows by their
-- keys (the latest of each talk, `ORDER BY ordinal DESC LIMIT 1` on the primary key) and, for a waiting proposal, the offer's milestones (at most twelve); it runs only when a quote
-- becomes `approved`. The lines' sum reads at most twenty rows by the key. Nothing else is new.


-- (1) The round door.
CREATE OR REPLACE FUNCTION application_round(p_application uuid, p_kind round_kind, p_price numeric, p_duration_days int, p_note text,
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
  'One round of a quote''s negotiation (0262, 0263, 0265, 0356, 0358, 0489, 0512, 0515). An acceptance answers the OTHER side''s '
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
  'after the locks; the notice carries the offer''s id. 0515 (the owner, 23 Nov 2026): a COUNTER is refused while the offer''s price '
  'is zero (price_not_set; an answer is not); a contractor''s counter or acceptance on an offer priced in parts that holds line rows '
  'needs them to add up to the round''s price (lines_mismatch); the customer is named to the contractor by his first name '
  '(notice_first_name). Correcting 0510''s comment on request_invite: the price talk did NOT take the project first while core called '
  'quote_stages_set before it; it does now.';

-- (2) «حدد السعر».
CREATE OR REPLACE FUNCTION quote_price_set(p_request uuid, p_price numeric DEFAULT NULL, p_price_mode text DEFAULT NULL,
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
  '0513 («حدد السعر», the owner, 23 Nov 2026): the caller''s own PENDING quote on the project, sent with its price or its period blank, takes what is missing, ALL of it in one call (set_price_required, period_incomplete), once (already_priced: the price AND the period are both set, and a value that exists is never changed here; 0515 dropped 0513''s rule that a `priced` step that exists ends the door, so an offer missing its price or its period is given it whatever steps it has; the price talk''s «سعر جديد» changes a price). Where the price stands the milestones are the offer''s own and only their end dates are new (stages_changed, round_open). Locks the project, then the quote (offer_edit_lock), writes the price, the mode, filed_price (the price as sent), the period, the milestones (quote_stages_set) and the lines (quote_price_lines_set), checks the terms once inside (quote_terms_check: the start rules only of dates this call set, the lines'' sum only of a call that set the price), writes ONE `priced` change row, and tells the customer. Not a round: no negotiation row, negotiation unmoved. A waiting counter holds the price (round_open). 0515 (LOW-2 of the review of 0513, and of this batch): an offer whose price reads zero again, or whose period was cleared, after a priced step (the deployed D13 re-file could do both) is given what it lacks, with another `priced` row (at most two an offer). Refused by name: quote_is_yours, quote_negotiable, project_open, offer_blocked, already_priced, set_price_required, period_incomplete, round_open, and the terms'' own names.';
REVOKE ALL ON FUNCTION quote_price_set(uuid, numeric, text, jsonb, date, date, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_price_set(uuid, numeric, text, jsonb, date, date, jsonb) TO mokawlon_app;


-- (3) ROOM FOR THE SECOND «حدد السعر» STEP. 0513's ordinal CHECK held twenty details rows, one priced and one resplit (1..22). A priced offer that lost its price or its period and was given it
-- again (2) has two priced steps, so the most a table holds is twenty details + two priced + one resplit: 23. No third is possible: 0513 allowed one priced step, and after this batch nothing blanks
-- a price or a period (the re-file is gone). The cap itself still counts details rows only (quote_details_set), so the doors' room is as it was.
ALTER TABLE offer_changes DROP CONSTRAINT offer_changes_ordinal_check;
ALTER TABLE offer_changes ADD CONSTRAINT offer_changes_ordinal_check CHECK (ordinal BETWEEN 1 AND 23);


-- (4) «Answer first».
CREATE FUNCTION trg_applications_answer_first() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  lp negotiation_rounds%ROWTYPE; ls schedule_rounds%ROWTYPE; want_keys text[]; have_keys text[];
BEGIN
  -- The loader's hires are history, not a customer's decision (0261's reasoning: a rule of 2026 never refuses a row of 2024).
  IF app_is_etl() THEN RETURN NEW; END IF;
  -- NAFATH FIRST (0498): a hire opens the pair's chat, so it is a contact, and core asks Nafath before anything is read. The database says the same, in the same order: an unverified
  -- customer is told so, and not that something waits for him.
  PERFORM nafath_gate();
  -- THE PRICE: the latest round is a contractor's counter that can still be answered (an answer at the twentieth round passes, a twenty-first round of any kind is refused: a
  -- counter AT the twentieth is the standing price and blocks nothing, H5).
  SELECT * INTO lp FROM negotiation_rounds WHERE application_id = NEW.id ORDER BY ordinal DESC LIMIT 1;
  IF FOUND AND lp.kind = 'counter' AND lp.by_role = 'contractor' AND lp.ordinal < 20 THEN
    RAISE EXCEPTION 'the contractor''s price waits for the customer''s answer; accept or decline it first'
      USING ERRCODE = '23514', CONSTRAINT = 'answer_first';
  END IF;
  -- THE SCHEDULE: the latest row is a contractor's proposal the customer could still ACCEPT (PLAN-v2 §14.3.8: closed means he could not). The offer has a price and dates (an
  -- acceptance on a priceless or dateless offer is `schedule_needs_terms`), and the milestones the proposal dated are the very milestones the offer has now (else `stages_changed`).
  SELECT * INTO ls FROM schedule_rounds WHERE application_id = NEW.id ORDER BY ordinal DESC LIMIT 1;
  IF FOUND AND ls.kind = 'proposed' AND ls.by_role = 'contractor'
     AND NEW.price > 0 AND NEW.starts_on IS NOT NULL AND NEW.ends_on IS NOT NULL THEN
    SELECT coalesce(array_agg(e.v->>'stageKey' ORDER BY e.v->>'stageKey'), '{}') INTO want_keys
      FROM jsonb_array_elements(coalesce(ls.stage_dates, '[]'::jsonb)) AS e(v);
    SELECT coalesce(array_agg(stage_key ORDER BY stage_key), '{}') INTO have_keys FROM proposed_stages WHERE application_id = NEW.id;
    IF want_keys IS NOT DISTINCT FROM have_keys THEN
      RAISE EXCEPTION 'the contractor''s new schedule waits for the customer''s answer; accept or decline it first'
        USING ERRCODE = '23514', CONSTRAINT = 'answer_first';
    END IF;
  END IF;
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_applications_answer_first() IS
  '0515 (the owner, 23 Nov 2026: «if the offer card has any pending like money request or time change the user had to accept or refuse first to accept the offer»): the hire is refused `answer_first` while the latest price round is a contractor''s counter below the twentieth round, or the latest schedule row is a contractor''s proposal the customer could still accept. The customer''s own waiting price or schedule, a legacy twentieth counter, a closed proposal and a waiting visit do not block. Fires BEFORE the status becomes approved, so application_decide''s own questions (already hired, project_open, hire_blocked, the move) come first, and Nafath is asked before it answers (0498). Not asked of the loader.';
REVOKE ALL ON FUNCTION trg_applications_answer_first() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER applications_answer_first BEFORE UPDATE OF status ON applications
  FOR EACH ROW WHEN (NEW.status = 'approved' AND OLD.status IS DISTINCT FROM 'approved') EXECUTE FUNCTION trg_applications_answer_first();
