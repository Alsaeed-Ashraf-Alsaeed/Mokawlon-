-- منصة مقاولون — a quote is haggled over, and a site visit is arranged, through two doors.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- D15 and D17. In Firebase both were client-side merges onto the offer document, guarded by
-- `roundsAppendOnly` / `roundsFrozenAfterDecision` (rules that can bound a list's LENGTH and
-- nothing else) and by the app's `canCounter`; the other side was told best-effort after
-- the write. Here each is one door, one transaction, and the notice is inside it.
--
-- ## ROUNDS (D15) — `application_round`
--
-- `negotiation_rounds` has existed since 0040 with `trg_rounds_frozen` in front of it: a
-- round is offered in its maker's own name as the side they are on, only on a `pending`
-- quote, gapless and in order, eight at most (the CHECK). The app has held INSERT on the
-- table directly, which the trigger made safe — but a round is not only a row: it moves the
-- quote's `negotiation` (countered / agreed / declined) and, when the CONTRACTOR proposes a
-- number, the quote's `price` and `duration_days` — Firebase's `appendQuoteRound` patched
-- both in the same merge. The app cannot UPDATE `applications`, so a direct INSERT left the
-- quote's summary stale. **The door is the only writer now; the direct INSERT is revoked.**
--
-- What the door keeps from Firebase: any party may file any kind at any time while the quote
-- is pending — `accepted` on round one accepts the original terms, and the client's
-- `awaitingRoundFrom` is guidance, not a rule. What it does NOT keep: Firebase let a
-- REJECTED quote keep negotiating ("a rejected offer being re-quoted is a path the rules
-- allow on purpose"). Here a rejected quote is re-filed first (D13, `application_requote`,
-- back to pending) and negotiates after — one path instead of two, and the trigger already
-- said `pending` only.
--
-- The eighth round is the last, and the refusal is NAMED rather than left to the CHECK:
-- `negotiation_rounds_ordinal_check` is a real constraint, and core matches names, so a
-- refusal that arrived as a real constraint's name would be a 500 dressed as a 23514.
--
-- ## VISITS (D17) — `application_visit`
--
-- One visit per quote, three moves: PROPOSE (either side; the proposal is owned by whoever
-- made it), CONFIRM and DECLINE (the OTHER side, answering an open proposal). Firebase's
-- cubit: "a proposal is owned by whoever made it; confirming and declining answer an
-- existing one and must leave that ownership alone, or the two sides swap roles and each
-- waits on the other." A proposal must be in the future — the picker never offered a past
-- day — and the quote must still be live (`pending` or `approved`): a visit on a quote
-- that was turned down would be a notice to a customer who ended the conversation. That
-- last is a DEFAULT, not Firebase's (which checked nothing): recorded, not decided.
--
-- The notice carries the moment in the app's own words — «الأحد 25 مايو، 4:30 م» — built
-- here by `visit_moment_label`, a port of `formatVisitMoment` (site_visit_card.dart), in
-- Riyadh time, because the label is text in a notification row and the client that reads
-- it back must not have to know how it was made.
--
-- Both doors close the oracle as every door since 0256 does: not a party, and no such quote,
-- are one 23503 `quote_is_yours`.
--
-- ## AND `deny_change` GETS A NAME
--
-- The append-only trigger on this table (and on five others) raises «append_only: … is a
-- record, not a working copy» with no CONSTRAINT, so it reached core's `default: throw` as a
-- 500 and, in batch 34, reached a test's cleanup as an unexplained hang. Named `append_only`
-- here — the body is 0002's with one line changed — so the next caller who meets it is told
-- which rule they met.

-- Up Migration

CREATE OR REPLACE FUNCTION deny_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  RAISE EXCEPTION 'append_only: % is a record, not a working copy', TG_TABLE_NAME
    USING ERRCODE = '42501', CONSTRAINT = 'append_only';
END $$;

