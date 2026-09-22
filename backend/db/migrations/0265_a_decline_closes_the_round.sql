-- Up Migration

-- 0265 — batch 36 fixes: a decline closes the round (Elsaid, 2026-09-23), and a note on 0264.
--
-- c8 built it on 0263: the customer counters 30,000, then declines; the contractor then
-- "accepts", and the negotiation reads `agreed` at a number its maker had withdrawn — the
-- lookup took the other side's latest COUNTER and ignored everything filed after it. Elsaid's
-- decision: a decline closes the round. An acceptance answers the other side's latest counter
-- only when no decline — by either side — has been filed since; otherwise it answers nothing
-- until a fresh counter is filed, under the same name (`accept_answers_counter`), with the
-- message saying which.
--
-- Two decisions on 0264's announcement, both Elsaid's (2026-09-23), recorded here because 0264
-- is applied and its text is checksum-locked:
--   * THE EXCLUSIONS COME BEFORE THE PAGE OF TWELVE. Firebase took the twelve newest in the
--     city first and then dropped the unavailable, the customer and duplicates from that page,
--     so a trade whose twelve newest were all unavailable announced to nobody (c8 built it:
--     thirteen contractors, twelve newest unavailable → Firebase 0, 0264 1). 0264's order —
--     exclude, then take the twelve newest of those left — stands: every project reaches up
--     to twelve real candidates per trade. The 0264 header's «ported to one statement» is
--     true of the shape and not of this rule; the suite pins the rule with a fixture whose
--     twelve newest are unavailable.
--   * The customer's decision notice stays, and the announcement fires on first publication
--     only (both were assumptions in 0264's header; now decisions).
--
-- Read alongside 0264: the five-trade cap in the announcement (`LIMIT 5`) is defence in depth —
-- `request_trades_ordinal_check` is `ordinal BETWEEN 1 AND 5` with `UNIQUE (request_id,
-- ordinal)`, so a project cannot hold a sixth trade at all, and a test for the cap would have
-- to violate the CHECK (c8, batch 36). Nothing pins it and nothing needs to.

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
