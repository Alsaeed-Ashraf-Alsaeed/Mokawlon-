-- منصة مقاولون — `properties.price` becomes nullable on databases that exist.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why this file exists, and why it is worse than the three before it
--
-- `7d0b9f3` made `properties.price` nullable by editing the CREATE TABLE in
-- `0080_properties.sql`. `node-pg-migrate` matches applied migrations by NAME,
-- so that edit reaches a fresh database and no other — the same forward-only
-- shape as `bootstrap.sql`, as the `0180` revoke, and as the dated remedy
-- string, which is now four delivery layers asking one question.
--
-- THIS ONE IS DIFFERENT BECAUSE THE HALVES SHIP ON DIFFERENT SCHEDULES. The
-- other three failed to apply and the state stayed wrong but CONSISTENT. Here
-- the route is code: `backend/api` deploys immediately and starts reading `price`
-- as a nullable column, while an existing database still has
-- `NOT NULL DEFAULT 0` and still stores absence as zero. Measured by
-- `mokawlon-2f` and reproduced here, on a database with the old column:
--
--     the loader writes no price          -> price = 0.00
--     cheapest-first, as the new route emits it:
--         hz-unpriced   sent to client 0.00     <- LEADS the page
--         hz-cheap      sent to client 500.00
--
-- That is the original G1 defect verbatim — «السعر بعد المعاينة» at the head of
-- the cheapest-first board, reported to a client as free — reintroduced by the
-- commit that removed it. **A half-applied fix is worse than an unapplied one**,
-- and no suite can see it, because every test build takes its schema and its
-- code from the same commit.
--
-- ## THE FIRST ONE IN THE SERIES THAT CARRIES DATA
--
-- `0195` moved grants; this moves rows. Every existing zero has to become NULL,
-- because until `7d0b9f3` there was no way to write "no price stated" other
-- than the default — the sentinel occupied the value. So a genuinely free
-- property, if one existed, is indistinguishable from an unpriced one and
-- becomes NULL with the rest. That is a real if unlikely loss and it is named
-- here rather than discovered later; it is also the strongest argument for
-- having made this change before the box was provisioned rather than after.
--
-- The old `CHECK (price BETWEEN 0 AND …)` needs no change: a CHECK evaluating
-- to NULL is satisfied, so it already admits a null price. Verified.
--
-- ## On a fresh database every statement here is a no-op
--
-- The column already has no default and no NOT NULL, no row has a zero price
-- because the loader writes NULL, and the two indexes are already on the raw
-- column. `DROP INDEX IF EXISTS` then `CREATE` is how the index half stays
-- idempotent — an existing database has them on `nullif(price, 0)`, which the
-- route no longer emits, so they would be dead weight rather than wrong.

-- Up Migration

ALTER TABLE properties ALTER COLUMN price DROP DEFAULT;
ALTER TABLE properties ALTER COLUMN price DROP NOT NULL;

-- The rows. Ordered after the ALTER so the column can hold the value.
UPDATE properties SET price = NULL WHERE price = 0;

-- The indexes follow the expression the route emits, which no longer wraps the
-- column. Dropping first because an existing database has the `nullif` form and
-- `CREATE INDEX` would not replace it.
DROP INDEX IF EXISTS properties_board_price;
DROP INDEX IF EXISTS properties_board_price_desc;
CREATE INDEX properties_board_price ON properties (offer_group, price, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX properties_board_price_desc
  ON properties (offer_group, price DESC NULLS LAST, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