-- «الأحد 25 مايو، 4:30 م». Monday-first weekday array, as Dart's `weekday` is.
CREATE FUNCTION visit_moment_label(p_at timestamptz) RETURNS text
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT (ARRAY['الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد'])
           [extract(isodow FROM (p_at AT TIME ZONE 'Asia/Riyadh'))::int]
      || ' ' || extract(day FROM (p_at AT TIME ZONE 'Asia/Riyadh'))::int
      || ' ' || (ARRAY['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'])
           [extract(month FROM (p_at AT TIME ZONE 'Asia/Riyadh'))::int]
      || '، ' || (CASE WHEN extract(hour FROM (p_at AT TIME ZONE 'Asia/Riyadh'))::int % 12 = 0 THEN 12
                       ELSE extract(hour FROM (p_at AT TIME ZONE 'Asia/Riyadh'))::int % 12 END)
      || ':' || lpad(extract(minute FROM (p_at AT TIME ZONE 'Asia/Riyadh'))::int::text, 2, '0')
      || ' ' || (CASE WHEN extract(hour FROM (p_at AT TIME ZONE 'Asia/Riyadh'))::int < 12 THEN 'ص' ELSE 'م' END)
$$;

CREATE FUNCTION application_round(p_application uuid, p_kind round_kind, p_price numeric,
                                  p_duration_days int, p_note text)
RETURNS negotiation_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  a applications%ROWTYPE; r requests%ROWTYPE; me uuid := app_account_id();
  role_ party_role; other uuid; next_ negotiation_status; nth int; my_name text;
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

  INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
  VALUES (a.id, nth, me, role_, p_kind,
          greatest(coalesce(p_price, 0), 0), least(greatest(coalesce(p_duration_days, 0), 0), 3650),
          left(coalesce(p_note, ''), 280));

  next_ := CASE p_kind WHEN 'counter' THEN 'countered'::negotiation_status
                       WHEN 'accepted' THEN 'agreed'::negotiation_status
                       ELSE 'declined'::negotiation_status END;
  -- THE CONTRACTOR'S NUMBER IS THE QUOTE'S NUMBER, whatever the kind — Firebase patched
  -- `price` and `durationDays` onto the offer whenever the round was the contractor's and
  -- carried one. A customer's counter moves nothing on the quote: it is a proposal until the
  -- contractor files a round that carries it.
  UPDATE applications
     SET negotiation = next_,
         price = CASE WHEN role_ = 'contractor' AND coalesce(p_price, 0) > 0 THEN p_price ELSE price END,
         duration_days = CASE WHEN role_ = 'contractor' AND coalesce(p_duration_days, 0) > 0
                              THEN least(p_duration_days, 3650) ELSE duration_days END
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

CREATE FUNCTION application_visit(p_application uuid, p_status visit_status, p_visit_at timestamptz)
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
    IF a.visit_proposed_by = me THEN
      RAISE EXCEPTION 'a proposed visit is answered by the other side'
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

-- THE DOORS ARE THE ONLY WRITERS. The direct INSERT the app held since 0040 is taken away:
-- through it a round landed without the quote's `negotiation` or price moving, and without
-- the other side being told. `trg_rounds_frozen` stays — it is the second layer, and the
-- ETL path still inserts directly under it.
REVOKE INSERT ON negotiation_rounds FROM mokawlon_app;
-- And the declared surface says so, in the same change (0180's table; the audit reconciles it).
UPDATE app_write_surface
   SET ins = false,
       why = 'append-only, and since 0262 written only by application_round: a direct INSERT left the quote''s negotiation and price stale and the other side untold'
 WHERE table_name = 'negotiation_rounds';
REVOKE ALL ON FUNCTION application_round(uuid, round_kind, numeric, int, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION application_visit(uuid, visit_status, timestamptz) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION visit_moment_label(timestamptz) FROM PUBLIC, mokawlon_ro;
GRANT EXECUTE ON FUNCTION application_round(uuid, round_kind, numeric, int, text) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION application_visit(uuid, visit_status, timestamptz) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION visit_moment_label(timestamptz) TO mokawlon_app, mokawlon_worker;
