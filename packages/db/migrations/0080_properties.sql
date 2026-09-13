-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- الإعلانات العقارية — property advertisements, which are regulated.
--
-- ## What the regulator requires, and where it lives
--
-- اللائحة التنظيمية للتسويق والإعلانات العقارية asks that an advertisement
-- carry its licence and that a lapsed licence stop covering it. That is
-- `propertyLicenceOk()` in the rules and `retireExpiredListings` in the
-- functions, and the split between them exists for one reason:
-- `functions/index.js:4293` — "the licence expiry is stored as a string wall-
-- clock stamp, and **the rules language has no way to compare one against the
-- current time**. So the check lives here."
--
-- An hourly sweeper is therefore what enforces «فوراً». Here the expiry is a
-- `date`, the liveness rule is a view, and the board simply cannot return an
-- expired advertisement — with or without the sweeper having run.
--
-- ## `placeTags` is not a field, it is an index
--
-- `properties.ts:19` — the array holds "the listing's city plus its region",
-- plus a `d:{city}:{district}` tag, and it exists because a region filter
-- expands to a `whereIn` over its cities while the board ALSO sends a type
-- `in`, and the two together "would blow Firestore's 30-combination ceiling".
-- One `array-contains` replaces the disjunction.
--
-- Three foreign keys and three indexes replace the array. It is dropped rather
-- than carried, because it holds nothing the columns do not.

-- Up Migration

