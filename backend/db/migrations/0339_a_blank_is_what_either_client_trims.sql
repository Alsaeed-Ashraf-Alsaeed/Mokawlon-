-- منصة مقاولون — a blank is what either client trims: the reviews doors trim, and test for blank, by the set the app's
-- and the site's own trim remove, not by the space alone.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- One-argument `btrim(x)` removes the space (U+0020) and nothing else. Both clients trim every whitespace character
-- before they send, so neither ever sends a reply of a newline and a tab, and the doors behind them were never asked
-- one. Asked directly (the W-6b round's finding, by the site lane's reviewer): F3 stored a reply of "\n\t", closing
-- the right of reply on nothing; and three spaces reached `reply_required`, which core did not map, so a 500.
--
-- `app_trim(text)` removes the set either client removes, measured from each, not restated from a document: Dart's
-- `String.trim()` (the app) removes 26 characters of the Basic Multilingual Plane, JavaScript's `String.prototype.trim()`
-- (the site) removes 25 of them, and the one it keeps is U+0085 (NEXT LINE). So the set is Dart's: U+0009–U+000D,
-- U+0020, U+0085, U+00A0, U+1680, U+2000–U+200A, U+2028, U+2029, U+202F, U+205F, U+3000 and U+FEFF. Its test reads
-- JavaScript's set live, every code point of the plane, and adds U+0085 by name.
--
-- IMMUTABLE STRICT PARALLEL SAFE, as `btrim` is: NULL in, NULL out, so `app_trim(x)` drops in where `btrim(x)` stood.
-- Not a definer, and it reads no table; the plain helpers before it (`ar_digits`, 0001) hold the default EXECUTE.
--
-- ESCAPE STRINGS, E'…\uXXXX', NOT U&'…'. A `LANGUAGE sql` body is parsed when it is called, under the caller's
-- settings, and a U&'…' constant is refused while `standard_conforming_strings` is off ("unsafe use of string
-- constant with Unicode escapes"), measured on this function's first draft. An E'…' constant reads its escapes the
-- same under either setting. Its test calls it with the setting off, on a connection that has not called it before:
-- one that has keeps the body it already parsed (Postgres 18 caches a sql function's plan per session).
CREATE FUNCTION app_trim(t text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS
$$ SELECT btrim(t, E'\t\n\x0B\f\r \u0085\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A'
                   || E'\u2028\u2029\u202F\u205F\u3000\uFEFF') $$;
COMMENT ON FUNCTION app_trim(text) IS
  'btrim by the set the app''s Dart trim() and the site''s JavaScript trim() remove (Dart''s 26; JavaScript keeps U+0085). 0339.';

-- THE REVIEWS DOORS, 0313's review_write and 0271's review_reply, each generated from its installed definition with
-- every one-argument `btrim(` replaced by `app_trim(` and the count asserted: two in review_write (the body, the
-- rater's name in the notification), three in review_reply (the blank check, the stored reply, the replier's name).
-- Nothing else in either body changes. The other 32 functions that call a one-argument btrim are listed in this
-- migration's test, which fails on a new one and shrinks as each is moved.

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

CREATE OR REPLACE FUNCTION review_reply(p_review uuid, p_reply text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); r reviews%ROWTYPE; text_ text; my_name text; at_ timestamptz;
BEGIN
  IF p_review IS NULL OR nullif(app_trim(coalesce(p_reply, '')), '') IS NULL THEN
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
  text_ := left(app_trim(p_reply), 300);
  -- The moment is written here as well as by the trigger: the trigger returns early for the
  -- loader, and `reviews_check2` wants the reply and its moment to agree on both paths.
  UPDATE reviews SET reply = text_, replied_at = now() WHERE id = p_review RETURNING replied_at INTO at_;

  -- `NotificationEvents.reviewReplied`, to the rater; `newComment` is the wire type on purpose.
  IF app_is_etl() THEN RETURN at_; END IF;
  SELECT coalesce(nullif(app_trim(name), ''), 'المقاول') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (r.rater_id, 'newComment', 'رد على تقييمك',
          my_name || ': ' || CASE WHEN length(text_) > 60 THEN left(text_, 60) || '...' ELSE text_ END,
          'worker', r.subject_id, me, false);
  RETURN at_;
END $$;

-- Restated because they are removed: bootstrap's event trigger revokes the app's EXECUTE from a SECURITY DEFINER that
-- CREATE OR REPLACE touches (see 0210, 0211). The grants are 0313's and 0271's, by name.
REVOKE ALL ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb), review_reply(uuid, text)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_write(uuid, uuid, numeric, text, jsonb), review_reply(uuid, text) TO mokawlon_app;
