-- منصة مقاولون — G5: a moderator's four queues read their history (published, rejected, all), newest first, paged.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The old app's admin screens showed every status, with «الكل» «قيد المراجعة» «المنشورة» «المرفوضة» (phone's G5,
-- owner 6 Nov: "do all of them"). The queues read pending alone, oldest first and unpaged (0327), because that order is
-- no history. The history is its own order — updated_at DESC, id DESC, keyset-paged (core's queue-history.ts) — and
-- these are its indexes, three per table: «الكل» over every row, and «المنشورة» and «المرفوضة» each a partial index
-- naming its status. One index led by `status` would not do: under row security an enum's `=` is not leakproof, so a
-- status reaches an index only by proving a predicate (0327's rule, which api/test/admin-lists.db.test.ts holds).
-- Partial on deleted_at IS NULL, as every queue read is.

-- Up Migration

-- Q: core historyPage(…, 'all') — «الكل».
CREATE INDEX listings_history ON listings (updated_at DESC, id DESC) WHERE deleted_at IS NULL;
-- Q: core historyPage(…, 'published') — «المنشورة».
CREATE INDEX listings_history_published ON listings (updated_at DESC, id DESC) WHERE status = 'approved' AND deleted_at IS NULL;
-- Q: core historyPage(…, 'rejected') — «المرفوضة».
CREATE INDEX listings_history_rejected ON listings (updated_at DESC, id DESC) WHERE status = 'rejected' AND deleted_at IS NULL;

-- Q: as above, over properties.
CREATE INDEX properties_history ON properties (updated_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX properties_history_published ON properties (updated_at DESC, id DESC) WHERE status = 'approved' AND deleted_at IS NULL;
CREATE INDEX properties_history_rejected ON properties (updated_at DESC, id DESC) WHERE status = 'rejected' AND deleted_at IS NULL;

-- Q: as above, over sponsored_ads.
CREATE INDEX sponsored_ads_history ON sponsored_ads (updated_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX sponsored_ads_history_published ON sponsored_ads (updated_at DESC, id DESC) WHERE status = 'approved' AND deleted_at IS NULL;
CREATE INDEX sponsored_ads_history_rejected ON sponsored_ads (updated_at DESC, id DESC) WHERE status = 'rejected' AND deleted_at IS NULL;

-- Q: as above, over requests; «المنشورة» there is open.
CREATE INDEX requests_history ON requests (updated_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX requests_history_published ON requests (updated_at DESC, id DESC) WHERE status = 'open' AND deleted_at IS NULL;
CREATE INDEX requests_history_rejected ON requests (updated_at DESC, id DESC) WHERE status = 'rejected' AND deleted_at IS NULL;
