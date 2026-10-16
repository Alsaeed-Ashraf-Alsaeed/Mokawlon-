-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Cluster bootstrap. Run ONCE per database, as a superuser, at provisioning
-- time — not as a migration.
--
-- It is separate from `migrations/` for one reason: everything in here needs
-- privileges the migration role does not have. `CREATE ROLE` and
-- `CREATE EXTENSION` are superuser operations, and `mokawlon_owner` cannot
-- create the role it runs as. Migrations therefore start after this file and
-- run as `mokawlon_owner`, which owns every object they create.
--
-- Idempotent: safe to re-run against a live database. It grants no passwords —
-- provisioning sets those from sops with `ALTER ROLE ... PASSWORD`, so no
-- secret ever reaches git.
--
--   psql -U postgres -d mokawlon -v ON_ERROR_STOP=1 -f backend/db/sql/bootstrap.sql

\set ON_ERROR_STOP on

-- pg_trgm: fuzzy matching on folded Arabic names (`accounts.name_folded`).
-- pgcrypto: digest() for `complaints.source_digest`, hmac() for the Nafath
--           identity index, pgp_sym_encrypt() for national ids and TOTP secrets,
--           gen_random_bytes() for case tokens.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Four roles, and the whole authorization model rests on the split:
--
--   mokawlon_owner  owns every object; runs migrations; the ETL runs as this
--                   role — and has to SAY it is the ETL as well, because
--                   `app.role` alone is a string any caller can set and
--                   ownership alone is inherited by every psql session.
--                   `app_is_etl()` is the conjunction.
--   mokawlon_app    the API. DML only, never DDL, and RLS will be FORCEd on it.
--                   A handler bug is bounded by what this role cannot name.
--   mokawlon_worker the outbox worker and the cron jobs. EXECUTE on its named
--                   definers; no table read (0332 revoked its last) and no
--                   write privilege of its own at all. It exists for one
--                   reason: it is the only thing that may report what an
--                   external registry or an OCR pass said, and `app.role`
--                   cannot carry that because any role can set `app.role`.
--                   Being this role IS the credential — which is only a safe
--                   sentence while the role itself can write nothing.
--   mokawlon_ro     analytics.
--                   SELECT only, and later migrations revoke every column
--                   carrying personal data.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mokawlon_owner') THEN
    CREATE ROLE mokawlon_owner LOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mokawlon_app') THEN
    CREATE ROLE mokawlon_app LOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mokawlon_worker') THEN
    CREATE ROLE mokawlon_worker LOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mokawlon_ro') THEN
    CREATE ROLE mokawlon_ro LOGIN;
  END IF;
END $$;

-- The app role must never create objects of its own: an object it owns is an
-- object RLS does not constrain, because a table owner bypasses its own
-- policies unless FORCE is set — and it could not be set by anyone else.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT  USAGE  ON SCHEMA public TO mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Ownership. ALTER DATABASE is a no-op when it already holds.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I OWNER TO mokawlon_owner', current_database());
END $$;
ALTER SCHEMA public OWNER TO mokawlon_owner;

-- What later migrations grant by default. Column-level REVOKEs in 0180 subtract
-- from these; see `app_lock_cols()` for why subtraction needs a helper.
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO mokawlon_app;
-- The worker is granted **nothing** by default, and that is the whole design.
-- Every subtraction in this schema — `app_lock_cols`, and two dozen REVOKEs —
-- names `mokawlon_app` literally, so a second role holding the same blanket
-- default privilege would silently hold everything those subtractions took
-- away: the badge column, `moderators`, the payment matrix, the moderation log.
-- It happened, and it is exactly the property that makes a rule you have to
-- remember on every future table the wrong mechanism.
--
-- So the worker's authority is EXECUTE on the definer functions and nothing
-- else. It asks the functions to read and to write. Anything it turns out to
-- need is granted here, explicitly, and fails loudly until it is.
--
-- AND THE TWO LINES THAT USED TO SIT HERE ARE GONE. They were
--
--     ALTER DEFAULT PRIVILEGES ... GRANT SELECT ON TABLES TO mokawlon_worker;
--
-- directly beneath the paragraph above, in the SAME COMMIT (032fd57) — not
-- comment rot, a self-contradiction. The paragraph names the exact failure and
-- says "it happened"; the grant then reinstated it for reads while `0180`
-- enforced only the write half.
--
-- What it cost, measured: every column two rounds of `app_hide_cols` denied to
-- `mokawlon_app` was readable by the worker — twelve of them, including
-- `location_raw` on the three advert tables, which production holds two Saudi
-- mobiles and three identity-shaped values in. `mokawlon-fa` connected as the
-- worker and read one back. So the per-table subtraction really was "a rule you
-- have to remember on every future table", and it was already being forgotten:
-- measured on an empty database, `CREATE TABLE zz_future` came out worker-
-- readable with no migration mentioning it.
--
-- REMOVING IT IS SAFE TO ATTEMPT AND THAT IS ALSO A MEASUREMENT, not an
-- assumption. Nothing in `apps/`, `packages/`, `infra/` or `.github/` connects
-- as `mokawlon_worker`; the only callers are tests. So there is no production
-- consumer to break, and the four tables the suite reads as the worker are the
-- de-facto specification — a short list against the 117 relations it held.
-- Granted explicitly below, which is what the paragraph above asks for:
-- "anything it turns out to need is granted here, explicitly, and fails loudly
-- until it is". A green suite after this change is NOT evidence the worker still
-- works, because there is no worker yet; the loud failure is the point, and it
-- arrives when one is written.
--
-- Line 99's `GRANT EXECUTE ON FUNCTIONS` is untouched and is the half that was
-- always doing the stated job: 232 executable functions, 104 of them definers.
-- The worker reads through those, and asks them to write.
-- (`mokawlon-fa` found the contradiction and measured the spec; `mokawlon-3a`
-- confirmed the future-table behaviour.)
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO mokawlon_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO mokawlon_app;
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO mokawlon_app, mokawlon_worker;

