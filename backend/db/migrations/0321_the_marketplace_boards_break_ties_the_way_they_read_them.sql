-- منصة مقاولون — the property and listing boards' indexes break a tie in the direction the boards read it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- 0319 did this for the project board. The same defect is on the two boards the product leads with.
-- G1 (`listProperties`) and H1 (`listListings`) order `posted_at DESC, id DESC` (newest),
-- `price DESC NULLS LAST, id DESC` (dearest) and `price ASC NULLS LAST, id DESC` (cheapest); the
-- strips, the sitemaps, G6 and the owners' lists order `posted_at DESC, id DESC`. Every index that serves
-- them kept the id ASCENDING, so inside a run of equal keys the plan is an Incremental Sort that reads
-- the whole run before it returns a row of it.
--
-- Two runs are certain. The UNPRICED: Firestore's 0 («على السوم», «عند الطلب») loads as NULL, and every
-- price sort pages its NULL tail by the id alone. And the LOADER'S CLOCK: a listing, a property or an ad
-- with no readable date takes `posted_at`'s `DEFAULT now()`, and the load is one transaction, so every
-- such row shares one instant — the NEWEST in the table. That run sits at the head of every newest-first
-- read: page one of every board, the homepage strips, the sitemaps.
--
-- Measured as mokawlon_app, a guest, through core's own `listListings`, `listingStrip` and
-- `listProperties` (their SQL run under EXPLAIN (ANALYZE, BUFFERS), each case's second run), on 20,000
-- live listings and 20,000 live properties: 3,000 of each at one instant, the newest; 30% unpriced; 10% at
-- one price; 20 cities. "Rows" is what the index scan read for a page of 15.
--
--                                            (…, id) as built        (…, id DESC)
--   listings, newest, first page             3,001 rows, 3,622 buf   16 rows, 38 buf
--   listings, newest, a page in the run      2,000 rows, 2,443 buf   16 rows, 37 buf
--   listings, by city, in the run              175 rows,   230 buf   16 rows, 38 buf
--   listings, dearest, in the unpriced       4,999 rows, 5,585 buf   16 rows, 37 buf
--   listings, cheapest, in the unpriced      4,999 rows, 5,585 buf   16 rows, 37 buf
--   listings, the strip                      3,001 rows, 3,608 buf    6 rows, 16 buf
--   properties, newest, first page           3,001 rows, 3,853 buf   16 rows, 183 buf
--   properties, dearest, in the unpriced     4,999 rows, 5,847 buf   16 rows, 182 buf
--
-- An Incremental Sort on every row on the left, none on the right. (The properties' plans keep one
-- Sort on both arms: the cover photo's `ORDER BY i.ordinal LIMIT 1`, inside the row, not the page's.)
--
-- WHAT THIS DOES NOT FIX: the price sorts' cursor is three terms joined by OR — keyed rows, ties on the
-- id, then the unpriced tail — and an OR bounds no index scan. So a deep page of a price sort still
-- reads every row ahead of it in index order: cheapest first, 1,000 rows into a run of 2,000 at one
-- price, 2,107 rows and a sort before, 1,123 rows and no sort after. Bounding it is a change to the
-- query, not the index, and is not made here.
--
-- ## What
--
-- The indexes change, not the queries, as 0218 and 0319 did. Same names, the same partial predicates,
-- every reader unchanged:
--
--   properties_board              G1 newest, and by region or several types; G3 pins with an offer group
--   properties_board_city         G1 by city
--   properties_board_type         G1 by one type; G6 similar
--   properties_board_dist         G1 by district
--   properties_board_price        G1 cheapest
--   properties_board_price_desc   G1 dearest
--   properties_strip              G2 strip; the sitemap; G3 pins without an offer group; G1 without one
--   properties_owner              G12 `myProperties`; and the referencing side of properties.owner_id
--   listings_board                H1 newest, and by region, district, several categories or a brand
--   listings_board_cat            H1 by one category
--   listings_board_city           H1 by city
--   listings_board_cond           H1 by condition
--   listings_board_deliv          H1 delivery only
--   listings_board_price          H1 cheapest
--   listings_board_price_desc     H1 dearest
--   listings_strip                H2 strip; the sitemap; H1 without an offer group
--   listings_owner                H9 `myListings`; and the referencing side of listings.owner_id
--   sponsored_ads_publisher       I8 `myAds`; and the referencing side of sponsored_ads.publisher_id
--
-- The two cheapest-first indexes keep their ascending price, which already puts NULL last; only their
-- tiebreak turns. A census that compares an index's last column with the one before it cannot see
-- them, because both run ascending — it is the reader's direction that disagrees.
--
-- NOT REBUILT: `sponsored_ads_strip` and `sponsored_ads_strip_city`. I1 orders `a.id` ascending on
-- purpose, to match them, and a test holds the query to it: index and reader agree. The tiebreak
-- mismatches on other tables — the contractor directory's `accounts_created`, whose two readers sort
-- the id opposite ways, `applications_mine`, `reviews_subject`, the moderation queues — are another
-- batch's, each with its own reader to measure.
--
-- Every database today is built from empty, so the rebuild meets no rows.

DROP INDEX properties_board;
CREATE INDEX properties_board ON properties (offer_group, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX properties_board_city;
CREATE INDEX properties_board_city ON properties (offer_group, city_id, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX properties_board_type;
CREATE INDEX properties_board_type ON properties (offer_group, property_type, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX properties_board_dist;
CREATE INDEX properties_board_dist ON properties (offer_group, district_id, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL AND district_id IS NOT NULL;

DROP INDEX properties_board_price;
CREATE INDEX properties_board_price ON properties (offer_group, price, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX properties_board_price_desc;
CREATE INDEX properties_board_price_desc ON properties (offer_group, price DESC NULLS LAST, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX properties_strip;
CREATE INDEX properties_strip ON properties (posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX properties_owner;
CREATE INDEX properties_owner ON properties (owner_id, posted_at DESC, id DESC);

DROP INDEX listings_board;
CREATE INDEX listings_board ON listings (offer_group, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX listings_board_cat;
CREATE INDEX listings_board_cat ON listings (offer_group, category_key, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX listings_board_city;
CREATE INDEX listings_board_city ON listings (offer_group, city_id, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX listings_board_cond;
CREATE INDEX listings_board_cond ON listings (offer_group, condition, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND deleted_at IS NULL AND condition IS NOT NULL;

DROP INDEX listings_board_deliv;
CREATE INDEX listings_board_deliv ON listings (offer_group, posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND deleted_at IS NULL AND delivery_available;

DROP INDEX listings_board_price;
CREATE INDEX listings_board_price ON listings (offer_group, price, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX listings_board_price_desc;
CREATE INDEX listings_board_price_desc ON listings (offer_group, price DESC NULLS LAST, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX listings_strip;
CREATE INDEX listings_strip ON listings (posted_at DESC, id DESC)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;

DROP INDEX listings_owner;
CREATE INDEX listings_owner ON listings (owner_id, posted_at DESC, id DESC);

DROP INDEX sponsored_ads_publisher;
CREATE INDEX sponsored_ads_publisher ON sponsored_ads (publisher_id, posted_at DESC, id DESC);
