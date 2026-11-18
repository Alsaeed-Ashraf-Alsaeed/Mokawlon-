-- Up Migration
-- منصة مقاولون — 0489: a price talk carries a message each way, runs to twenty rounds, ends at an agreement, and a staged
-- offer's milestones are re-split to the price agreed.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 18 Nov 2026, first-hand: «when the user suggest another price they have to attach a message with it and the
-- contractor can 1-accept 2-reject 3-or send another price to the user with a message that the user can accept reject or modify
-- with a message too … and so on till one agrees», then «plan it well guess all the cases and make it perfect then start» to
-- the plan (.git/mokawlon-2a/rivals/PLAN-price-talks.md, picks: agreeing a price does not hire; twenty rounds; a refusal's
-- reason optional), and on the milestones: «you have to tell the user to edit the milestones to match the accepted offer … they
-- should see modify the milestones prices so they edit then accept».
--
-- application_round (0358's, restated) gains, in this order after the quote's own checks:
--  1. NOT ON A PROJECT THAT TAKES NO OFFERS, AND NOT ACROSS A BLOCK. A pending quote outlives its project's close (the customer
--     closed it without hiring, or it was taken down): the talk ends with it (`project_open`). A block between the two ends it
--     too (`round_blocked`), as it ends a hire (application_decide).
--  2. TWENTY ROUNDS, not eight (`rounds_full`; the table's CHECK moves with it).
--  3. AN AGREEMENT ENDS THE TALK. After an acceptance nothing more is filed (`round_agreed`): the agreed price stands until the
--     customer hires on it or refuses the offer. (A decline and an acceptance already had to answer a counter.)
--  4. A NEW PRICE COMES WITH A MESSAGE. A counter carries a price above zero (`round_needs_price`) that differs from the price it
--     answers (`same_price`), and a message that is not blank by either client's trim (`round_needs_note`, app_trim, 0339).
--     A decline's reason stays optional; an acceptance carries none. Every message is at most 280 characters (code points),
--     refused above it (`round_note_long`) rather than cut silently as before.
--  5. A STAGED OFFER'S MILESTONES ADD UP TO THE PRICE AGREED. A contractor's counter, and any acceptance, on a quote whose
--     milestones carry amounts, is refused unless they sum to the round's price (`stages_mismatch`). The contractor re-splits
--     them in the same save (core calls quote_stages_set first, in the round's savepoint), so a customer accepting a
--     contractor's price always meets milestones that match it. A customer's counter moves no milestone and is not asked.
--  6. EVERY NOTICE SAYS THE PRICE AND THE MESSAGE: «<name> يقترح 190,000 ريال: "<message cut at a word>"», «<name> وافق على
--     سعرك 190,000 ريال», «<name> لم يوافق على السعر المقترح 190,000 ريال» (and its reason, if given). Titles unchanged.
--
-- And D13's re-offer after a withdrawal (phone's audit B9, taken by rivals): it was told «تم تحديث عرض سعر على مشروعك», the
-- words of an edit, to a customer for whom the offer had gone. It is told as the new offer it is: quote_reoffered_tells_customer,
-- the words of quote_filed_tells_customer without its once-for-ever answer (the first filing keeps that), bounded by the
-- withdrawal's own meter (0307: four an hour, twelve a day per quote): every re-offer follows a withdrawal, so it is told every
-- time, as each withdrawal is. (A quarter-hour dedupe on the title was tried first and swallowed the re-offer made within
-- fifteen minutes of the first filing, whose notice has the same title: caught by 0489's test «R as production makes it».)
--
-- COST: the stages sum reads proposed_stages by its key (application_id, ordinal), at most twelve rows; nothing else new.
-- NOT TOLD, as before: the person who acted, anything in ETL mode.

ALTER TABLE negotiation_rounds DROP CONSTRAINT negotiation_rounds_ordinal_check;
ALTER TABLE negotiation_rounds ADD CONSTRAINT negotiation_rounds_ordinal_check CHECK (ordinal BETWEEN 1 AND 20);

CREATE OR REPLACE FUNCTION application_round(p_application uuid, p_kind round_kind, p_price numeric,
                                             p_duration_days int, p_note text)
RETURNS negotiation_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE; me uuid := app_account_id();
  role_ party_role; other uuid; next_ negotiation_status; nth int; my_name text;
  rec_price numeric; rec_days int; counter_nth int;
  latest negotiation_rounds%ROWTYPE; standing numeric; note_ text := coalesce(p_note, '');
  st_count int; st_sum numeric;
  money text; said text;
BEGIN
  IF p_application IS NULL OR p_kind IS NULL THEN
    RAISE EXCEPTION 'a round needs a quote and a kind' USING ERRCODE = '22023', CONSTRAINT = 'round_required';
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
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'the negotiation closed when the quote was %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_negotiable';
  END IF;
  -- 0489 (1): the project still takes offers, and nobody has blocked the other.
  IF NOT app_is_etl() AND (r.status IS DISTINCT FROM 'open' OR r.deleted_at IS NOT NULL) THEN
    RAISE EXCEPTION 'that project takes no offers now, so its offers are not haggled over'
      USING ERRCODE = '23514', CONSTRAINT = 'project_open';
  END IF;
  IF NOT app_is_etl() AND blocked_between(r.customer_id, a.contractor_id) THEN
    RAISE EXCEPTION 'one of you has blocked the other' USING ERRCODE = '23514', CONSTRAINT = 'round_blocked';
  END IF;
  SELECT coalesce(max(ordinal), 0) + 1 INTO nth FROM negotiation_rounds WHERE application_id = a.id;
  IF nth > 20 THEN
    RAISE EXCEPTION 'twenty rounds is the most a quote is haggled over'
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
    SELECT ordinal, price, duration_days INTO counter_nth, rec_price, rec_days
      FROM negotiation_rounds
     WHERE application_id = a.id AND by_role <> role_ AND kind = 'counter'
     ORDER BY ordinal DESC LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'an acceptance answers a counter, and the other side has made none'
        USING ERRCODE = '23514', CONSTRAINT = 'accept_answers_counter';
    END IF;
    IF (coalesce(p_price, 0) > 0 AND p_price <> rec_price)
       OR (coalesce(p_duration_days, 0) > 0 AND p_duration_days <> rec_days) THEN
      RAISE EXCEPTION 'an acceptance carries no number of its own: the counter''s % / % days is what is accepted',
        rec_price, rec_days USING ERRCODE = '22023', CONSTRAINT = 'accept_carries_no_number';
    END IF;
  ELSE
    rec_price := greatest(coalesce(p_price, 0), 0);
    rec_days := least(greatest(coalesce(p_duration_days, 0), 0), 3650);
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

  -- 0489 (5): a staged offer's milestones add up to the price a contractor proposes or anyone agrees.
  IF NOT app_is_etl() AND (p_kind = 'accepted' OR (p_kind = 'counter' AND role_ = 'contractor')) THEN
    SELECT count(*), coalesce(sum(amount), 0) INTO st_count, st_sum FROM proposed_stages WHERE application_id = a.id;
    IF st_count > 0 AND st_sum > 0 AND st_sum <> rec_price THEN
      RAISE EXCEPTION 'the offer''s milestones add up to % and the price is %: re-split them first', st_sum, rec_price
        USING ERRCODE = '23514', CONSTRAINT = 'stages_mismatch';
    END IF;
  END IF;

  INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
  VALUES (a.id, nth, me, role_, p_kind, rec_price, rec_days, note_);

  next_ := CASE p_kind WHEN 'counter' THEN 'countered'::negotiation_status
                       WHEN 'accepted' THEN 'agreed'::negotiation_status
                       ELSE 'declined'::negotiation_status END;
  UPDATE applications
     SET negotiation = next_,
         price = CASE WHEN (p_kind = 'accepted' OR role_ = 'contractor') AND coalesce(rec_price, 0) > 0
                      THEN rec_price ELSE price END,
         duration_days = CASE WHEN (p_kind = 'accepted' OR role_ = 'contractor') AND coalesce(rec_days, 0) > 0
                              THEN rec_days ELSE duration_days END
   WHERE id = a.id;

  IF app_is_etl() THEN RETURN next_; END IF;
  other := CASE WHEN role_ = 'contractor' THEN r.customer_id ELSE a.contractor_id END;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  -- 0489 (6): the price, and the message where there is one. A decline names the price it turned down: the latest counter's.
  money := to_char(round(CASE p_kind WHEN 'declined' THEN latest.price ELSE rec_price END), 'FM999,999,999,999') || ' ريال';
  said := CASE WHEN app_trim(note_) = '' THEN '' ELSE ': "' || notice_cut(app_trim(note_), 60) || '"' END;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (other, 'applicationUpdate',
          CASE p_kind WHEN 'counter'  THEN 'عرض مقابل جديد'
                      WHEN 'accepted' THEN 'تم قبول العرض المقابل'
                      ELSE 'تم رفض العرض المقابل' END,
          CASE p_kind WHEN 'counter'  THEN my_name || ' يقترح ' || money || said
                      WHEN 'accepted' THEN my_name || ' وافق على سعرك ' || money
                      ELSE my_name || ' لم يوافق على السعر المقترح ' || money || said END,
          'request', r.id, me, false);
  RETURN next_;
END $$;

REVOKE ALL ON FUNCTION application_round(uuid, round_kind, numeric, int, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_round(uuid, round_kind, numeric, int, text) TO mokawlon_app;

COMMENT ON FUNCTION application_round(uuid, round_kind, numeric, integer, text) IS
  'One round of a quote''s negotiation (0262, 0263, 0265, 0356, 0358, 0489). An acceptance answers the OTHER side''s '
  'latest counter and records that counter''s price and duration; it carries no number of its own '
  '(accept_carries_no_number). A decline by either side closes the round until a fresh counter reopens it '
  '(Elsaid, 2026-09-23). A counter is filed in its maker''s turn (round_turn, 0356); a decline and an acceptance answer '
  'the other side''s latest counter (0356, 0358). 0489 (the owner, 18 Nov 2026): only while the project takes offers '
  '(project_open) and no block stands (round_blocked); twenty rounds (rounds_full); an acceptance ends the talk '
  '(round_agreed); a counter carries a price above zero (round_needs_price), not the one on the table (same_price), and a '
  'message (round_needs_note); every message at most 280 characters (round_note_long); a contractor''s counter and any '
  'acceptance on a staged offer need its milestones to sum to the price (stages_mismatch); every notice says the price '
  'and the message.';

-- B9: a re-offer after a withdrawal is told as the new offer it is.
CREATE FUNCTION quote_reoffered_tells_customer(p_application uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a applications%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'telling needs a quote' USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  IF NOT FOUND OR (NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote is announced as filed' USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT r.customer_id, 'serviceRequested', 'عرض جديد على طلبك',
         CASE WHEN a.price > 0
              THEN my_name || ' قدّم عرضًا بـ ' || to_char(round(a.price), 'FM999,999,999,999') || ' ريال على طلبك'
              ELSE my_name || ' قدّم عرضًا على طلبك، اطّلع عليه الآن' END,
         'request', a.request_id, me, false
    FROM requests r
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> me;
  GET DIAGNOSTICS told = ROW_COUNT;
  RETURN told;
END $$;
COMMENT ON FUNCTION quote_reoffered_tells_customer(uuid) IS
  '0489 (B9): a quote filed again after its contractor withdrew it tells the customer as a new offer, in '
  'quote_filed_tells_customer''s words, every time (each follows a metered withdrawal, 0307); the '
  'first filing keeps its once-for-ever answer. Called by core''s fileQuote.';
REVOKE ALL ON FUNCTION quote_reoffered_tells_customer(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_reoffered_tells_customer(uuid) TO mokawlon_app;
