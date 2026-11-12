-- منصة مقاولون — S-G2: the reads that show a goods deal and a goods rating (0413 made them) get their indexes: the deal banner's two
-- lists and the ratings page's goods branch. Indexes only.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ONE PARTIAL INDEX PER STATE, as 0410 made them for a property and for the same reason: under row security a comparison on an
-- enum (`state = 'proposed'`) is not leakproof, so it never becomes an index condition and an index (taker_id, state, …) loses
-- its order; a partial index's predicate is still proven from the query's own qual.

-- Up Migration

-- THE QUERIES THESE SERVE (core/src/deal-tasks.ts, the goods branches of myDealTasks):
--   toAnswer: WHERE d.taker_id = app_account_id() AND d.state = 'proposed'  ORDER BY d.proposed_at DESC, d.id DESC LIMIT 10
--   toRate:   WHERE d.taker_id = app_account_id() AND d.state = 'confirmed' ORDER BY d.proposed_at DESC, d.id DESC LIMIT 10
CREATE INDEX listing_deals_taker_proposed ON listing_deals (taker_id, proposed_at DESC, id DESC) WHERE state = 'proposed';
CREATE INDEX listing_deals_taker_confirmed ON listing_deals (taker_id, proposed_at DESC, id DESC) WHERE state = 'confirmed';

-- THE QUERY THIS SERVES (core/src/ratings.ts, the goods branch of myRatings, as property_reviews_subject serves the property's):
--   WHERE r.subject_id = app_account_id() AND r.deleted_at IS NULL [AND (written_at, id) < cursor]
--   ORDER BY r.written_at DESC, r.id DESC LIMIT 21
CREATE INDEX listing_reviews_subject ON listing_reviews (subject_id, written_at DESC, id DESC) WHERE deleted_at IS NULL;
