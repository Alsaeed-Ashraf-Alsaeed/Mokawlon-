-- منصة مقاولون — 0505: a contractor's rating of the customer he worked for scores four things of the customer's own, as the customer's rating of a contractor scores the contractor's four.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 22 Nov 2026, first-hand, «14-fix it», to the path walk's item: «rating sheets differ: customer→contractor has 4
-- detailed criteria + the «أقر…» checkbox; contractor→customer has stars + text only». The two sheets become one shape: the
-- contractor rating a customer gets four criteria suited to a customer and the same confirmation, stored and shown as the
-- contractor's criteria are. The four, appended to `review_criterion` in this order (the app's `ReviewCriterion` names them, with
-- the same order, which 0015's test holds):
--
--   requirementsClarity   «وضوح المتطلبات»
--   paymentCommitment     «الالتزام بالدفعات»
--   responsiveness        «سرعة التجاوب»
--   agreementCommitment   «الالتزام بالاتفاق»
--
-- WHERE THEY ARE STORED: where the contractor's are, `review_criteria_scores` (0070), one row per scored criterion, read by the
-- ratings page and the public profile's ratings (core/src/ratings.ts attachCriteria) as the contractor's are.
--
-- WHO SCORES WHICH: `review_write` reads the caller's own party row of the hire, as it already does, and now its ROLE too. The
-- customer of the hire rates the contractor, and scores the contractor's four (0015); the contractor of the hire rates the
-- customer, and scores the customer's four. A score from the other side's four is refused by the door's own name for a bad
-- criterion, `criteria_unknown` (the API's 400 `validation_failed`), and nothing is written. Checked AFTER the hire is found, so a
-- caller who is no party to the hire is told `not_hired` as before, and learns nothing of anybody's role. The shape check before it
-- (a map of names to scores, one to five in halves) now knows all eight names.
--
-- NOTHING ELSE MOVES. The criteria cache `contractor_criteria_avg` is a contractor's (0272): a customer has none, and the triggers
-- that refresh it are unchanged. The notice to the rated person is 0462's, word for word: a rating with scores tells as one without.
--
-- THE NEW VALUES ARE USED ONLY INSIDE THIS FUNCTION'S BODY, as text, and the cast `key::review_criterion` runs when a review is
-- written, after this deploy's transaction has committed: a value added by ALTER TYPE cannot be used in the transaction that adds
-- it, and a plpgsql body is not parsed for its literals until it runs (0459, docs/LESSONS.md 15 Nov 2026).

-- Up Migration

ALTER TYPE review_criterion ADD VALUE 'requirementsClarity';
ALTER TYPE review_criterion ADD VALUE 'paymentCommitment';
ALTER TYPE review_criterion ADD VALUE 'responsiveness';
ALTER TYPE review_criterion ADD VALUE 'agreementCommitment';

CREATE OR REPLACE FUNCTION public.review_write(p_subject uuid, p_request uuid, p_rate numeric, p_body text, p_criteria jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); eng uuid; ended boolean; rid uuid; my_name text; k text;
  -- 0505: the caller's role in the hire, which says whose four criteria the review may score.
  my_role party_role;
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
      -- 0505: the contractor's four, then the customer's four; which side's a review may score is asked once the hire is found.
      IF k NOT IN ('workmanship', 'punctuality', 'cleanliness', 'priceAccuracy',
                   'requirementsClarity', 'paymentCommitment', 'responsiveness', 'agreementCommitment')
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
  SELECT e.id, (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL), p.role INTO eng, ended, my_role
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
  -- 0505: the customer of the hire scores the contractor's four; the contractor of the hire scores the customer's four.
  IF p_criteria IS NOT NULL THEN
    FOR k IN SELECT jsonb_object_keys(p_criteria) LOOP
      IF k <> ALL (CASE WHEN my_role = 'customer'
                        THEN ARRAY['workmanship', 'punctuality', 'cleanliness', 'priceAccuracy']
                        ELSE ARRAY['requirementsClarity', 'paymentCommitment', 'responsiveness', 'agreementCommitment'] END) THEN
        RAISE EXCEPTION 'a criterion the other side is scored on: %', k
          USING ERRCODE = '22023', CONSTRAINT = 'criteria_unknown';
      END IF;
    END LOOP;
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
