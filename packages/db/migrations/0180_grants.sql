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

-- ---------------------------------------------------------------------------
-- The migrator's own bookkeeping
-- ---------------------------------------------------------------------------
-- `pgmigrations` is created by `node-pg-migrate`, not by a migration, so it
-- arrived outside every guard: the default privileges gave the application role
-- full DML and no migration ever took it back. The same shape as the extension
-- functions born before the event trigger existed.
--
-- It matters more than most, because that table matches applied migrations by
-- NAME with no checksum. One row —
--
--   INSERT INTO pgmigrations (name, run_on) VALUES ('0190_rls', now());
--
-- — and the next deploy considers row-level security applied, skips it, and
-- reports success. It is the highest-leverage single row in this database.
REVOKE INSERT, UPDATE, DELETE ON pgmigrations FROM mokawlon_app, mokawlon_worker;

-- ---------------------------------------------------------------------------
-- The worker's blanket read, taken away from databases that already exist
-- ---------------------------------------------------------------------------
-- `bootstrap.sql` stopped granting `mokawlon_worker` a default SELECT on tables,
-- and that fixes NOTHING that already exists. Two reasons, and each alone is
-- enough: `ALTER DEFAULT PRIVILEGES` applies only to tables created after it
-- runs, and `bootstrap.sql` is not a migration — it runs once at cluster
-- creation, so a database built yesterday never sees the edit at all.
--
-- Measured by `mokawlon-2f`, in one rolled-back transaction with the control
-- that makes it a result:
--
--     restore the old default, CREATE TABLE zz_probe   -> worker reads it: true
--     remove the default, exactly as the fix does
--     worker still reads zz_probe                      -> TRUE   (revokes nothing)
--     control: CREATE TABLE zz_probe_after             -> worker reads it: false
--
-- The control is the whole point: the removal definitely took effect, and it took
-- effect only forward.
--
-- AND NOTHING IN THE SUITE COULD HAVE CAUGHT IT. Every test database is built
-- from empty, so a forward-only fix is green there for ever; the drift pin
-- compares `migration_files` and `bootstrap.sql` is not one of the 24 rows. The
-- property is real, the tests are real and green, and no input to them can fail
-- when it breaks — which is the case that needs an assertion written ON PURPOSE
-- rather than a suite that happens to cover it. `0180_grants.test.mjs` has it:
-- it puts a database back into the pre-fix state and requires these two lines to
-- undo it.
--
-- Carrying it here rather than only in `bootstrap.sql` also puts the change
-- inside the drift pin, and makes it survive somebody restoring an older dump.
-- THE STATEMENTS LIVE IN `0195_worker_read_surface.sql`, NOT HERE, and the move
-- is the third correction to one finding. `node-pg-migrate` matches by NAME and
-- keeps no checksum, so anything added to this file reaches a fresh database and
-- nothing else — `0180_grants` is applied everywhere. `mokawlon-fa` ran the real
-- deploy path: `up -m migrations` answered "No migrations to run!" and the
-- upgraded database still showed the worker on 109 relations against a fresh
-- one's 1. See that file; this note stays because this is where a reader looking
-- for a grant decision will come.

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
  ('accounts',                 false, true,  false, 'a person edits their own profile; the badge and the suspension are locked columns. account_register makes an account, and nothing deletes one until decision L'),
  ('account_identity',         false, false, false, 'written by nafath_assert and nobody else: a binding a user can delete is not one identity per person, and a name a user can rewrite is not the name the state returned'),
  ('sessions',                 false, false, false, 'made, rotated and ended by session_start, session_rotate and session_logout; a row the app could write was a way into an elevated family'),
  ('account_consents',         false, false, false, 'appended by `account_record_consent` and changed by nobody: a consent record the app could edit is not a record'),
  ('account_moderation',       false, false, false, 'appended by account_suspend and account_unsuspend: the record that makes the narrow conflict bar safe is not a working copy'),
  -- These three were `true, true, true` and the grants matched, and every
  -- write still failed: RLS was on and no policy admitted any of them. Giving
  -- them a permissive policy made login work and let an anonymous caller reset
  -- the attempt counter and delete the rate limit. They are definer-only now —
  -- `otp_issue`, `otp_verify`, `rate_limit_take`, `signup_ticket_*` — which is
  -- what `complaint_register` and `push_quota_take` already did for the same
  -- problem. (`mokawlon-40`, twice.)
  ('otp_requests',             false, false, false, 'asked through otp_issue and otp_verify; the hash never leaves the database'),
  ('nafath_transactions',      true,  true,  true,  'one row per verification attempt, consumed exactly once'),
  ('signup_tickets',           false, false, false, 'issued and claimed by function, because a single use has to be atomic'),
  ('rate_limits',              false, false, false, 'charged through rate_limit_take: a ceiling the caller can delete is not one'),

  -- The directory.
  ('contractor_profiles',      true,  true,  true,  'a contractor edits their own rate and availability; every aggregate is locked'),
  ('contractor_trades',        true,  true,  true,  'the trades a contractor offers'),
  ('contractor_service_areas', true,  true,  true,  'the cities a contractor will travel to'),
  ('contractor_portfolio',     true,  true,  true,  'the past work a contractor has published'),
  ('contractor_jobs_done',     true,  true,  true,  'the count is written by the two completion doors; the app may only hide a row'),

  -- Projects and quotes.
  ('requests',                 true,  true,  true,  'a customer edits their own project; the lifecycle is request_review and request_complete'),
  ('request_trades',           true,  true,  true,  'the trades a project is asking for'),
  ('request_photos',           true,  true,  true,  'the site as it stands, and the look the customer wants'),
  ('applications',             true,  true,  true,  'a contractor edits their own quote until it is decided'),
  ('proposed_stages',          true,  true,  true,  'the payment schedule a quote proposes'),
  ('negotiation_rounds',       true,  false, false, 'append-only: a round is a record of an offer, not a working copy'),
  ('project_plans',            false, false, false, 'opened, drafted and accepted by function; a header that could be deleted took its unpaid milestones with it'),
  ('plan_stage_photos',        false, false, false, 'the contractor''s evidence, attached through plan_stage_move'),

  -- Reputation.
  ('reviews',                  true,  true,  false, 'a review is filed and replied to once; removing one is a moderator function'),
  ('review_criteria_scores',   true,  false, false, 'the per-criterion scores, written once with the review'),

  -- The three boards.
  ('properties',               true,  true,  true,  'an owner edits their own advert; status, licence and expiry are locked'),
  ('property_images',          true,  true,  true,  'the photos on a property advertisement'),
  ('listings',                 true,  true,  true,  'a seller edits their own listing; status and expiry are locked'),
  ('listing_images',           true,  true,  true,  'the photos on a marketplace listing'),
  ('sponsored_ads',            true,  true,  true,  'a publisher edits their own announcement; status and priority are locked'),
  ('sponsored_ad_images',      true,  true,  true,  'the photos on a sponsored announcement'),
  ('sponsored_ad_trades',      true,  true,  true,  'the trades a sponsored announcement is about'),

  -- Verification.
  -- DELETE REVOKED, and this was live. `mokawlon_app` held it, the policy is
  -- `FOR ALL` so it covered DELETE, and `verification_badge` has no DELETE arm
  -- — so a signed-in contractor could destroy their own verification request
  -- and KEEP THE VERIFIED BADGE. `mokawlon-3a` proved it as the app role on its
  -- own connection with a real session identity, not as the owner: request
  -- deleted, 0 remaining, `verification_status` still `verified`.
  --
  -- Not a judgement call about whether these records matter, because this
  -- schema already made that call five times — `complaint_evidence`,
  -- `complaint_timeline`, `negotiation_rounds`, `plan_stage_events` and
  -- `registry_decisions` are all undeletable by the app. These two were the
  -- only rows in this table carrying regulatory evidence that it could destroy:
  -- the document number, the registry outcome, the moderator who decided and
  -- when. `complaints.mjs` states the principle for the other half of the
  -- platform — «a register row is never dropped».
  --
  -- The asymmetry is the tell: `trg_verification_submit` raises «a client may
  -- only ever ask; the platform decides» on the way IN, and there was nothing
  -- on the way out. A contractor withdrawing a PENDING request would be a
  -- narrow `FOR DELETE` policy with `status = 'pending'` in its USING clause —
  -- a decision, rather than the `FOR ALL` that was almost certainly written for
  -- SELECT and INSERT.
  ('verification_requests',    true,  true,  false, 'a verification that can vanish is not a verification: the badge outlived it'),
  ('verification_documents',   true,  true,  false, 'the papers are the evidence behind the badge; same reason'),

  -- Reports.
  ('reports',                  true,  false, false, 'filed once and closed by report_resolve: a report that can vanish is not a log'),

  -- Messaging.
  -- DELETE was true here, against `firestore.rules:2289` — `allow delete: if
  -- false`, one of the ten absolute prohibitions in that file — and the policy
  -- `conversations_party` is FOR ALL, so a party could delete their own thread.
  --
  -- It was bounded, and bounded by accident: a thread with messages cannot go,
  -- because the CASCADE onto `messages` hits the append-only trigger and the
  -- whole DELETE fails. So the live exposure was empty threads only. That is
  -- low severity and it is not why this line changed. It changed because no
  -- feature deletes a thread, the rules say nobody may, and a grant is the
  -- place that is said. (`mokawlon-90`, sweeping every `if false` in the rules
  -- against what the app role can actually do.)
  ('conversations',            false, false, false, 'opened by conversation_open; nobody deletes a thread — firestore.rules:2289'),
  ('messages',                 true,  false, false, 'sent through an insert grant on three columns, and immutable after'),

  -- What a person keeps to themselves.
  ('blocks',                   true,  false, true,  'set and lifted by the person it protects, and by nobody else'),
  ('saved_contractors',        true,  false, true,  'saved or unsaved; there is nothing in one to edit'),
  ('saved_listings',           true,  false, true,  'a bookmarked listing, saved or unsaved and never edited'),
  ('saved_requests',           true,  false, true,  'a bookmarked project, saved or unsaved and never edited'),
  ('saved_properties',         true,  false, true,  'a bookmarked property, saved or unsaved and never edited'),
  ('ideabooks',                true,  true,  true,  'a person names and deletes their own idea books'),
  ('ideabook_items',           true,  true,  true,  'the photos a person has saved into their own books'),

  -- Devices and views.
  ('push_tokens',              true,  false, true,  'registered and forgotten by the device; the dead flag is the sender''s'),
  ('content_views',            true,  false, false, 'a view is recorded once per viewer per day and never edited');

