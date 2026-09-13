-- منصة مقاولون — the brand filter's index is unusable by the role that runs it.
--
-- `listings_brand_trgm` is
--
--     gin (ar_fold(brand) gin_trgm_ops) WHERE (brand <> '')
--
-- and the H1 board filters with `ar_fold(l.brand) = ar_fold($n)`. That reads as
-- a perfect match, and it is — for `mokawlon_owner`. Measured at 20,000 live
-- listings across 200 brands, same statement, same data, two roles:
--
--     mokawlon_owner   Bitmap Index Scan on listings_brand_trgm      75 buffers
--     mokawlon_app     Seq Scan, 3,787 rows removed by filter     5,111 buffers
--
-- 68x the pages, and `mokawlon_app` is the role the API connects as. It is not a
-- cost decision: with `enable_seqscan = off` the app role picks an unrelated
-- index and never the trigram one.
--
-- ## Why, precisely
--
-- Under row-level security Postgres evaluates the security qual FIRST, and only
-- pushes a user qual beneath it when that qual is LEAKPROOF — otherwise a
-- non-leakproof function could disclose values from rows the caller may not see.
-- `ar_fold` is ours, `IMMUTABLE PARALLEL SAFE STRICT`, and not leakproof.
--
-- It is the COLUMN side that is fatal. `ar_fold(brand)` applies the function to
-- every row, so the qual can never sink below the policy and the expression
-- index can never be reached. On the PARAMETER side the same call is harmless —
-- Postgres constant-folds `ar_fold('...')` at plan time and what remains is
-- `col = 'literal'`, whose operator (`texteq`) is leakproof.
--
-- `mokawlon-2f` measured the defect and proposed this shape; the measurement
-- below is mine, because their version could not be run — marking `ar_fold`
-- leakproof needs superuser, which `mokawlon_owner` is not, so that escape is
-- unavailable to a migration even though the function is ours.
--
-- ## The fix: fold on write, compare on read
--
-- A STORED generated column holds the fold, a plain btree indexes it, and the
-- board compares `brand_folded = ar_fold($n)` — the fold happens once per row on
-- write and once per query on the parameter, never on 20,000 rows at read time.
-- The column side is now plain, so the qual is leakproof and sinks below the
-- policy. Measured, as `mokawlon_app`:
--
--     before   Seq Scan                                5,111 buffers
--     after    Bitmap Index Scan on the new index         43 buffers
--
-- `ar_fold` STAYS IN THE QUERY, on the parameter, and that is deliberate. The
-- alternative is folding in TypeScript and sending a folded string, which would
-- put a second definition of the fold in a second language and make a silent
-- mismatch the failure mode. One definition, in SQL, applied to one value.
--
-- ## What is NOT done here
--
-- `listings_brand_trgm` is left in place though nothing can now use it: no
-- caller does trigram or similarity matching on `brand` — the only filter is the
-- exact equality above. Dropping it is a CONTRACT step and the policy in
-- `backend/db/README.md` is that a drop ships only after the code that stopped
-- using the old shape has been live for a deploy. It costs write amplification
-- until then, which is the price of the rule, and it is named here so the drop
-- is a decision somebody makes rather than a thing nobody remembers.

ALTER TABLE listings
  ADD COLUMN brand_folded text GENERATED ALWAYS AS (ar_fold(brand)) STORED;

-- The predicate the board can prove: it states `l.brand <> ''` itself, for the
-- reason argued in `listings.ts` — an empty brand cannot equal a non-empty
-- search term, so the conjunct is logically redundant and is what lets a PARTIAL
-- index exclude every unbranded row.
CREATE INDEX listings_brand_folded ON listings (brand_folded) WHERE brand <> '';

