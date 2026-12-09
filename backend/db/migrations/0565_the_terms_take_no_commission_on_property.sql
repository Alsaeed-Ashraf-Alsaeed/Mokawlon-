-- منصة مقاولون — the terms of 9 December 2026 take no commission on property: they are the published ones.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Legal lane, issue 12 of the Saudi legal audit of 7 December 2026. Article 2 of the terms took 1% of every
-- project and of «جميع العمليات الأخرى كالبيع والتأجير», which reached the sale and rental of property. A
-- commission on a property deal is brokerage, which only a broker licensed by the Real Estate General
-- Authority (FAL) may take. The owner, 9 December 2026: «okay remove the comissing for now on properties», and
-- «so commision is taken from goods and projects not properties». The sentence now names the sale and rental
-- of goods and the services, and says the platform takes no commission on selling, buying, letting or renting
-- property. Nothing else in the terms moved, and the privacy policy did not move.
--
-- A published version is a fingerprint of its text (0170), so it moves with it; otherwise a sign-up showing
-- the new text would name a version `account_record_consent` refuses as not the published one. Accounts that
-- accepted the earlier text keep that acceptance: the change removes an obligation, it adds none.
--
-- 0170_config.test.mjs replays this statement after 0170's seed and 0542, and holds the result to the
-- fingerprint of webapp/src/lib/generated/legal.ts, which the website's drift test holds to the app's text
-- (the owner's yes of 7 Dec 2026 to updating that copy while the site is paused).
UPDATE app_config
   SET value = jsonb_set(value, '{terms}', '"terms-4f37db849dfa"')
 WHERE key = 'legal';
