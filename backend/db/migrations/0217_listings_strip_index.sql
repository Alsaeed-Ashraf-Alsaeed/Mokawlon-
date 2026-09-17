-- منصة مقاولون — the marketplace's newest-first reads had no index they could use.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The twin of `0197_properties_strip`. Every listings board index leads with
-- `offer_group` (`listings_board`, `_cat`, `_city`, `_cond`, `_deliv`, `_price`), which is
-- right for H1 where the offer tab is always chosen. Two reads order the whole live market
-- by date with NO offer group, and a btree led by a column they do not bind cannot serve
-- them:
--
--   H2 `listingStrip`       ORDER BY posted_at DESC, id DESC LIMIT n        (the home strip)
--   `listingSitemap` (6c)   the same ordering, LIMIT 5000                    (the sitemap, hourly)
--
-- ## Measured AS THE APP ROLE, which is where 0197's first figure went wrong
--
-- `mokawlon-47`, 6c audit: `mokawlon_app` (current_user asserted), 20,000 live listings,
-- clean table (9.5 MB), a probe index of exactly this definition created, measured, dropped:
--
--                             without                      with
--   H2 strip(6)               Seq Scan  41,255 buffers     83 buffers   0.2 ms
--   listingSitemap(5000)      Seq Scan  21,195 buffers     15,022 buffers  22 ms (reads 5000 rows)
--
-- 0197 recorded that `properties_strip` was UNREACHABLE by the app role when measured, for a
-- reason nobody pinned down. This one is reached by the app role, measured — so the H2 note
-- in `backend/core/src/listings.ts` that called this "NOT measured here" is corrected with
-- these figures.
--
-- `liveListingCount` stays a scan and needs no index: a count reads every live row whatever
-- serves it, and it runs behind the homepage's hourly ISR.
--
-- ## The predicate is the board indexes' four conditions, and no more
--
-- For 0197's reason: `listings_live`'s time-dependent `expires_at > now()` cannot be an index
-- predicate, and its `deal_status IN (…)` is a filter above the scan, which at a LIMIT walks
-- in date order and stops as soon as enough rows pass.

-- Up Migration

CREATE INDEX listings_strip ON listings (posted_at DESC, id)
  WHERE status = 'approved' AND is_active AND owner_visible AND deleted_at IS NULL;
