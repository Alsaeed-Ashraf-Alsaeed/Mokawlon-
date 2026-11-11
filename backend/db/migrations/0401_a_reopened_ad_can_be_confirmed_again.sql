-- منصة مقاولون — a fix to S-A (0396): an ad that was reopened after a confirmed deal can be confirmed again.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- FOUND BY THE AUTHOR'S OWN PROBE ON 11 NOV 2026, after 0396 had been audited by three sessions and pushed. 0396 made
-- `property_deals_one_confirmed` (one CONFIRMED deal per ad) a unique index, and its header said that an owner who reopens a closed ad
-- (G9: deal_status back to available) "starts a new proposal, not this one". The proposal was accepted, and when the person named
-- said yes the UPDATE to 'confirmed' in property_deal_answer threw 23505 on that index: HTTP 500 on POST /api/v1/deals/:id/answer,
-- and a deal that could never be confirmed. Probe on origin 189cb8ab: deals ['confirmed', 'proposed'], answer threw
-- 23505 property_deals_one_confirmed.
--
-- THE INDEX WAS NEVER THE GUARD. What stops a closed ad being confirmed a second time is that property_deal_answer refuses an ad that
-- is not in `properties_live` (a closed ad is not; it becomes live again only when the owner reopens it), and that only ONE proposal
-- is open per ad (`property_deals_one_open`, kept). So the confirmed deals of one ad now accumulate in its history, one for each time
-- it was sold and reopened, and each carries its own rating (0402).
--
-- Nothing else named the index: no ON CONFLICT ON CONSTRAINT, no catch that mapped its 23505 to a reason (grepped over backend/db,
-- core and api). Only 0396's own test did, and that test now asserts the opposite.

-- Up Migration

DROP INDEX property_deals_one_confirmed;
