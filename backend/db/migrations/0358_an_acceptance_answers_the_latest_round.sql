-- Up Migration

-- 0358 — an acceptance answers the latest round (TURN-c; phone's reading of 0356, 6 Nov 2026).
--
-- 0356 made a counter wait its turn and a decline answer the other side's latest counter, read from
-- the latest ROUND. The acceptance kept 0263/0265's test, the other side's latest COUNTER with no
-- decline after it, which does not look at what came after that counter. So the door took:
--   (a) K counters, C accepts, C accepts again: each a round and a notice to K, up to the cap —
--       the shape of FR17 T-b's decline spam, through the other answer;
--   (b) K counters, C counters, C accepts K's older counter: an answer out of its turn, to a number
--       C had already countered.
-- Neither client offers either: the site's contractor accepts only under the customer's latest
-- counter (OfferFormLive, awaitingRoundFrom), its customer files no acceptance round, and the app's
-- arm needs the latest round to be the other side's counter (phone's TURN-b). A rule a client keeps
-- holds only for that client, so the door keeps it too: an acceptance needs the latest round to be
-- the other side's counter, as a decline does. The rest of 0263's acceptance (the number it records,
-- the decline after the counter, no number of its own) is unchanged; the decline test is now implied
-- by the new one and is kept, word for word.
--
-- The function is restated whole, from 0356 with this one check added before the acceptance's own;
-- everything else is 0356's, word for word, and its grant is restated beside it.

CREATE OR REPLACE FUNCTION application_round(p_application uuid, p_kind round_kind, p_price numeric,
                                             p_duration_days int, p_note text)
RETURNS negotiation_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE; me uuid := app_account_id();
  role_ party_role; other uuid; next_ negotiation_status; nth int; my_name text;
  rec_price numeric; rec_days int; counter_nth int;
