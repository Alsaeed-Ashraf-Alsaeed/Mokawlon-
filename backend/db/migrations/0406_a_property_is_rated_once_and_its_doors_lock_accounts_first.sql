-- Up Migration

-- THE OWNER'S RULE (12 Nov 2026, said three times, last «only once per thing»): a rating belongs to the THING, the project, the property
-- or the good, never to the person. 0402 limited a PAIR of people to one rating, so a publisher with two properties could be rated by the
-- same person only once. That index goes. One rating per PROPERTY stays, as a unique index, whoever took the ad: the second deal of a
-- reopened ad (0401) cannot carry a second rating. (One per deal stays as 0402 made it; a deal has one property, so it is implied.)
DROP INDEX property_reviews_one_per_pair;
-- Asked by the write door's ON CONFLICT and by the button's question (property_review_can_write) on every Deal read that carries `canRate`.
CREATE UNIQUE INDEX property_reviews_one_per_property ON property_reviews (property_id);

-- The write door: the rule above, and accounts first (N1 of the S-B audit). CREATE OR REPLACE restates the body; the event trigger
-- strips EXECUTE on every CREATE/ALTER FUNCTION, so the grants are restated under it (owner and app; not the worker, not the read-only role).
CREATE OR REPLACE FUNCTION public.property_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  -- Only the person named, and ONE answer for not-yours and not-there.
  SELECT x.property_id, x.owner_id INTO v_property, v_owner FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST, then the ad's row, then the deal's. What this door writes below notices the OWNER, and that insert takes the
  -- owner's account row FOR KEY SHARE; the owner's own deletion (account_delete, 0398) takes `accounts` first and then touches their
  -- ads. A door that held the ad's row while it waited for the account's row met that deletion head-on (40P01, one of the two
  -- killed; measured three runs of three by general's probe, 12 Nov 2026). Taking the account's row first makes the two queue.
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.property_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.owner_id, 'propertyRated', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || left(d.property_title, 40) || '».',
          'account', me, false);
  outcome := 'written';
END $function$;
COMMENT ON FUNCTION property_review_write(uuid, numeric, text) IS
  'S-B2: the person named in a confirmed deal rates its owner, once per PROPERTY (owner, 12 Nov 2026). Refusals are outcomes and write nothing; the owner is told without the stars. Locks accounts, then the ad, then the deal.';
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

-- The button's question: the same rule, so that it says yes exactly when the door would write.
CREATE OR REPLACE FUNCTION public.property_review_can_write(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM property_deals d
     WHERE d.id = p_deal AND d.taker_id = app_account_id() AND d.state = 'confirmed'
       AND NOT EXISTS (SELECT 1 FROM property_reviews r
                        WHERE r.property_id = d.property_id))
$function$;
COMMENT ON FUNCTION property_review_can_write(uuid) IS
  'S-B2: may the caller rate this deal now: the person named, confirmed, and nothing rated for the property (owner, 12 Nov 2026). Sees a taken-down rating too: it is the door''s own rule.';
REVOKE ALL ON FUNCTION property_review_can_write(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_can_write(uuid) TO mokawlon_app;

-- S-A's answer door (0396, 0401) has the same shape: it holds the ad's row and then notices the owner. Same fix, same grants.
CREATE OR REPLACE FUNCTION public.property_deal_answer(p_deal uuid, p_accept boolean, OUT outcome text, OUT deal_state property_deal_state)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d property_deals%ROWTYPE; v_property uuid; v_owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  deal_state := NULL;
  IF p_accept IS NULL THEN
    RAISE EXCEPTION 'an answer is yes or no' USING ERRCODE = '22023', CONSTRAINT = 'answer_required';
  END IF;
  -- Only the person named, and ONE answer for not-yours and not-there.
  SELECT x.property_id, x.owner_id INTO v_property, v_owner FROM property_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- ACCOUNTS FIRST, then the ad's row, then the deal's. What this door writes below notices the OWNER, and that insert takes the
  -- owner's account row FOR KEY SHARE; the owner's own deletion (account_delete, 0398) takes `accounts` first and then touches their
  -- ads. A door that held the ad's row while it waited for the account's row met that deletion head-on (40P01, one of the two
  -- killed; measured three runs of three by general's probe, 12 Nov 2026). Taking the account's row first makes the two queue.
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  deal_state := d.state;
  IF d.state <> 'proposed' THEN outcome := 'not_open'; RETURN; END IF;
  IF blocked_between(me, d.owner_id) THEN outcome := 'blocked'; RETURN; END IF;
  -- A dead ad can never be confirmed. An ad that left BY TIME changed no row, so no trigger voided this: do it here.
  IF NOT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = d.property_id) THEN
    UPDATE property_deals SET state = 'voided', answered_at = now() WHERE id = d.id;
    deal_state := 'voided'; outcome := 'voided'; RETURN;
  END IF;
  IF p_accept THEN
    -- The deal first: once it is 'confirmed' the void trigger, woken by the close below, finds nothing open to void.
    UPDATE property_deals SET state = 'confirmed', answered_at = now() WHERE id = d.id;
    UPDATE properties SET deal_status = 'closed' WHERE id = d.property_id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealConfirmed', 'تأكيد أخذ عقارك',
            'أُغلق إعلان «' || left(d.property_title, 40) || '» بعد تأكيد الطرف الآخر، ويمكنه الآن تقييمك.',
            'property', d.property_id, me, false);
    deal_state := 'confirmed'; outcome := 'confirmed';
  ELSE
    UPDATE property_deals SET state = 'declined', answered_at = now() WHERE id = d.id;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (d.owner_id, 'dealDeclined', 'لم يتم تأكيد أخذ العقار',
            'رفض الطرف الآخر تأكيد أخذ «' || left(d.property_title, 40) || '». لم يُغلق الإعلان.',
            'property', d.property_id, me, false);
    deal_state := 'declined'; outcome := 'declined';
  END IF;
END $function$;
REVOKE ALL ON FUNCTION property_deal_answer(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_deal_answer(uuid, boolean) TO mokawlon_app;
