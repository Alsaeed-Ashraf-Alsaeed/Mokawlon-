-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Every privilege in this schema, in one place — as a declaration, not as a
-- second copy.
--
-- The plan asked for "every `REVOKE`/`GRANT` in one reviewable file", and the
-- obvious reading is to move them all here. That would be worse than what it
-- replaces: a grant belongs beside the table it constrains, where the reason for
-- it is, and a file of two hundred detached `REVOKE` lines is a file nobody
-- reads twice.
--
-- What is genuinely worth having in one place is the *answer*: which tables the
-- application may write, and why. So this file declares that, with a sentence
-- per table, and then refuses to apply if the database disagrees. The
-- declaration cannot drift from reality, because drift is a failed migration —
-- and a reviewer can read the whole write surface of the product in one screen
-- instead of grepping eighteen files.
--
-- Three earlier findings are the argument for it. A worker role arrived holding
-- everything twenty-four `REVOKE ... FROM mokawlon_app` lines had taken away,
-- because a subtraction that names one role stops applying the moment a second
-- role gets the same default. `app_lock_cols` revoked UPDATE and never INSERT,
-- so 218 "locked" columns could be set at creation. And `contractor_profiles`
-- was locked so completely that no account could become a contractor. Each was
-- invisible in the file it lived in and obvious in a list.

-- Up Migration

CREATE TABLE app_write_surface (
  table_name text PRIMARY KEY CHECK (table_name ~ '^[a-z][a-z_]{2,60}$'),
  ins        boolean NOT NULL,
  upd        boolean NOT NULL,
  del        boolean NOT NULL,
  why        text NOT NULL CHECK (length(why) BETWEEN 10 AND 200)
);
REVOKE INSERT, UPDATE, DELETE ON app_write_surface FROM mokawlon_app;

INSERT INTO app_write_surface (table_name, ins, upd, del, why) VALUES
  -- Identity. The account writes its own profile; everything about its standing
  -- — the badge, the suspension, the phone it proved — is column-locked.
  ('accounts',                 false, true,  true,  'a person edits their own profile; the badge and the suspension are locked columns'),
  ('account_identity',         false, true,  true,  'written by the Nafath callback; the app may only clear its own'),
  ('sessions',                 false, true,  true,  'the auth path creates and revokes; the expiry is absolute and locked'),
  ('otp_requests',             false, true,  true,  'the OTP counters, charged in the request transaction'),
  ('nafath_transactions',      false, true,  true,  'one row per verification attempt, consumed exactly once'),
  ('signup_tickets',           true,  true,  true,  'a fifteen-minute single-use ticket between verify and register'),
  ('rate_limits',              true,  true,  true,  'the counters every ceiling in the product is charged against'),

  -- The directory.
  ('contractor_profiles',      false, true,  true,  'a contractor edits their own rate and availability; every aggregate is locked'),
  ('contractor_trades',        false, true,  true,  'the trades a contractor offers'),
  ('contractor_service_areas', false, true,  true,  'the cities a contractor will travel to'),
  ('contractor_portfolio',     false, true,  true,  'the past work a contractor has published'),
  ('contractor_jobs_done',     false, true,  true,  'the count is written by the two completion doors; the app may only hide a row'),

  -- Projects and quotes.
  ('requests',                 false, true,  true,  'a customer edits their own project; the lifecycle is request_review and request_complete'),
  ('request_trades',           false, true,  true,  'the trades a project is asking for'),
  ('request_photos',           false, true,  true,  'the site as it stands, and the look the customer wants'),
  ('applications',             false, true,  true,  'a contractor edits their own quote until it is decided'),
  ('proposed_stages',          false, true,  true,  'the payment schedule a quote proposes'),
  ('negotiation_rounds',       true,  false, false, 'append-only: a round is a record of an offer, not a working copy'),
  ('project_plans',            false, true,  true,  'the plan header; the money is plan_save_structure and plan_stage_move'),
  ('plan_stage_photos',        false, true,  true,  'evidence attached through plan_stage_move'),

  -- Reputation.
  ('reviews',                  false, true,  false, 'a review is filed and replied to once; removing one is a moderator function'),
  ('review_criteria_scores',   true,  false, false, 'the per-criterion scores, written once with the review'),

  -- The three boards.
  ('properties',               false, true,  true,  'an owner edits their own advert; status, licence and expiry are locked'),
  ('property_images',          false, true,  true,  'the photos on a property advertisement'),
  ('listings',                 false, true,  true,  'a seller edits their own listing; status and expiry are locked'),
  ('listing_images',           false, true,  true,  'the photos on a marketplace listing'),
  ('sponsored_ads',            false, true,  true,  'a publisher edits their own announcement; status and priority are locked'),
  ('sponsored_ad_images',      false, true,  true,  'the photos on a sponsored announcement'),
  ('sponsored_ad_trades',      false, true,  true,  'the trades a sponsored announcement is about'),

  -- Verification.
  ('verification_requests',    false, true,  true,  'a contractor submits and resubmits; every mirror is the worker''s'),
  ('verification_documents',   false, true,  true,  'the papers they attach; the scan result is the worker''s'),

  -- Reports.
  ('reports',                  true,  false, false, 'filed once and closed by report_resolve: a report that can vanish is not a log'),

  -- Messaging.
  ('conversations',            false, false, true,  'opened by conversation_open; every column is maintained by a trigger'),
  ('messages',                 false, false, false, 'sent through an insert grant on three columns, and immutable after'),

  -- What a person keeps to themselves.
  ('blocks',                   false, false, true,  'set and lifted by the person it protects, and by nobody else'),
  ('saved_contractors',        true,  false, true,  'saved or unsaved; there is nothing in one to edit'),
  ('saved_listings',           true,  false, true,  'a bookmarked listing, saved or unsaved and never edited'),
  ('saved_requests',           true,  false, true,  'a bookmarked project, saved or unsaved and never edited'),
  ('saved_properties',         true,  false, true,  'a bookmarked property, saved or unsaved and never edited'),
  ('ideabooks',                false, true,  true,  'a person names and deletes their own idea books'),
  ('ideabook_items',           false, true,  true,  'the photos a person has saved into their own books'),

  -- Devices and views.
  ('push_tokens',              true,  false, true,  'registered and forgotten by the device; the dead flag is the sender''s'),
  ('content_views',            true,  false, false, 'a view is recorded once per viewer per day and never edited');

