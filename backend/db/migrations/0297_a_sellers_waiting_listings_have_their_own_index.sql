-- منصة مقاولون — a seller's waiting listings have an index of their own (H4a follow-up).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H4a-1 (mokawlon-c8's audit of H4a).
--
-- THE QUERY (backend/core/src/listing-write.ts, `PENDING_CAP_SQL`, run by createListing as the
-- app role):
--   SELECT count(*) FROM (SELECT 1 FROM listings
--     WHERE owner_id = app_account_id() AND status = 'pending' AND deleted_at IS NULL
--     LIMIT 10) w
--
-- H4a said this was "one probe of listings_owner, ten rows at most". It was not. A LIMIT bounds
-- the rows RETURNED, not the rows EXAMINED, and no index carried the query's shape:
-- `listings_owner` is (owner_id, posted_at DESC, id) with no status, and `listings_queue` is
-- status-partial with no owner. So the probe walked the seller's whole catalogue to find its
-- pending rows. Measured at 5,300 listings: a seller with 300 approved and none waiting cost 300
-- rows removed by filter and 21 buffers to answer zero — on every create, for as long as they
-- sell, while the claim said ten.
--
-- This index IS the query's shape: equality on the owner over the live pending rows only,
-- mirroring `listings_queue`'s partial predicate so a write to an approved row never touches it.
-- Measured after, as the app role (the role that runs it — an index the owner's plan uses can be
-- one the app role's cannot, see backend/api/test/listing-write.db.test.ts): the seller with none
-- waiting examines no row, and one with twelve waiting examines ten. That is what "ten rows at
-- most" now means.
--
-- No tiebreak column: this is a count under a LIMIT, not a page, and schema-audit's tiebreak rule
-- is for the ordered indexes keyset pages read. Not a duplicate of `listings_owner`: a different
-- predicate is a different shape, and the audit compares shapes whole.

-- Up Migration

CREATE INDEX listings_owner_pending ON listings (owner_id)
  WHERE status = 'pending' AND deleted_at IS NULL;
