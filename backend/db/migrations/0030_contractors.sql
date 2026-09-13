-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The contractor half of `users/{phone}`: what they do, what they have done,
-- and what people thought of it.
--
-- Column marks as in `0020_identity`: [doc] exists in the document today,
-- [derived] computed from one that does, [new] capacity with nowhere to live
-- today and NULL until something writes it.
--
-- ## Why the arrays become tables
--
-- Six of these fields are lists embedded in the user document, and each is
-- there because Firestore bills per document read: a subcollection would have
-- cost a read per row every time a profile opened. That trade is real and it
-- was the right one — and it is also why `webapp/src/lib/data/ideas.ts:26-31`
-- reads **six hundred whole contractor documents** to build the idea gallery,
-- because `projects` is an array inside a document and "there is no index over
-- its contents and no way to ask Firestore for users with at least one
-- project".
--
-- A row costs nothing extra to join here, so each list becomes a table and the
-- gallery becomes `SELECT … FROM contractor_portfolio ORDER BY created_at`.
--
-- ## `wasCustomer` is gone and this is what replaced it
--
-- One collection held both sides of the marketplace and the directory filtered
-- `where('wasCustomer', isEqualTo: false)` — sixteen of the fifty-eight
-- composite indexes existed to carry that discriminator, and
-- `firestore.rules:618` records what happened when the `list` rule forgot it:
-- "a customer database with a public endpoint". Here a contractor is an account
-- with a row in `contractor_profiles`, so the directory is a join and there is
-- no discriminator to forget.

-- Up Migration

-- ---------------------------------------------------------------------------
-- contractor_profiles
-- ---------------------------------------------------------------------------
CREATE TABLE contractor_profiles (
  account_id             uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,

  -- [doc] isAvailable. Defaults true, and every account written before the
  -- field existed reads as available — the opposite default would have marked
  -- the entire existing contractor base unavailable the day it shipped.
  is_available           boolean NOT NULL DEFAULT true,
  -- [derived] hourlyRate, a string in the document because the field has always
  -- been free text. Parsed into halalas where it parses; `hourly_rate_text`
  -- keeps what was typed, so «حسب الاتفاق» survives instead of becoming zero.
  hourly_rate_minor      bigint CHECK (hourly_rate_minor BETWEEN 0 AND 10000000000),
  hourly_rate_text       text CHECK (hourly_rate_text IS NULL OR length(hourly_rate_text) <= 40),

  -- [doc] The rating aggregates, all server-owned, all recomputed by the
  -- review trigger in `0070_reviews` rather than incremented.
  --
  -- `rating_score` is NULL at zero reviews and that is load-bearing: the
  -- Firestore trigger DELETED the field so `orderBy` would drop the row, and
  -- `ORDER BY rating_score DESC NULLS LAST` is the same behaviour said out
  -- loud. An unrated contractor sorts last, not at 0.0.
  rating_count           int NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  rating_sum             numeric(10,2) NOT NULL DEFAULT 0 CHECK (rating_sum >= 0),
  rating_avg             numeric(4,3) CHECK (rating_avg IS NULL OR rating_avg BETWEEN 1 AND 5),
  rating_score           numeric(6,4),
  rating_updated_at      timestamptz,

  -- [doc] quoteResponses / quoteResponseMinutes — the two halves of "usually
  -- replies within a day", kept as a sum and a count so the average is exact
  -- and a new quote is one UPDATE rather than a recompute.
  quote_responses        int NOT NULL DEFAULT 0 CHECK (quote_responses >= 0),
  quote_response_minutes numeric(14,2) NOT NULL DEFAULT 0 CHECK (quote_response_minutes >= 0),
  -- [derived] The number every card actually shows.
  avg_response_minutes   numeric(14,2) GENERATED ALWAYS AS
                           (CASE WHEN quote_responses > 0
                                 THEN round(quote_response_minutes / quote_responses, 2) END) STORED,

  -- [derived] `services` entries that match no trade in the catalogue. One
  -- account stores its entire company bio and phone number as a "service"
  -- (`geoIndex.ts:136`), and a foreign key cannot take that — so the taxonomy
  -- goes to `contractor_trades` and the rest is kept here rather than lost.
  services_freetext      text[] NOT NULL DEFAULT '{}'
                           CHECK (cardinality(services_freetext) <= 20),

  -- [new] Where they will travel to. A contractor has exactly one `location`
  -- today, so one working in both الرياض and الخرج can say so in neither the
  -- app nor the site — see `contractor_service_areas`; this is the radius
  -- alternative for one who works from a yard.
  travel_radius_km       smallint CHECK (travel_radius_km BETWEEN 0 AND 2000),
  -- [new] Contact that is not the login number. Listings and properties both
  -- already carry a separate `contactPhone`; a profile does not.
  contact_phone          text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+[0-9]{6,15}$'),
  whatsapp_phone         text CHECK (whatsapp_phone IS NULL OR whatsapp_phone ~ '^\+[0-9]{6,15}$'),
  website                text CHECK (website IS NULL OR length(website) <= 300),
  -- [new] The facts a customer asks in the first message every time.
  team_size              smallint CHECK (team_size BETWEEN 0 AND 100000),
  founded_year           smallint CHECK (founded_year BETWEEN 1900 AND 2200),
  min_project_value      bigint CHECK (min_project_value >= 0),
  max_project_value      bigint CHECK (max_project_value >= 0),

  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),

  -- Zero reviews and a score are the same statement twice, and they must agree.
  CHECK ((rating_count = 0) = (rating_score IS NULL)),
  CHECK ((rating_count = 0) = (rating_avg IS NULL)),
  CHECK (max_project_value IS NULL OR min_project_value IS NULL
         OR max_project_value >= min_project_value)
);

