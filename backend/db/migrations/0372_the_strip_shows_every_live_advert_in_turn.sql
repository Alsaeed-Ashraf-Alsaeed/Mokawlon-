-- Up Migration

-- 0372 — AD-STRIP (owner, 6 Nov, first-hand: "Rotate all live ads", "Shift every hour"): I1 no longer takes the four
-- adverts of the highest `priority`. It numbers the live set the caller may see in a fixed order — by id — and shows a
-- window of the strip's size that moves on by that size every clock hour, wrapping (core's adStrip). No door sets
-- `priority`: every advert approved on the new backend was 0 and never reached the strip while the migrated ones held
-- 3–10. So nothing orders by priority any more, and the two strip indexes 0100 built in that order serve no query.
--
-- They are rebuilt in the order the strip reads: the same partial predicate (the liveness columns an index can hold;
-- `now()` cannot be in one, so the expiry stays a filter), keyed by id — and by city, then id, for a city's strip,
-- whose national adverts (no city) come from the first. Same names, so every comment and plan test that names them
-- still names the strip's index.
DROP INDEX sponsored_ads_strip;
DROP INDEX sponsored_ads_strip_city;
-- I1: the live set in id order (row_number() OVER (ORDER BY a.id)), every city's strip and the national arm of one.
CREATE INDEX sponsored_ads_strip ON sponsored_ads (id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
-- I1 with a city: that city's adverts in id order.
CREATE INDEX sponsored_ads_strip_city ON sponsored_ads (city_id, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