BEGIN
  IF p_application IS NULL OR p_kind IS NULL THEN
    RAISE EXCEPTION 'a round needs a quote and a kind' USING ERRCODE = '22023', CONSTRAINT = 'round_required';
  END IF;
  -- The project first, then the quote (0223, 0259): one lock order everywhere.
  SELECT * INTO a FROM applications WHERE id = p_application;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  SELECT * INTO r FROM requests WHERE id = a.request_id FOR UPDATE;
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  role_ := CASE WHEN me = a.contractor_id THEN 'contractor'::party_role
                WHEN me = r.customer_id  THEN 'customer'::party_role END;
  -- Not a party and no such quote are ONE answer.
  IF role_ IS NULL THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF a.status <> 'pending' THEN
    RAISE EXCEPTION 'the negotiation closed when the quote was %', a.status
      USING ERRCODE = '23514', CONSTRAINT = 'quote_negotiable';
  END IF;
  SELECT coalesce(max(ordinal), 0) + 1 INTO nth FROM negotiation_rounds WHERE application_id = a.id;
  IF nth > 8 THEN
    RAISE EXCEPTION 'eight rounds is the most a quote is haggled over'
      USING ERRCODE = '23514', CONSTRAINT = 'rounds_full';
  END IF;
  -- A COUNTER IS FILED IN ITS MAKER'S TURN (0356). The side whose counter is the latest round
  -- waits for the other side's answer: an acceptance, a decline or a counter of its own. An
  -- acceptance or a decline ends the exchange and owes nobody, so after one either side may
  -- counter; with no round yet nobody owes one either. The quote's row is locked above, so two
  -- counters from one side in one moment are taken one after the other, and the second meets
  -- the first.
  IF p_kind = 'counter' AND EXISTS (
       SELECT 1 FROM (SELECT by_role, kind FROM negotiation_rounds WHERE application_id = a.id
                       ORDER BY ordinal DESC LIMIT 1) latest
        WHERE latest.kind = 'counter' AND latest.by_role = role_) THEN
    RAISE EXCEPTION 'a counter waits for the other side''s answer to the last one, which was yours'
      USING ERRCODE = '23514', CONSTRAINT = 'round_turn';
  END IF;

  -- A DECLINE ANSWERS THE OTHER SIDE'S LATEST COUNTER (0356, rev11's FR17 T-b), as an acceptance
  -- answers one: the latest round must be a counter, and not the decliner's own. So a side cannot
  -- decline its own counter and hand the turn back to itself, and there is nothing to decline
  -- before any counter, or after an acceptance or a decline.
  IF p_kind = 'declined' AND NOT EXISTS (
       SELECT 1 FROM (SELECT by_role, kind FROM negotiation_rounds WHERE application_id = a.id
                       ORDER BY ordinal DESC LIMIT 1) latest
        WHERE latest.kind = 'counter' AND latest.by_role <> role_) THEN
    RAISE EXCEPTION 'a decline answers the other side''s latest counter, and the latest round is not one'
      USING ERRCODE = '23514', CONSTRAINT = 'decline_answers_counter';
  END IF;

  -- AN ACCEPTANCE ANSWERS THE LATEST ROUND (0358, TURN-c): the latest round must be the other side's
  -- counter, as for a decline. The check below found the other side's latest COUNTER, wherever it
  -- stood, so "accept, accept again" filed an acceptance after one's own, up to the cap, the other
  -- side told at every round; and a side that had countered since could still take the other's
  -- older number, out of its turn. Refused under 0263's name (`accept_answers_counter`), which the
  -- API answers as 409 `nothing_to_accept`.
  IF p_kind = 'accepted' AND NOT EXISTS (
       SELECT 1 FROM (SELECT by_role, kind FROM negotiation_rounds WHERE application_id = a.id
                       ORDER BY ordinal DESC LIMIT 1) latest
        WHERE latest.kind = 'counter' AND latest.by_role <> role_) THEN
    RAISE EXCEPTION 'an acceptance answers the other side''s latest counter, and the latest round is not one'
      USING ERRCODE = '23514', CONSTRAINT = 'accept_answers_counter';
  END IF;

  IF p_kind = 'accepted' THEN
    -- AN ACCEPTANCE ANSWERS THE OTHER SIDE'S LATEST COUNTER (0263), and only while no decline
    -- has been filed since (0265): a decline closes the round, and a number its maker walked
    -- away from is not there to be accepted. The accepter has no number of their own here.
    SELECT ordinal, price, duration_days INTO counter_nth, rec_price, rec_days
      FROM negotiation_rounds
     WHERE application_id = a.id AND by_role <> role_ AND kind = 'counter'
     ORDER BY ordinal DESC LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'an acceptance answers a counter, and the other side has made none'
        USING ERRCODE = '23514', CONSTRAINT = 'accept_answers_counter';
    END IF;
    IF EXISTS (SELECT 1 FROM negotiation_rounds
                WHERE application_id = a.id AND kind = 'declined' AND ordinal > counter_nth) THEN
      RAISE EXCEPTION 'an acceptance answers a counter, and the last one was declined; a fresh counter reopens the round'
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

  INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
  VALUES (a.id, nth, me, role_, p_kind, rec_price, rec_days, left(coalesce(p_note, ''), 280));

  next_ := CASE p_kind WHEN 'counter' THEN 'countered'::negotiation_status
                       WHEN 'accepted' THEN 'agreed'::negotiation_status
                       ELSE 'declined'::negotiation_status END;
  -- THE QUOTE'S NUMBER MOVES ON TWO ROUNDS ONLY: the contractor's counter (Firebase patched
  -- `price` and `durationDays` onto the offer whenever the contractor's round carried one),
  -- and an acceptance by either side, which records the counter it accepts. A customer's
  -- counter moves nothing: it is a proposal until the contractor accepts it, or files a
  -- round that carries it.
  UPDATE applications
     SET negotiation = next_,
         price = CASE WHEN (p_kind = 'accepted' OR role_ = 'contractor') AND coalesce(rec_price, 0) > 0
                      THEN rec_price ELSE price END,
         duration_days = CASE WHEN (p_kind = 'accepted' OR role_ = 'contractor') AND coalesce(rec_days, 0) > 0
                              THEN rec_days ELSE duration_days END
   WHERE id = a.id;

  -- The other side is told, in Firebase's words (`counterOfferProposed` / `counterOfferSettled`).
  IF app_is_etl() THEN RETURN next_; END IF;
  other := CASE WHEN role_ = 'contractor' THEN r.customer_id ELSE a.contractor_id END;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (other, 'applicationUpdate',
          CASE p_kind WHEN 'counter'  THEN 'عرض مقابل جديد'
                      WHEN 'accepted' THEN 'تم قبول العرض المقابل'
                      ELSE 'تم رفض العرض المقابل' END,
          CASE p_kind WHEN 'counter' THEN
                 CASE WHEN coalesce(p_price, 0) > 0 THEN my_name || ' يقترح ' || round(p_price)::text || ' ريال'
                      ELSE my_name || ' ردّ على العرض' END
               WHEN 'accepted' THEN my_name || ' وافق على السعر المقترح'
               ELSE my_name || ' لم يوافق على السعر المقترح' END,
          'request', r.id, me, false);
  RETURN next_;
END $$;

REVOKE ALL ON FUNCTION application_round(uuid, round_kind, numeric, int, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_round(uuid, round_kind, numeric, int, text) TO mokawlon_app;

COMMENT ON FUNCTION application_round(uuid, round_kind, numeric, integer, text) IS
  'One round of a quote''s negotiation (0262, 0263, 0265, 0356, 0358). An acceptance answers the OTHER side''s '
  'latest counter and records that counter''s price and duration; it carries no number of its own '
  '(a differing one is refused: accept_carries_no_number). DECIDED (Elsaid, 2026-09-23): a decline by '
  'EITHER side closes the round — an acceptance after any decline is refused (accept_answers_counter) '
  'until a fresh counter reopens it, so a party who declined a number cannot take it later; the '
  'other side re-offers. 0356: a counter is filed in its maker''s turn — the side whose counter is '
  'the latest round waits for the other side''s answer (round_turn); after an acceptance or a decline, '
  'or before any round, nobody owes one. A decline, like an acceptance, answers the other side''s '
  'latest counter: the latest round must be one (decline_answers_counter), so no side declines its '
  'own counter to take the turn back. 0358: an acceptance answers the latest round, which must be the '
  'other side''s counter (accept_answers_counter): never twice, and never an older counter after one''s own.';
