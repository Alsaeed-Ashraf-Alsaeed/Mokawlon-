-- What the shared test server runs after its migrations, on EVERY deploy (deploy-staging.sh -> `box hook`): psql -1, as the owner
-- role, so it must be idempotent. S1 and S2 are the statements migration 0403's test runs word for word (A6 in
-- backend/db/test/0403_a_moderator_needs_no_code_when_the_owner_says_so.test.mjs); change them there too.
--
-- S1  MODERATORS OPEN THE ADMIN PAGES WITH NO CODE (owner, 11 Nov 2026: "the moderator account should open the admins page without a
--     password"). 0403 reads this row; deleting it brings the authenticator code back.
-- S2  THE MODERATORS THE OWNER NAMED. No number is in this file or in git: the list is MODERATOR_PHONES in /opt/mkstage/.env (comma
--     separated, international form), which box.sh hands to psql as a startup option. An account is listed once it EXISTS, that is
--     after its owner has signed in once; the next deploy (or `box hook`) lists the ones that signed in since.
-- S3  THE PLATFORM ACCOUNT (owner, 12 Nov 2026, first-hand to the session general: «Yes, «elsaid» is mine»): the account that is the
--     platform itself. The moderation alerts the owner gets go to it, and it is never suspended (0165). No number is in this file or in
--     git: the list is PLATFORM_PHONES in /opt/mkstage/.env, handed to psql the same way as MODERATOR_PHONES. It MARKS and never unmarks,
--     as S2 never revokes: a number taken out of the list keeps its mark until someone clears it by hand. A deleted account is not
--     marked. Run word for word by backend/db/test/staging-platform-account.test.mjs, which reads it from this file.
-- S4  NOBODY PUBLISHES OR CONTACTS ANYONE WITHOUT NAFATH (owner, 20 Nov 2026, first-hand: «no one can publish a project or a good
--     or contacting anyone without nafath verficatIon», «so to publish a good or a project or to message anyone you have to verify
--     through nafath first», «1- yes anythng should require nafath»). Migration 0498 reads this row: while it is on, an account
--     Nafath has not verified is refused every new project, good, property advert and sponsored ad, and every chat, message,
--     quote, price round, site visit and invitation. Setting the field false, or deleting the row, stops the asking for everyone
--     at once (the way out if Nafath itself stops answering); the next deploy turns it on again. Other fields of the row are
--     kept. Run word for word by backend/db/test/0498_nobody_publishes_or_contacts_anyone_without_nafath.test.mjs.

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

UPDATE accounts a SET is_platform = true
 WHERE a.phone IN (SELECT btrim(p) FROM unnest(string_to_array(coalesce(current_setting('mokawlon.platform_phones', true), ''), ',')) AS p)
   AND a.deleted_at IS NULL
   AND a.is_platform IS DISTINCT FROM true;
SELECT count(*)::int AS platform FROM accounts WHERE is_platform AND deleted_at IS NULL;

INSERT INTO app_config (key, value, note, is_public)
VALUES ('nafath', '{"requiredForPublishers": true}'::jsonb,
        'Owner decision, 20 Nov 2026: nobody publishes or contacts anyone without Nafath (0498), test server and shipped app. Set requiredForPublishers false, or delete this row, to stop asking.', false)
ON CONFLICT (key) DO UPDATE SET value = app_config.value || EXCLUDED.value, note = EXCLUDED.note;
SELECT key, value FROM app_config WHERE key = 'nafath';
