-- منصة مقاولون — the moderators' queues read a page, not every row before it.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch IX-1d.
--
-- Two defects in the indexes under the moderators' queues.
--
-- THE TIEBREAK, 0325's defect on four more. O2 (`reportQueue`) orders `filed_at DESC, id DESC`; Q7
-- (`complaintQueue`) orders `registered_at DESC, id DESC`, with its open filter and without; and P4's
-- decided half (`verificationQueue`) orders `decided_at DESC, account_id DESC`. `reports_queue`,
-- `complaints_open`, `complaints_registered` and `verification_decided` kept the tiebreak ascending,
-- so inside a run of equal times the plan sorts the whole run. The loader makes such runs: an undated
-- report or complaint at the load's `now()`, and a decided verification request with no decision time
-- at its submission time, or 1 January 2000 (LB-2a).
--
-- THE WRONG COLUMN. G13, H10 and I10 (`propertyQueue`, `listingQueue`, `adQueue`) order the pending
-- queue by `updated_at, id`: an owner's edit sends an advert back to pending, so the queue runs in the
-- order adverts entered it. `properties_queue`, `listings_queue` and `sponsored_ads_queue` were on
-- `posted_at`, which no reader orders pending adverts by, so the planner read every pending row and
-- sorted them. D20 (`requestQueue`) orders by `posted_at, id`, and `requests_queue` matches it: not
-- touched here.
--
-- Measured as mokawlon_app, signed in as an elevated moderator, through core's own functions: the
-- statement that reads the queue's table, under EXPLAIN (ANALYZE, BUFFERS), each case's second run. At
-- 20,000 rows per queue, with 3,000 of them at one instant where the queue is keyset-paged, and a register
-- with one complaint in twenty open, as one that has run for a while. Rows the scan read, then buffers,
-- before → after:
--   O2 reports pending, first page         3,002 rows,  9,023 buffers  →  21 rows,  66 buffers
--   O2 reports pending, inside the run     2,000 rows,  6,017 buffers  →  21 rows,  66 buffers
--   Q7 complaints open, first page           151 rows,    456 buffers  →  21 rows,  66 buffers
--   Q7 complaints open, inside the run       100 rows,    303 buffers  →  21 rows,  66 buffers
--   Q7 complaints, all, first page         3,001 rows,  9,020 buffers  →  21 rows,  66 buffers
--   Q7 complaints, all, inside the run     2,000 rows,  6,017 buffers  →  21 rows,  66 buffers
--   P4 rejected requests, first page       3,001 rows, 36,091 buffers  →  21 rows, 262 buffers
--   P4 rejected requests, inside the run   2,000 rows, 24,061 buffers  →  21 rows, 262 buffers
--   G13 properties pending                20,000 rows, 60,703 buffers  →  25 rows, 114 buffers
--   H10 listings pending                  20,000 rows, 60,652 buffers  →  25 rows, 139 buffers
--   I10 adverts pending                   20,000 rows, 60,576 buffers  →  25 rows, 164 buffers
--   D20 projects pending (the control)        25 rows,    164 buffers     unchanged
-- The open queue sorted only the run's open complaints, 150 of them. A register where every complaint is
-- open is the wrong instrument for it: the full index then serves the open queue at the partial one's
-- cost, and the planner takes either. The three advert queues were sequential scans. The queues' own
-- queries are unchanged: G13, H10, I10 and D20 write `status = coalesce($1, 'pending')`, which core's
-- unnamed statements plan with the value bound, so the partial predicate is matched (0326's test asserts
-- the index each one reads).
--
-- AND TWO DROPPED: `requests_board_type` and `requests_board_urgent`. No query reads them: D1 filters
-- neither a project's type nor its urgency (0319 left them; rev, IX-1b). Each was a write on every
-- project.
--
-- NOT HERE: the per-party lists that order the same way (`reports_against`, `complaints_by_phone`,
-- `complaints_against`) are bounded by one party's rows; C1 and `accounts_created` need their own batch.
--
-- Every database today is built from empty, so the rebuilds meet no rows.

DROP INDEX reports_queue;
CREATE INDEX reports_queue ON reports (filed_at DESC, id DESC) WHERE status = 'pending';

DROP INDEX complaints_open;
CREATE INDEX complaints_open ON complaints (registered_at DESC, id DESC)
  WHERE status IN ('received', 'inReview', 'awaitingComplainant', 'appealed');

DROP INDEX complaints_registered;
CREATE INDEX complaints_registered ON complaints (registered_at DESC, id DESC);

DROP INDEX verification_decided;
CREATE INDEX verification_decided ON verification_requests (decided_at DESC, account_id DESC)
  WHERE decided_at IS NOT NULL;

DROP INDEX properties_queue;
CREATE INDEX properties_queue ON properties (updated_at, id) WHERE status = 'pending';

DROP INDEX listings_queue;
CREATE INDEX listings_queue ON listings (updated_at, id) WHERE status = 'pending';

DROP INDEX sponsored_ads_queue;
CREATE INDEX sponsored_ads_queue ON sponsored_ads (updated_at, id) WHERE status = 'pending';

DROP INDEX requests_board_type;
DROP INDEX requests_board_urgent;
