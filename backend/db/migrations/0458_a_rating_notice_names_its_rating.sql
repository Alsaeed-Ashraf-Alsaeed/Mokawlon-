-- 0458: a notice of a rating names the rating it is about, so a tap can open THAT rating with its reply box
-- (the owner, 15 Nov 2026, first-hand: «when a user get a rating show them a notifcation and a banner with reply to this
-- notifcation and when reply push a notifcation to the one who got replied»).
--
-- Since 0409/0410 a notice of a rating opened the reader's ratings page and nothing more: `opens = 'ratings'`, no id, and
-- notifications_check1 (0374) refused an id beside any place but 'complaint'. So neither the inbox row nor the push could
-- say which of the reader's ratings had arrived, and a reply from the notice was impossible: the page opened on all three
-- kinds, newest first, nothing focused.
--
-- Now:
--   * notifications_check1 lets 'ratings' carry an id (the rating's), and still lets it carry none (the rows already
--     written, and any later writer with no one rating to name). Every other place keeps 0374's rule.
--   * review_write (project, 0410), property_review_write and listing_review_write (property and good, 0454) put the
--     id of the rating they wrote on the notice. The three kinds share one id space (uuid v7), so the id alone finds it
--     on the reader's ratings page, which lists every kind.
-- Nothing else in the three doors changes: each is its latest statement, with `target_id` added to its notice.
-- The wire already carries it: core's notification row sends `targetId` beside a place (notifications.ts), and the worker
-- sends `target_id` as the push's `targetId` whatever the place (worker.ts).

ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1 CHECK (
  CASE WHEN opens IS NULL THEN (target_type IS NULL) = ((target_id IS NULL) AND (legacy_target IS NULL))
       ELSE target_type IS NULL AND legacy_target IS NULL
            AND CASE opens WHEN 'complaint' THEN target_id IS NOT NULL
                           WHEN 'ratings' THEN true
                           ELSE target_id IS NULL END END);

-- review_write: 0410's statement; its notice names the review.
CREATE OR REPLACE FUNCTION public.review_write(p_subject uuid, p_request uuid, p_rate numeric, p_body text, p_criteria jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); eng uuid; ended boolean; rid uuid; my_name text; k text;
BEGIN
  IF p_subject IS NULL OR p_request IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a review names who it is about, which project, and a rating'
      USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN
    RAISE EXCEPTION 'a rating is one to five, in halves' USING ERRCODE = '22023', CONSTRAINT = 'review_rate';
  END IF;
  IF p_subject = me THEN
    RAISE EXCEPTION 'a review is of somebody else' USING ERRCODE = '23514', CONSTRAINT = 'review_self';
  END IF;
  IF p_criteria IS NOT NULL THEN
    IF jsonb_typeof(p_criteria) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'the criteria are a map of name to score' USING ERRCODE = '22023', CONSTRAINT = 'criteria_unknown';
    END IF;
    FOR k IN SELECT jsonb_object_keys(p_criteria) LOOP
      IF k NOT IN ('workmanship', 'punctuality', 'cleanliness', 'priceAccuracy')
         OR jsonb_typeof(p_criteria -> k) <> 'number'
         OR (p_criteria ->> k)::numeric < 1 OR (p_criteria ->> k)::numeric > 5 THEN
        RAISE EXCEPTION 'an unknown criterion, or a score outside one to five: %', k
          USING ERRCODE = '22023', CONSTRAINT = 'criteria_unknown';
      END IF;
    END LOOP;
  END IF;
  -- THE ENTITLEMENT, in two answers. No such project, no hire between these two there: the one
  -- `not_hired`, so this door cannot be asked who hired whom. The hire found, in any state, and
  -- not yet ended (done or cancelled, 0389): `job_not_ended`, told to a party to that hire only.
  -- `can_review` is the button's question and reads the same.
  SELECT e.id, (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL) INTO eng, ended
    FROM engagement_parties p JOIN engagements e ON e.id = p.engagement_id
   WHERE p.account_id = me AND p.counterparty_id = p_subject
     AND e.request_id = p_request;
  IF eng IS NULL THEN
    RAISE EXCEPTION 'you review somebody you were hired with, for that job'
      USING ERRCODE = '23503', CONSTRAINT = 'not_hired';
  END IF;
  IF NOT ended THEN
    RAISE EXCEPTION 'a hire is rated once it has ended, done or cancelled'
      USING ERRCODE = '23514', CONSTRAINT = 'job_not_ended';
  END IF;
  -- The one rule the button's question asks too (0313): a review of mine for this job, taken down
  -- or not — a taken-down review is still the job's one review.
  IF review_written_by_me(eng) THEN
    RAISE EXCEPTION 'this job has your review already' USING ERRCODE = '23505', CONSTRAINT = 'already_reviewed';
  END IF;

  INSERT INTO reviews (subject_id, rater_id, engagement_id, rate, body)
  VALUES (p_subject, me, eng, p_rate, left(app_trim(coalesce(p_body, '')), 400))
  RETURNING id INTO rid;
  IF p_criteria IS NOT NULL THEN
    INSERT INTO review_criteria_scores (review_id, criterion, score)
    SELECT rid, key::review_criterion, value::numeric
      FROM jsonb_each_text(p_criteria);
  END IF;

  -- `NotificationEvents.newRating` / `projectRating`: the same words, to whoever was rated. The tap opens the rated person's
  -- ratings page (0409/0410; owner, 12 Nov 2026), no longer the project — on THIS review, whose id it carries (0458).
  IF app_is_etl() THEN RETURN rid; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  VALUES (p_subject, 'newRating', 'تقييم جديد',
          my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5',
          'ratings', rid, me, false);
  RETURN rid;
