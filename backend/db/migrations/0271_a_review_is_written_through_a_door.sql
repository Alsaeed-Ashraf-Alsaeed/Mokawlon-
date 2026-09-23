-- Up Migration

-- 0271 — batch 39 (F1–F3): a review is written and answered through doors, and both are told.
--
-- 0070 made the entitlement a foreign key — you review somebody you were hired with, for
-- that job, once — and guarded the row with two triggers whose six raises carry no name.
-- The app wrote the row itself (INSERT on `reviews` and `review_criteria_scores`, UPDATE
-- `reply`), which left three things to the caller: the criteria rows beside the review,
-- which a handler could forget; the notices, which the Flutter cubit sent itself
-- (`newRating`, `reviewReplied`); and the answers, which arrived as a foreign-key or
-- unique-index violation the API would have to parse. Two doors now:
--
--   * `review_write(subject, request, rate, body, criteria)` — derives the rater, refuses by
--     name (`review_required`, `review_self`, `not_hired` — one answer for "no such project",
--     "not hired there" and "hire cancelled", so the door cannot be asked who hired whom —
--     `already_reviewed`, `criteria_unknown`), writes the review and its scores in one
--     statement each, tells the subject «تقييم جديد» in the cubit's words, returns the id.
--   * `review_reply(review, text)` — the reviewed party, once (`reply_subject` 42501,
--     `reply_once` 23505, `review_missing` 23503), tells the rater «رد على تقييقك».
--
-- THE DOORS ARE THE ONLY WRITERS: the app's INSERT on `reviews` and `review_criteria_scores`
-- and its UPDATE of `reply` are revoked, and `app_write_surface` says so. The two triggers
-- stay as the second layer (the ETL still inserts under them), their raises named.
-- `review_delete` (O3) keeps its two unnamed raises: «moderators only» and «another
-- moderator decides this one» are the words three sibling doors raise unnamed and their
-- tests match — naming one would make the others' matchers a denylist (the gate); O3's
-- batch names all four together.
--
-- The rate is one to five in halves, as both pickers offer (Flutter's RatingBar and the
-- site's stars): `rate * 2` must be whole. Firebase's rule said `rate >= 1 && rate <= 5`
-- and both clients only ever sent halves; the column's CHECK keeps the range and this door
-- keeps the step.

CREATE OR REPLACE FUNCTION trg_reviews_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  -- A cancelled engagement is not an entitlement (0070; the long argument about decision N
  -- and AI stays in 0070's body, which this replaces only in its raises).
  IF EXISTS (SELECT 1 FROM engagements e
              WHERE e.id = NEW.engagement_id AND e.cancelled_at IS NOT NULL) THEN
    RAISE EXCEPTION 'that hire was cancelled' USING ERRCODE = '23514', CONSTRAINT = 'hire_cancelled';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION trg_reviews_reply()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF OLD.reply IS NOT NULL THEN
    RAISE EXCEPTION 'a reply is given once' USING ERRCODE = '23505', CONSTRAINT = 'reply_once';
  END IF;
  IF NEW.subject_id IS DISTINCT FROM app_account_id() THEN
    RAISE EXCEPTION 'only the reviewed party may reply' USING ERRCODE = '42501', CONSTRAINT = 'reply_subject';
  END IF;
  NEW.replied_at := now();
  RETURN NEW;
END $$;

CREATE FUNCTION review_write(p_subject uuid, p_request uuid, p_rate numeric, p_body text, p_criteria jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  IF EXISTS (SELECT 1 FROM reviews r WHERE r.engagement_id = eng AND r.rater_id = me AND NOT r.legacy) THEN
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
END $$;

CREATE FUNCTION review_reply(p_review uuid, p_reply text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); r reviews%ROWTYPE; text_ text; my_name text; at_ timestamptz;
BEGIN
  IF p_review IS NULL OR nullif(btrim(coalesce(p_reply, '')), '') IS NULL THEN
    RAISE EXCEPTION 'a reply names the review and says something'
      USING ERRCODE = '22023', CONSTRAINT = 'reply_required';
  END IF;
  SELECT * INTO r FROM reviews WHERE id = p_review AND deleted_at IS NULL FOR UPDATE;
  -- A review is public, so "no such review" hides nothing: named for what it is.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such review' USING ERRCODE = '23503', CONSTRAINT = 'review_missing';
  END IF;
  IF r.subject_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'only the reviewed party may reply' USING ERRCODE = '42501', CONSTRAINT = 'reply_subject';
  END IF;
  IF r.reply IS NOT NULL THEN
    RAISE EXCEPTION 'a reply is given once' USING ERRCODE = '23505', CONSTRAINT = 'reply_once';
  END IF;
  text_ := left(btrim(p_reply), 300);
  -- The moment is written here as well as by the trigger: the trigger returns early for the
  -- loader, and `reviews_check2` wants the reply and its moment to agree on both paths.
  UPDATE reviews SET reply = text_, replied_at = now() WHERE id = p_review RETURNING replied_at INTO at_;

  -- `NotificationEvents.reviewReplied`, to the rater; `newComment` is the wire type on purpose.
  IF app_is_etl() THEN RETURN at_; END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'المقاول') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          my_name || ': ' || CASE WHEN length(text_) > 60 THEN left(text_, 60) || '...' ELSE text_ END,
          'worker', r.subject_id, me, false);
  RETURN at_;
END $$;

-- THE DOORS ARE THE ONLY WRITERS.
REVOKE INSERT ON reviews, review_criteria_scores FROM mokawlon_app;
REVOKE UPDATE ON reviews FROM mokawlon_app;
UPDATE app_write_surface
   SET ins = false, upd = false,
       why = 'a review is filed through review_write and answered once through review_reply (0271); removing one is a moderator function'
 WHERE table_name = 'reviews';
UPDATE app_write_surface
   SET ins = false,
       why = 'the per-criterion scores, written once with the review by review_write (0271)'
 WHERE table_name = 'review_criteria_scores';

-- On the object, so the next reader does not "fix" it in isolation (c8): O3 names all four.
COMMENT ON FUNCTION review_delete(uuid, text) IS
  'A moderator removes a review (O3). Its two raises — «moderators only» and «another moderator decides '
  'this one» — are deliberately UNNAMED here: three sibling doors raise the same words unnamed and their '
  'tests match the words, so naming this one alone would make those matchers a denylist (the matcher '
  'gate). The O3 batch names all four together.';

REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb), review_reply(uuid, text)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb), review_reply(uuid, text) TO mokawlon_app;