-- The directory's rating order.
--
-- NOT PARTIAL ON `is_available` ANY MORE, and the sentence that used to be here
-- was the reason: "a contractor who is not taking work is not what the board is
-- for". That is a product assumption, C1 never implemented it, and the owner has
-- now decided against it — the directory lists everyone and returns
-- `isAvailable` for the client to render.
--
-- While the two disagreed, this index could not be used AT ALL.
-- `contractor_directory` does not filter `is_available` and neither does the
-- route, so the planner could not prove a query stayed inside the predicate —
-- and it is otherwise built for exactly C1's rating sort, NULLS placement
-- included. Measured on 20,001 directory rows:
--
--     ORDER BY rating_score DESC NULLS LAST, id DESC   40,004 rows   22.9 ms
--     the same once the index is reachable                 23 rows    0.5 ms
--
-- `mokawlon-2f` found it hiding behind an arm of the very guard written to catch
-- this class — the arm exempted "a bare boolean the route names directly", and
-- `is_available` DOES appear in `contractors.ts`, in the SELECT list and in the
-- card, never in a WHERE. Selecting a column proves nothing to the planner, and
-- a grep would have agreed with the arm.
--
-- The other resolution was to add `WHERE d.is_available` to C1 and keep the
-- index as it was. Same speedup, and it would have dropped every unavailable
-- contractor off the board — a behaviour change bought for a plan shape. The
-- owner chose the board it already had.
CREATE INDEX contractor_profiles_rank
  ON contractor_profiles (rating_score DESC NULLS LAST, account_id);
-- STILL PARTIAL, AND STILL WITHOUT A CONSUMER, which are two different facts.
-- This indexes `contractor_profiles.created_at`; C1's newest sort is on the
-- ACCOUNT's `created_at`, which `contractor_directory` exposes and
-- `accounts_created` already serves at 0.5 ms. So nothing asks for it in either
-- shape, and un-partialing it would buy a bigger index for the same nobody.
-- Named as consumerless in `schema-audit`'s partial-index list.
CREATE INDEX contractor_profiles_newest
  ON contractor_profiles (created_at DESC, account_id) WHERE is_available;
CREATE INDEX contractor_profiles_rated
  ON contractor_profiles (rating_count DESC) WHERE rating_count > 0;

