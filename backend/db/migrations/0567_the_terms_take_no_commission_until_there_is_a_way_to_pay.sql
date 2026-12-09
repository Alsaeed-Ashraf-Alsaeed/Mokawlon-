-- منصة مقاولون — the terms of 9 December 2026 take no commission at all until there is a way to pay it: they are the
-- published ones.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Legal lane, issue 13 of the Saudi legal audit of 7 December 2026. Article 2 of the terms obliged the service provider
-- to pay the platform 1% of every project, and of the sale and rental of goods and the services, within ten days. The
-- app stated it on every accepted offer («عمولة مقاولون ١٪ على هذا الاتفاق»), but it offered no way to pay since the
-- owner removed the payment section on 10 November 2026, and it issued no invoice and no VAT line, which the
-- e-commerce law asks of a fee that is charged. The owner, 9 December 2026: «yes remocve the commission till we have
-- a plan for the payment». The obligation is gone from the terms, and the note is gone from the app. Nothing else in
-- the terms moved, and the privacy policy did not move. (0565, earlier the same day, had already taken property out.)
--
-- A published version is a fingerprint of its text (0170), so it moves with it; otherwise a sign-up showing the new
-- text would name a version `account_record_consent` refuses as not the published one. Accounts that accepted an
-- earlier text keep that acceptance: the change removes an obligation, it adds none.
--
-- 0170_config.test.mjs replays this statement after 0170's seed, 0542 and 0565, and holds the result to the
-- fingerprint of webapp/src/lib/generated/legal.ts, which the same test holds to the app's text.
UPDATE app_config
   SET value = jsonb_set(value, '{terms}', '"terms-c83bb5d1960a"')
 WHERE key = 'legal';