-- The view names its columns, so a new one does not appear by itself.
-- CREATE OR REPLACE may only append, which is what this does.
CREATE OR REPLACE VIEW listings_live WITH (security_invoker = true) AS
  SELECT l.id, l.owner_id, l.slug, l.migrated, l.contact_phone, l.title, l.description,
         l.category_key, l.offer_type, l.offer_group, l.was_large_equipment,
         l.condition, l.brand, l.model, l.quantity, l.unit_key, l.unit_raw,
         l.min_order, l.price, l.price_unit, l.price_negotiable, l.price_text,
         l.vat_included, l.city_id, l.region_id, l.district_id, l.district_raw,
         l.location, l.location_url, l.delivery_scope, l.delivery_available,
         l.specs, l.status, l.deal_status,
         l.is_active, l.posted_at, l.legacy_date_text, l.expires_at, l.updated_at,
         l.deleted_at,
         l.brand_folded
    FROM listings l
   WHERE l.status = 'approved'
     AND l.is_active
     AND l.owner_visible
     AND l.deal_status <> 'sold'
     AND l.deleted_at IS NULL
     AND (l.expires_at IS NULL OR l.expires_at > now());

GRANT SELECT (brand_folded) ON listings TO mokawlon_app;

-- ## AND THE TRIGGER'S EXEMPTION LIST, which its own comment told me to read
--
-- `trg_listings_publish` decides whether an UPDATE is a SELLER EDIT by comparing
-- `to_jsonb(NEW)` with `to_jsonb(OLD)` after subtracting the columns the system
-- maintains, and reverting the row to `pending` when anything else differs. Its
-- comment names the hazard exactly:
--
--     "this list is the definition of 'not the seller's doing', and a column
--      added to the table without being added here is silently treated as the
--      seller's."
--
-- A GENERATED column is worse than a merely forgotten one. It is not computed
-- until AFTER the before-triggers run, so inside this trigger
--
--     NEW.brand_folded = null      OLD.brand_folded = 'براند'
--
-- on EVERY update, measured with a probe trigger. The two sides therefore always
-- differ, every update to any listing reads as a seller edit, and the row is
-- reverted to `pending` with its approval erased. That is every moderator
-- approval, every `is_active` toggle, every expiry write — silently, with the
-- UPDATE reporting success.
--
-- It is the same failure the comment records from `owner_visible`: suspending a
-- seller rewrote that column, the trigger read it as an edit, and un-suspending
-- returned 0 of 2 listings to the board because visibility can be restored and
-- an approval cannot. I reproduced it by adding the next system-maintained
-- column without reading the paragraph addressed to whoever does.
--
-- Caught by the existing db suite — `listings.db.test.ts` asserts its seven
-- fixtures are live and got zero.
-- ATTRIBUTES MATCHED TO THE ORIGINAL, DELIBERATELY. `pg_proc` says this function
-- is SECURITY INVOKER with no `search_path` setting, and my first draft of this
-- replacement wrote `SECURITY DEFINER SET search_path = public` out of habit.
-- `CREATE OR REPLACE FUNCTION` takes whatever attributes the new text declares,
-- so that would have silently changed the trigger's security context in a
-- migration whose subject is a brand index — a change no test here would notice,
-- because a definer trigger still behaves identically under a single connection.
CREATE OR REPLACE FUNCTION trg_listings_publish() RETURNS trigger
  LANGUAGE plpgsql AS $fn$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'a listing is published for review, not approved' USING ERRCODE = '23514';
    END IF;
    IF NEW.migrated OR NEW.legacy_slug IS NOT NULL THEN
      RAISE EXCEPTION 'only the migration may author a migrated listing' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  -- `owner_visible` IS IN THE EXEMPTION LIST AND HAS TO BE. It is maintained by
  -- trigger from `accounts`, and this comparison treats any column outside the
  -- list as a seller edit — so without it, suspending a seller rewrote
  -- `owner_visible` on every listing they own, this trigger read that as an edit,
  -- and every one of them went back to `pending` with its approval erased. The
  -- suspension would then be permanent for the listings even after the account
  -- came back, because un-suspending only restores visibility and cannot restore
  -- an approval. Measured while building the flag: un-suspending returned 0 of 2
  -- listings to the board, and this was why.
  --
  -- The general shape, for whoever adds the next system-maintained column here:
  -- this list is the definition of "not the seller's doing", and a column added
  -- to the table without being added here is silently treated as the seller's.
  IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                    - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible'
                    - 'brand_folded')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                    - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible'
                    - 'brand_folded') THEN
    NEW.status := 'pending';
    NEW.review_note := '';
    NEW.reviewed_at := NULL;
    NEW.reviewed_by := NULL;
  END IF;
  RETURN NEW;
END$fn$;