CREATE TRIGGER contractor_profiles_touch BEFORE UPDATE ON contractor_profiles
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- Every aggregate is the review trigger's to write. `serverOwnedOnUpdate`
-- covered these in the rules; here the app role cannot name them.
SELECT app_lock_cols('contractor_profiles', ARRAY[
  'account_id', 'rating_count', 'rating_sum', 'rating_avg', 'rating_score',
  'rating_updated_at', 'quote_responses', 'quote_response_minutes', 'created_at'],
  -- `account_id` is the primary key: NOT NULL, no default. Locked with nothing
  -- insertable, the app could neither supply it nor omit it, and no definer
  -- function creates the row either — so after cutover no account could ever
  -- become a contractor. And it would have failed quietly: a contractor with no
  -- profile row still quotes, still gets hired, still gets reviewed, and simply
  -- never appears in the directory, because the aggregate trigger updates no
  -- rows and both completion doors guard the credit on the profile existing.
  --
  -- The identity of the row is exactly what the third list is for. The
  -- aggregates stay locked, which is what the empty list was protecting.
  ARRAY['account_id']::text[]);
-- Two more ways to reach a person. Analytics has no business with either, and
-- a column-level REVOKE would not have worked — see `app_hide_cols`.
SELECT app_hide_cols('contractor_profiles', 'mokawlon_ro'::regrole,
  ARRAY['contact_phone', 'whatsapp_phone']);

-- ---------------------------------------------------------------------------
-- contractor_trades — `services`, ≤20 (firestore.rules userListsBounded)
-- ---------------------------------------------------------------------------
-- The join that makes the directory a query. `findContractorsForTrades` runs
-- one `array-contains` per trade and deduplicates in memory — at most five
-- queries, twelve results each, sixty reads to publish one project — because
-- Firestore allows one `array-contains` per query. Here it is `WHERE trade_id
-- = ANY($1)`.
CREATE TABLE contractor_trades (
  account_id uuid     NOT NULL REFERENCES contractor_profiles ON DELETE CASCADE,
  trade_id   smallint NOT NULL REFERENCES trades,
  ordinal    smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 20),
  -- [new] The one they lead with, for a card that has room for a single line.
  is_primary boolean  NOT NULL DEFAULT false,
  PRIMARY KEY (account_id, trade_id),
  UNIQUE (account_id, ordinal) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX contractor_trades_by_trade ON contractor_trades (trade_id, account_id);
CREATE UNIQUE INDEX contractor_trades_one_primary
  ON contractor_trades (account_id) WHERE is_primary;

-- ---------------------------------------------------------------------------
-- contractor_service_areas — [new] the whole table
-- ---------------------------------------------------------------------------
-- A contractor has one `location` and no way to say they also work the next
-- city over, so today they either pick one and lose the other's board or write
-- both into `aboutMe` where nothing can filter on it. Empty after the ETL.
CREATE TABLE contractor_service_areas (
  account_id uuid     NOT NULL REFERENCES contractor_profiles ON DELETE CASCADE,
  city_id    smallint NOT NULL REFERENCES cities,
  is_primary boolean  NOT NULL DEFAULT false,
  PRIMARY KEY (account_id, city_id)
);
CREATE INDEX contractor_service_areas_city ON contractor_service_areas (city_id, account_id);

-- ---------------------------------------------------------------------------
-- contractor_portfolio — `projects`, ≤200
-- ---------------------------------------------------------------------------
-- ProjectEntry is `{name, date, comment, imageUrl}` (webapp/src/lib/models/idea.ts).
-- The idea gallery is built from these, and today building it means reading six
-- hundred whole user documents because an array inside a document has no index
-- over its contents.
--
-- The photo has no id in the document: `photoIdFor` derives one by
-- percent-encoding the image URL, which is why `/ideas/{id}` currently embeds
-- the Firebase Storage host in the path and breaks the day storage moves.
-- `legacy_photo_id` keeps that derived id so the old links can be redirected.
CREATE TABLE contractor_portfolio (
  id              uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id      uuid NOT NULL REFERENCES contractor_profiles ON DELETE CASCADE,
  ordinal         smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 200),
  -- [doc] name, comment, imageUrl, date
  title           text NOT NULL DEFAULT '' CHECK (length(title) <= 200),
  note            text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  image_url       text NOT NULL CHECK (length(image_url) BETWEEN 1 AND 800),
  created_at      timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text,
  legacy_photo_id text,                     -- percent-encoded URL, for the 301
  -- [derived] The gallery filters by trade and city; both come off the account
  -- today by joining, and both are here so the gallery can be indexed.
  trade_ids       smallint[] NOT NULL DEFAULT '{}' CHECK (cardinality(trade_ids) <= 5),
  -- [new] Facts a portfolio photo is asked for and cannot answer.
  city_id         smallint REFERENCES cities,
  completed_on    date,
  project_value   bigint CHECK (project_value >= 0),
  is_hidden       boolean NOT NULL DEFAULT false,
  search          tsvector GENERATED ALWAYS AS
                    (to_tsvector('simple', ar_fold(title) || ' ' || ar_fold(note))) STORED,
  UNIQUE (account_id, ordinal) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (account_id, image_url)
);
CREATE INDEX contractor_portfolio_gallery ON contractor_portfolio (created_at DESC, id)
  WHERE NOT is_hidden;
