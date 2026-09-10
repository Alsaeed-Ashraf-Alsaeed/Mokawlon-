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
--   psql -U postgres -d mokawlon -v ON_ERROR_STOP=1 -f packages/db/sql/bootstrap.sql

\set ON_ERROR_STOP on

-- pg_trgm: fuzzy matching on folded Arabic names (`accounts.name_folded`).
-- pgcrypto: digest() for `complaints.source_digest`, hmac() for the Nafath
--           identity index, pgp_sym_encrypt() for national ids and TOTP secrets,
--           gen_random_bytes() for case tokens.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Three roles, and the whole authorization model rests on the split:
--
--   mokawlon_owner  owns every object; runs migrations; the ETL runs as this
--                   role, which is why triggers carry a
--                   `current_user = 'mokawlon_owner'` escape hatch.
--   mokawlon_app    the API and the worker. DML only, never DDL, and RLS is
--                   FORCEd on it. A handler bug is bounded by what this role
--                   cannot name.
--   mokawlon_ro     analytics. SELECT only, and later migrations revoke every
--                   column carrying personal data.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mokawlon_owner') THEN
    CREATE ROLE mokawlon_owner LOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mokawlon_app') THEN
    CREATE ROLE mokawlon_app LOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'mokawlon_ro') THEN
    CREATE ROLE mokawlon_ro LOGIN;
  END IF;
END $$;

-- The app role must never create objects of its own: an object it owns is an
-- object RLS does not constrain, because a table owner bypasses its own
-- policies unless FORCE is set — and it could not be set by anyone else.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT  USAGE  ON SCHEMA public TO mokawlon_app, mokawlon_ro;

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
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  GRANT SELECT ON TABLES TO mokawlon_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO mokawlon_app;
ALTER DEFAULT PRIVILEGES FOR ROLE mokawlon_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO mokawlon_app, mokawlon_ro;

-- The default request context. A connection that forgets to SET LOCAL app.role
-- is treated as an anonymous visitor rather than as a trusted caller, so a
-- missing `withActor()` fails closed.
ALTER ROLE mokawlon_app SET app.role = 'anon';

-- Bound the damage a runaway handler can do to the box.
ALTER ROLE mokawlon_app SET statement_timeout = '15s';
ALTER ROLE mokawlon_app SET idle_in_transaction_session_timeout = '30s';
ALTER ROLE mokawlon_ro  SET statement_timeout = '60s';
