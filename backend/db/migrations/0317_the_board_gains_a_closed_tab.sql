-- 0317 — the projects board gains a closed tab (OC-3: the owner, 29 September 2026, "add cloded tab").
--
-- The board was built open-only on purpose (0040: `request_board` is `status = 'open'`), and the
-- owner reversed that: beside the open projects, a tab of the closed ones («المغلقة»), in the app
-- and on the website. A closed project still takes no quote: the quote door asks for an open
-- project (D13, `trg_applications_gate`), and nothing here changes it.
--
-- «المغلقة» IS EVERY PUBLISHED PROJECT THAT IS NO LONGER OPEN: closed by its customer, under way
-- (`inProgress`), or finished (`completed`). That is the Firebase app's meaning
-- (`AskedServiceFilter.closed`: not awaiting review and not open). Decided by the implementing
-- session and recorded in docs/YOUR-STEPS.md, the owner's to overturn.
--
-- ONE VIEW FOR WHAT A VISITOR MAY OPEN: `request_shown` — open, closed, under way or finished; never
-- pending, rejected or deleted — with the board's columns and the project's status. The closed tab
-- reads it for the three closed states; D2 opens any project in it, since a closed project's page is
-- what the closed tab's card leads to; D8 counts a view of it; a notification's target resolves
-- through it. `request_board` stays the open board, and the sitemap keeps naming open projects only.
--
-- THE ROW POLICY ALREADY ADMITS THESE ROWS. `requests_board`'s public arm is `status NOT IN
-- ('pending','rejected') AND owner_visible`: a closed project's row was readable by anyone asking for
-- it by id; only the view kept it off the board. A deleted or suspended customer's project stays
-- hidden on this tab as on the open one (`owner_visible`, 0309).
--
-- THE SORT KEY CANNOT BE NULL. The tab sorts newest published first, keyset on (published_at, id).
-- `requests_check4` promised a `published_at` for open, inProgress and completed — not for closed,
-- which is why `listRequests` warned that widening the board to `closed` "would put NULLs into the
-- sort key and this predicate would drop rows silently". Every closed project was open first
-- (`request_set_open` closes only an open one; `account_delete` closes open ones), and the ETL writes
-- `published_at` for every published status, so the promise is widened to closed under a name that
-- says what it holds. The old definition is asserted before it is dropped by name.
--
-- GRANTS: the view's privileges are the default ones every view here gets, the same as
-- `request_board`'s (0317's test compares the two). It joins the view counts, so it is not
-- automatically updatable, and what it can be asked for is SELECT.

DO $$ BEGIN
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'requests'::regclass AND conname = 'requests_check4')
     IS DISTINCT FROM 'CHECK (((status <> ALL (ARRAY[''open''::request_status, ''inProgress''::request_status, ''completed''::request_status])) OR (published_at IS NOT NULL)))' THEN
    RAISE EXCEPTION 'requests_check4 is not the published-when-shown check 0317 widens';
  END IF;
END $$;
ALTER TABLE requests DROP CONSTRAINT requests_check4;
ALTER TABLE requests ADD CONSTRAINT requests_published_when_shown
  CHECK (status NOT IN ('open', 'closed', 'inProgress', 'completed') OR published_at IS NOT NULL);

CREATE VIEW request_shown WITH (security_invoker = true) AS
  SELECT r.id, r.slug, r.details,
         r.city_id, r.region_id, r.district_id,
         r.project_type_key, r.contract_scope, r.budget_min, r.budget_max,
         r.is_urgent, r.specs,
         r.applications_count, r.published_at, r.search,
         r.customer_id,
         coalesce(v.views, 0) AS views,
         r.services_unmapped,
         r.status
    FROM requests r
    LEFT JOIN content_view_counts v ON v.target = 'request' AND v.content_id = r.id
   WHERE r.status IN ('open', 'closed', 'inProgress', 'completed') AND r.deleted_at IS NULL;
COMMENT ON VIEW request_shown IS
  'Every project a visitor may open: open, closed, under way or finished (0317). The closed tab reads it for the three closed states; D2, D8 and the notification resolver read it whole. request_board stays the open board.';

-- D1's closed tab (`listRequests` with status 'closed'): newest published first, keyset on
-- (published_at, id).
CREATE INDEX requests_board_closed ON requests (published_at DESC, id)
  WHERE status IN ('closed', 'inProgress', 'completed') AND deleted_at IS NULL;
-- The same tab, filtered by city (`listRequests` with status 'closed' and `city`).
CREATE INDEX requests_board_closed_city ON requests (city_id, published_at DESC, id)
  WHERE status IN ('closed', 'inProgress', 'completed') AND deleted_at IS NULL;
