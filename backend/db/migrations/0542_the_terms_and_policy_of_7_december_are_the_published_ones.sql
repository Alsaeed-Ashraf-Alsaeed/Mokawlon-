-- منصة مقاولون — the terms and the privacy policy of 7 December 2026 are the published ones.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Privacy lane, batch L (owner, 7 Dec 2026: «solve them by doing everything and fixing the terms and the
-- policies too for everything»). Both texts moved:
--   * the privacy policy now describes the new system: the data is kept on servers in Riyadh; a phone
--     number is never shown to another user; the IP addresses kept with sign-ins, sessions, complaints and
--     Nafath attempts, and how long; Google (push and SMS codes), Apple (push) and Nafath among the parties; view
--     counts; Nafath, complaints and property-ad data; the rights the Personal Data Protection Law gives;
--     and the establishment responsible. Section «خامسًا» is unchanged.
--   * the terms now forbid publishing a photo of a person without their permission, or anyone else's
--     personal data; say the platform runs no tracking analytics; say moderators do not read private
--     chats; name the establishment; and point their old privacy article at the policy.
--
-- A published version is a fingerprint of its text (0170), so each moves with it; otherwise a sign-up
-- showing the new text would name a version `account_record_consent` refuses as not the published one.
-- The shared server holds only the owner's and the testers' accounts (its data is erased when the app
-- ships), so nobody is left having accepted words they are no longer shown.
--
-- 0170_config.test.mjs replays this statement after 0170's seed, and holds the result to the fingerprint of
-- webapp/src/lib/generated/legal.ts, which the website's drift test holds to the app's text (the owner's yes
-- of 7 Dec 2026 to updating that copy while the site is paused).
UPDATE app_config
   SET value = jsonb_set(jsonb_set(value, '{terms}', '"terms-7c7085a518b4"'), '{privacy}', '"privacy-0935f4c46f28"')
 WHERE key = 'legal';
