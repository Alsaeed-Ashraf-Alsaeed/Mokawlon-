-- Up Migration
-- منصة مقاولون — 0516: a price may be per six months or per year — the vocabulary of a rental priced by a long period, step 1 of 2 (goods plan B1a).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 25 Nov 2026, first-hand (goods plan D1): «pick all the times slots» — every rentable good is priced by the hour, the day, the week, the month, SIX MONTHS or
-- the YEAR. `price_unit` could say the first four. This adds the other two, appended after `perMonth` so the time units stay together and in the order a reader counts them:
--
--     total, perUnit, perHour, perDay, perWeek, perMonth, perSixMonths, perYear, unstated
--
-- THIS file is only the vocabulary, in a file of its own, because a value added to an enum cannot be USED in the transaction that added it, and `npm run migrate`,
-- `dev-up.sh`, the hook's database and `deploy-staging.sh` all apply every pending file in ONE transaction (0446 did the same for 0447, 0449 for 0450, 0451 for 0452,
-- 0459 for 0460). Nothing in 0517, or in any other file of the same deploy, names either value outside a function body — and 0517 names neither.
--
-- WHAT STAYS TRUE FOR A PHONE BUILT BEFORE THIS: it never sends either word and reads one it does not know as «unstated» (`ListingPriceUnit`'s parser), so a row carrying
-- one draws as an unpriced-per row on an old build rather than failing. Nothing publishes either value until the door (core `listing-write.ts`) holds them to a hire
-- (`takesTimedPrice`: the rent offers and a wish to rent; a sale, a clearance, an exchange or a wish to buy priced by either is `price_unit_not_for_offer`, the refusal every
-- time unit already had), which ships in the same push, and the form that offers them is a later batch (B4).
--
-- The app's `ListingPriceUnit` and core's `PRICE_UNITS` carry the same nine words in the same order: 0015's drift test reads the Dart, the API's db test reads this enum.

ALTER TYPE price_unit ADD VALUE 'perSixMonths' AFTER 'perMonth';
ALTER TYPE price_unit ADD VALUE 'perYear' AFTER 'perSixMonths';