CREATE INDEX contractor_portfolio_trades  ON contractor_portfolio USING gin (trade_ids);
CREATE INDEX contractor_portfolio_city    ON contractor_portfolio (city_id, created_at DESC, id)
  WHERE NOT is_hidden;
CREATE INDEX contractor_portfolio_search  ON contractor_portfolio USING gin (search);
CREATE INDEX contractor_portfolio_legacy  ON contractor_portfolio (legacy_photo_id)
  WHERE legacy_photo_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- contractor_jobs_done — `jobsDone`, ≤2000
-- ---------------------------------------------------------------------------
-- `{id, title, completedAt}`, written by `recordCompletedJob` inside a
-- transaction that reads the array first so a repeat is a no-op — the id is the
-- idempotency key. `firestore.rules:806-824` gives this its own branch: the
-- CUSTOMER writes it onto the CONTRACTOR's document, which is the one place a
-- client writes another account's row at all, and it costs a billed `hasHired`
-- lookup to prove.
--
-- `engagement_id` is NULL until `0050_engagements` can resolve the legacy job
-- id against a real hire; `legacy_job_id` is what was stored.
CREATE TABLE contractor_jobs_done (
  id               uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id       uuid NOT NULL REFERENCES contractor_profiles ON DELETE CASCADE,
  legacy_job_id    text NOT NULL CHECK (length(legacy_job_id) BETWEEN 1 AND 200),
  title            text NOT NULL DEFAULT '' CHECK (length(title) <= 200),
  completed_at     timestamptz,
  legacy_date_text text,
  -- [new] Resolved by the ETL where the job id names a request that exists.
  engagement_id    uuid,
  recorded_by      uuid REFERENCES accounts ON DELETE SET NULL,
  UNIQUE (account_id, legacy_job_id)
);
CREATE INDEX contractor_jobs_done_account ON contractor_jobs_done (account_id, completed_at DESC, id);
CREATE INDEX contractor_jobs_done_recorder ON contractor_jobs_done (recorded_by) WHERE recorded_by IS NOT NULL;

-- ---------------------------------------------------------------------------
-- contractor_criteria_avg — `criteriaAvg`
-- ---------------------------------------------------------------------------
-- A map of criterion to average on the user document, recomputed by paging up
-- to five hundred review documents on every single review write
-- (`backend/functions/index.js:2653-2710`) because "an aggregation query has to name
-- the field it averages up front" and the keys are dynamic.
--
-- Four rows and a GROUP BY here. The count is kept beside the average because
-- "4.8 from 2" and "4.8 from 40" are different claims.
CREATE TABLE contractor_criteria_avg (
  account_id   uuid NOT NULL REFERENCES contractor_profiles ON DELETE CASCADE,
  criterion    review_criterion NOT NULL,
  avg_score    numeric(4,3) NOT NULL CHECK (avg_score BETWEEN 1 AND 5),
  score_count  int NOT NULL CHECK (score_count > 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, criterion)
);
REVOKE INSERT, UPDATE, DELETE ON contractor_criteria_avg FROM mokawlon_app;

