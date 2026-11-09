-- منصة مقاولون — a publisher's waiting property adverts have an index of their own: the create's cap of five.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The parity sweep of 9 Nov (main2): the app stops a sixth property advert while five wait for review
-- (properties_cubit.dart `maxPendingPerUser = 5`, property_form_page.dart «لديك 5 إعلانات قيد المراجعة — انتظر
-- اعتمادها قبل إضافة المزيد»), on its own side. A client of the API is not the app: the site had no such cap, and
-- nothing behind either enforced one. Listings have had theirs since H4a, with its own index since 0297; this is
-- the same shape for properties, and core's createProperty now asks it.
--
-- THE QUERY (backend/core/src/property-write.ts, `PROPERTY_PENDING_CAP_SQL`, run by createProperty as the app role):
--   SELECT count(*) FROM (SELECT 1 FROM properties
--     WHERE owner_id = app_account_id() AND status = 'pending' AND deleted_at IS NULL
--     LIMIT 5) w
--
-- Equality on the owner over the live pending rows only, the predicate written verbatim so the planner can prove
-- the index serves the query; a write to an approved row never touches it. `properties_owner` is (owner_id,
-- posted_at DESC, id DESC) with no status, so without this the probe walks the publisher's whole catalogue to
-- count none waiting — what 0297 measured on listings. Measured as the app role in property-write.db.test.ts.
--
-- No tiebreak column: a count under a LIMIT, not a page (schema-audit's tiebreak rule is for keyset pages). Not a
-- duplicate of `properties_owner` or `properties_hidden_owner`: a different predicate is a different shape.

-- Up Migration

CREATE INDEX properties_owner_pending ON properties (owner_id)
  WHERE status = 'pending' AND deleted_at IS NULL;