CREATE TABLE properties (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_id      uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  slug          text NOT NULL UNIQUE
                  CHECK (length(slug) BETWEEN 1 AND 120 AND slug !~ '[/[:space:]]'),
  legacy_key    text CHECK (legacy_key IS NULL OR length(legacy_key) <= 200),

  -- [doc] title / description / contactPhone
  title         text NOT NULL CHECK (length(title) BETWEEN 5 AND 80),
  description   text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  -- [doc] contactPhone, as the seller typed it.
  --
  -- `contact_phone` is E.164 or nothing — the CHECK refuses anything else,
  -- which is right, because a malformed number in that column is a button that
  -- does not dial. But 48 of 623 listings carry a contact number `norm_phone`
  -- refuses, and every one of them is the same shape as the 626 accounts:
  -- `+966` followed by the trunk zero, often with spaces — «+966050 000 0311».
  --
  -- Dropping it makes the advertisement unreachable, which is most of what an
  -- advertisement is for. So the raw string is kept beside the normalised one,
  -- the way `accounts.legacy_phone` keeps the document id: the column is the
  -- evidence for a decision nobody has made yet, and it is findable in SQL
  -- rather than only in the export.
  legacy_contact_phone text CHECK (length(legacy_contact_phone) <= 40),
  contact_phone text CHECK (contact_phone IS NULL OR contact_phone ~ '^\+[0-9]{6,15}$'),

  -- [doc] advertiserRole — REGA cares which: a broker needs a FAL licence
  -- number where an owner does not.
  advertiser_role advertiser_role NOT NULL DEFAULT 'owner',
  -- [doc] propertyType / offerType / offerGroup. The pair is a composite key,
  -- so `propertyOfferPairOk()` — thirteen lines asserting a type and a group
  -- agree — is a foreign key.
  property_type text NOT NULL REFERENCES property_types,
  offer_type    text NOT NULL,
  offer_group   text NOT NULL,

  -- [doc] region / city / district, resolved. `placeTags` is dropped: see above.
  city_id       smallint REFERENCES cities,
  region_id     smallint REFERENCES regions,
  district_id   int,
  location_raw  text CHECK (location_raw IS NULL OR length(location_raw) <= 60),
  district_raw  text CHECK (district_raw IS NULL OR length(district_raw) <= 60),
  -- [doc] lat / lng, checked against the Kingdom's bounding box exactly as
  -- `insideKingdom` does. A point, so the map viewport is a containment query
  -- rather than four comparisons over every pin.
  location      point CHECK (location IS NULL OR
                  (location[1] BETWEEN 15 AND 33 AND location[0] BETWEEN 34 AND 56)),
  -- [doc] locationUrl / nationalAddress
  location_url  text NOT NULL DEFAULT '' CHECK (length(location_url) <= 500),
  national_address text NOT NULL DEFAULT '' CHECK (length(national_address) <= 20),

  -- [doc] area / price / priceNegotiable
  area          numeric(12,2) NOT NULL DEFAULT 0 CHECK (area BETWEEN 0 AND 10000000),
  price         numeric(15,2) NOT NULL DEFAULT 0 CHECK (price BETWEEN 0 AND 100000000000),
  price_negotiable boolean NOT NULL DEFAULT false,
  -- [doc] specs — the per-type answers, ≤40 keys.
  specs         jsonb NOT NULL DEFAULT '{}'
                  CHECK (jsonb_typeof(specs) = 'object' AND jsonb_key_count(specs) <= 40),

  -- [doc] The licences. `adLicenseExpiry` is a `date` rather than the string
  -- wall-clock stamp the document holds, which is the whole reason the rules
  -- could not enforce expiry and an hourly function had to.
  ad_license_number    text NOT NULL DEFAULT '' CHECK (length(ad_license_number) <= 40),
  ad_license_expiry    date,
  fal_license_number   text NOT NULL DEFAULT '' CHECK (length(fal_license_number) <= 40),
  extra_license_number text NOT NULL DEFAULT '' CHECK (length(extra_license_number) <= 40),
  -- [doc] hasDisputes / rightsNotes — «هل يوجد نزاعات على العقار».
  has_disputes  boolean NOT NULL DEFAULT false,
  rights_notes  text NOT NULL DEFAULT '' CHECK (length(rights_notes) <= 500),

  -- [doc] status / dealStatus / reviewNote / reviewedAt / reviewedBy / isActive
  status        moderation_status NOT NULL DEFAULT 'pending',
  deal_status   property_deal_status NOT NULL DEFAULT 'available',
  review_note   text NOT NULL DEFAULT '' CHECK (length(review_note) <= 300),
  reviewed_at   timestamptz,
  reviewed_by   uuid REFERENCES accounts ON DELETE SET NULL,
  is_active     boolean NOT NULL DEFAULT true,
  -- [derived] Whether the OWNER may be shown, as distinct from whether the
  -- advertiser paused it. Maintained by trigger from `accounts`; false while the
  -- owner is deleted or suspended. A column rather than a join in the view,
  -- because the join was measured and defeats the partial indexes below — the
  -- argument in full is at `listings.owner_visible`.
  owner_visible boolean NOT NULL DEFAULT true,

  -- [doc] date / expiresAt. PROPERTY_DURATION_DAYS is 60.
  posted_at     timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),
  expires_at    timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,

  -- [doc] Written by the sweeper, absent from every model: what it retired and
  -- which expiry it retired for.
  licence_retired_at     timestamptz,
  licence_retired_expiry date,

  search        tsvector GENERATED ALWAYS AS
                  (to_tsvector('simple', ar_fold(title) || ' ' || ar_fold(description)
                               || ' ' || ar_fold(coalesce(district_raw, '')))) STORED,

  -- propertyOfferPairOk(): a type and a group that disagree cannot be written.
  FOREIGN KEY (offer_type, offer_group) REFERENCES property_offer_types (key, group_key),
  FOREIGN KEY (city_id, region_id) REFERENCES cities (id, region_id),
  FOREIGN KEY (district_id, city_id) REFERENCES districts (id, city_id),
  CHECK (city_id IS NULL OR location_raw IS NULL),
  -- propertyLicenceOk(): everything but a «مطلوب» advert needs a licence
  -- number and an expiry, and a non-owner needs a FAL number too.
  CHECK (offer_group = 'wanted'
         OR (ad_license_number <> '' AND ad_license_expiry IS NOT NULL
             AND (advertiser_role = 'owner' OR fal_license_number <> ''))),
  CHECK (status <> 'approved' OR reviewed_at IS NOT NULL),
  CHECK (status = 'pending' OR reviewed_by IS NOT NULL OR reviewed_at IS NOT NULL)
);

