-- منصة مقاولون — the gallery's city filter is served by an index (the owner, 25 October 2026).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- C7 (`listIdeas`) filtered a city as `coalesce(p.city_id, d.city_id) = $n`: the photograph's own
-- city, else its contractor's, over the directory's join. No portfolio index can serve an
-- expression over another table, so the filter was a scan of the gallery in its order until a page
-- of matches turned up (mokawlon-47: 39,050 buffers, 218 ms with 1,000 contractors in the city), and
-- `ideas.ts` said to revisit it "before the API's city gallery ships". The app's gallery is that
-- city gallery — it has had city chips since before the migration. Asked whether to fix the backend
-- first, drop the chips on the new backend, or ship the scan, the owner chose the first.
--
-- ## Stored, not joined — in its own column
--
-- `city_id` stays the PHOTOGRAPH'S OWN, overriding the contractor's (0203, the owner's "make them
-- useful"): NULL says the photograph does not say. Writing the account's city into it here would
-- erase the difference between a photograph that names a city and one that does not, so the answer
-- goes in a column of its own, `effective_city_id`, kept by the same two kinds of trigger 0318 keeps
-- a project's poster's first name with:
--
--   - `contractor_portfolio_effective_city`, BEFORE INSERT OR UPDATE OF city_id, account_id,
--     effective_city_id: derives it — the photograph's city, else its contractor's. On an UPDATE OF
--     the column itself it derives it again, so a script cannot write another value into it.
--   - `accounts_city_reaches_portfolio`, AFTER UPDATE OF city_id: a contractor who moves takes the
--     photographs that name no city with them, written only where the value differs.
--
-- WHICH PHOTOGRAPHS NAME NO CITY. `portfolio_add` (0237, restated by 0238 and 0334) stores a city
-- on every photograph it adds: the one the caller names, else a COPY of the account's city at the
-- time. So the rows the second trigger reaches are the loaded ones (the ETL's contractors loader
-- names no `city_id`) and any added while their account had no city. A photograph added through
-- the door stays in the city it was added with when its contractor moves, and is SHOWN there too —
-- the display reads the same stored copy — so the filter and the display agree, as they did before
-- this file. Whether such a photograph should follow a move is a change to the door's copy, not to
-- this file, and it is the owner's; 0335's test holds today's behaviour, so changing it is a
-- decision rather than a drift.
--
-- No ETL bypass: the loader inserts the portfolio after `accounts`, with the account's final city
-- already stored, so the INSERT trigger derives the loaded rows' value as it derives every other.
--
-- The app cannot write the column: `contractor_portfolio`'s writes were revoked from it (0237) and
-- go through the portfolio doors, and a column added later carries no grant of its own.
--
-- ## Where it is read
--
-- C7's city filter, and nothing else. An item still SHOWS `coalesce(city_id, the directory's city)`,
-- read live from the account — the filter and the display agree because the triggers keep them
-- agreeing, and a test holds that.

ALTER TABLE contractor_portfolio ADD COLUMN effective_city_id smallint REFERENCES cities;

COMMENT ON COLUMN contractor_portfolio.effective_city_id IS
  'The city C7 filters this photograph by: its own city_id, else its contractor''s (accounts.city_id). '
  'Kept by triggers, never written by a door. See 0335.';

CREATE FUNCTION trg_portfolio_effective_city() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- From the photograph, else the account — always, so nothing written into it directly survives.
  NEW.effective_city_id := coalesce(NEW.city_id,
    (SELECT a.city_id FROM accounts a WHERE a.id = NEW.account_id));
  RETURN NEW;
END $$;

CREATE TRIGGER contractor_portfolio_effective_city
  BEFORE INSERT OR UPDATE OF city_id, account_id, effective_city_id ON contractor_portfolio
  FOR EACH ROW EXECUTE FUNCTION trg_portfolio_effective_city();

CREATE FUNCTION trg_accounts_city_reaches_portfolio() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Only the photographs that do not name a city of their own, and only where the value differs.
  UPDATE contractor_portfolio SET effective_city_id = NEW.city_id
   WHERE account_id = NEW.id AND city_id IS NULL AND effective_city_id IS DISTINCT FROM NEW.city_id;
  RETURN NULL;
END $$;

CREATE TRIGGER accounts_city_reaches_portfolio
  AFTER UPDATE OF city_id ON accounts
  FOR EACH ROW WHEN (OLD.city_id IS DISTINCT FROM NEW.city_id)
  EXECUTE FUNCTION trg_accounts_city_reaches_portfolio();

-- Every photograph already stored. The statement names the column, so the trigger above derives
-- each value; the WHERE only picks the rows. Every database today is built from empty, so on a
-- build it meets no rows; 0335's test reads this statement from this file and runs it over stale
-- rows it seeds, so an upgrade's half is exercised too.
UPDATE contractor_portfolio p
   SET effective_city_id = coalesce(p.city_id, a.city_id)
  FROM accounts a
 WHERE a.id = p.account_id
   AND p.effective_city_id IS DISTINCT FROM coalesce(p.city_id, a.city_id);

-- C7, `?city=`: the gallery of one city, newest first — `listIdeas`, `p.effective_city_id = $n`
-- ORDER BY p.created_at DESC, p.id DESC. Partial as the gallery's own index is (0218).
CREATE INDEX contractor_portfolio_effective_city
  ON contractor_portfolio (effective_city_id, created_at DESC, id DESC)
  WHERE NOT is_hidden;
