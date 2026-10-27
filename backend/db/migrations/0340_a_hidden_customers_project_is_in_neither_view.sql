-- منصة مقاولون — a project whose customer is deleted or suspended is in neither project view, whoever reads it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `request_board` (the open board) and `request_shown` (D2, the closed tab, D8, the notification resolver, the
-- website's saved list) stated two of the public set's conditions, the status and `deleted_at`, and left the third,
-- the stored `owner_visible` flag (0309: the customer is neither deleted nor suspended), to row security.
-- `requests_board` admits a row that is past review and `owner_visible`, or the caller's own, or any row to an
-- elevated moderator. Read as nobody, that is the public set. D1 and D2 read as the caller (H5-0b-1, for the caller's
-- blocks), and as the caller the own arm admitted a hidden project to its customer and the moderator's arm every
-- hidden project to an elevated moderator. (The W-8b/W-8c review's N1, which measured the moderator's half.)
--
-- So both views now state the third condition themselves: `AND r.owner_visible`. Every status either view admits is
-- past review, so a row the view keeps is one the public arm admits, and whichever arm let the caller read the row,
-- the view answers what nobody would read. For a reader that is nobody nothing changes, since row security already
-- held the flag. No reader of either view wants a hidden project: D1, D2 (and the website's page), D8, the sitemap,
-- H12's resolver and the website's saved list (the W-8d review's F2). So the condition is held where every reader meets
-- it, whatever identity the reader asks as, and not in each reader, where moving one of them to the caller would have
-- reopened it with no test failing. `contractor_directory` keeps its flag as a column instead (0338): a contractor's
-- own page reads that view, and wants its own profile.
--
-- No door writes the flag: the account's triggers do, at a suspension or a deletion, and a suspension whose end date
-- has passed leaves it false until the worker's suspension_end_sweep ends it (0211) and the account's trigger
-- restores it. In that window a project is in neither view for anyone, its customer included. A suspended or deleted
-- caller is refused before any read (withActor, 0221), and the customer's own list (D10, «طلباتي») reads `requests`,
-- not these views.
--
-- 0318's columns in 0318's order, the same join, and the WHERE with one conjunct added. `CREATE OR REPLACE VIEW` does
-- not keep a view's options, so `security_invoker` is stated again (as 0318 did). A view that is `security_invoker`
-- is read with the reader's own grants on `requests`, and the WHERE now reads `requests.owner_visible`, so each login
-- that holds a view must hold that column or the view becomes unreadable to it: the app holds `requests` whole, and
-- `mokawlon_ro` was given the column by 0312. Its test reads each view as every login that holds it.
CREATE OR REPLACE VIEW request_board WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs,
         r.applications_count, r.published_at, r.search,
         r.customer_id,
         coalesce(v.views, 0) AS views,
         r.services_unmapped,
         r.poster_first_name
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status = 'open' AND r.deleted_at IS NULL AND r.owner_visible;

CREATE OR REPLACE VIEW request_shown WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs,
         r.applications_count, r.published_at, r.search,
         r.customer_id,
         coalesce(v.views, 0) AS views,
         r.services_unmapped,
         r.status,
         r.poster_first_name
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status IN ('open', 'closed', 'inProgress', 'completed') AND r.deleted_at IS NULL AND r.owner_visible;