-- ---------------------------------------------------------------------------
-- No function is born public
-- ---------------------------------------------------------------------------
-- PostgreSQL grants EXECUTE on every new function to PUBLIC, which is how 36 of
-- 38 SECURITY DEFINER functions came to be callable by the read-only analytics
-- role. A definer runs as its owner, so two of them were enough for
-- `mokawlon_ro` to complete a stranger's project and mint the completed-job
-- credit a contractor's reputation is built from — on a connection that cannot
-- UPDATE a single table directly.
--
-- `ALTER DEFAULT PRIVILEGES … REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` does not
-- do it: the world grant is applied separately from the default ACL, and a
-- function created afterwards still carries `=X`. Verified here, not assumed.
--
-- So it is an event trigger, which is the only mechanism in this schema that
-- the next migration cannot forget. Every function created from this point on
-- is reachable by the application and the worker and by nobody else; one that
-- analytics genuinely needs is granted by name, visibly.
--
-- AND NO DEFINER IS BORN REACHABLE BY THE APPLICATION EITHER.
--
-- The default privilege three statements above grants EXECUTE on every function
-- to the app and the worker. For a SECURITY INVOKER function that grants
-- nothing — the body runs as the caller, under the caller's own RLS and column
-- grants — so a blanket grant there is harmless. For a definer, EXECUTE IS THE
-- PRIVILEGE: the body runs as the owner, and the only thing between a signed-in
-- caller and the owner's view of the database is whatever check the body
-- happens to contain.
--
-- Measured: 68 definers the application could execute, five ever revoked from
-- it by name. Not one of those 68 was a decision — the API does not exist yet,
-- so none has a caller. The compensating control was an audit that clears a
-- definer if its source text mentions one of five function names, and
-- `mokawlon-90` pointed out that mentioning a name is not refusing: it cleared
-- `blocked_between`, whose caller check could not fire for a signed-out caller,
-- and 25 others by the same rule. That is the `FROM (\w+)` lesson in a
-- different file on the same day.
--
-- It also contradicts what the paragraph above this one says about the worker:
-- "Anything it turns out to need is granted here, explicitly, and fails loudly
-- until it is." The very next statement made functions the exception without
-- saying so.
--
-- So the app is named on the definers it needs, and the rest fail loudly the
-- first time something reaches for them.
--
-- THE APP'S CALLER IS A REQUEST; THE WORKER'S CALLER IS THE DEPLOYMENT. A grant
-- to the app is reachable by anyone who can make an HTTP call; a grant to the
-- worker is reachable by whoever can already run code on this server, and at
-- that point the grant is not what is protecting anything. `mokawlon-90` ran
-- twelve privileged routes as the real worker against a live plan holding a
-- 100,000 milestone — move a stage to paid, redraft a schedule, complete a
-- project, enrol a moderator, decide a verification, delete a review, resolve a
-- report, decide a complaint — and every one was refused by the function BODY
-- rather than by the grant: not a party, not a moderator, not the ETL, and
-- `app_account_id()` NULL by design. Nothing moved. Narrowing the worker would
-- double this declaration without narrowing the surface that faces a request.
--
-- None of that is an argument about the ETL. `app_is_etl()` is
-- `current_user = 'mokawlon_owner' AND app_role() = 'etl'`, and the owner
-- bypasses every policy in the schema — a different trust level wearing a
-- similar-looking check.
--
-- The worker is left alone deliberately:
-- it IS `app_is_system()`, it is server-side, and it is the intended caller of
-- most of these — narrowing it too would double the change without narrowing
-- the surface that faces a request.
--
-- This is the cheapest it will ever be. Today a named GRANT is one line beside
-- the function where the reasoning already lives; after the API exists, each is
-- an outage somebody diagnoses.
CREATE OR REPLACE FUNCTION mokawlon_no_public_functions() RETURNS event_trigger
LANGUAGE plpgsql AS $ddl$
DECLARE obj record;
BEGIN
  FOR obj IN SELECT c.object_identity, p.prosecdef
               FROM pg_event_trigger_ddl_commands() c
               JOIN pg_proc p ON p.oid = c.objid
              -- ALTER too, because a function can BECOME a definer without
              -- being created: `ALTER FUNCTION f SECURITY DEFINER` left the
              -- blanket app grant in place, silently. The declaration in
              -- `schema-audit` catches it, but this file argues for the event
              -- trigger on the grounds that it is the one mechanism the next
              -- migration cannot forget — and for the ALTER path that property
              -- was gone and only a test remained. (`mokawlon-90`.)
              --
              -- THE COST, so it is a decision rather than a surprise: this
              -- fires for EVERY `ALTER FUNCTION`, not only one that changes
              -- SECURITY. `SET search_path`, `RENAME TO`, `STABLE`, `OWNER TO`
              -- — each silently revokes the named app grant on a definer, which
              -- is the `conversation_open` hazard widened from CREATE OR
              -- REPLACE to a much larger surface. The declaration in
              -- `schema-audit` catches it loudly at test time, so the net
              -- position is better; this note is here so the next person who
              -- writes an ALTER and watches a grant vanish finds the answer
              -- where the trigger is.
              WHERE c.command_tag IN ('CREATE FUNCTION', 'CREATE PROCEDURE',
                                      'ALTER FUNCTION', 'ALTER PROCEDURE')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, mokawlon_ro',
                   obj.object_identity);
    IF obj.prosecdef THEN
      -- BOTH ROLES THAT GET THE BLANKET GRANT. `ALTER DEFAULT PRIVILEGES` above
      -- grants EXECUTE on every new function to `mokawlon_app` AND
      -- `mokawlon_worker`, and until batch 31 this line named only the app — so
      -- the REVOKE-by-default / GRANT-by-name discipline the whole schema rests
      -- on applied to ONE of the two. Measured then: 118 definers, 77 reachable
      -- by the worker, 16 granted by name, and a definer created and granted to
      -- NOBODY came out `worker=true app=false` on two independent containers.
      --
      -- The asymmetry was invisible because it is an ABSENCE: every reading of
      -- this loop confirms the roles it NAMES are handled, and a role that is
      -- not named produces nothing to notice. (`mokawlon-a0` found it; the
      -- harm it had already allowed is in 0258's header.)
      --
      -- AND THIS FILE IS THE ONLY PLACE IT CAN BE FIXED. The event trigger and
      -- this function are owned by `postgres`, migrations run as the
      -- non-superuser `mokawlon_owner`, and `CREATE OR REPLACE` on a function
      -- you do not own is refused 42501 `must be owner of function`. Measured
      -- by trying it as a migration first. So there is no forward-only fix for
      -- this line, and a database built before this edit keeps the old
      -- behaviour forever — which is why `schema-audit` also reconciles the
      -- worker's definer set against a declared list, and that test is what
      -- actually holds the property on any database this edit did not reach.
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM mokawlon_app, mokawlon_worker',
                     obj.object_identity);
    END IF;
  END LOOP;
