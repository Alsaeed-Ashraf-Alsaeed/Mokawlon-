-- منصة مقاولون — the gallery's indexes break a tie in the direction the gallery reads it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- C7 (`listIdeas`) and C8 order by `created_at DESC, id DESC`, and the two indexes that serve
-- them were `(created_at DESC, id)` and `(city_id, created_at DESC, id)`. Inside a run of
-- equal `created_at` the index gives the ids ASCENDING, so the plan is an Incremental Sort
-- that reads the WHOLE tie group before it can return the first row of it.
--
-- AND THE LOADER MAKES ONE LARGE TIE GROUP. `load/contractors.mjs` writes
-- `created_at = coalesce(parseDate(p.date), now())`, and the load is one transaction, so
-- every project entry with no readable date shares one instant, the newest in the table: it
-- leads the gallery. Measured by mokawlon-47 as the app role, 26,668 visible photos of which
-- 6,666 share one created_at:
--
--                                   (created_at DESC, id)     (created_at DESC, id DESC)
--   C7 first page (LIMIT 51)        6,667 rows, 30,365 buf    51 rows, 399 buf, 1.0 ms
--   C7 page 2, inside the group     40,981 buffers, 35 ms     (the same order, reached)
--
-- C7's header figure ("221 buffers") was measured on distinct timestamps: true of that
-- fixture and false of what the loader writes.
--
-- The index is changed rather than the queries: the cursor's row comparison
-- `(created_at, id) < (k, kid)` is right for `DESC, DESC` as it stands, and flipping the
-- queries' tiebreak would have meant rewriting that predicate in two places. Same names, so
-- the partial predicate (the owner's own `is_hidden` switch) and every reference hold.

-- Up Migration

DROP INDEX contractor_portfolio_gallery;
CREATE INDEX contractor_portfolio_gallery ON contractor_portfolio (created_at DESC, id DESC)
  WHERE NOT is_hidden;

DROP INDEX contractor_portfolio_city;
CREATE INDEX contractor_portfolio_city ON contractor_portfolio (city_id, created_at DESC, id DESC)
  WHERE NOT is_hidden;
