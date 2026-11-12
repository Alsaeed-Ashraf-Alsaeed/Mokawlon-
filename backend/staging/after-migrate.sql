-- What the shared test server runs after its migrations, on EVERY deploy (deploy-staging.sh -> `box hook`): psql -1, as the owner
-- role, so it must be idempotent. Both statements are the ones migration 0403's test runs word for word (A6 in
-- backend/db/test/0403_a_moderator_needs_no_code_when_the_owner_says_so.test.mjs); change them there too.
--
-- S1  MODERATORS OPEN THE ADMIN PAGES WITH NO CODE (owner, 11 Nov 2026: "the moderator account should open the admins page without a
--     password"). 0403 reads this row; deleting it brings the authenticator code back.
-- S2  THE MODERATORS THE OWNER NAMED. No number is in this file or in git: the list is MODERATOR_PHONES in /opt/mkstage/.env (comma
--     separated, international form), which box.sh hands to psql as a startup option. An account is listed once it EXISTS, that is
--     after its owner has signed in once; the next deploy (or `box hook`) lists the ones that signed in since.

INSERT INTO app_config (key, value, note, is_public)
VALUES ('moderator_second_factor', '{"required": false}'::jsonb,
        'Owner decision, 11 Nov 2026: moderators open the admin pages with no code, test server and shipped app. Delete this row to require the code again.', false)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, note = EXCLUDED.note, is_public = false;
SELECT key, value, is_public FROM app_config WHERE key = 'moderator_second_factor';

INSERT INTO moderators (account_id, note)
SELECT a.id, 'named by the owner, 11 Nov 2026, for the shared test server'
  FROM accounts a
 WHERE a.phone IN (SELECT btrim(p) FROM unnest(string_to_array(coalesce(current_setting('mokawlon.moderator_phones', true), ''), ',')) AS p)
ON CONFLICT (account_id) DO NOTHING;
SELECT count(*)::int AS listed FROM moderators WHERE revoked_at IS NULL;
