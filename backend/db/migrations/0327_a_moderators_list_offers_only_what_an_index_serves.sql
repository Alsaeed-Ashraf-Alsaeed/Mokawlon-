-- منصة مقاولون — a moderator's list offers only the statuses an index serves.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch IX-1d, rev's LOW on it: 0326's indexes serve each queue's pending rows, but the routes took other
-- statuses too, and those had no index of their own. Each list now offers only what an index serves.
--
-- REPORTS (O2): resolved and dismissed are views a screen reads. The app's reports screen has them as tabs
-- beside pending, newest filed first and paged, which is O2's own order: `filed_at DESC, id DESC`, keyset on
-- the pair. Each now has its own index, as pending has `reports_queue`.
--
-- VERIFICATION (P4): verified and rejected read `verification_decided`, one index for both, in `decided_at`
-- order, so a page of the rarer status walked past every decision of the other: 20 rejected requests beside
-- 20,000 verified read all 20,020. Each status now has its own index, and `verification_decided` goes. No
-- screen reads P4's decided views today (both front ends read pending), and they stay: each is shaped as a
-- history is read, newest decided first and keyset-paged.
--
-- ONE INDEX PER STATUS, NOT ONE INDEX LEADING WITH IT. Both tables are under row security, and an enum's `=`
-- is not leakproof, so for the app role `status = $1` can never be an index condition: it cannot run before
-- the policy does. It can still prove a partial index's predicate, which is how `reports_queue` serves
-- pending. Measured: `(status, filed_at DESC, id DESC) WHERE status IN ('resolved', 'dismissed')` never
-- narrowed a read to the status asked for. A first page of either status read all 20,201 decided reports,
-- and a page inside the run the 18,699 past its cursor, of both statuses; each was then sorted.
--
-- THE ADVERT AND PROJECT QUEUES (G13, H10, I10, D20): their other statuses are WITHDRAWN, not indexed. Each
-- queue is oldest first and unpaged, at most fifty rows: right for a queue a moderator works through, and no
-- history at all, since an approved list could only ever show the fifty oldest approvals. The app's admin
-- screens show their history newest first and paged, so no screen could read these views as they were.
-- The routes now refuse any status but pending, and core writes `status = 'pending'` verbatim. 0326's header
-- says these four write `status = coalesce($1, 'pending')` and reach their indexes through the bound value;
-- that is no longer so. Each history view comes back in the shape its screen reads, with its own index, in
-- the batch that moves the admin screens to the API.
--
-- Measured as mokawlon_app, signed in as an elevated moderator, through core's own functions: the statement
-- that reads the list's table, under EXPLAIN (ANALYZE, BUFFERS), each case's second run, on vacuumed tables,
-- each arm run twice with the same result. At rev's ratio, 20,000 decided beside 20 pending: 20,000 resolved
-- reports, 3,000 of them at one filing instant, beside 200 dismissed and 20 pending; 20,000 verified
-- requests, 3,000 of them decided at LB-2a's stand-in, beside 20 rejected and 20 pending. The database was a
-- copy of the gate's, which held three rows the suites leave behind: a pending and a dismissed report, both
-- filed after the run, and a pending verification request. So a first page of reports reads two rows more
-- than the fixture holds, and each control 21 rather than 20. Rows the scan read, then buffers, before → after:
--   O2 resolved, first page              20,222 rows, 61,035 buffers  →  21 rows,  66 buffers
--   O2 resolved, inside the run          18,719 rows, 56,667 buffers  →  21 rows,  66 buffers
--   O2 dismissed, first page             20,222 rows, 61,035 buffers  →  21 rows,  66 buffers
--   P4 rejected, first page              20,020 rows, 77,406 buffers  →  20 rows, 244 buffers
--   P4 verified, first page                  21 rows,    277 buffers  →  21 rows, 277 buffers
--   P4 verified, inside the stand-in run     21 rows,    258 buffers  →  21 rows, 257 buffers
--   O2 and P4 pending (the controls)         21 rows, 66 and 257 buffers     unchanged
-- O2's first pages were a sequential scan of every report, and its page inside the run a bitmap scan of the
-- 18,719 past the cursor, each then sorted. The rejected page reads 20 rows because 20 is every rejected
-- request there is.
--
-- NOT HERE, for the batch that moves the admin screens: the reports screen's «الكل» tab (every status).
--
-- Q7 is the one list that takes a view no partial index names, by design (0282): `open=false`, the closed
-- complaints, reads `complaints_registered`, the whole register in its order, with the closed statuses a
-- filter. Open complaints are bounded by the SLA, so the closed dominate and the filter discards few. Its open
-- view reads `complaints_open`, and the view that names neither, every complaint, the register's index.
--
-- Every database today is built from empty, so the builds meet no rows.

-- O2's resolved view: `reportQueue`, `r.status = $1` bound to 'resolved', ORDER BY filed_at DESC, id DESC.
CREATE INDEX reports_resolved ON reports (filed_at DESC, id DESC) WHERE status = 'resolved';
-- O2's dismissed view: the same query, bound to 'dismissed'.
CREATE INDEX reports_dismissed ON reports (filed_at DESC, id DESC) WHERE status = 'dismissed';

-- P4's verified view: `verificationQueue`, `q.status = $4` bound to 'verified', beside `q.decided_at IS NOT
-- NULL`, ORDER BY decided_at DESC, account_id DESC.
CREATE INDEX verification_verified ON verification_requests (decided_at DESC, account_id DESC)
  WHERE status = 'verified';
-- P4's rejected view: the same query, bound to 'rejected'.
CREATE INDEX verification_rejected ON verification_requests (decided_at DESC, account_id DESC)
  WHERE status = 'rejected';
DROP INDEX verification_decided;
