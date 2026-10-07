-- منصة مقاولون — the project board's indexes break a tie in the direction the board reads it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- D1 (`listRequests`), both tabs, orders by `published_at DESC, id DESC`, and D9 (`myRequests`) by
-- `posted_at DESC, id DESC`. Every index that serves them ended `… published_at DESC, id` or
-- `… posted_at DESC, id` — the id ASCENDING. Inside a run of equal timestamps the index gives
-- the ids in the opposite order to the one the page needs, so the plan is an Incremental Sort that
-- reads the WHOLE tie group before it can return a row of it, and the keyset's row comparison
-- `(published_at, id) < (k, kid)` can bound the scan on its first term only. This is 0218's defect,
-- in the gallery, repeated on the board.
--
-- AND THE LOADER MAKES THE TIE GROUP. `load/requests.mjs` gives every project with no readable date
-- the photographs' stand-in, `UNDATED_PHOTO_AT` (1 January 2000, Riyadh) — as `posted_at`, and as
-- `published_at` for every state the board shows (rev, OC-3 MEDIUM 1). So every undated project
-- shares one timestamp, the oldest on either tab, and a visitor walking to the end of a tab walks
-- into it.
--
-- Measured as mokawlon_app, a guest, with the board's blocks clause, a cursor bound as a value, 17
-- rows asked for; 20,000 closed-tab projects (15,000 distinct dates, 5,000 at the stand-in) and
-- 10,000 open ones (8,000 distinct, 2,000 at the stand-in), over 20 cities:
--
--                                      (…, id) as built          (…, id DESC)
--   closed tab, first page             18 rows, 29 buffers        17 rows, 19 buffers
--   closed tab, a page in the group    2,499 rows, 110 buffers    17 rows, 3 buffers
--   closed tab by city, in the group   152 rows, 85 buffers       17 rows, 14 buffers
--   open board, first page             18 rows, 29 buffers        17 rows, 19 buffers
--   open board, a page in the group    999 rows, 51 buffers       17 rows, 3 buffers
--   open board by city, in the group   67 rows, 44 buffers        17 rows, 10 buffers
--
-- No sort on the right, an Incremental Sort on every row on the left. "A page in the group" reads
-- every row of the group still ahead of it, so walking the whole group costs the square of its size;
-- matched, each page reads its own rows.
--
-- Two readers it neither helps nor hurts at that size, measured by rev on 30,000 projects with core's
-- own functions: D9 (one customer's projects, fifty at most, no keyset), 64 rows before and 63 after
-- at 3,334 projects; and the sitemap, which orders the open board the same way but asks for 5,000
-- of its 10,000 rows, so the planner reads the lot through a bitmap and sorts it, before and after.
--
-- It also made a plan test flip: 0317's "THE CLOSED TAB'S INDEXES ARE REACHABLE" went red at
-- OC-4's tree, the planner preferring a bitmap scan and a full sort to an index that could not give
-- it the order. Matched, the ordered scan has no sort to pay for.
--
-- ## What
--
-- The indexes change, not the queries, as 0218 did: the cursor's row comparison is right for
-- `DESC, DESC` as it stands. Same names, the same partial predicates, every reader unchanged:
--
--   requests_board               D1 open tab, and by region
--   requests_board_city          D1 open tab, by city
--   requests_board_closed        D1 closed tab, and by region
--   requests_board_closed_city   D1 closed tab, by city
--   requests_customer            D9 «طلباتي»; D3's duplicate check reads its leading columns as a
--                                range and is indifferent to the tiebreak; and the referencing side
--                                of requests.customer_id, which the change leaves where it was
--
-- NOT REBUILT: `requests_board_type` and `requests_board_urgent`. Nothing reads either — D1
-- filters neither a project type nor urgency — so their tiebreak orders nothing. schema-audit
-- already lists the urgent one as queried by nothing; the type one is not on that list only because
-- its predicate is the view's own. Whether either stays is IX-1b's question, with the other tables'.
--
-- The moderation queue, `requests_queue (posted_at, id)`, reads oldest first, `posted_at, id`, and
-- already agrees with itself.
--
-- Every database today is built from empty, so the rebuild meets no rows.

DROP INDEX requests_board;
CREATE INDEX requests_board ON requests (published_at DESC, id DESC)
  WHERE status = 'open' AND deleted_at IS NULL;

DROP INDEX requests_board_city;
CREATE INDEX requests_board_city ON requests (city_id, published_at DESC, id DESC)
  WHERE status = 'open' AND deleted_at IS NULL;

DROP INDEX requests_board_closed;
CREATE INDEX requests_board_closed ON requests (published_at DESC, id DESC)
  WHERE status IN ('closed', 'inProgress', 'completed') AND deleted_at IS NULL;

DROP INDEX requests_board_closed_city;
CREATE INDEX requests_board_closed_city ON requests (city_id, published_at DESC, id DESC)
  WHERE status IN ('closed', 'inProgress', 'completed') AND deleted_at IS NULL;

DROP INDEX requests_customer;
CREATE INDEX requests_customer ON requests (customer_id, posted_at DESC, id DESC);
