-- منصة مقاولون — the terms and the privacy policy say only what the app does (legal audit issue 15).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 9 Dec 2026, first-hand to the legal lane: «Sentences that say something the app does not do: fix these».
-- The terms no longer promise yearly subscriptions with a three-day refund (the platform has no paid service), a
-- safe-payment guide (none exists), an advert deleted when it is not updated (nothing expires), a phone number changed
-- from the account (the app cannot), instructions sent by email (none is sent), a licence system on the site for
-- telecom adverts, or answering calls (contact is by chat); and the copied list of three companies whose bots may use
-- the service is now public search engines on the website's public pages. The policy says the bad-words filter is in
-- most writing fields, not all, and names Google reCAPTCHA, which checks the website's SMS-code request. Section
-- «خامسًا» is unchanged.
--
-- A published version is a fingerprint of its text (0170), so each moves with it; otherwise a sign-up showing the new
-- text would name a version `account_record_consent` refuses as not the published one. Acceptances already recorded
-- keep the version they named. 0170_config.test.mjs replays this statement and holds it to the fingerprints of
-- webapp/src/lib/generated/legal.ts and of the app's texts.
UPDATE app_config
   SET value = jsonb_set(jsonb_set(value, '{terms}', '"terms-daa67e0277df"'), '{privacy}', '"privacy-942f690dbd28"')
 WHERE key = 'legal';
