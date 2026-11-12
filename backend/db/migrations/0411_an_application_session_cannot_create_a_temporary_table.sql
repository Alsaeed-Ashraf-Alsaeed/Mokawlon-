-- Up Migration
-- A session of the application, the worker or analytics can no longer create a temporary table (H1; the S-B audit's finding N5, which general re-ran
-- on 12 Nov 2026 and which is older than any batch).
--
-- THE FINDING, RAN. Postgres looks in a session's temporary schema FIRST for a relation name, unless `pg_temp` is named last in the search_path;
-- and every SECURITY DEFINER function in this schema pins `SET search_path = public` and does not name it. TEMPORARY on the database was held by
-- PUBLIC (the default), so a session of the application role could `CREATE TEMP TABLE sessions`, `moderator_elevations` and `moderators`, fill
-- them with itself, `GRANT SELECT` on them to the owner (whose privileges a definer runs with), and `app_is_moderator()` answered TRUE for it: it
-- read its own tables instead of ours. 0403's `app_config` read is the same shape. The probe is scripted in the test, with its control.
--
-- WHAT IT NEEDS, AND WHAT IT IS NOT. It needs raw SQL as the application role: no route gives that, a SQL injection or a stolen application
-- credential would. So it is a hardening and not an open door, and a hole in the schema, not in any one batch. It was found by an audit of the
-- property rating, and fixed here, where the privilege lives.
--
-- WHAT THIS DOES. TEMPORARY on this database is revoked from PUBLIC, and from the three login roles by name in case any was ever granted directly.
-- CONNECT is untouched. `mokawlon_owner` keeps TEMPORARY as the database's owner, and that is all that needs it: the migrations, the ETL loaders and
-- the reference seed run as the owner, and the one definer that builds a temporary table, plan_save_structure, runs as the owner (the test holds
-- both facts, so a later SECURITY INVOKER function that wants a temporary table is found before it fails in production). Nothing else in the
-- repository creates one: searched on 12 Nov 2026 (the code, the tests, the migrations, the seeds).
--
-- THE SECOND LAYER, NOT TAKEN HERE. Writing `SET search_path = public, pg_temp` into the hundred and more definers is the other fix. It restates
-- every one of them (a generated migration, with the blast radius that has) for a door this migration already closes, and it is the thing that
-- would allow TEMPORARY to be handed back to analytics, who might like it. Until then a NEW definer should name pg_temp last, and TEMPORARY stays
-- with the owner alone. The test says in so many words that the forged tables DO work when the privilege returns; the day it stops saying so, the
-- second layer has landed and the line can move.
--
-- The migration role must own the database (or belong to its owner): checked first, with a message, because a REVOKE by a role that does not would
-- only warn and leave the door open.

DO $$
DECLARE
  db text := current_database();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_database d WHERE d.datname = db AND pg_has_role(current_user, d.datdba, 'USAGE')) THEN
    RAISE EXCEPTION 'cannot revoke TEMPORARY on database %: % is not its owner', db, current_user
      USING ERRCODE = '42501', CONSTRAINT = 'temporary_revoke_needs_the_owner';
  END IF;
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', db);
  EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM mokawlon_app, mokawlon_worker, mokawlon_ro', db);
END $$;
