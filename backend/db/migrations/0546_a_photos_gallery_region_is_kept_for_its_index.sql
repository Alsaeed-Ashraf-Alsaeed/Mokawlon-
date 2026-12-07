-- Up Migration
-- منصة مقاولون — 0546 (pathwalk, IDEAS-REGION): a photograph's gallery region is kept for its index, as its city is (0335).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The ideas gallery's place picker offers a region's own entry: «الرياض» names the province and the
-- city in it, one string for the pair (0334). The app sent that entry as `city=`, and C7 had no
-- `region`, so «الرياض» showed only the photographs filed under the entry itself and left out every
-- other city of the province. Every other board filters that entry as its region — the directory,
-- the properties, the requests, the listings ("a region's entry is still filtered as its region",
-- 0334) — so the gallery now does too: C7 takes `region=`, and the app sends it for a region's entry,
-- as the directory's client does.
--
-- ## Stored, as the city is
--
-- A region is up to 21 cities. Filtering `effective_city_id = ANY(the region's cities)` in the
-- gallery's order is what 0335 measured for one city before it stored the column: no index serves
-- the set in that order, so the plan either walks the whole gallery with a filter (a region with few
-- photographs) or reads the whole region and sorts it (a region with many). So the region is stored
-- beside the city, by the same trigger, and has its own partial index in the gallery's order: one
-- index range per page, the city's own cost.
--
--   - `effective_region_id` is the region of `effective_city_id`: NULL exactly when the city is. A
--     region's own entry is a city of its own region (0334), so «الرياض» stores its region too.
--   - `trg_portfolio_effective_city` derives both. Its trigger now also fires on an UPDATE OF the
--     new column, so a script cannot write another region into it, as it cannot the city (0335).
--   - A contractor who moves already reaches it: `accounts_city_reaches_portfolio` writes
--     `effective_city_id` on the photographs that name no city, which fires this trigger.
--   - The pair is held by the database, not only by the trigger: a foreign key to `cities (id,
--     region_id)`, as `accounts_city_in_region` holds an account's pair, and a CHECK that the two are
--     NULL together. Added after the backfill, which they would otherwise refuse.
--
-- Nothing is told: a read, and no row anybody sees changes.

ALTER TABLE contractor_portfolio ADD COLUMN effective_region_id smallint;
COMMENT ON COLUMN contractor_portfolio.effective_region_id IS
  'The region C7 filters this photograph by: the region of effective_city_id (NULL when it is NULL). '
  'Kept by the same trigger, never written by a door. See 0546.';

-- The derive, restated whole (CREATE OR REPLACE replaces the body): 0335's two lines and the region.
CREATE OR REPLACE FUNCTION trg_portfolio_effective_city() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.effective_city_id := coalesce(NEW.city_id,
    (SELECT a.city_id FROM accounts a WHERE a.id = NEW.account_id));
  -- 0546: and the city's region, for C7's `region=`. No city, no region.
  NEW.effective_region_id := (SELECT c.region_id FROM cities c WHERE c.id = NEW.effective_city_id);
  RETURN NEW;
END $$;
-- A trigger's function, called by nobody: owner-only, as 0335 left it.
REVOKE ALL ON FUNCTION trg_portfolio_effective_city() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Fires on the new column too, so a direct write of it is derived again.
CREATE OR REPLACE TRIGGER contractor_portfolio_effective_city
  BEFORE INSERT OR UPDATE OF city_id, account_id, effective_city_id, effective_region_id ON contractor_portfolio
  FOR EACH ROW EXECUTE FUNCTION trg_portfolio_effective_city();

-- The backfill: every photograph with a city gets its region (the trigger derives the same value).
UPDATE contractor_portfolio p
   SET effective_region_id = c.region_id
  FROM cities c
 WHERE c.id = p.effective_city_id
   AND p.effective_region_id IS DISTINCT FROM c.region_id;

ALTER TABLE contractor_portfolio
  ADD CONSTRAINT contractor_portfolio_effective_city_in_region
    FOREIGN KEY (effective_city_id, effective_region_id) REFERENCES cities (id, region_id),
  ADD CONSTRAINT contractor_portfolio_effective_region_with_city
    CHECK ((effective_city_id IS NULL) = (effective_region_id IS NULL));

-- C7 with `region=` (core/src/ideas.ts, listIdeas): WHERE NOT p.is_hidden AND p.effective_region_id = $n
-- ORDER BY p.created_at DESC, p.id DESC, keyset on (created_at, id). Partial as the gallery's own
-- indexes are (0218, 0335).
CREATE INDEX contractor_portfolio_effective_region
  ON contractor_portfolio (effective_region_id, created_at DESC, id DESC)
  WHERE NOT is_hidden;
