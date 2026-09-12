-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- سوق المواد والمعدات — the materials and equipment marketplace, and the
-- `goods` subcollection it grew out of.
--
-- ## Two collections, one table
--
-- `users/{phone}/goods/{date}` is the original: ten fields, a free-text price,
-- one image, and a boolean for whether the thing was heavy. `/listings` is what
-- replaced it — a 146-type catalogue with per-type specs — and
-- `tools/migrate_goods.mjs` moved 624 documents across. The old subcollection is
-- still there on a 90-day purge hold.
--
-- Both land here. A migrated row carries `migrated = true` and its
-- `legacy_slug` (`{ownerPhone}__{date}`), which is what the 624 live links
-- redirect through — the legacy-slug branch in `webapp/src/proxy.ts` recomputes
-- the migrated id from the pair rather than looking it up, "which is what lets
-- this run in middleware at all".
--
-- THE LINE NUMBER THAT WAS HERE POINTED NOWHERE, and it is a different fault
-- from the ones removed elsewhere in these migrations (`mokawlon-3a`, who dated
-- it rather than assuming). It said `proxy.ts:861`. That file is 292 lines
-- today, was 292 at `6c42151` which wrote the citation, and its maximum across
-- its entire history is 292 — line 861 has never existed in it. There is only
-- one `proxy.ts` in the tree, so it is not a basename collision either. It is
-- almost certainly a coordinate from the legacy Firebase codebase, carried into
-- a comment about its migrated replacement.
--
-- Worth naming as its own species: the other cross-file numbers taken out of
-- this repository were TRUE when written and moved under later edits, so "cite
-- the name, not the position" fixes them. This one had no correct position to
-- cite, so no discipline about positions could have caught it — only dating it
-- against the commit that wrote it. The claim in the sentence is real; only the
-- pointer was fiction.

-- Up Migration

