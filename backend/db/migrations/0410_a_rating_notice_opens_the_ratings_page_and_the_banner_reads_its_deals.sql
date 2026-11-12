-- منصة مقاولون — S-R, step 2 of 2, and S-H: a notice about a rating opens the ratings page, and the two reads the apps now make have
-- their indexes.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE RATINGS PAGE (owner, 12 Nov 2026: the rated party presses the notice and lands on ONE page with every rating it received —
-- projects, properties, goods; the profile's rating card opens the same page). The two notices a rating causes switch from where they
-- opened to the place 0409 added: `propertyRated` (S-B, 0402/0406) opened the reader's profile (`account`), and the project review's
-- `newRating` (0271) opened the project (target `request`). Each now carries `opens = 'ratings'` and no target, the one shape
-- notifications_check1 allows for a place that is not a case. Their words do not change. Old rows keep what they were written with:
-- a notice is a record of what was said, and the project page it opened still opens.
--   The reply notice (`newComment` to the WRITER of a rating) is not one of these: its reader is the rater, whose page this is not.
--   The moderation notices about a rating (0400, type `moderation` since 0404) are general's lane and are left as they are.
--
-- THE THREE INDEXES, each under the query it serves:
--   property_reviews_subject    S-R's list (core/src/ratings.ts): the caller's received property ratings, newest first, keyset.
--                               0406 dropped `property_reviews_one_per_pair`, whose leading column was the subject and which 0402
--                               named as the profile list's index; nothing led with the subject after it. Partial on the live rows,
--                               as `reviews_subject` (0325) is for the project half of the same list.
--   property_deals_taker_proposed   S-H's banner (core/src/deal-tasks.ts): the caller's deals as the person named that still ask
--   property_deals_taker_confirmed  something of them — a proposal to answer, a confirmed deal to rate. ONE INDEX PER STATE, each
--                                   partial on it, so the declined, withdrawn and voided deals a person collects over the years
--                                   are never read on the app's every open, and the state is never an index COLUMN: under row
--                                   security a qual whose operator is not leakproof cannot reach an index condition, and enum
--                                   equality (`enum_eq`) is not leakproof, so an index (taker_id, state, proposed_at, id) is
--                                   walked by taker_id alone and its order lost (measured: the planner took the site's every open
--                                   proposal, `property_deals_one_open`, instead). A partial predicate is proved from the query's
--                                   quals all the same, so each list's index is chosen by its state and walked in its order.
--                                   `property_deals_taker` (taker_id) stays: it is the foreign key's referencing side for an
--                                   account's deletion, which must see every state.

-- Up Migration

-- S-R: WHERE subject_id = app_account_id() AND deleted_at IS NULL [AND (written_at, id) < ($1, $2)] ORDER BY written_at DESC, id DESC
--      LIMIT 21 — the property half of GET /api/v1/me/ratings (and of S-C's public list of one account's ratings).
CREATE INDEX property_reviews_subject ON property_reviews (subject_id, written_at DESC, id DESC) WHERE deleted_at IS NULL;

-- S-H: WHERE taker_id = app_account_id() AND state = 'proposed' ORDER BY proposed_at DESC, id DESC LIMIT 10 — the banner's proposals
--      to answer (GET /api/v1/me/deal-tasks, toAnswer).
CREATE INDEX property_deals_taker_proposed ON property_deals (taker_id, proposed_at DESC, id DESC) WHERE state = 'proposed';
-- S-H: WHERE taker_id = app_account_id() AND state = 'confirmed' ORDER BY proposed_at DESC, id DESC LIMIT 10 — the banner's deals to
--      rate (toRate).
CREATE INDEX property_deals_taker_confirmed ON property_deals (taker_id, proposed_at DESC, id DESC) WHERE state = 'confirmed';

-- The property rating's door, as 0406 left it, with its notice opening the ratings page. CREATE OR REPLACE restates the body; the
-- event trigger strips EXECUTE on every CREATE/ALTER FUNCTION, so the grants are restated under it (the app only).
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
  -- The rated owner is told, without the stars or the name, and the tap opens their ratings page (0409).
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (d.owner_id, 'propertyRated', 'وصلك تقييم جديد',
          'وصلك تقييم جديد على «' || left(d.property_title, 40) || '».',
          'ratings', me, false);
  outcome := 'written';
END $function$;
COMMENT ON FUNCTION property_review_write(uuid, numeric, text) IS
  'S-B2: the person named in a confirmed deal rates its owner, once per PROPERTY (owner, 12 Nov 2026). Refusals are outcomes and write nothing; the owner is told without the stars, and the notice opens the ratings page (0410). Locks accounts, then the ad, then the deal.';
REVOKE ALL ON FUNCTION property_review_write(uuid, numeric, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review_write(uuid, numeric, text) TO mokawlon_app;

-- The project review's door, as 0389 left it, with its notice opening the ratings page instead of the project. Only that INSERT
-- changes. Grants restated as above.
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
  -- ratings page (0409/0410; owner, 12 Nov 2026), no longer the project.
  IF app_is_etl() THEN RETURN rid; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
  VALUES (p_subject, 'newRating', 'تقييم جديد',
          my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5',
          'ratings', me, false);
  RETURN rid;
END $function$;
REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) TO mokawlon_app;
