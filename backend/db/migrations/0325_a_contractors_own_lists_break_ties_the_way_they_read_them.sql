-- منصة مقاولون — a contractor's own quotes, and a contractor's reviews, break a tie the way they are read.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch IX-1c.
--
-- 0321's defect on three more lists. D19 (`myOffers`) orders `filed_at DESC, id DESC`, and C3
-- (`contractorReviews`) `written_at DESC, id DESC`. The indexes serving them kept the id ASCENDING, so
-- inside a run of equal times the index cannot give the page its order, and the plan sorts the run.
-- The run is certain, for the reason 0321 gives: the loader writes a row with no readable date at the
-- column's `DEFAULT now()`, in a load that is one transaction, so every such quote or review shares
-- the NEWEST instant, at the head of page one.
--
-- Measured as mokawlon_app through core's own functions (their SQL under EXPLAIN (ANALYZE, BUFFERS),
-- each case's second run), on one contractor with 20,000 quotes and 20,000 reviews, 3,000 of each at
-- one instant. Rows the index scan read, then buffers, before → after:
--   D19 my offers, first page                    3,001 rows,  9,134 buffers  →  21 rows, 117 buffers
--   D19 my offers, a page inside the run         2,000 rows,  6,113 buffers  →  21 rows, 118 buffers
--   D19 my offers approved, inside the run         200 rows,    694 buffers  →  21 rows, 121 buffers
--   C3 a contractor's reviews, first page        3,001 rows,  9,097 buffers  →  16 rows,  78 buffers
--   C3 a contractor's reviews, inside the run    2,000 rows,  6,079 buffers  →  16 rows,  77 buffers
-- Every page-level sort is gone; what remains in D19's plan sorts inside a quote's own row.
--
-- The same names and predicates; the queries are unchanged. `applications_mine` and `reviews_subject`
-- are also the referencing side of `applications.contractor_id` and `reviews.subject_id`, and their
-- leading column is where it was.
--
-- NOT HERE, measured on the same run:
-- * `accounts_created` and C1's directory. C1 does read it (row security does not stop it), but most of
--   its cost there is the accounts policy's own subplans, and the contractor sitemap reads the id
--   ascending on purpose. It needs its own measurement.
-- * The moderators' queues (reports, complaints, and the four boards'), which are IX-1d.
--
-- Every database today is built from empty, so the rebuild meets no rows.

DROP INDEX applications_mine;
CREATE INDEX applications_mine ON applications (contractor_id, filed_at DESC, id DESC);

DROP INDEX applications_mine_approved;
CREATE INDEX applications_mine_approved ON applications (contractor_id, filed_at DESC, id DESC)
  WHERE status = 'approved';

DROP INDEX reviews_subject;
CREATE INDEX reviews_subject ON reviews (subject_id, written_at DESC, id DESC) WHERE deleted_at IS NULL;
