-- 0462: the rating end-to-end walk's one notice finding (the owner, 16 Nov 2026, first-hand: «do a full rating logic sensrio and
-- everything the ui to check the the whole rating system end to end is perfect»; walk: .git/mokawlon-2a/rating/e2e/api/walk.mjs).
--
--   * «تقييم جديد» CUTS THE RATER'S NAME AT 40, as «رد على تقييمك» has cut the replier's since 0461: a rater with a 120-character
--     name sent a 136-character notice body. The property's and the good's rating notices carry no name, so this is the one door.
-- Nothing else changes: review_write is 0461's statement with that one line.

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
         OR (p_criteria ->> k)::numeric < 1 OR (p_criteria ->> k)::numeric > 5
         -- 0461: in halves, as the rate is.
         OR ((p_criteria ->> k)::numeric * 2) <> floor((p_criteria ->> k)::numeric * 2) THEN
        RAISE EXCEPTION 'an unknown criterion, or a score that is not one to five in halves: %', k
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
  -- 0462: cut at 40, as the replier's name is (0461) — a long name made «تقييم جديد» a paragraph.
  SELECT notice_cut(coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين'), 40) INTO my_name FROM accounts WHERE id = me;
  -- 0461: never to an account that has left.
  INSERT INTO notifications (account_id, type, title, body, opens, target_id, actor_id, by_system)
  SELECT a.id, 'newRating', 'تقييم جديد',
         my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5',
         'ratings', rid, me, false
    FROM accounts a WHERE a.id = p_subject AND a.deleted_at IS NULL;
  RETURN rid;
END $function$;
REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) TO mokawlon_app;
