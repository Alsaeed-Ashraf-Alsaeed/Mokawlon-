-- Up Migration
-- منصة مقاولون — 0545 (offrw walkfix W4b): a contractor's new price and his acceptance hold the offer's parts to the price however the offer was priced, and the one re-split mends a total's parts too.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHY. THE OWNER, 7 Dec 2026, first-hand, after a walk on the shared server where a «سعر إجمالي» offer of 100,000 in three parts adding up to it was accepted by its contractor at the
-- customer's 95,000 and the parts still said 100,000: «fi the contractor accepts a new price , they should update the parts and the milesstones to match the overall new price either the price
-- was set as part or overall from the begining , make sure to cover all the cases for this». Until now a total's parts were an explanation the doors held to nothing (0515 1a, 0513's re-split):
-- only an offer priced in parts (`price_mode = 'parts'`) was asked to make its lines add up. The milestones were already asked in either mode (0489, 0512).
--
-- WHAT. Two functions are RESTATED FROM THEIR LIVE TEXT (0521's statements, the last to define them: no migration after 0521 redefines either), with three counted changes and nothing else:
--   1. `application_round`: the contractor's `accepted` and `counter` are asked that the offer's lines (after the amounts the round carries are written) add up to the price, in either mode
--      (`lines_mismatch`); the condition loses `AND a.price_mode = 'parts'`, and its comment says why;
--   2. `quote_amounts_resplit`, the gate: an agreed offer whose lines do not add up to the agreed price may re-split them once, in either mode (it was offered only in parts);
--   3. `quote_amounts_resplit`, the check after the write: the lines must then add up, in either mode.
-- THE CASES, all of them: the contractor accepts the customer's price (1), the contractor sends his own new price (1), the agreed offer's one re-split (2, 3), each in «سعر إجمالي» and
-- «سعر بالبنود», over lines, milestones, both or neither. NOT CHANGED, on purpose: a CUSTOMER's acceptance or counter is never asked (he cannot edit the parts; it is the contractor's to mend);
-- a decline carries no number; the old cost_* shape has no line rows and is asked nothing; the first offer and «حدد السعر» (`quote_price_set`, through `quote_terms_check`) keep their rule, under
-- which a total's parts may differ from it with a warning (the price «from the beginning»); the loader's mode is asked nothing, as before.
--
-- GRANTS. As 0521 restated them: EXECUTE to mokawlon_app only. COST. None: the same two reads the doors already ran; no index, no table, no trigger.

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
  -- 0515 (1a), 0545: AND THE OFFER'S LINES ADD UP to the price a CONTRACTOR proposes or accepts, asked of the lines the offer holds after the amounts above were written
  -- (`lines_mismatch`, the name quote_terms_check raises, so every layer says it alike), HOWEVER THE OFFER WAS PRICED: until 0545 only an offer priced in parts was asked, and
  -- a total's lines were an explanation held to nothing (the owner, 7 Dec 2026: «they should update the parts and the milesstones to match the overall new price either the
  -- price was set as part or overall from the begining»). The old cost_* shape has no rows to add up. A CUSTOMER is never asked (accepting an offer whose lines do not add up
  -- is not his to mend), and a decline carries no number.
  IF NOT app_is_etl() AND role_ = 'contractor' AND p_kind IN ('accepted', 'counter') THEN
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
  -- 0545: the lines are asked however the offer was priced (until 0545 only in parts), as application_round asks them.
  IF NOT ((st_count > 0 AND st_sum <> a.price) OR (ln_count > 0 AND ln_sum <> a.price)) THEN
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
  IF ln_count > 0 AND ln_sum <> a.price THEN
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
