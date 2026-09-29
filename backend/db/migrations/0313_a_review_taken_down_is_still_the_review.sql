-- 0313 — the button's question sees what the door sees (rev, H6-1 MEDIUM).
--
-- `can_review` (0070) is SECURITY INVOKER: it reads `reviews` through `reviews_read`, which hides a
-- taken-down row (deleted_at, set by O3's takedown) from its own rater. `review_write` (0271) is a
-- definer and counts every non-legacy row. So after a takedown F2 and B7 both said "you may
-- review", and F1 then refused with `already_reviewed` — measured by the reviewer as mokawlon_app:
-- F2 {review:null, canReview:true}, F1 409, can_review true as the app and false as the owner. The
-- app offered a review it could never file, then said it was recorded, on every visit.
--
-- ONE RULE, ONE IMPLEMENTATION. `review_written_by_me(engagement)` answers, for the CALLER only,
-- whether a non-legacy review of theirs exists for that engagement — taken down or not. The door
-- asks it; `can_review` asks it whenever the rater is the caller, which is every product caller
-- (each passes app_account_id() as the rater). A definer that took any rater would answer "has X
-- reviewed that job"; this one names no rater, so it tells the caller only about themselves.
--
-- DECIDED (small; recorded in docs/YOUR-STEPS.md): a review a moderator took down is still the
-- job's one review. The customer may not write another for the same job — what `review_write` and
-- `reviews_once_per_job` already held — and O3's restore stays coherent.
--
-- GRANTS: the event trigger `mokawlon_functions_not_public` revokes a DEFINER's EXECUTE from
-- mokawlon_app and mokawlon_worker on every CREATE FUNCTION, OR REPLACE included — so the helper is
-- granted to the app here, and `review_write` is granted to the app again after its replace.
-- `can_review` stays an invoker: its replace keeps its grants (the trigger takes only PUBLIC and
-- mokawlon_ro from an invoker). The WORKER is not granted the helper: no function, policy, view or
-- worker path calls `can_review` (measured 28 Sep), so it needs none. A worker path that one day
-- asks `can_review` fails loudly, and before it reaches the helper: `can_review` reads
-- `engagement_parties`, on which the worker holds no SELECT (42501 — the reviewer's probe,
-- 29 Sep). So the worker's EXECUTE on `can_review` itself, kept through this replace, is unusable.

CREATE FUNCTION review_written_by_me(p_engagement uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM reviews r
                  WHERE r.engagement_id = p_engagement AND r.rater_id = app_account_id() AND NOT r.legacy)
$$;
COMMENT ON FUNCTION review_written_by_me(uuid) IS
  'Whether the CALLER has a non-legacy review for this engagement, taken down or not (0313). The one rule review_write refuses by and can_review answers by; it names no rater, so it tells the caller only about themselves.';
REVOKE ALL ON FUNCTION review_written_by_me(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_written_by_me(uuid) TO mokawlon_app;

CREATE OR REPLACE FUNCTION can_review(p_rater uuid, p_subject uuid, p_request uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM engagement_parties p
      JOIN engagements e ON e.id = p.engagement_id
     WHERE p.account_id = p_rater AND p.counterparty_id = p_subject
       AND e.request_id = p_request AND e.cancelled_at IS NULL
       -- The caller's own review, taken down or not: the door's own rule (0313).
       AND NOT (p_rater IS NOT DISTINCT FROM app_account_id() AND review_written_by_me(e.id))
       -- Any other rater's, as the caller's policies show them (the owner and the loader see all).
       AND NOT EXISTS (SELECT 1 FROM reviews r
                        WHERE r.engagement_id = e.id AND r.rater_id = p_rater
                          AND NOT r.legacy))
$$;

CREATE OR REPLACE FUNCTION public.review_write(p_subject uuid, p_request uuid, p_rate numeric, p_body text, p_criteria jsonb DEFAULT NULL::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); eng uuid; rid uuid; my_name text; k text;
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
  -- THE ENTITLEMENT, in one answer: a live hire between these two on that project. No such
  -- project, no hire between them there, a cancelled one — the same `not_hired`, so this door
  -- cannot be asked who hired whom (`can_review` is the button's question and reads the same).
  SELECT e.id INTO eng
    FROM engagement_parties p JOIN engagements e ON e.id = p.engagement_id
   WHERE p.account_id = me AND p.counterparty_id = p_subject
     AND e.request_id = p_request AND e.cancelled_at IS NULL;
  IF eng IS NULL THEN
    RAISE EXCEPTION 'you review somebody you were hired with, for that job'
      USING ERRCODE = '23503', CONSTRAINT = 'not_hired';
  END IF;
  -- The one rule the button's question asks too (0313): a review of mine for this job, taken down
  -- or not — a taken-down review is still the job's one review.
  IF review_written_by_me(eng) THEN
    RAISE EXCEPTION 'this job has your review already' USING ERRCODE = '23505', CONSTRAINT = 'already_reviewed';
  END IF;

  INSERT INTO reviews (subject_id, rater_id, engagement_id, rate, body)
  VALUES (p_subject, me, eng, p_rate, left(btrim(coalesce(p_body, '')), 400))
  RETURNING id INTO rid;
  IF p_criteria IS NOT NULL THEN
    INSERT INTO review_criteria_scores (review_id, criterion, score)
    SELECT rid, key::review_criterion, value::numeric
      FROM jsonb_each_text(p_criteria);
  END IF;

  -- `NotificationEvents.newRating` / `projectRating`: the same words, to whoever was rated.
  IF app_is_etl() THEN RETURN rid; END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_subject, 'newRating', 'تقييم جديد',
          my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5',
          'request', p_request, me, false);
  RETURN rid;
END $function$;

REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) TO mokawlon_app;