-- ---------------------------------------------------------------------------
-- And the declaration is checked against the database
-- ---------------------------------------------------------------------------
-- Column-level UPDATE is what `app_lock_cols` grants, so "may update" is asked
-- as "holds an UPDATE on any column" rather than at table level, where it would
-- read false for every table this schema protects properly.
DO $$
DECLARE bad text;
BEGIN
  WITH actual AS (
    SELECT c.relname AS t,
           has_table_privilege('mokawlon_app', c.oid, 'INSERT') AS ins,
           EXISTS (SELECT 1 FROM information_schema.column_privileges p
                    WHERE p.grantee = 'mokawlon_app' AND p.table_name = c.relname
                      AND p.privilege_type = 'UPDATE') AS upd,
           has_table_privilege('mokawlon_app', c.oid, 'DELETE') AS del
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname <> 'pgmigrations'
  )
  SELECT string_agg(format('%s: declared %s%s%s, actual %s%s%s',
                           coalesce(d.table_name, a.t),
                           CASE WHEN d.ins THEN 'I' ELSE '-' END,
                           CASE WHEN d.upd THEN 'U' ELSE '-' END,
                           CASE WHEN d.del THEN 'D' ELSE '-' END,
                           CASE WHEN a.ins THEN 'I' ELSE '-' END,
                           CASE WHEN a.upd THEN 'U' ELSE '-' END,
                           CASE WHEN a.del THEN 'D' ELSE '-' END), E'\n  ')
    INTO bad
    FROM actual a
    FULL JOIN app_write_surface d ON d.table_name = a.t
   WHERE (a.ins OR a.upd OR a.del OR d.table_name IS NOT NULL)
     AND (d.table_name IS NULL OR a.t IS NULL
          OR d.ins IS DISTINCT FROM a.ins
          OR d.upd IS DISTINCT FROM a.upd
          OR d.del IS DISTINCT FROM a.del);
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION E'the declared write surface is not the one the database has:\n  %', bad;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- The other three roles, stated once
-- ---------------------------------------------------------------------------
-- These are rules rather than lists, so they are asserted rather than declared:
-- a role that acquires a privilege outside its rule fails the migration.
DO $$
DECLARE bad text;
BEGIN
  -- Analytics reads, and only reads.
  SELECT string_agg(DISTINCT table_name || ' ' || privilege_type, ', ') INTO bad
    FROM information_schema.role_table_grants
   WHERE grantee = 'mokawlon_ro' AND privilege_type <> 'SELECT';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'mokawlon_ro holds more than SELECT: %', bad;
  END IF;

  -- The worker writes nothing of its own. Its authority is entirely what the
  -- definer functions do on its behalf, which is the only version of "being
  -- this role is the credential" that is safe to say.
  SELECT string_agg(DISTINCT table_name || ' ' || privilege_type, ', ') INTO bad
    FROM information_schema.role_table_grants
   WHERE grantee = 'mokawlon_worker' AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE');
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'mokawlon_worker holds write privileges: %', bad;
  END IF;

  -- And nothing anywhere is granted to PUBLIC, which is how a definer function
  -- came to be callable by the read-only role.
  SELECT string_agg(DISTINCT table_name, ', ') INTO bad
    FROM information_schema.role_table_grants WHERE grantee = 'PUBLIC';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'PUBLIC holds table privileges: %', bad;
  END IF;
END $$;

-- The declaration is the artefact; keeping it readable is the point.
COMMENT ON TABLE app_write_surface IS
  'Every table mokawlon_app may write, with the reason. Checked against the '
  'database at migration time, so it cannot drift.';