-- [doc] images, ≥3 unless «مطلوب» (propertyPhotosOk), ≤10.
CREATE TABLE property_images (
  property_id uuid     NOT NULL REFERENCES properties ON DELETE CASCADE,
  ordinal     smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 10),
  url         text     NOT NULL CHECK (length(url) BETWEEN 1 AND 800),
  PRIMARY KEY (property_id, ordinal)
);

-- ---------------------------------------------------------------------------
-- Liveness, as one view
-- ---------------------------------------------------------------------------
-- `isLive` is five predicates and two of them are time-relative, which is why
-- `webapp/src/lib/models/property.ts:235` runs it client-side on every board,
-- on every page, forever — with `limit * 2` over-fetching and a bespoke cursor
-- rule to avoid skipping rows.
--
-- Here it is a view, and the board is a query against it.
-- THE COLUMNS ARE NAMED, AND THE WILDCARD IS WHY.
--
-- This was `SELECT p.*`, which decides nothing: a view built that way inherits
-- whatever the table grows later, so the privacy call is made by whoever next
-- adds a column, in a file that does not mention this view. It had already
-- inherited the seller's LOGIN phone — `legacy_slug` is `{ownerPhone}__{date}`
-- and `legacy_key` is the same number again — while `legacy-slugs.mjs` records
-- that the sitemap deliberately stopped advertising that form because emitting
-- it "would put a seller's phone back into it". The product decided against
-- publishing this, in writing, and a `*` published it anyway.
--
-- Found by `mokawlon-e6` on this view and enumerated across the schema by
-- `mokawlon-3a`: every view carrying a contact column to the app role was a
-- wildcard, and the two that name their columns — `contractor_directory` and
-- `request_board` — carried none.
--
-- WHAT IS EXCLUDED AND WHY. `legacy_slug`, `legacy_key` and
-- `legacy_contact_phone` are the login number. `location_raw` is the free-text
-- place a seller typed, kept only when the city did not resolve; it has never
-- been rendered by either front end, its rows are quarantined for repair rather
-- than display, and production's copy of that field carries two mobiles and
-- three national-ID shapes. `search` is a tsvector. `contact_phone` is KEPT
-- deliberately — it is the number ON the advert and the detail page's call
-- button — and the line between it and the login number is the one the schema
-- already draws.
--
-- THE MODERATION TRIO IS GONE FROM THIS VIEW. `review_note`, `reviewed_at` and
-- `reviewed_by` were kept with a comment saying they were "worth a later look",
-- on the reasoning that an approved-only view carries an approval note rather
-- than a rejection, so the exposure is small. That is true and it is not the
-- test: a moderator's note and a moderator's IDENTITY have no consumer on any
-- public route. `contact_phone` stays because the detail page exists to serve
-- it; these three have no such endpoint, now or planned.
--
-- DROPPED FROM THE VIEW, NOT HIDDEN WITH `app_hide_cols`, and the distinction is
-- one this schema has already paid for: hiding a column a `security_invoker`
-- view still SELECTs makes the WHOLE view unreadable, because the view is
-- permission-checked against its own definition. Removing them costs nothing and
-- shrinks the surface that depends on every future route remembering to omit
-- them. Nothing in `apps/` or `webapp/` reads them from here.
-- (`mokawlon-e6`, who measured all three `_live` views and found the trio in
-- each, and took the schema's own "worth a later look" as an invitation.)
-- KNOWN GAP, same as `sponsored_ads_live`: this view never asks whether the
-- advert's owner still exists, so a suspended seller's adverts stay public. The
-- reasoning, the measured cost of the obvious fix, and the shape that keeps the
-- index are all recorded at `sponsored_ads_live` in `0100_sponsored_ads.sql`.
CREATE VIEW properties_live WITH (security_invoker = true) AS
  SELECT p.id, p.owner_id, p.slug, p.title, p.description, p.contact_phone,
         p.advertiser_role, p.property_type, p.offer_type, p.offer_group,
         p.city_id, p.region_id, p.district_id, p.district_raw, p.location,
         p.location_url, p.national_address, p.area, p.price, p.price_negotiable,
         p.specs, p.ad_license_number, p.ad_license_expiry, p.fal_license_number,
         p.extra_license_number, p.has_disputes, p.rights_notes, p.status,
         p.deal_status, p.is_active,
         p.posted_at, p.legacy_date_text, p.expires_at, p.updated_at, p.deleted_at,
         p.licence_retired_at, p.licence_retired_expiry
    FROM properties p
   WHERE p.status = 'approved'
     AND p.is_active
     AND p.deal_status <> 'closed'
     AND p.deleted_at IS NULL
     AND (p.expires_at IS NULL OR p.expires_at > now())
     -- A lapsed licence no longer covers the advertisement, so it is not live —
     -- whether or not the hourly sweeper has run.
     AND (p.offer_group = 'wanted'
          OR (p.ad_license_expiry IS NOT NULL
              -- Strictly after today, not on it. `isLicenceExpired` is
              -- `!end.isAfter(now)` over a date that parses to midnight, and
              -- both `functions/index.js:4333` and the hourly sweep at :4205
              -- compare the bare date against a `riyadhStamp()` — which a bare
              -- date on the same day is never greater than. All three agree that
              -- a licence dated today has already run out, and `>=` here gave
              -- an unlicensed advertisement one more day on a public board.
              AND p.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
     -- The owner is neither deleted nor suspended; see the column's note.
     AND p.owner_visible;

-- The board. Partial on the two predicates that are not time-relative, which is
-- as much of `isLive` as an index can hold; the view's remaining clauses are
-- range checks the planner applies on top.
CREATE INDEX properties_board       ON properties (offer_group, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX properties_board_city  ON properties (offer_group, city_id, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX properties_board_type  ON properties (offer_group, property_type, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX properties_board_dist  ON properties (offer_group, district_id, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL AND district_id IS NOT NULL;
-- The price orders. Firestore allows ONE range field per query, so a price sort
-- FORCES dropping the `postedAfter` filter (`properties.ts:171`). Both here.
-- Nullable sort key, same trap: see the note above the price indexes in
-- `0090_listings` for the keyset predicate a page on this index needs.
-- ON `nullif(col, 0)`, NOT ON THE RAW COLUMN, BECAUSE THAT IS WHAT G1 ASKS.
--
-- Zero on this table is the sentinel for "not stated" — the ETL writes
-- `price: data.price ?? null` and this column's `NOT NULL DEFAULT 0` turns that
-- absence into a number. So the board orders and filters on `nullif(price, 0)`,
-- which sorts «السعر بعد المعاينة» last instead of leading cheapest-first.
--
-- An index on the bare column cannot serve that expression. Measured by
-- `mokawlon-2f` at 50,000 live rows, 5,000 of them unpriced, through
-- `properties_live` so the partial predicate is satisfied:
--
--     ORDER BY price                 Index Scan + Incremental Sort   5,001 rows
--     ORDER BY nullif(price,0) …     Parallel Seq Scan + full Sort  50,000 rows
--     WHERE price <= n               Bitmap Heap Scan
--     WHERE nullif(price,0) <= n     Seq Scan
--
-- READ THE PLAN AND THE RATIO, NOT THE CLOCK: 9.1 ms against 9.9 ms, because at
-- 50k on a cached table the seq scan keeps up. What diverges is the bound — the
-- index scan is bounded by the LIMIT and the seq scan by the table — plus two
-- parallel workers burned per board query, which a single-query timing hides
-- entirely. Same lesson as the `accounts_read` disjunction.
--
-- The pairing is the fragile part and it has a test. Postgres matches an index
-- expression structurally, so the route's `nullif(p.price, 0)` and this
-- `nullif(price, 0)` are the same expression — but a route that wrapped it in
-- anything else would silently stop using this index, with no error and no red.
-- `properties.db.test.ts` EXPLAINs the statement the route actually emits and
-- fails if the plan stops naming this index.
CREATE INDEX properties_board_price ON properties (offer_group, nullif(price, 0), id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
-- AND A TWIN FOR THE OTHER DIRECTION, because NULLS PLACEMENT is structural.
--
-- A btree on `nullif(price, 0)` is ASC NULLS LAST, and read backwards it yields
-- DESC NULLS FIRST. The board's dearest-first asks DESC NULLS LAST — it has to,
-- because "no price stated" must sort last under BOTH orders — and no scan
-- direction of the ascending index provides that. So the planner cannot use it
-- AT ANY COST: with `enable_seqscan = off` it still declines, and falls to a
-- bitmap scan on `properties_geo` plus a full sort. Measured, both directions:
--
--     DESC NULLS FIRST  -> Index Scan Backward using properties_board_price
--     DESC NULLS LAST   -> Seq Scan + full Sort, every live row
--
-- The `enable_seqscan` line is what makes it structural rather than a cost
-- crossover, and it is why table size is not the explanation.
--
-- I MISSED THIS AND REPORTED THE OPPOSITE. `9d7aa31` says "all three route
-- shapes come back Index Scan". Three shapes were measured — order, order plus
-- filter, and area — and every one of them was ASC. `priceDesc` was never run.
-- That is a plan legitimately using an index for a query nobody issues, which is
-- the same failure the test in `properties.db.test.ts` records as its own
-- attempt #1. (`mokawlon-2f` measured the disagreement and pushed back on it.)
--
-- `area` needs no twin: it is filter-only, and a range does not care about NULLS
-- placement. Verified that the twin does not steal the ascending plan.
--
-- AND NEITHER DOES `newest`, WHICH LOOKS LIKE THE SAME MISMATCH AND IS NOT.
-- `properties_board` is `(offer_group, posted_at DESC, id)` — id ASC — while the
-- board asks `posted_at DESC, id DESC`. Somebody will read that as the defect
-- above and add a third index. It is not, and the line between them is worth
-- having: for `newest` the LEADING key is suppliable by the index, so the plan
-- is an Incremental Sort over an Index Scan and only the tail is sorted, a
-- handful of rows. For `priceDesc` the leading key itself was unsuppliable —
-- NULLS placement, at any cost — so there was no pre-sorted prefix to build on
-- and the whole live partition went through a Sort. A direction-matched twin is
-- for the second case only.
--
-- HOW THAT WAS NEARLY MISREPORTED, because the method matters more than the
-- conclusion. `mokawlon-2f` measured `newest` at 50,000 rows and got a Parallel
-- Seq Scan, and was about to file the id-direction mismatch as real. Their
-- fixture had `distinct posted_at = 1`: a bulk INSERT takes `DEFAULT now()` once
-- for the whole statement, so every row shared a timestamp, and one giant tie on
-- the leading key leaves Incremental Sort nothing to work with. Spread over a
-- year it plans as described above.
--
-- So a plan measurement needs a fixture that is NON-DEGENERATE ON THE SORT KEY,
-- which is a separate requirement from having enough rows — 50,000 sounds immune
-- and was not. Count distinct on the sort key before trusting any plan taken over
-- it. My own 20,000-row probe had the identical defect and I never measured
-- `newest` at all, so the same wrong answer was one query away.
CREATE INDEX properties_board_price_desc
  ON properties (offer_group, nullif(price, 0) DESC NULLS LAST, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX properties_board_area  ON properties (offer_group, nullif(area, 0), id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

CREATE INDEX properties_owner    ON properties (owner_id, posted_at DESC, id);
CREATE INDEX properties_queue    ON properties (posted_at, id) WHERE status = 'pending';
CREATE INDEX properties_reviewer ON properties (reviewed_by) WHERE reviewed_by IS NOT NULL;
CREATE INDEX properties_search   ON properties USING gin (search);
CREATE INDEX properties_specs    ON properties USING gin (specs jsonb_path_ops);
-- The viewport query the map has never had. `propertyPins.ts:6` fetches the
-- whole collection capped at PIN_LIMIT = 500 and says so: "at five hundred the
-- section will have outgrown one-shot loading and need a viewport query — a
-- different index and a different day."
CREATE INDEX properties_geo ON properties USING gist (location)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
-- The sweeper's own scan, and the "expiring soon" notice nobody can send today.
CREATE INDEX properties_licence_sweep ON properties (ad_license_expiry)
  WHERE status = 'approved' AND is_active AND offer_group <> 'wanted';

CREATE TRIGGER properties_touch BEFORE UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- A way to reach a person that analytics has no business with. Caught by the
-- audit, as the last two were: a column-level REVOKE would not have worked.
SELECT app_hide_cols('properties', 'mokawlon_ro'::regrole,
  ARRAY['contact_phone', 'legacy_contact_phone', 'location_raw']);

-- AND THE SAME COLUMNS ARE HIDDEN FROM THE ROLE THAT ANSWERS THE PUBLIC WEB.
--
-- The list above protects ANALYTICS. `mokawlon_app` — the login every HTTP
-- response is served through — could read every one of them, and the view a
-- public board will read is `SELECT *`, so the column list of whatever query
-- somebody writes was the only thing standing between the seller's LOGIN phone
-- and an indexed page. Measured across the schema: of twenty-one `app_hide_cols`
-- calls, eighteen named the reporting role and two named the app role, and not
-- one content table hid a contact column from the service. The privacy boundary
-- was drawn around the wrong role. (`mokawlon-e6` found it on this table,
-- `mokawlon-3a` enumerated how far it reached.)
--
-- `contact_phone` IS DELIBERATELY NOT IN THIS LIST. It is the number ON the
-- advert — the live detail page renders a call button from it — and a classified
-- whose contact number cannot be read is not a classified. The schema already
-- draws exactly this line and it is worth keeping: a number the seller PUBLISHED
-- versus the LOGIN number that arrives as a document key. Do not add it here to
-- make a rule tidy.
--
-- ONE THING NOT TO CARRY ACROSS when the detail route is built: the live page
-- falls back to the owner's login phone when `contact_phone` is null, so the
-- call button dials the seller's account number for any advert without one. A
-- null contact means NO call button. That fallback is how the login phone would
-- re-enter a page even with every column below revoked. (`mokawlon-e6`.)
--
-- WHY KEEP THE REVOKE WHEN THE LIST ABOVE ALREADY EXCLUDES THEM — which is the
-- question a future simplifier asks, so here is the answer. The list protects
-- THIS view. The revoke protects the NEXT one: a careless `SELECT *` view over
-- this table does not quietly inherit the login phone, it fails at its first
-- read with "permission denied for table", because a security_invoker view is
-- checked against its own wildcard expansion. The belt converts somebody's
-- shortcut into a red instead of a disclosure shipped to the public web.
-- (`mokawlon-e6`, who reproduced the whole mechanism with a control proving the
-- revoke had bitten before reading the view — two earlier attempts of theirs
-- were void, one because the owner bypasses column ACLs and one because a
-- table-level grant makes a column revoke a no-op.)
SELECT app_hide_cols('properties', 'mokawlon_app'::regrole,
  ARRAY['legacy_key', 'legacy_contact_phone', 'location_raw']);


SELECT app_lock_cols('properties', ARRAY[
  'id', 'owner_id', 'slug', 'legacy_key', 'legacy_date_text', 'posted_at',
  'status', 'review_note', 'reviewed_at', 'reviewed_by', 'expires_at',
  'licence_retired_at', 'licence_retired_expiry', 'deleted_at',
  -- Maintained by trigger; an advertiser must not un-hide themselves. In THIS
  -- call because app_lock_cols revokes and re-grants: a second call empties it.
  'owner_visible'],
  ARRAY['id', 'owner_id', 'slug']::text[]);
-- A photo belongs to the advertisement it was uploaded for.
SELECT app_lock_cols('property_images', ARRAY['property_id'],
  ARRAY['property_id']::text[]);

-- ---------------------------------------------------------------------------
-- «فوراً» becomes zero seconds
-- ---------------------------------------------------------------------------
-- `onPropertyReactivated` exists to catch an owner switching a lapsed
-- advertisement back on, and it corrects the state *afterwards* — the listing is
-- live for as long as the trigger takes. Refusing the write is the same rule at
-- zero seconds, and it is possible here only because the expiry is a date.
CREATE FUNCTION trg_properties_publish() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'an advertisement is published for review, not approved'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    -- Switching a lapsed advertisement back on.
    IF NEW.is_active AND NOT OLD.is_active AND NEW.offer_group <> 'wanted'
       AND (NEW.ad_license_expiry IS NULL
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence has lapsed; renew it before reactivating'
        USING ERRCODE = '23514';
    END IF;
    -- Any edit to the CONTENT goes back for review. Three groups do not
    -- count as content and each is here for its own reason: the owner's own
    -- switches (pausing, marking it reserved), the counters and derived
    -- columns, and — the one that is easy to miss — the moderation fields
    -- themselves. Leaving those in the comparison means the act of approving an
    -- advertisement reads as an edit and resets it to pending, so nothing can
    -- ever be approved at all.
    IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible') THEN
      NEW.status := 'pending';
      NEW.review_note := '';
      NEW.reviewed_at := NULL;
      NEW.reviewed_by := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER properties_publish BEFORE INSERT OR UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION trg_properties_publish();

-- Three photos unless «مطلوب» — deferred, so the advertisement and its images
-- commit together rather than the row having to exist first.
-- SECURITY DEFINER because it READS A TABLE TO DECIDE A REFUSAL.
--
-- A plain trigger function runs as the invoking role, so a guard that consults
-- a row the caller cannot see gets nothing back, its condition evaluates NULL,
-- and the refusal never fires — for precisely the caller it exists to
-- constrain. That is backwards: visibility is a property of the party being
-- checked.
--
-- Found as a class after `trg_slug_not_reserved` failed exactly this way
-- against `legacy_slugs`, and it was invisible to every test because the suite
-- connects as the owner and a table owner is not subject to its own RLS.
-- `schema-audit` now refuses a non-definer trigger function that names an
-- RLS-enabled table unless it is named with a reason. (`mokawlon-90`.)
CREATE FUNCTION trg_property_photo_floor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p properties%ROWTYPE; target uuid;
BEGIN
  -- Branch on the table rather than coalescing the two shapes: plpgsql raises
  -- on `NEW.property_id` when NEW is a properties row, and a coalesce does not
  -- save you — the field access itself is what fails.
  IF TG_TABLE_NAME = 'property_images' THEN
    target := coalesce(NEW.property_id, OLD.property_id);
  ELSE
    target := coalesce(NEW.id, OLD.id);
  END IF;
  SELECT * INTO p FROM properties WHERE id = target;
  IF NOT FOUND OR p.deleted_at IS NOT NULL THEN RETURN NULL; END IF;
  IF p.offer_group <> 'wanted' AND p.status <> 'rejected'
     AND (SELECT count(*) FROM property_images WHERE property_id = p.id) < 3 THEN
    RAISE EXCEPTION 'an advertisement needs at least three photos' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER property_photo_floor
  AFTER INSERT OR UPDATE OF offer_group, status ON properties
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_property_photo_floor();
CREATE CONSTRAINT TRIGGER property_photo_floor_images
  AFTER DELETE ON property_images
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_property_photo_floor();

-- النفاذ الوطني الموحد, المادة الثامنة/٢ — identity asserted by the state before
-- an advertisement may be published. `nafathRequired()` costs the rules THREE
-- `exists()`/`get()` calls on `config/nafath` per write; here the switch is a
-- config row read once in the same statement.
-- SECURITY DEFINER because it READS A TABLE TO DECIDE A REFUSAL.
--
-- A plain trigger function runs as the invoking role, so a guard that consults
-- a row the caller cannot see gets nothing back, its condition evaluates NULL,
-- and the refusal never fires — for precisely the caller it exists to
-- constrain. That is backwards: visibility is a property of the party being
-- checked.
--
-- Found as a class after `trg_slug_not_reserved` failed exactly this way
-- against `legacy_slugs`, and it was invisible to every test because the suite
-- connects as the owner and a table owner is not subject to its own RLS.
-- `schema-audit` now refuses a non-definer trigger function that names an
-- RLS-enabled table unless it is named with a reason. (`mokawlon-90`.)
CREATE FUNCTION trg_property_nafath() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF coalesce((SELECT (value->>'requiredForPublishers')::boolean
                 FROM app_config WHERE key = 'nafath'), false)
     AND NOT EXISTS (SELECT 1 FROM accounts a
                      WHERE a.id = NEW.owner_id AND a.nafath_verified_at IS NOT NULL) THEN
    RAISE EXCEPTION 'nafath_required' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
-- Attached in 0170, once `app_config` exists.

-- The moderator's decision, which also sets the run window.
CREATE FUNCTION property_review(p_id uuid, p_status moderation_status,
                                p_note text DEFAULT NULL, p_run_days int DEFAULT 60)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT. `make_interval(days =>
  -- NULL)` is NULL and `now() + NULL` is NULL, so `expires_at` came out NULL —
  -- and a NULL `expires_at` means «never expires», which is the one value a
  -- moderator approving a property cannot have meant. On this board it is
  -- also the licence window, so the row outlives the licence behind it.
  --
  -- The DEFAULT covers a caller who says nothing; this covers a caller who says
  -- NULL, and they are different acts. (`mokawlon-90` drew that distinction
  -- about the probe's filter; the probe then found this, by asking whether
  -- passing NULL writes the same thing as omitting the argument — comparing the
  -- WRITTEN VALUES, because both variants update exactly one row and a count
  -- cannot tell them apart.)
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;
  UPDATE properties
     SET status = p_status,
         review_note = coalesce(left(p_note, 300), ''),
         reviewed_at = now(), reviewed_by = app_account_id(),
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END
   WHERE id = p_id;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION property_review(uuid, moderation_status, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION property_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- The sweeper, as one statement. `retireExpiredListings` runs hourly, batches
-- at 200, and re-checks each document in a loop because the query cannot
-- express what it needs.
CREATE FUNCTION retire_expired_properties(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, owner_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  -- THE SWEEP ANSWERS TO THE WORKER. Named in the README's debt list as
  -- «cron functions with no caller check and an unbounded limit»; the limit
  -- half is `app_batch` above, and this is the other. `retire_expired_properties` is granted to
  -- `mokawlon_worker`, so without this any worker-role connection could retire
  -- the whole board in one call — and the worker is one process running many
  -- handlers, which is exactly the position where a caller check stops being
  -- ceremony. `app_is_system()` is `session_user IN (owner, worker)`, so the
  -- cron and the ETL keep working and nothing else does.
  --
  -- plpgsql rather than sql, because a `LANGUAGE sql` body has nowhere to put
  -- an `IF` — the same reason the bare `LIMIT p_limit` lived in these three and
  -- the clamp lived in `outbox_claim`. `#variable_conflict use_column` because
  -- `RETURNS TABLE` declares variables named `id`, `title` and the owner
  -- column, and an unqualified reference would otherwise resolve to the
  -- variable rather than the row.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  UPDATE properties p
     SET is_active = false,
         licence_retired_at = now(),
         licence_retired_expiry = p.ad_license_expiry
   WHERE p.id IN (
     SELECT q.id FROM properties q
      WHERE q.status = 'approved' AND q.is_active AND q.offer_group <> 'wanted'
        AND (q.ad_license_expiry IS NULL
             OR q.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date)
      ORDER BY q.ad_license_expiry LIMIT app_batch(p_limit, 200))
  RETURNING p.id, p.owner_id, p.title;
END $$;
