-- منصة مقاولون — a project whose every service was unknown is not a project that named none.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- «تناسب خدماتي» (D1 `trades`) matches a project with ANY of the contractor's trades, or with none
-- at all — the Firebase board's `matchesServices` kept an uncategorised project visible to
-- everyone. But "no trade rows" is wider than "no services" (rev, H5-0b-1 F2): the loader flags an
-- unknown label `unknown_trade` and skips it, so a project whose EVERY label was unknown loads with
-- no trade rows, and the "none at all" arm then puts it on every contractor's «تناسب خدماتي» —
-- where `matchesServices` matched it only for a contractor offering that label.
--
-- ## What changes
--
--   1. `requests.services_unmapped` — true for a project that named services and had none of them
--      map to a trade. The loader writes it (`load/requests.mjs`); nothing in the database can
--      recover it later, because the labels themselves are not stored — a database loaded before
--      this migration carries no marks, and a fresh load sets them. No production database exists
--      yet, so every real load comes after this.
--   2. `request_board` carries it, as its LAST column (a view can only grow at the end), and core's
--      trades clause keeps a marked project off the "none at all" arm. The unfiltered board and the
--      single-trade filter are unchanged: the first shows it, the second never matched it.
--   3. THE CUSTOMER'S EDIT CLEARS IT. D4 replaces a project's trades wholesale, so after an edit its
--      trades are exactly what the customer chose on this platform — none included — and the
--      project follows this platform's rule. The app gets UPDATE on this one column, written as
--      `false` by the edit's own statement. Not INSERT: a project is never born marked. A bug that
--      wrote `true` would narrow one project's reach on the trades filter and nothing else — no row
--      becomes readable, none leaves the board. `app_lock_cols` is NOT re-run for this: it revokes
--      the table's UPDATE and grants back everything unlisted, so a second call would reopen what
--      the first one closed.

ALTER TABLE requests ADD COLUMN services_unmapped boolean NOT NULL DEFAULT false;

GRANT UPDATE (services_unmapped) ON requests TO mokawlon_app;

-- The reporting login reads the board view, and a security_invoker view reads its base columns as
-- the caller — analytics is granted `requests` column by column (0040's `app_hide_cols`), so a column
-- added to the view without its grant makes the WHOLE view unreadable for it. 0305's test caught
-- exactly that. A data-quality mark, not a contact detail.
GRANT SELECT (services_unmapped) ON requests TO mokawlon_ro;

-- 0305's body, unchanged, plus the mark at the end. WITH (security_invoker) restated: a replace
-- without it resets the option, and the board would read as its owner.
CREATE OR REPLACE VIEW request_board WITH (security_invoker = true) AS
  SELECT r.id, r.slug,
         CASE WHEN request_details_visible(r.customer_id) THEN r.details END AS details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent,
         CASE WHEN request_details_visible(r.customer_id) THEN r.specs
              ELSE request_specs_without_text(r.specs) END AS specs,
         r.applications_count, r.published_at,
         CASE WHEN request_details_visible(r.customer_id) THEN r.search END AS search,
         r.customer_id,
         coalesce(v.views, 0) AS views,
         r.services_unmapped
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status = 'open' AND r.deleted_at IS NULL;
