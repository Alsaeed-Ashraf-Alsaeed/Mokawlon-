-- منصة مقاولون — a hire is rated once it has ended: done or cancelled, by either side, and not before.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 9 Nov, item 13: both sides rate when the project is done OR cancelled. Until now the rule was the
-- other way round on both counts: a live hire could be rated the day it was made, before any work, and a cancelled
-- one never (0070's entitlement, 0271's `hire_cancelled`). Agreed with the phone lane the same day:
--
--   ENDED = engagements.completed_at IS NOT NULL OR engagements.cancelled_at IS NOT NULL
--
-- The two are exclusive (`engagements_check1`), so an ended hire is exactly one of them. `completed_at` is set by
-- the project's completion (D6, `request_complete`) and by a payment schedule paid in full (0387's recount);
-- `cancelled_at` by an un-hire (0324's `trg_application_approval`), and cleared again by a re-hire of the same
-- contractor, which makes the hire live, and so not ended, again.
--
-- THREE PLACES SAY IT, ONE RULE:
--   * `review_write` (the door, 0339's): a hire between the two on that project, in any state, or `not_hired` as
--     before (one answer for no project, no hire there, nobody); then, the hire found, not ended: `job_not_ended`
--     (23514), which the API answers 409. The caller is a party to that hire, so the refusal tells them nothing
--     they do not know. Then `already_reviewed`, unchanged.
--   * `can_review` (0313's, the button's question, F2 and B7): the same hire, ended. An invoker, so its replace
--     keeps its grants.
--   * `trg_reviews_gate` (0271's, the table's own check on every insert but the loader's): `hire_cancelled` is
--     gone; in its place an insert on a hire that has not ended is refused `job_not_ended`. Its other raises are
--     0271's, word for word.
--
-- Core's F4 (`writeCounterpartyReview`) picked the caller's latest LIVE hire on the project; it now picks the latest
-- in any state — the one that stands is always the latest, since a re-hire restamps `hired_at` (0324) — and leaves the
-- rest to this door.
--
-- GRANTS: the event trigger `mokawlon_functions_not_public` revokes a DEFINER's EXECUTE from mokawlon_app and
-- mokawlon_worker on every CREATE FUNCTION, OR REPLACE included (0313's note), so `review_write` is granted to the
-- app again below. `trg_reviews_gate` is a definer too, but a trigger function is not called through EXECUTE.

CREATE OR REPLACE FUNCTION public.can_review(p_rater uuid, p_subject uuid, p_request uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM engagement_parties p
      JOIN engagements e ON e.id = p.engagement_id
     WHERE p.account_id = p_rater AND p.counterparty_id = p_subject
       AND e.request_id = p_request
       -- Ended: done or cancelled (0389). A live hire is rated when it ends.
       AND (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL)
       -- The caller's own review, taken down or not: the door's own rule (0313).
       AND NOT (p_rater IS NOT DISTINCT FROM app_account_id() AND review_written_by_me(e.id))
       -- Any other rater's, as the caller's policies show them (the owner and the loader see all).
       AND NOT EXISTS (SELECT 1 FROM reviews r
                        WHERE r.engagement_id = e.id AND r.rater_id = p_rater
                          AND NOT r.legacy))
$function$;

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

  -- `NotificationEvents.newRating` / `projectRating`: the same words, to whoever was rated.
  IF app_is_etl() THEN RETURN rid; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (p_subject, 'newRating', 'تقييم جديد',
          my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5',
          'request', p_request, me, false);
  RETURN rid;
END $function$;

REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.trg_reviews_gate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.rater_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'a review is filed by the person who wrote it' USING ERRCODE = '42501', CONSTRAINT = 'review_rater';
  END IF;
  IF NEW.legacy THEN
    RAISE EXCEPTION 'only the migration may write a legacy review' USING ERRCODE = '42501', CONSTRAINT = 'review_legacy';
  END IF;
  IF NEW.reply IS NOT NULL THEN
    RAISE EXCEPTION 'the right of reply belongs to the reviewed party' USING ERRCODE = '42501', CONSTRAINT = 'reply_subject';
  END IF;
  -- A hire is rated once it has ended, done or cancelled (0389; it was: a cancelled one never,
  -- 0070 and 0271's `hire_cancelled`). The door says it first; this is the table's own say.
  IF NOT EXISTS (SELECT 1 FROM engagements e
                  WHERE e.id = NEW.engagement_id
                    AND (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'a hire is rated once it has ended, done or cancelled'
      USING ERRCODE = '23514', CONSTRAINT = 'job_not_ended';
  END IF;
  RETURN NEW;
END $function$;
