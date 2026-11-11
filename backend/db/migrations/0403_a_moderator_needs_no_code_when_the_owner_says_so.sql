-- Up Migration
-- A moderator needs no authenticator code, when the owner has said so (A5).
--
-- THE OWNER'S DECISION, 11 Nov 2026, first-hand to the general session: «no password even when the app
-- ships». Moderators open the admin pages with no code: on the shared test server, and in the shipped app. The
-- Firebase-era tool backend/tools/moderator-no-code.mjs (on | off | status) was the same switch, and the owner has
-- used it before. This is an ACCEPTED DECISION, not a finding; what a review is for is how it is built.
--
-- THE CONSEQUENCE, stated to him once: while the switch is open, whoever takes over a listed moderator's phone number
-- holds the whole moderation panel. Nothing else changes about who is a moderator.
--
-- WHAT IT IS. One row of app_config (a table since 0170, written by the owner role alone, "everything else the
-- platform reads about itself"): key 'moderator_second_factor', value {"required": false}. app_is_moderator() — the
-- one predicate that every moderator policy and function asks — reads it. Nothing else in this migration reads the row,
-- and nothing else needed to change: the app and the site take /me.isModerator from the same predicate, so a listed
-- moderator is simply "elevated" from sign-in. (No count of those policies and functions is written here: it is
-- whatever a database built from the tree holds, and it moves with every migration that adds a policy.)
--
-- FAIL-CLOSED. Only an EXPLICIT JSON false opens the gate. A database built from these migrations has no such row, so
-- the code is required there and every test that runs without it keeps its meaning. {"required": true}, a missing
-- field, {"required": "false"} and a null all read as required: the reading is `value -> 'required' = 'false'::jsonb`,
-- and the two constraints below refuse to STORE anything but a boolean for this key, and refuse to store it public
-- (the default of is_public is true, and app_config_public is what a guest can read).
--
-- WHAT STAYS. The caller still needs a live session of their own and a listed, un-revoked moderator row: the switch
-- removes the elevation (moderator_elevations) from the question and nothing else. The elevation endpoint, the
-- enrolment tool and moderator_step_down are untouched and keep working for a database that wants the code.
--
-- HOW THE SHARED SERVER IS SET. The row is the owner's decision recorded where the database can read it, and a
-- deploy of the shared test server writes it after its migrations (backend/staging/after-migrate.sql), in the
-- statement the PUSH START of this migration carries, so a wipe does not lose it. THIS MIGRATION WRITES NO ROW AND LISTS
-- NOBODY: that file, and the box's PGOPTIONS that hand it MODERATOR_PHONES, are the shared server's own (a separate push,
-- which follows this one), and a deploy without them leaves the code required and no moderator listed.
--
-- The predicate is its previous body (0020's, unchanged by 0190, 0258 and 0332, which only grant and revoke it) with
-- ONE block appended, opening with a comment that names 0403; the test strips the block from the installed prosrc and
-- compares the rest to 0020's text (0301's method), and runs the whole truth table of the question besides.

ALTER TABLE app_config
  ADD CONSTRAINT app_config_moderator_second_factor_shape
    CHECK (key <> 'moderator_second_factor' OR COALESCE(jsonb_typeof(value -> 'required'), '') = 'boolean'),
  ADD CONSTRAINT app_config_moderator_second_factor_private
    CHECK (key <> 'moderator_second_factor' OR NOT is_public);

CREATE OR REPLACE FUNCTION public.app_is_moderator()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM sessions s
      JOIN moderator_elevations e ON e.family_id = s.family_id AND e.account_id = s.account_id
      JOIN moderators m ON m.account_id = e.account_id
     WHERE s.id = app_session_id() AND s.account_id = app_account_id()
       AND s.revoked_at IS NULL AND s.expires_at > now()
       AND e.revoked_at IS NULL AND e.expires_at > now()
       AND m.revoked_at IS NULL)
  -- 0403 (A5, the owner, 11 Nov 2026): no code, when app_config says required is false — and only then
  OR (COALESCE((SELECT c.value -> 'required' = 'false'::jsonb FROM app_config c WHERE c.key = 'moderator_second_factor'), false)
      AND EXISTS (
    SELECT 1 FROM sessions s
      JOIN moderators m ON m.account_id = s.account_id
     WHERE s.id = app_session_id() AND s.account_id = app_account_id()
       AND s.revoked_at IS NULL AND s.expires_at > now()
       AND m.revoked_at IS NULL))
  -- 0403 end
$function$;

-- Restated, because the event trigger revokes a replaced definer's grants: 0020 gave the app role, 0190 the read-only
-- role; the worker lost its own in 0332 and does not get it back.
REVOKE ALL ON FUNCTION app_is_moderator() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_is_moderator() TO mokawlon_app, mokawlon_ro;
