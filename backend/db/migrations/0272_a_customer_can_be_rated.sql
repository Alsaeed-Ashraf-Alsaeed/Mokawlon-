-- Up Migration

-- 0272 — batch 39 fix (mokawlon-c8): a customer can be rated, and the caches are the
-- contractors' alone.
--
-- The entitlement is symmetric on purpose — 0050 writes both party rows and Firebase let
-- either side rate the other (`projectRating`: «a customer can be rated too»). But the two
-- caches a review feeds assumed a contractor: `trg_reviews_aggregate` updates
-- `contractor_profiles` (a no-op for a customer, fine) and `trg_review_criteria_touch`
-- inserts into `contractor_criteria_avg`, whose account_id REFERENCES contractor_profiles —
-- so a contractor reviewing their customer passed the door and died on that foreign key,
-- a 500 the route had no name for, and a second distinguishable answer beside `not_hired`
-- (whether an account has a contractor profile). Elsaid's decision (2026-09-23): both
-- sides rate; the public rating and criteria caches stay contractor-only. A customer's
-- reviews exist, are read on the feed like any other, and feed no cache and no rank.
--
-- Both triggers now refresh the criteria cache only for a subject WITH a contractor
-- profile. Bodies otherwise 0070's.
--
-- Also for the record (c8): in `review_reply` and `review_write` the door's own party
-- checks are ECHOES of `trg_reviews_reply` / `trg_reviews_gate`, which are the enforcing
-- layer — a mutant must remove both to go red. Do not "simplify" the trigger's check
-- believing the door covers it.

CREATE OR REPLACE FUNCTION trg_review_criteria_touch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE subj uuid;
BEGIN
  SELECT subject_id INTO subj FROM reviews
   WHERE id = coalesce(NEW.review_id, OLD.review_id);
  IF subj IS NULL THEN RETURN NULL; END IF;
  -- The criteria cache is a contractor's (its key references contractor_profiles); a rated
  -- customer has none to refresh.
  IF NOT EXISTS (SELECT 1 FROM contractor_profiles c WHERE c.account_id = subj) THEN RETURN NULL; END IF;
  DELETE FROM contractor_criteria_avg WHERE account_id = subj;
  INSERT INTO contractor_criteria_avg (account_id, criterion, avg_score, score_count)
  SELECT subj, c.criterion, round(avg(c.score), 3), count(*)
    FROM review_criteria_scores c
    JOIN reviews r ON r.id = c.review_id
   WHERE r.subject_id = subj AND r.deleted_at IS NULL
   GROUP BY c.criterion;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION trg_reviews_aggregate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE subj uuid := coalesce(NEW.subject_id, OLD.subject_id);
        n int; s numeric; a numeric;
BEGIN
  SELECT count(*), coalesce(sum(rate), 0), avg(rate) INTO n, s, a
    FROM reviews WHERE subject_id = subj AND deleted_at IS NULL;
  UPDATE contractor_profiles
     SET rating_count = n, rating_sum = s,
         rating_avg   = CASE WHEN n > 0 THEN round(a, 3) END,
         rating_score = rating_score(n, a),
         rating_updated_at = now()
   WHERE account_id = subj;
  -- Nothing to refresh for a rated customer (0272).
  IF NOT FOUND THEN RETURN NULL; END IF;
  DELETE FROM contractor_criteria_avg WHERE account_id = subj;
  INSERT INTO contractor_criteria_avg (account_id, criterion, avg_score, score_count)
  SELECT subj, c.criterion, round(avg(c.score), 3), count(*)
    FROM review_criteria_scores c
    JOIN reviews r ON r.id = c.review_id
   WHERE r.subject_id = subj AND r.deleted_at IS NULL
   GROUP BY c.criterion;
  RETURN NULL;
END $$;