-- ---------------------------------------------------------------------------
-- And the declaration is checked against the database
-- ---------------------------------------------------------------------------
-- Both questions are asked at COLUMN level, because that is what
-- `app_lock_cols` grants — for INSERT as well as UPDATE, which was the whole
-- point of giving it an insert half. Asked at table level, `ins` read false for
-- every table this schema protects properly, and the declaration was written to
-- match: it said the application could not create an account, send a message,
-- file a review or block anybody. A declaration that is wrong is worse than the
-- eighteen files it replaces, because it is the thing people trust instead of
-- looking. `column_privileges` also covers table-level grants expanded per
-- column, so this is strictly more correct rather than a different rule.
DO $$
DECLARE bad text;
BEGIN
  WITH actual AS (
    SELECT c.relname AS t,
           EXISTS (SELECT 1 FROM information_schema.column_privileges p
                    WHERE p.grantee = 'mokawlon_app' AND p.table_name = c.relname
                      AND p.privilege_type = 'INSERT') AS ins,
           EXISTS (SELECT 1 FROM information_schema.column_privileges p
                    WHERE p.grantee = 'mokawlon_app' AND p.table_name = c.relname
                      AND p.privilege_type = 'UPDATE') AS upd,
           has_table_privilege('mokawlon_app', c.oid, 'DELETE') AS del
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind = 'r'
       -- The migrator's bookkeeping is not part of the product's write surface,
       -- and the revoke above is what makes the exclusion safe rather than
       -- convenient. Said out loud for the same reason `OPEN_BY_DESIGN` requires
       -- a sentence: a bare name in an exclusion list is where things sit
       -- unlisted, in the one file whose purpose is that nothing does.
       AND c.relname <> 'pgmigrations'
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

  -- No table is granted to PUBLIC.
  SELECT string_agg(DISTINCT table_name, ', ') INTO bad
    FROM information_schema.role_table_grants WHERE grantee = 'PUBLIC';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'PUBLIC holds table privileges: %', bad;
  END IF;

  -- And no function THIS SCHEMA creates is executable by PUBLIC, which is how a
  -- definer function came to be callable by the read-only role.
  --
  -- Scoped to what the event trigger in `bootstrap.sql` can reach, and said that
  -- way rather than as "nothing anywhere", because that would not be true:
  -- `pgcrypto` and `pg_trgm` install into this schema before the trigger exists
  -- and their 68 functions keep the default grant. They are named here rather
  -- than glossed over — a claim wider than its assertion is the shape three of
  -- this schema's worst defects wore.
  SELECT string_agg(p.proname, ', ') INTO bad
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND has_function_privilege('public', p.oid, 'EXECUTE')
     AND NOT EXISTS (SELECT 1 FROM pg_depend d
                      WHERE d.objid = p.oid AND d.deptype = 'e')
     AND p.prorettype <> 'event_trigger'::regtype;
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'PUBLIC can execute functions this schema created: %', bad;
  END IF;
END $$;

-- The declaration is the artefact; keeping it readable is the point.
COMMENT ON TABLE app_write_surface IS
  'Every table mokawlon_app may write, with the reason. Checked against the '
  'database at migration time, so it cannot drift.';
