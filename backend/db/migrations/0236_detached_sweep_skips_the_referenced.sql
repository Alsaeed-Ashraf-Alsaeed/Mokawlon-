-- منصة مقاولون — the sweep never removes a picture something still points at.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 19c, low 2, measured: through the doors this is UNREACHABLE — clearing
-- and replacing both move `accounts.image_url` before they detach anything, so a detached row
-- is never the one an account points at. a0 could only produce it by detaching with owner SQL,
-- outside every door; the sweep then removed the row, the foreign key set `photo_upload_id`
-- to NULL, and `image_url` was left naming an object that had just been deleted.
--
-- That is an argument, not a guarantee, and the argument holds only while every writer
-- remembers the order. This closes it in the one place that cannot be forgotten: a row
-- something still references is not on the sweep's list at all. One index lookup per row
-- (`accounts_photo_upload`, 0235) on a list that is already bounded at 200.
--
-- It also makes the `ON DELETE SET NULL` on that foreign key unreachable in ordinary
-- operation, which is the point: it stays the last resort it was written to be.

-- Up Migration

CREATE OR REPLACE FUNCTION uploads_detached(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Deliberately shadowless, as in 0233 and 0235: the grant already refuses everyone but the
  -- worker, and this refuses a login nobody has invented yet. Do not delete it as dead code.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.object_key FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     -- Detached AND still pointed at is a contradiction the doors cannot produce. If one ever
     -- appears, the right answer is to leave the bytes alone: a picture that is being served
     -- beats a row that is tidy.
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