-- ---------------------------------------------------------------------------
-- parse_loose_price
-- ---------------------------------------------------------------------------
-- `parseLoosePrice` (`json_parsing.dart`) and the copy in `migrate_goods.mjs`.
-- The `price` on a good is free text and production holds «قابل للتفاوض»,
-- «على السوم» and «عند الطلب» in it alongside numbers — `goodes_page.dart:40`:
-- "price is stored as free text, so **Firestore cannot order on it at all**".
--
-- Folds Arabic-Indic and Persian digits, the Arabic decimal separator ٫ and the
-- Arabic thousands separator ٬, then takes the first number. A comma followed
-- by exactly three digits is a thousands mark; any other comma is a decimal
-- comma — «1,5» is one and a half, «1,500» is fifteen hundred.
--
-- IMMUTABLE because `0100_sponsored_ads` carries it in a generated column.
CREATE FUNCTION parse_loose_price(raw text) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE folded text; num text; val numeric;
BEGIN
  IF raw IS NULL OR btrim(raw) = '' THEN RETURN NULL; END IF;
  folded := translate(ar_digits(raw), U&'\066B\066C' || '''', '.,,');
  num := (regexp_match(folded, '\d+(?:[.,]\d+)*'))[1];
  IF num IS NULL THEN RETURN NULL; END IF;

  IF position(',' in num) > 0 THEN
    IF num ~ '^\d{1,3}(,\d{3})+(\.\d+)?$' THEN
      num := replace(num, ',', '');          -- thousands
    ELSE
      num := replace(num, ',', '.');         -- a decimal comma
    END IF;
  END IF;
  -- «5.000.000» is European-style thousands; «1.2.3» is not a number at all.
  -- Both halves of that sentence matter: truncating at the first dot turned a
  -- five-million-riyal advert into five, stored it as five in a generated
  -- column, and sorted it to the top of «الأقل سعرًا».
  IF (length(num) - length(replace(num, '.', ''))) > 1 THEN
    IF num !~ '^\d{1,3}(\.\d{3})+$' THEN RETURN NULL; END IF;
    num := replace(num, '.', '');
  END IF;
  val := least(num::numeric, 100000000000);
  -- `parsed <= 0 → null`. A zero price is UNPRICED, not free: unpriced "sorts
  -- last rather than as free", and zero sorts first.
  IF val <= 0 THEN RETURN NULL; END IF;
  RETURN val;
EXCEPTION WHEN others THEN RETURN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- listings
-- ---------------------------------------------------------------------------
CREATE TABLE listings (
  id            uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_id      uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
  slug          text NOT NULL UNIQUE
                  CHECK (length(slug) BETWEEN 1 AND 120 AND slug !~ '[/[:space:]]'),
  -- [doc] legacySlug — `{ownerPhone}__{date}`, the key the 624 live
  -- `/marketplace/{phone}__{date}` links redirect through.
  legacy_slug   text UNIQUE CHECK (legacy_slug IS NULL OR length(legacy_slug) <= 120),
  legacy_key    text CHECK (legacy_key IS NULL OR length(legacy_key) <= 200),
  -- [derived] Whether this row came from `goods` rather than being published
  -- into `/listings`. It changes what may be assumed about it: a migrated row
  -- has no category the seller chose and no specs at all.
  migrated      boolean NOT NULL DEFAULT false,

  -- [doc] contactPhone — the number on the advert, which need not be the login.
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

  -- [doc] title / description. The floor is 5 for a published listing and the
  -- migrated ones are shorter by design (`migrate_goods.mjs:446`), so the
  -- check is conditional on where the row came from.
  title         text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  description   text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  -- [doc] category / offerType / offerGroup — the pair is a composite key.
  category_key  text NOT NULL REFERENCES listing_types,
  offer_type    text NOT NULL,
  offer_group   text NOT NULL,
  -- [doc] wasLargeEquipment — on every one of the 624 legacy `goods` rows and
  -- on none of the 623 `listings`, which is why it is nullable rather than
  -- defaulted: NULL means "this row predates the question", and false would be
  -- an answer nobody gave. It survived into this schema only because the
  -- profile of the real database went looking for a column for it and found
  -- none; the plan's field map did not mention it.
  was_large_equipment boolean,
  -- [doc] condition / brand / model
  condition     listing_condition,
  brand         text NOT NULL DEFAULT '' CHECK (length(brand) <= 40),
  model         text NOT NULL DEFAULT '' CHECK (length(model) <= 40),

  -- [doc] quantity / unit / minOrder
  quantity      numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  unit_key      text REFERENCES listing_units,
  unit_raw      text CHECK (unit_raw IS NULL OR length(unit_raw) <= 24),
  min_order     numeric(14,3) NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  -- [doc] price / priceUnit / priceNegotiable / priceText / vatIncluded.
  -- `price` is the parsed number and `price_text` is what the seller typed,
  -- kept "whenever it says more than the number does — a range, a word, a
  -- unit". A bare «14» is fully carried by the number and is not kept twice.
  -- Nullable, and that is the whole point: `good_model.dart:83` — a zero price
  -- is UNPRICED, not free, and "unpriced sorts last rather than as free" while
  -- zero sorts first. With `NOT NULL DEFAULT 0` there was no way to say
  -- unpriced, so «قابل للتفاوض» and «حسب الطلب» topped the cheapest-first
  -- board. NULL sorts last under a plain ASC, which is «الأقل سعرًا» exactly.
  price         numeric(15,2) CHECK (price IS NULL OR price BETWEEN 0 AND 100000000000),
  price_unit    price_unit,
  price_negotiable boolean NOT NULL DEFAULT false,
  price_text    text NOT NULL DEFAULT '' CHECK (length(price_text) <= 40),
  vat_included  boolean NOT NULL DEFAULT false,

  -- [doc] region / city / district / lat / lng / locationUrl. `placeTags` is
  -- dropped for the reason `0080_properties` gives.
  city_id       smallint REFERENCES cities,
  region_id     smallint REFERENCES regions,
  district_id   int,
  location_raw  text CHECK (location_raw IS NULL OR length(location_raw) <= 60),
  district_raw  text CHECK (district_raw IS NULL OR length(district_raw) <= 60),
  location      point CHECK (location IS NULL OR
                  (location[1] BETWEEN 15 AND 33 AND location[0] BETWEEN 34 AND 56)),
  location_url  text NOT NULL DEFAULT '' CHECK (length(location_url) <= 500),
  -- [doc] deliveryScope. `deliveryAvailable` is derived from it rather than
  -- stored beside it: two columns for one fact can disagree.
  delivery_scope delivery_scope,
  delivery_available boolean GENERATED ALWAYS AS
                  (delivery_scope IS NOT NULL AND delivery_scope NOT IN ('none', 'unstated')) STORED,

  -- [doc] specs — ≤60 keys, more than a property because the catalogue is
  -- bigger and the questions are finer.
  specs         jsonb NOT NULL DEFAULT '{}'
                  CHECK (jsonb_typeof(specs) = 'object' AND jsonb_key_count(specs) <= 60),

  -- [doc] status / dealStatus / reviewNote / reviewedAt / reviewedBy / isActive / views
  status        moderation_status NOT NULL DEFAULT 'pending',
  deal_status   listing_deal_status NOT NULL DEFAULT 'available',
  review_note   text NOT NULL DEFAULT '' CHECK (length(review_note) <= 300),
  reviewed_at   timestamptz,
  reviewed_by   uuid REFERENCES accounts ON DELETE SET NULL,
  is_active     boolean NOT NULL DEFAULT true,
  -- [derived] Whether the OWNER may be shown, as distinct from whether the
  -- seller has paused the advert. Two different facts that both hide a row, and
  -- conflating them into `is_active` would mean un-suspending an account could
  -- not tell which adverts the seller had paused themselves.
  --
  -- Maintained by trigger from `accounts`, never by the API: `app_lock_cols`
  -- below refuses it, because a seller must not be able to un-hide themselves.
  -- Set false while the owner is deleted or suspended, true otherwise.
  --
  -- WHY A COLUMN RATHER THAN A JOIN. The obvious form is `AND EXISTS (SELECT 1
  -- FROM accounts …)` in the view, and it was written and measured: the planner
  -- stops using the partial indexes below, joins `accounts` first and sorts.
  -- A board that sorts instead of walking its index is a worse outcome than the
  -- gap it closes. A column keeps the predicate indexable, which is what lets it
  -- go into the index WHERE clauses.
  owner_visible boolean NOT NULL DEFAULT true,

  -- [doc] date / expiresAt. LISTING_DURATION_DAYS is 90.
  posted_at     timestamptz NOT NULL DEFAULT now(),
  legacy_date_text text CHECK (legacy_date_text IS NULL OR length(legacy_date_text) <= 60),
  expires_at    timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,

  search        tsvector GENERATED ALWAYS AS
                  (to_tsvector('simple', ar_fold(title) || ' ' || ar_fold(description)
                               || ' ' || ar_fold(brand) || ' ' || ar_fold(model))) STORED,

  FOREIGN KEY (offer_type, offer_group) REFERENCES listing_offer_types (key, group_key),
  FOREIGN KEY (category_key, unit_key)  REFERENCES listing_type_units (type_key, unit_key),
  FOREIGN KEY (city_id, region_id)      REFERENCES cities (id, region_id),
  FOREIGN KEY (district_id, city_id)    REFERENCES districts (id, city_id),
  CHECK (city_id IS NULL OR location_raw IS NULL),
  CHECK (unit_key IS NULL OR unit_raw IS NULL),
  -- A published listing has a real title; a migrated one carries whatever the
  -- `name` field held, which was often shorter.
  CHECK (migrated OR length(title) >= 5),
  CHECK (migrated OR legacy_slug IS NULL),
  CHECK (min_order <= quantity OR quantity = 0),
  -- The number and the seller's words cannot disagree. Both are app-writable —
  -- the publish form types a number, and `price_text` carries what a legacy
  -- `goods` row said — so without this a seller could show «5,000,000» and sort
  -- first on «الأقل سعرًا» with `price = 1`. `sponsored_ads` is immune because
  -- its column is generated; this is the same guarantee for a column that also
  -- has to accept a typed number.
  CHECK (price_text = '' OR parse_loose_price(price_text) IS NULL
         OR price IS NOT DISTINCT FROM round(parse_loose_price(price_text), 2)),
  CHECK (status <> 'approved' OR reviewed_at IS NOT NULL)
);

-- [doc] images, ≥1 unless «مطلوب» (listingPhotosOk), ≤10.
CREATE TABLE listing_images (
  listing_id uuid     NOT NULL REFERENCES listings ON DELETE CASCADE,
  ordinal    smallint NOT NULL CHECK (ordinal BETWEEN 1 AND 10),
  url        text     NOT NULL CHECK (length(url) BETWEEN 1 AND 800),
  PRIMARY KEY (listing_id, ordinal)
);

-- `isLive` — four predicates, no licence: a listing is not a regulated advert.
-- THE COLUMNS ARE NAMED, AND THE WILDCARD IS WHY.
--
-- This was `SELECT l.*`, which decides nothing: a view built that way inherits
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
-- KEPT BUT WORTH A LATER LOOK: `review_note`, `reviewed_at` and `reviewed_by`
-- are moderator fields. On an approved-only view they carry an approval note
-- rather than a rejection, so the exposure is small; naming them here is what
-- makes that a decision somebody can revisit rather than a wildcard's leftover.
-- KNOWN GAP, same as `sponsored_ads_live`: this view never asks whether the
-- advert's owner still exists, so a suspended seller's adverts stay public. The
-- reasoning, the measured cost of the obvious fix, and the shape that keeps the
-- index are all recorded at `sponsored_ads_live` in `0100_sponsored_ads.sql`.
CREATE VIEW listings_live WITH (security_invoker = true) AS
  SELECT l.id, l.owner_id, l.slug, l.migrated, l.contact_phone, l.title, l.description,
         l.category_key, l.offer_type, l.offer_group, l.was_large_equipment,
         l.condition, l.brand, l.model, l.quantity, l.unit_key, l.unit_raw,
         l.min_order, l.price, l.price_unit, l.price_negotiable, l.price_text,
         l.vat_included, l.city_id, l.region_id, l.district_id, l.district_raw,
         l.location, l.location_url, l.delivery_scope, l.delivery_available,
         l.specs, l.status, l.deal_status, l.review_note, l.reviewed_at, l.reviewed_by,
         l.is_active, l.posted_at, l.legacy_date_text, l.expires_at, l.updated_at,
         l.deleted_at
    FROM listings l
   WHERE l.status = 'approved'
     AND l.is_active
     -- The owner is neither deleted nor suspended. See the column's own note:
     -- this is a maintained flag rather than a join because the join defeats the
     -- partial indexes that serve this board.
     AND l.owner_visible
     AND l.deal_status <> 'sold'
     AND l.deleted_at IS NULL
     AND (l.expires_at IS NULL OR l.expires_at > now());

-- The board. `listings.ts:9` counts what this replaces out loud: "2 (place or
-- not) x 2 (category or not) x 3 (orders) + 3 maintenance = 15 [composite
-- indexes] … A third optional server-side filter would make it 24. That is why
-- condition, brand, delivery and the quantity window refine each fetched page
-- instead."
--
-- Here every one of those is a WHERE clause on an ordinary index, and adding a
-- sixteenth filter costs nothing.
CREATE INDEX listings_board       ON listings (offer_group, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX listings_board_cat   ON listings (offer_group, category_key, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX listings_board_city  ON listings (offer_group, city_id, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
-- ## Paging a board whose sort key can be NULL
--
-- README rule 4 says every page is a keyset with an `id` tiebreak, and the
-- obvious form of that is a row comparison:
--
--   WHERE (price, id) > ($1, $2)      -- WRONG once price is nullable
--
-- A row comparison against a NULL member yields NULL, so the unpriced tail —
-- «قابل للتفاوض», «حسب الطلب», the rows made nullable above precisely so they
-- sort last — is returned by an unpaged ORDER BY and by NO page. It disappears
-- exactly where it is hardest to notice. The predicate the handler wants:
--
--   WHERE (price IS NOT NULL AND (price, id) > ($1, $2))
--      OR (price IS NULL AND $1 IS NOT NULL)
--      OR (price IS NULL AND $1 IS NULL AND id > $2)
--
-- written out rather than as a row comparison, because only the expanded form
-- is an index range condition. The index needs nothing: ASC NULLS LAST scanned
-- forward already IS `(price IS NULL), price, id` order.
--
-- «الأقل سعرًا» — a plain ASC puts NULL last, which is where unpriced belongs.
CREATE INDEX listings_board_price ON listings (offer_group, price, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
-- «الأعلى سعرًا» — DESC puts NULL FIRST by default, so unpriced would top the
-- most-expensive board. Said out loud, the same way `rating_score DESC NULLS
-- LAST` is in `0030`, and the index matches the order it serves.
CREATE INDEX listings_board_price_desc
  ON listings (offer_group, price DESC NULLS LAST, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
-- The four the board currently refines in memory, because a sixteenth index
-- was not worth it.
CREATE INDEX listings_board_cond  ON listings (offer_group, condition, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND deleted_at IS NULL AND condition IS NOT NULL;
CREATE INDEX listings_board_deliv ON listings (offer_group, posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND deleted_at IS NULL AND delivery_available;
CREATE INDEX listings_brand_trgm  ON listings USING gin (ar_fold(brand) gin_trgm_ops)
  WHERE brand <> '';

CREATE INDEX listings_owner    ON listings (owner_id, posted_at DESC, id);
CREATE INDEX listings_queue    ON listings (posted_at, id) WHERE status = 'pending';
CREATE INDEX listings_reviewer ON listings (reviewed_by) WHERE reviewed_by IS NOT NULL;
CREATE INDEX listings_search   ON listings USING gin (search);
CREATE INDEX listings_specs    ON listings USING gin (specs jsonb_path_ops);
CREATE INDEX listings_geo      ON listings USING gist (location)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
CREATE INDEX listings_expiry   ON listings (expires_at)
  WHERE status = 'approved' AND is_active AND expires_at IS NOT NULL;
CREATE INDEX listings_unit     ON listings (unit_key) WHERE unit_key IS NOT NULL;

CREATE TRIGGER listings_touch BEFORE UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- `legacy_slug` and `legacy_key` are BOTH the seller's phone number.
--
-- Line 119 of the loader is `legacy_key: data.legacySlug`, and a legacySlug is
-- `{seller phone}__{date}`: 623 of 623 in the export contain it. Fourth instance
-- of one class — a Firestore key in this product IS a phone number — after
-- `location_raw`, the two chat `legacy_key`s and `notifications.legacy_target`.
--
-- `legacy-slugs.mjs` settles the question of whether this counts as published:
-- the sitemap deliberately stopped advertising the `{phone}__{date}` form
-- because emitting it "would put a seller's phone back into it". The product
-- decided NOT to publish this, for this exact reason.
--
-- `P1` was blind to both, by two DIFFERENT exemptions: `legacy_slug` sat on a
-- name-based exclusion list beside `slug` — six shared characters — and
-- `legacy_key` was allowlisted as published. A privacy boundary drawn around a
-- column name, inside the check whose subject is that those fail.
-- (`mokawlon-40`.)
SELECT app_hide_cols('listings', 'mokawlon_ro'::regrole,
  ARRAY['contact_phone', 'legacy_contact_phone', 'location_raw',
        'legacy_slug', 'legacy_key']);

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
-- `location_raw` IS IN THE LIST, and it was the one that needed arguing. It is
-- the display fallback by construction — `location_raw: city ? null : …` in the
-- loader, with `CHECK (city_id IS NULL OR location_raw IS NULL)` — so revoking
-- it could have blanked the location on rows whose city did not resolve. Three
-- measurements said otherwise. It has never been rendered: zero occurrences of
-- `location_raw` or `locationRaw` in any tracked file under `webapp/`,
-- `mobile-app/` or `apps/api/src`, and this package's own verifiers record the
-- same claim about the live product. The rows that would use it are QUARANTINED
-- as `location_unresolved`, queued for an operator to repair rather than shipped
-- to be displayed — a column that only ever holds unrepaired data is a poor
-- fallback. And the PII in it is counted rather than feared: production's
-- free-text location carries two Saudi mobiles and three values in the
-- national-ID shape. Ten of 623 listings would fall back to it.
--
-- What it forecloses — "what does a listing with an unresolved city show?" — has
-- better answers than the raw string: the region, which resolved; nothing; or the
-- repaired value. Deciding that later is easier with the column revoked, for the
-- same reason `request_board`'s point was cheap to settle while nothing wrote it.
-- (`mokawlon-3a`, whose grep and quarantine reading turned this from an owner
-- decision into a constraint on a read path that does not exist yet.)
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
SELECT app_hide_cols('listings', 'mokawlon_app'::regrole,
  ARRAY['legacy_slug', 'legacy_key', 'legacy_contact_phone', 'location_raw']);

-- AND THE SAME LIST FOR `mokawlon_worker`, WHICH HAD IT ALL. The line above was
-- written twice — once for the adverts, once for reviews, chats and the inbox —
-- and both times it named `mokawlon_app` and stopped. `mokawlon-3a` measured the
-- third role at 9bb41f7 and found it holding every column both rounds had closed.
-- The count that says it plainly: app 106 readable relations, worker 117.
--
-- Three roles, and a subtraction that names one of them is not a boundary. The
-- guard is `P2` in `packages/db/test/0180_grants.test.mjs`, which now asks the
-- question of EVERY non-owner role rather than of the app — the defect it was
-- written to stop, repeated one level up inside the fix for it.
SELECT app_hide_cols('listings', 'mokawlon_worker'::regrole,
  ARRAY['legacy_slug', 'legacy_key', 'legacy_contact_phone', 'location_raw']);
SELECT app_lock_cols('listings', ARRAY[
  'id', 'owner_id', 'slug', 'legacy_slug', 'legacy_key', 'legacy_date_text',
  'migrated', 'posted_at', 'status', 'review_note', 'reviewed_at', 'reviewed_by',
  'expires_at', 'deleted_at',
  -- Maintained by trigger from `accounts`; a seller must not be able to un-hide
  -- themselves. It belongs in THIS call rather than a second one, because this
  -- function revokes and re-grants — a second call with a short list unlocks
  -- everything the first protected.
  'owner_visible'],
  ARRAY['id', 'owner_id', 'slug']::text[]);
SELECT app_lock_cols('listing_images', ARRAY['listing_id'],
  ARRAY['listing_id']::text[]);

-- Same shape as a property advertisement, and the same three exclusions from
-- the "this was edited" comparison — including the moderation fields, without
-- which approving a listing reads as an edit and resets it to pending.
CREATE FUNCTION trg_listings_publish() RETURNS trigger
LANGUAGE plpgsql AS $$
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
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible')
     IS DISTINCT FROM
     (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                    - 'delivery_available' - 'status' - 'review_note' - 'reviewed_at'
                    - 'reviewed_by' - 'expires_at' - 'deleted_at' - 'owner_visible') THEN
    NEW.status := 'pending';
    NEW.review_note := '';
    NEW.reviewed_at := NULL;
    NEW.reviewed_by := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER listings_publish BEFORE INSERT OR UPDATE ON listings
  FOR EACH ROW EXECUTE FUNCTION trg_listings_publish();

-- listingPhotosOk(): one photo unless «مطلوب». A migrated good may have none —
-- `imagesUrl` was a single optional string — so the floor applies to what was
-- published here.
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
CREATE FUNCTION trg_listing_photo_floor() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l listings%ROWTYPE; target uuid;
BEGIN
  IF TG_TABLE_NAME = 'listing_images' THEN
    target := coalesce(NEW.listing_id, OLD.listing_id);
  ELSE
    target := coalesce(NEW.id, OLD.id);
  END IF;
  SELECT * INTO l FROM listings WHERE id = target;
  IF NOT FOUND OR l.deleted_at IS NOT NULL OR l.migrated THEN RETURN NULL; END IF;
  IF l.offer_group <> 'wanted' AND l.status <> 'rejected'
     AND NOT EXISTS (SELECT 1 FROM listing_images WHERE listing_id = l.id) THEN
    RAISE EXCEPTION 'a listing needs at least one photo' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER listing_photo_floor
  AFTER INSERT OR UPDATE OF offer_group, status ON listings
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_listing_photo_floor();
CREATE CONSTRAINT TRIGGER listing_photo_floor_images
  AFTER DELETE ON listing_images
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION trg_listing_photo_floor();

CREATE FUNCTION listing_review(p_id uuid, p_status moderation_status,
                               p_note text DEFAULT NULL, p_run_days int DEFAULT 90)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT. `make_interval(days =>
  -- NULL)` is NULL and `now() + NULL` is NULL, so `expires_at` came out NULL —
  -- and a NULL `expires_at` means «never expires», which is the one value a
  -- moderator approving a listing cannot have meant. On this board it is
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
  UPDATE listings
     SET status = p_status, review_note = coalesce(left(p_note, 300), ''),
         reviewed_at = now(), reviewed_by = app_account_id(),
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END
   WHERE id = p_id;
END $$;
-- Named: a moderator's door, reached through the API as the app role and
-- refused inside to anyone without a live elevation.
REVOKE ALL ON FUNCTION listing_review(uuid, moderation_status, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION listing_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- The 90-day run window, swept. Unlike a property this is not a regulatory
-- deadline, so an expired listing simply leaves the board.
CREATE FUNCTION retire_expired_listings(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, owner_id uuid, title text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
  -- THE SWEEP ANSWERS TO THE WORKER. Named in the README's debt list as
  -- «cron functions with no caller check and an unbounded limit»; the limit
  -- half is `app_batch` above, and this is the other. `retire_expired_listings` is granted to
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
  UPDATE listings l SET is_active = false
   WHERE l.id IN (SELECT q.id FROM listings q
                   WHERE q.status = 'approved' AND q.is_active
                     AND q.expires_at IS NOT NULL AND q.expires_at <= now()
                   ORDER BY q.expires_at LIMIT app_batch(p_limit, 200))
  RETURNING l.id, l.owner_id, l.title;
END $$;

-- ---------------------------------------------------------------------------
-- Where a legacy `goods` document lands
-- ---------------------------------------------------------------------------
-- `{name, user, date, phone, comment, price, imagesUrl, wasLargeEquipment,
--   location, isAvailable}` — ten fields, and every one has somewhere to go:
--
--   name              -> title (overflow past 80 chars to description)
--   comment           -> description
--   price             -> price + price_text + price_negotiable + price_unit
--   phone             -> contact_phone
--   user              -> dropped: a snapshot of the seller's name
--   imagesUrl         -> listing_images, one row
--   wasLargeEquipment -> category_key, one of the two holding categories
--   location          -> city_id / location_raw
--   date              -> posted_at + legacy_date_text, and half of legacy_slug
--   isAvailable       -> deal_status
--
-- The two holding categories `migrate_goods.mjs` assigns are recorded here so
-- the moderation queue can find the 624 rows that need a real one — 60% of them
-- were miscategorised even before the move (`listings_admin_page.dart:23`).
-- Named for the same reason as the view above.
CREATE VIEW listings_awaiting_category WITH (security_invoker = true) AS
  SELECT l.id, l.owner_id, l.slug, l.migrated, l.contact_phone, l.title, l.description,
         l.category_key, l.offer_type, l.offer_group, l.was_large_equipment,
         l.condition, l.brand, l.model, l.quantity, l.unit_key, l.unit_raw,
         l.min_order, l.price, l.price_unit, l.price_negotiable, l.price_text,
         l.vat_included, l.city_id, l.region_id, l.district_id, l.district_raw,
         l.location, l.location_url, l.delivery_scope, l.delivery_available,
         l.specs, l.status, l.deal_status, l.review_note, l.reviewed_at, l.reviewed_by,
         l.is_active, l.posted_at, l.legacy_date_text, l.expires_at, l.updated_at,
         l.deleted_at
    FROM listings l
   WHERE l.migrated AND l.category_key IN ('otherMiscGeneral', 'excavator', 'cement')
     AND l.deleted_at IS NULL;
