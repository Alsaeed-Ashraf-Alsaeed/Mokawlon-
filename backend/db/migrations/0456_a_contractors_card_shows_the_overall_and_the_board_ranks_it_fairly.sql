-- منصة مقاولون — a contractor's card shows the OVERALL rating, the average of the three kinds, with how many ratings it is made of;
-- «الأفضل تقييماً» is ordered by a fair score of that overall; and the star filters read the stars the card shows.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 15 Nov 2026, first-hand, asked which number «٤٫٥ نجوم فأعلى» should read: «use the starts on hte cards and this should
-- be the over all rating which is the avrage of the three ratings types the goods the projects and hre properties», and then: «one
-- with 5 ratings can be on top of one with 20 rating with 4.9 right so go to deep and plan the best way to display it». Phone's
-- plan (.git/mokawlon-2a/plans/overall-rating-directory.md; the owner: «go on with the plan»):
--   * THE CARD: the overall, the mean of the kinds' own averages over the kinds that HAVE a rating (10ab24f4's rule: a kind nobody
--     rated is left out, not a zero), as core's ratingSummaryColumns computes it for the profile's «التقييم العام», and the count of
--     every rating of every kind.
--   * THE ORDER: the Bayesian average of that overall over that count, rating_score(n, overall) (0001: C = 4.0, m = 5, the old
--     app's ratingScoreFor; IMDb's weighted rating): few ratings are pulled toward four, many are the contractor's own. The owner's
--     example: five ratings at 5.0 score 4.50 and twenty at 4.9 score 4.72, so the twenty are above. Never shown.
--   * THE STAR FILTERS: the overall itself, the stars the card shows (the owner's answer), the list inside a filter in that order.
--
-- WHERE THE NUMBERS LIVE: on contractor_profiles, beside rating_score, so the board's order is an index on the row the directory
-- view already reads; ordering by an expression over account_ratings would sort every contractor on every opening of the home
-- page (its «الأفضل تقييماً» strip is sort=rating, page one). The counters (account_ratings, 0402/0413) stay the source. Their one
-- writer, account_rating_add, now also writes the two stored figures, and rating_fair is generated from them.
--
-- THE LOCK ORDER IS PROFILE, THEN COUNTERS, on every path. A project review takes the profile first already: reviews_aggregate
-- (AFTER, and it fires before reviews_rating_delta_* by name) updates contractor_profiles, and only then does trg_rating_delta reach
-- the counters. A property or goods rating took only the counters; writing the profile after them would be the reverse order, and a
-- project review and a property review of one contractor at one moment could deadlock. So account_rating_add locks the profile
-- before it touches a counter (after its zero-delta return: a no-op takes nothing). general reviewed the order (15 Nov, from the
-- installed definitions): the profile's other writers are reviews_aggregate and trg_owner_visibility (an account deleted, suspended
-- or let back: listings, properties, sponsored_ads, then contractor_profiles), the same relative order as the rating doors.
--
-- A PROFILE BORN TO AN ACCOUNT ALREADY RATED starts with its overall (a BEFORE INSERT trigger reads the counters). Today a profile
-- is born only at registration (core's auth.ts: an account nobody can rate yet) and by the loader (one transaction), so no rating
-- can be in flight beside it; a door that later gives a profile to a rated customer would race one. A rating's statement cannot see
-- a profile whose transaction has not committed, so it would lock nothing, write the counters and update no profile row, and the new
-- profile would keep the overall it read before that rating. Closed now rather than left to that door: the birth and a rating that
-- finds NO profile take one transaction lock on the account (pg_advisory_xact_lock, 0344's form), so whichever is second waits for
-- the first to commit and then reads what it wrote; a rating that waited looks for the profile again and locks it before the
-- counters, so the order above holds there too. Not in ETL mode: the loader is one transaction, which sees its own rows, and a lock
-- per rated account held to its commit would fill the shared lock table at the load's size.
--
-- THE BACKFILL reads the counters with account_ratings locked against writers (as 0402 locked reviews), so no rating lands between
-- the count and the new body taking over; the lock lasts to this migration's commit.
--
-- WHAT STAYS: rating_count, rating_avg and rating_score are the PROJECT figures, read by the contractor's page and «حسابي» under
-- «تقييم المشاريع», by an offer's contractor (application-read.ts) and by the image this replaces. All of it is additive for that
-- image: it reads the old columns, which keep their writer.
-- Up Migration

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The overall, from the six counters
-- ---------------------------------------------------------------------------------------------------------------------------------
-- core's ratingSummaryColumns (ratings.ts), statement for statement: each kind's average rounded to one decimal half away from zero
-- (Postgres's round(numeric, 1)), the mean of the kinds that have a rating, rounded again; NULL when no kind has one. A test holds
-- the two to each other over a grid of counters, the half cases among them. Owner-only: account_rating_add and the birth trigger
-- below call it as the owner, and no role reads it.
CREATE FUNCTION rating_overall_of(pc integer, ps numeric, yc integer, ys numeric, gc integer, gs numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT round((coalesce(round(coalesce(ps, 0) / NULLIF(coalesce(pc, 0), 0), 1), 0)
              + coalesce(round(coalesce(ys, 0) / NULLIF(coalesce(yc, 0), 0), 1), 0)
              + coalesce(round(coalesce(gs, 0) / NULLIF(coalesce(gc, 0), 0), 1), 0))
             / NULLIF((coalesce(pc, 0) > 0)::int + (coalesce(yc, 0) > 0)::int + (coalesce(gc, 0) > 0)::int, 0), 1)
$$;
COMMENT ON FUNCTION rating_overall_of(integer, numeric, integer, numeric, integer, numeric) IS
  '0456: the overall rating from the three counters (project, property, good: count and sum each) — the mean of the kinds'' one-decimal averages over the kinds that have a rating, one decimal; NULL with none. core''s ratingSummaryColumns in SQL.';
-- The default privileges hand a new function to the app and the worker (0180); this one is the owner's alone.
REVOKE ALL ON FUNCTION rating_overall_of(integer, numeric, integer, numeric, integer, numeric) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The stored figures
-- ---------------------------------------------------------------------------------------------------------------------------------
-- A new column on contractor_profiles carries no grant to the app beyond its table-level SELECT (the UPDATE and INSERT grants are
-- column by column, app_lock_cols in 0030, and a column added later is in neither: 0214, 0222), so the app reads the three and
-- writes none of them. NOT app_lock_cols again: it would recompute every column's grant from the list it is given.
ALTER TABLE contractor_profiles
  ADD COLUMN rating_overall numeric(2,1) CHECK (rating_overall BETWEEN 1 AND 5),
  ADD COLUMN rating_overall_count integer NOT NULL DEFAULT 0 CHECK (rating_overall_count >= 0);
-- No ratings and no overall are one statement twice, as 0030 says of rating_count and rating_score.
ALTER TABLE contractor_profiles
  ADD CONSTRAINT contractor_profiles_overall_with_its_count CHECK ((rating_overall_count = 0) = (rating_overall IS NULL));
-- The board's order. NULL with no rating, which `NULLS LAST` puts after every rated contractor, as rating_score's NULL did (0030).
ALTER TABLE contractor_profiles
  ADD COLUMN rating_fair numeric(6,4) GENERATED ALWAYS AS (rating_score(rating_overall_count, rating_overall)) STORED;
COMMENT ON COLUMN contractor_profiles.rating_overall IS
  '0456: the overall rating, every kind (rating_overall_of over account_ratings), one decimal; NULL with no rating. Written by account_rating_add and at the profile''s birth only. The card''s stars and the star filters.';
COMMENT ON COLUMN contractor_profiles.rating_overall_count IS
  '0456: how many ratings of every kind rating_overall is made of. Written with it.';
COMMENT ON COLUMN contractor_profiles.rating_fair IS
  '0456: rating_score(rating_overall_count, rating_overall), the Bayesian average «الأفضل تقييماً» is ordered by (C 4.0, m 5). Never shown.';
-- Analytics reads the other rating figures of the profile (0030's app_hide_cols left it every column but the two numbers); these
-- three are the same kind of fact.
GRANT SELECT (rating_overall, rating_overall_count, rating_fair) ON contractor_profiles TO mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The one writer of the counters, which now writes the stored figures too
-- ---------------------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION account_rating_add(p_account uuid, p_kind text, p_count integer, p_sum numeric) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_account IS NULL OR p_kind IS NULL OR p_count IS NULL OR p_sum IS NULL THEN
    RAISE EXCEPTION 'a rating delta names its account, its counter, a count and a sum' USING ERRCODE = '22023', CONSTRAINT = 'rating_delta';
  END IF;
  IF p_kind NOT IN ('project', 'property', 'good') THEN
    RAISE EXCEPTION 'a rating counter is project, property or good, not %', p_kind USING ERRCODE = '22023', CONSTRAINT = 'rating_kind';
  END IF;
  IF p_count = 0 AND p_sum = 0 THEN RETURN; END IF;
  -- THE PROFILE FIRST (0456), then the counters: the order a project review already takes (reviews_aggregate before this).
  PERFORM 1 FROM contractor_profiles WHERE account_id = p_account FOR NO KEY UPDATE;
  IF NOT FOUND AND NOT app_is_etl() THEN
    -- No profile this statement can see: a customer, or a profile being born now, whose birth holds this lock until it commits.
    -- Wait for it, then look again, so a profile that just committed is locked before the counters as well.
    PERFORM pg_advisory_xact_lock(hashtextextended('account_rating ' || p_account::text, 0));
    PERFORM 1 FROM contractor_profiles WHERE account_id = p_account FOR NO KEY UPDATE;
  END IF;
  IF p_count > 0 OR p_sum > 0 THEN
    INSERT INTO account_ratings (account_id) VALUES (p_account) ON CONFLICT (account_id) DO NOTHING;
  END IF;
  IF p_kind = 'project' THEN
    UPDATE account_ratings SET project_count = project_count + p_count, project_sum = project_sum + p_sum WHERE account_id = p_account;
  ELSIF p_kind = 'property' THEN
    UPDATE account_ratings SET property_count = property_count + p_count, property_sum = property_sum + p_sum WHERE account_id = p_account;
  ELSE
    UPDATE account_ratings SET good_count = good_count + p_count, good_sum = good_sum + p_sum WHERE account_id = p_account;
  END IF;
  -- And the contractor's stored overall (0456), where it moved. A customer has no profile row: nothing.
  UPDATE contractor_profiles p
     SET rating_overall = rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum),
         rating_overall_count = r.project_count + r.property_count + r.good_count
    FROM account_ratings r
   WHERE p.account_id = p_account AND r.account_id = p_account
     AND (p.rating_overall, p.rating_overall_count) IS DISTINCT FROM
         (rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum),
          r.project_count + r.property_count + r.good_count);
END $$;
COMMENT ON FUNCTION account_rating_add(uuid, text, integer, numeric) IS
  'S-B, S-G1, 0456: add a signed count and sum to one counter of account_ratings (project, property or good), the contractor''s profile locked first, and refresh the profile''s stored overall. The only writer; callable by no role, only from trg_rating_delta.';
REVOKE ALL ON FUNCTION account_rating_add(uuid, text, integer, numeric) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- A profile is born with the overall its account already has
-- ---------------------------------------------------------------------------------------------------------------------------------
-- INSERT, and UPDATE OF account_id as trg_set_owner_visible (0214) for a row re-pointed at another account, which the app cannot do
-- (account_id is locked) and a repair or a loader could. Whatever the statement supplied for the two figures is replaced by the
-- counters' own. It fires before contractor_profiles_set_owner_visible (by name); the two read different rows.
CREATE FUNCTION trg_profile_overall_start() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r account_ratings%ROWTYPE;
BEGIN
  IF NOT app_is_etl() THEN
    -- The lock a rating takes when it finds no profile (account_rating_add): one in flight is waited for and read.
    PERFORM pg_advisory_xact_lock(hashtextextended('account_rating ' || NEW.account_id::text, 0));
  END IF;
  SELECT * INTO r FROM account_ratings WHERE account_id = NEW.account_id;
  -- No counter row (never rated) leaves every field of r NULL: rating_overall_of reads that as no ratings, and the count is 0.
  NEW.rating_overall := rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum);
  NEW.rating_overall_count := coalesce(r.project_count, 0) + coalesce(r.property_count, 0) + coalesce(r.good_count, 0);
  RETURN NEW;
END $$;
COMMENT ON FUNCTION trg_profile_overall_start() IS
  '0456: a contractor profile, when it is created or re-pointed, takes its stored overall rating and count from its account''s counters (account_ratings).';
REVOKE ALL ON FUNCTION trg_profile_overall_start() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER contractor_profiles_overall_start
  BEFORE INSERT OR UPDATE OF account_id ON contractor_profiles
  FOR EACH ROW EXECUTE FUNCTION trg_profile_overall_start();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The backfill, with the counters held still
-- ---------------------------------------------------------------------------------------------------------------------------------
LOCK TABLE account_ratings IN SHARE ROW EXCLUSIVE MODE;
-- BACKFILL BEGIN
UPDATE contractor_profiles p
   SET rating_overall = rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum),
       rating_overall_count = r.project_count + r.property_count + r.good_count
  FROM account_ratings r
 WHERE r.account_id = p.account_id
   AND (p.rating_overall, p.rating_overall_count) IS DISTINCT FROM
       (rating_overall_of(r.project_count, r.project_sum, r.property_count, r.property_sum, r.good_count, r.good_sum),
        r.project_count + r.property_count + r.good_count);
-- BACKFILL END

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The board's order
-- ---------------------------------------------------------------------------------------------------------------------------------
-- THE QUERY THIS SERVES: C1's rating order (core contractors.ts, sort=rating), the «الأفضل تقييماً» page and the home strip:
--   ORDER BY d.rating_fair DESC NULLS LAST, d.id DESC, with its keyset walk (the id is the account's, which the view joins on
--   account_id), and the board's «is anybody rated» probe, `rating_fair IS NOT NULL`. Both directions written out, so the scan is a
--   forward one with no sort on top.
CREATE INDEX contractor_profiles_fair ON contractor_profiles (rating_fair DESC NULLS LAST, account_id DESC);
-- Its predecessor's query moved here: nothing orders by rating_score any more (application-read.ts selects it for an offer, by key).
DROP INDEX contractor_profiles_rank;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- The directory carries them
-- ---------------------------------------------------------------------------------------------------------------------------------
-- THREE NEW COLUMNS, AT THE END, and nothing else: 0338's twenty columns in their order, its join and its WHERE, word for word.
-- `CREATE OR REPLACE VIEW` may only append, and does not keep a view's options, so `security_invoker` is stated again. The grants
-- are table-level (0202's) and cover the new columns; the app reads them through its table-level SELECT on contractor_profiles.
CREATE OR REPLACE VIEW contractor_directory WITH (security_invoker = true) AS
  SELECT a.id, a.slug, a.name, a.name_folded, a.image_url, a.about_me,
         a.city_id, a.region_id, a.verification_status, a.nafath_verified_at,
         a.created_at, a.search,
         p.is_available, p.rating_count, p.rating_avg, p.rating_score,
         p.avg_response_minutes, p.hourly_rate_minor, p.hourly_rate_text,
         p.owner_visible,
         p.rating_overall, p.rating_overall_count, p.rating_fair
    FROM accounts a
    JOIN contractor_profiles p ON p.account_id = a.id
   WHERE a.deleted_at IS NULL AND NOT a.is_canary
     -- THE TWO-COLUMN OVERLOAD, not the row form, and the difference is a
     -- grant (0202's reason): `account_is_suspended(a)` passes the whole row,
     -- which needs SELECT on every column of `accounts`.
     AND NOT account_is_suspended(a.suspended_at, a.suspended_until);
