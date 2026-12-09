-- منصة مقاولون — the terms are fair to the user and written in the platform's own words (legal audit issues 16, 89).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 9 Dec 2026, first-hand to the legal lane: «1-fix them 2-fix it». Four unfair clauses are fixed: the promise
-- to stay silent online after a fraud or a ban (Articles 4 and 12) is gone; a ban «with no notice and no right to object»
-- (Article 2) and «no warning, the ban is final» (Article 7) now point to an objection on the complaints page, which the
-- app already gives a fifteen-day appeal; content is deleted when it breaks the terms, not «without a reason» (Article
-- 5). Articles 7 to 10 and 13, which read as copied from another site, are rewritten with the same rules in our own
-- words and say only what the app has: no public replies under an advert exist, so Article 9 is about ratings and their
-- replies, and Article 10 about the chat. The privacy policy does not move. (The owner on a 7-day notice and
-- re-acceptance of a changed text: «no need the app is not published yet».)
--
-- A published version is a fingerprint of its text (0170), so it moves with it; otherwise a sign-up showing the new text
-- would name a version `account_record_consent` refuses. Acceptances already recorded keep the version they named.
-- 0170_config.test.mjs replays this statement and holds it to webapp/src/lib/generated/legal.ts and the app's text.
UPDATE app_config
   SET value = jsonb_set(value, '{terms}', '"terms-64a11a0b8bd7"')
 WHERE key = 'legal';
