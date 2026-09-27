-- منصة مقاولون — «مقبولة» in «عروضي» reads a contractor's approved quotes from their own index.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## The query
--
-- D19, `myOffers` (backend/core/src/application-read.ts), with `status=approved`:
--
--   WHERE a.contractor_id = app_account_id() AND a.status = 'approved'
--   ORDER BY a.filed_at DESC, a.id DESC LIMIT n
--
-- ## Why
--
-- `applications_mine (contractor_id, filed_at DESC, id)` serves «الكل» and «قيد المراجعة»: dense,
-- so the first page comes from the first entries walked. «مقبولة» is sparse by nature — a project
-- hires once, so a busy contractor's approved quotes are a handful among thousands — and the same
-- walk reads every quote until it has found a page. Measured as `mokawlon_app`, one contractor with
-- 3,000 quotes, 30 of them approved: the walk examined 2,200 entries and discarded 2,178 for a page
-- of 21; rev measured 2,061 buffers on a fuller database, and 209 with this index.
--
-- Partial on the one sparse status the app asks for. Ends in `id`, the keyset's tiebreak. The
-- predicate is an equality on a stored enum, which row security does not keep off an index.

CREATE INDEX applications_mine_approved ON applications (contractor_id, filed_at DESC, id)
  WHERE status = 'approved';
