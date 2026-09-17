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

-- Up Migration

UPDATE properties SET price = NULL WHERE price = 0;
UPDATE listings SET price = NULL WHERE price = 0;

ALTER TABLE properties DROP CONSTRAINT properties_price_check;
ALTER TABLE properties ADD CONSTRAINT properties_price_check
  CHECK (price IS NULL OR (price > 0 AND price <= 100000000000));

ALTER TABLE listings DROP CONSTRAINT listings_price_check;
ALTER TABLE listings ADD CONSTRAINT listings_price_check
  CHECK (price IS NULL OR (price > 0 AND price <= 100000000000));