-- ---------------------------------------------------------------------------
-- The two legacy lists
-- ---------------------------------------------------------------------------
-- `comments` — `{body, date, commenterName, commenterImageUrl}`. The feature
-- that wrote them is gone: `addCommentToWorker` has no successor endpoint, and
-- the rules made the field server-owned. Loaded read-only so an old profile
-- still renders what it has always rendered, and never added to.
--
-- The author is a name and a photo with no phone beside them, so there is
-- nothing to join to an account. That is why the snapshot columns are the row
-- rather than a foreign key: it is all that was ever stored.
CREATE TABLE contractor_comments_legacy (
  id                  uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id          uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  ordinal             smallint NOT NULL,
  body                text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  author_name         text NOT NULL DEFAULT '' CHECK (length(author_name) <= 120),
  author_image_url    text NOT NULL DEFAULT '' CHECK (length(author_image_url) <= 800),
  legacy_date_text    text,
  created_at          timestamptz,
  UNIQUE (account_id, ordinal)
);
REVOKE INSERT, UPDATE, DELETE ON contractor_comments_legacy FROM mokawlon_app;

-- `assessments` — the embedded reviews that predate the reviews migration.
-- Expected to load ZERO rows: `REVIEWS_MIGRATION.md:260-308` records that the
-- 53 legacy ratings included 33 self-reviews and none with written text, and
-- that all 18 survivors were deleted as untrustworthy while every account's
-- aggregates were zeroed.
--
-- The table exists anyway, and its emptiness is the finding. If the ETL puts a
-- row here, something survived that the migration believed it had removed, and
-- that is worth seeing rather than dropping on the floor.
CREATE TABLE contractor_legacy_assessments (
  id               uuid PRIMARY KEY DEFAULT uuidv7(),
  account_id       uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  ordinal          smallint NOT NULL,
  payload          jsonb NOT NULL,
  legacy_date_text text,
  UNIQUE (account_id, ordinal)
);
REVOKE ALL ON contractor_legacy_assessments FROM mokawlon_app, mokawlon_ro;

-- ---------------------------------------------------------------------------
-- The directory, as one view
-- ---------------------------------------------------------------------------
-- `security_invoker` so the caller's own row-level policies apply rather than
-- the owner's. The `list` rule this replaces had to be told to exclude
-- customers; here there is nothing to exclude, because a customer has no
-- profile row to join to.
CREATE VIEW contractor_directory WITH (security_invoker = true) AS
  SELECT a.id, a.slug, a.name, a.name_folded, a.image_url, a.about_me,
         a.city_id, a.region_id, a.verification_status, a.nafath_verified_at,
         a.created_at, a.search,
         p.is_available, p.rating_count, p.rating_avg, p.rating_score,
         p.avg_response_minutes, p.hourly_rate_minor, p.hourly_rate_text
    FROM accounts a
    JOIN contractor_profiles p ON p.account_id = a.id
   WHERE a.deleted_at IS NULL AND NOT a.is_canary
     -- THE TWO-COLUMN OVERLOAD, not the row form, and the difference is a
     -- grant. `account_is_suspended(a)` passes the whole row, which needs
     -- SELECT on every column of `accounts` — so the first column hidden
     -- from `mokawlon_app` made this view answer "permission denied for
     -- table accounts" despite naming eighteen columns and not that one.
     -- Same rule, same one definition; see `0020_identity.sql`.
     AND NOT account_is_suspended(a.suspended_at, a.suspended_until);
-- `account_is_suspended(a)`, not `a.suspended_at IS NULL`. Nothing clears the
-- suspension columns when a fixed-term suspension runs out — `account_unsuspend`
-- is for ending one early — so the plain column read hid a contractor from the
-- directory for good once their week was served (`mokawlon-2f`, before the
-- suspension door existed to write those columns at all).
-- Reputation is attached to an account and nothing may re-point it at another
-- one: a portfolio photo, a trade, a service area and a finished job are each a
-- claim about a person.
SELECT app_lock_cols('contractor_trades', ARRAY['account_id'],
  ARRAY['account_id']::text[]);
SELECT app_lock_cols('contractor_service_areas', ARRAY['account_id'],
  ARRAY['account_id']::text[]);
SELECT app_lock_cols('contractor_portfolio', ARRAY['id', 'account_id', 'created_at'],
  ARRAY['id', 'account_id', 'created_at']::text[]);
SELECT app_lock_cols('contractor_jobs_done', ARRAY[
  'id', 'account_id', 'legacy_job_id', 'engagement_id', 'recorded_by'], '{}');
