-- منصة مقاولون
-- Local development only. Production sets these from sops with the same
-- statements — which is why bootstrap.sql creates the roles without passwords
-- and no secret ever reaches git.
ALTER ROLE mokawlon_owner PASSWORD 'dev';
ALTER ROLE mokawlon_app   PASSWORD 'dev';
ALTER ROLE mokawlon_ro    PASSWORD 'dev';
ALTER ROLE mokawlon_worker PASSWORD 'dev';

-- ---------------------------------------------------------------------------
-- The marker that says a rebuild is still free
-- ---------------------------------------------------------------------------
-- This file is the ONE step `dev-up.sh` runs and `backend/infra/scripts/provision-db.sh`
-- does not, so its presence is the honest signal for "this database is a
-- throwaway container" — the fact the drift pin in `schema-audit.test.mjs` needs
-- to choose which remedy to print.
--
-- It used to choose by asserting a DATE: the message read "BEFORE the db box is
-- provisioned — which is today". That is true until `provision-db.sh` runs and
-- then permanently wrong, in the one sentence a reader uses to decide which of
-- the two branches applies to them — while the correct warning sits three
-- sentences below, unread, because the pointer already answered. A hardcoded
-- pointer to the wrong branch is worse than no pointer, since the pointer is
-- what saves them the reading. (`mokawlon-2f`.)
--
-- A COMMENT ON DATABASE rather than a row, because this file runs BEFORE the
-- migrations and `app_config` does not exist yet — and because a marker that
-- needs no table cannot be broken by a schema change or counted by a seed test.
COMMENT ON DATABASE mokawlon IS 'mokawlon:disposable — created by backend/db/sql/dev-up.sh. '
  'Absence of this comment means the drift pin assumes a provisioned box, where a '
  'rebuild would destroy migrated data. Never set it on a real box.';
