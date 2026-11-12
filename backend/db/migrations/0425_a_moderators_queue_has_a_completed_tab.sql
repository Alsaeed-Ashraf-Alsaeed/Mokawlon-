-- منصة مقاولون — a moderator's property and goods queues get «المكتملة»: an advert that was sold or rented is no longer «منشورة».
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Owner, 12 Nov 2026, first-hand: «I noticed that the admin gets the closed or sold properties as published, you have to fix this»,
-- then «add completed section». G5's history (0379, core/src/queue-history.ts) read «المنشورة» as `status = 'approved'`, and an
-- approved advert keeps that status when its deal closes (a property's deal_status 'closed', a good's 'sold'): the moderator saw an
-- advert nobody can take any more filed as on the board. Now, for the two kinds that have a deal:
--   «المنشورة»  approved AND the deal NOT done      (properties: deal_status <> 'closed'; listings: deal_status <> 'sold')
--   «المكتملة»  approved AND the deal done          (properties: deal_status = 'closed';  listings: deal_status = 'sold')
-- «المرفوضة» and «الكل» are unchanged, and so are the sponsored adverts' and the projects' queues: an advert of the sponsored kind
-- has no deal, and a project's own statuses already keep a finished one out of «المنشورة» (`open` only).
--
-- WHY THE INDEXES CHANGE AND NOT ONLY THE QUERY. 0379 says it: under row security an enum's `=` (and `<>`) is not leakproof, so a
-- status reaches an index only by proving a partial index's predicate from a literal in the query. A deal condition added to the
-- query alone would be a filter applied after the policy, row by row, over every approved advert ever closed — the set that only
-- grows. So each tab has its own partial index again, its predicate the tab's whole condition, and the query writes the same
-- literals (queue-history.ts's TABLES).
--
-- THE QUERIES THESE SERVE (queue-history.ts historyPage, newest changed first, keyset on (updated_at, id)):
--   «المنشورة»  WHERE deleted_at IS NULL AND status = 'approved' AND deal_status <> '<done>' ORDER BY updated_at DESC, id DESC
--   «المكتملة»  WHERE deleted_at IS NULL AND status = 'approved' AND deal_status =  '<done>' ORDER BY updated_at DESC, id DESC
-- The published index is dropped and made again under the same name, so every reader that names it (the plan tests) still does.

-- Up Migration

DROP INDEX properties_history_published;
CREATE INDEX properties_history_published ON properties (updated_at DESC, id DESC)
  WHERE status = 'approved' AND deal_status <> 'closed' AND deleted_at IS NULL;
CREATE INDEX properties_history_completed ON properties (updated_at DESC, id DESC)
  WHERE status = 'approved' AND deal_status = 'closed' AND deleted_at IS NULL;

DROP INDEX listings_history_published;
CREATE INDEX listings_history_published ON listings (updated_at DESC, id DESC)
  WHERE status = 'approved' AND deal_status <> 'sold' AND deleted_at IS NULL;
CREATE INDEX listings_history_completed ON listings (updated_at DESC, id DESC)
  WHERE status = 'approved' AND deal_status = 'sold' AND deleted_at IS NULL;
