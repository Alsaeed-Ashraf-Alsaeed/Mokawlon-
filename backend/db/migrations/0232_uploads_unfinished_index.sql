-- منصة مقاولون — the sweep's index: only the rows the sweep can ever want.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0` measured what 0231 left open, on 60,000 uploads with 1,200 unfinished
-- (1,170 past the hour):
--
--   as it was  — Seq Scan, 1,201 buffers, 3.3 ms, "Rows Removed by Filter: 58,830"
--   with this  — Index Scan,  202 buffers, 0.74 ms; the index is 64 kB against a 9.6 MB table
--
-- The gap grows without limit, and that is the point rather than the milliseconds: a COMPLETED
-- upload is never deleted (it is somebody's photo), so the table only grows, while the set the
-- sweep wants stays small. A partial index over `completed_at IS NULL` is the shape the boards
-- already use for the same reason — the rows that leave the predicate leave the index.

-- Up Migration

-- Serves `uploads_stale()` (0231): the worker's
--   SELECT id, object_key FROM uploads
--    WHERE completed_at IS NULL AND created_at < now() - interval '1 hour'
--    ORDER BY created_at, id LIMIT …
-- Column order is the sort, and it ends in `id` so a batch boundary neither skips nor repeats.
CREATE INDEX uploads_unfinished ON uploads (created_at, id) WHERE completed_at IS NULL;
