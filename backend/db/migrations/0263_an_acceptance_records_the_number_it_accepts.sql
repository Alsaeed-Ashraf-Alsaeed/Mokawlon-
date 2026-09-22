-- Up Migration

-- 0263 — batch 35 fixes (mokawlon-c8).
--
-- TWO DEFECTS, both reachable from the wire, both in 0262's doors.
--
-- 1. «accepted» RECORDED THE ACCEPTER'S NUMBER, NOT THE NUMBER BEING ACCEPTED. The 0262
--    body moved the quote's price on ANY round the contractor filed that carried one, the
--    acceptance included — so a contractor accepting the customer's 30,000 while sending
--    47,000 set the price to 47,000 under the word "accepted", and one accepting while
--    sending nothing left the price at the pre-negotiation 50,000. Either way the customer
--    was told «وافق على السعر المقترح», and `engagements.agreed_price` — which a plan, a
--    commission and a dispute all read — inherited the wrong number at the hire.
--
--    The 0262 test could not see it: its counter and its acceptance both carried 25000, so
--    "the counter's number is recorded" and "the accepter's number wins" were the same run.
--
--    Now an acceptance ANSWERS the other side's latest counter and records THAT round's
--    price and duration on the quote and on the acceptance row itself. It carries no number
--    of its own: none is fine (the client need not repeat it), the same number is fine (the
--    client may echo it), a DIFFERENT number is refused by name — silently ignoring it would
--    be a schema that strips rather than refuses. With no counter by the other side to
--    answer, an acceptance is refused too: `agreed` with nothing agreed is a notice about a
--    price nobody proposed.
--
-- 2. AN UNOWNED PROPOSAL COULD BE CONFIRMED BY ANYONE. `IF a.visit_proposed_by = me` is
--    NULL when the column is NULL, the IF does not fire, and the row falls through to
--    permitted. The loader writes exactly that row (`load/requests.mjs`: the proposer is
--    NULL when Firebase had none OR when the lookup did not resolve, while `visit_status`
--    copies `proposed`), so a contractor could confirm a legacy proposal that was very
--    likely their own, and the customer was told «أكد … معاينة الموقع». NOT FOUND is a
--    refusal, never a pass (`trg_applications_gate`): an unowned proposal is unanswerable
--    and needs a fresh one.

CREATE OR REPLACE FUNCTION application_round(p_application uuid, p_kind round_kind, p_price numeric,
                                             p_duration_days int, p_note text)
RETURNS negotiation_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE; me uuid := app_account_id();
  role_ party_role; other uuid; next_ negotiation_status; nth int; my_name text;
  -- What the round row records. For a counter, the caller's numbers clamped; for an
  -- acceptance, the numbers of the counter being accepted.
  rec_price numeric; rec_days int;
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
    -- AN ACCEPTANCE ANSWERS THE OTHER SIDE'S LATEST COUNTER, and takes its numbers. The
    -- accepter has no number of their own here: a different one is a counter wearing the
    -- word "accepted", and is refused rather than recorded or dropped.
    SELECT price, duration_days INTO rec_price, rec_days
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

CREATE OR REPLACE FUNCTION application_visit(p_application uuid, p_status visit_status, p_visit_at timestamptz)
RETURNS visit_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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

  IF p_status = 'proposed' THEN
    IF p_visit_at IS NULL OR p_visit_at <= now() THEN
      RAISE EXCEPTION 'a visit is proposed for a moment still to come'
        USING ERRCODE = '23514', CONSTRAINT = 'visit_in_future';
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
    at_ := a.visit_at;
    UPDATE applications SET visit_status = p_status WHERE id = a.id;
  END IF;

  IF app_is_etl() THEN RETURN p_status; END IF;
  other := CASE WHEN role_ = 'contractor' THEN r.customer_id ELSE a.contractor_id END;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (other, 'applicationUpdate',
          CASE p_status WHEN 'proposed'  THEN 'طلب معاينة للموقع'
                        WHEN 'confirmed' THEN 'تم تأكيد موعد المعاينة'
                        ELSE 'تعذر موعد المعاينة' END,
          CASE p_status WHEN 'proposed'  THEN my_name || ' يقترح معاينة الموقع ' || visit_moment_label(at_)
                        WHEN 'confirmed' THEN 'أكد ' || my_name || ' معاينة الموقع ' || visit_moment_label(at_)
                        ELSE 'اعتذر ' || my_name || ' عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر' END,
          'request', r.id, me, false);
  RETURN p_status;
END $$;

-- A replace keeps a function's ACL, and the grants are restated anyway so the file says what
-- the surface is (0262's shape).
REVOKE ALL ON FUNCTION application_round(uuid, round_kind, numeric, int, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION application_visit(uuid, visit_status, timestamptz) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_round(uuid, round_kind, numeric, int, text) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION application_visit(uuid, visit_status, timestamptz) TO mokawlon_app;