END $function$;
REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) TO mokawlon_app;

-- property_review_write: 0454's statement; its notice names the property review.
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
  -- ACCOUNTS FIRST, then the ad's row, then the deal's (0406: the owner's own deletion takes `accounts` first).
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM properties WHERE id = v_property FOR UPDATE;
  SELECT * INTO d FROM property_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO property_reviews (deal_id, property_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.property_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- The rated owner is told, without the stars or the name, and the tap opens their ratings page (0409) on THIS
  -- review, whose id it carries (0458).
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  VALUES (d.owner_id, 'propertyRated', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || notice_cut(d.property_title, 40) || '».',
          'ratings', review_id, me, false);
  outcome := 'written';
END $function$;
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

-- listing_review_write: 0454's statement; its notice names the good's review.
CREATE OR REPLACE FUNCTION public.listing_review_write(p_deal uuid, p_rate numeric, p_body text, OUT outcome text, OUT review_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
DECLARE me uuid := app_account_id(); d listing_deals%ROWTYPE; v_listing uuid; v_owner uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  review_id := NULL;
  IF p_deal IS NULL OR p_rate IS NULL THEN
    RAISE EXCEPTION 'a rating names the deal and gives a rate' USING ERRCODE = '22023', CONSTRAINT = 'review_required';
  END IF;
  IF p_rate < 1 OR p_rate > 5 OR (p_rate * 2) <> floor(p_rate * 2) THEN outcome := 'bad_rate'; RETURN; END IF;
  SELECT x.listing_id, x.owner_id INTO v_listing, v_owner FROM listing_deals x WHERE x.id = p_deal AND x.taker_id = me;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;
  PERFORM 1 FROM listings WHERE id = v_listing FOR UPDATE;
  SELECT * INTO d FROM listing_deals WHERE id = p_deal FOR UPDATE;
  IF d.state <> 'confirmed' THEN outcome := 'not_confirmed'; RETURN; END IF;
  INSERT INTO listing_reviews (deal_id, listing_id, subject_id, rater_id, rate, body)
  VALUES (d.id, d.listing_id, d.owner_id, me, p_rate, left(coalesce(app_trim(p_body), ''), 400))
  ON CONFLICT DO NOTHING
  RETURNING id INTO review_id;
  IF review_id IS NULL THEN outcome := 'already_rated'; RETURN; END IF;
  -- The rated publisher is told, without the stars or the name, and the tap opens their ratings page (0409) on THIS
  -- review, whose id it carries (0458).
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  VALUES (d.owner_id, 'newRating', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || notice_cut(d.listing_title, 40) || '».',
          'ratings', review_id, me, false);
  outcome := 'written';
END $function$;
REVOKE ALL ON FUNCTION listing_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review_write(uuid, numeric, text) TO mokawlon_app;