END $ddl$;

DROP EVENT TRIGGER IF EXISTS mokawlon_functions_not_public;
CREATE EVENT TRIGGER mokawlon_functions_not_public ON ddl_command_end
  WHEN TAG IN ('CREATE FUNCTION', 'CREATE PROCEDURE',
               'ALTER FUNCTION', 'ALTER PROCEDURE')
  EXECUTE FUNCTION mokawlon_no_public_functions();

-- The default request context. A connection that forgets to SET LOCAL app.role
-- is treated as an anonymous visitor rather than as a trusted caller, so a
-- missing `withActor()` fails closed.
ALTER ROLE mokawlon_app SET app.role = 'anon';
ALTER ROLE mokawlon_worker SET app.role = 'system';

-- Bound the damage a runaway handler can do to the box.
ALTER ROLE mokawlon_app SET statement_timeout = '15s';
ALTER ROLE mokawlon_app SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE mokawlon_worker SET statement_timeout = '60s';
ALTER ROLE mokawlon_worker SET idle_in_transaction_session_timeout = '60s';
ALTER ROLE mokawlon_ro  SET statement_timeout = '60s';

-- NO JIT FOR THE APP (rev, batch B). The app's queries are milliseconds of work, but the planner's
-- estimates for some of them run far past `jit_above_cost` — the contractor directory's reached
-- 530,772 against 100,000 — so every such request compiled code it then ran for a few ms. Measured
-- on PG 18.6, the directory's trade page: 835.8 ms, of which JIT 825.5; with JIT off, 8.8 ms, the
-- page identical. ON THE ROLE, not on the client's connection: production reaches Postgres through
-- pgbouncer in transaction mode, which ignores a client's `options` startup parameter
-- (backend/infra/pgbouncer), so a per-connection `-c jit=off` would never arrive. The API's
-- startup refuses a session with JIT on, as it refuses one without its timeouts
-- (core/src/connection.ts). The reporting and worker logins keep the server's default.
--
-- NONE OF THESE IS OUT OF THE APP'S OWN REACH: Postgres lets any role `ALTER ROLE <itself> SET` a
-- setting it may SET, so the app login's own credentials could put a timeout or JIT back for every
-- future session, and no grant removes that. The startup check sees such a change at the next start.
ALTER ROLE mokawlon_app SET jit = off;
