-- منصة مقاولون — a price of zero is not representable on listings or properties.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- "No price stated" is NULL on both boards (0090's `listings.price`, 0196 for
-- `properties.price`), and every reader agrees except where a zero can still be stored:
--
--   parse_loose_price (0090)   `parsed <= 0 → null`: "A zero price is UNPRICED, not free"
--   etl/src/price.mjs           a Firestore 0 loads as NULL (b3516212)
--   the website's cards         0 renders «السعر عند الطلب» / «على السوم»
--   core's H1 and G1            0 is a real price: first under «الأقل سعرًا», inside a
--                               floor of 0
--
-- The column CHECKs still said `price BETWEEN 0 AND …`, so after the loader fix no LOADED
-- row holds 0 but any later writer (the API's own create/edit, Phase D) could, and the
-- boards would then read one row two ways. (`mokawlon-47`, 6a audit: "decide once".)
--
-- So zero is removed from what the column can hold, and the two meanings collapse into
-- one: a price is positive or absent. A genuinely free listing has no way to be said —
-- neither client offers «مجاني» (no form, model or Dart enum has one; measured by
-- `mokawlon-47`) and `listing.ts` defines zero as «السعر عند الطلب».
--
-- ## Existing rows
--
-- Every zero becomes NULL first, as 0196 did for properties. On `listings` a zero can only
-- sit beside a `price_text` that is blank or does not parse — `listings_check5` refuses a
-- zero beside words that parse, since `parse_loose_price` never returns 0 — so setting it
-- NULL keeps that CHECK true. On a database built from empty there is nothing to change.

-- ## The data half runs as the ETL, or it un-approves what it touches
--
-- `trg_properties_publish` and `trg_listings_publish` read any change outside their
-- exemption lists as the seller editing the advert, and send it back to review — status
-- pending, the approval erased, off both boards. `price` is not exempt, because a seller
-- changing a price IS an edit. Run as the migration owner with no role, the two UPDATEs
-- below did exactly that to every approved advert priced 0 (`mokawlon-47`, built on a
-- seeded pre-0216 state: approved and live before, pending and hidden after; approved and
-- live inside the bypass). So they run inside `app_is_etl()`'s bypass — the owner's login
-- plus `app.role = 'etl'`. is_local does NOT confine it to this file: `node-pg-migrate`
-- runs every pending migration in ONE transaction by default (`--single-transaction`,
-- default true), so a later migration in the same run would inherit the bypass. It is
-- ended explicitly, right after the two statements that need it.
--
-- 0196's `UPDATE properties SET price = NULL WHERE price = 0` has the same shape and was
-- never replayed on a seeded state; it is applied everywhere and left as history.

-- Up Migration

SELECT set_config('app.role', 'etl', true);
UPDATE properties SET price = NULL WHERE price = 0;
UPDATE listings SET price = NULL WHERE price = 0;
SELECT set_config('app.role', '', true);

ALTER TABLE properties DROP CONSTRAINT properties_price_check;
ALTER TABLE properties ADD CONSTRAINT properties_price_check
  CHECK (price IS NULL OR (price > 0 AND price <= 100000000000));

ALTER TABLE listings DROP CONSTRAINT listings_price_check;
ALTER TABLE listings ADD CONSTRAINT listings_price_check
  CHECK (price IS NULL OR (price > 0 AND price <= 100000000000));
