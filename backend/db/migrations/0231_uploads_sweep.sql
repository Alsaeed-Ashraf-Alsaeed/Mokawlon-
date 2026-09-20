-- منصة مقاولون — a signature nobody finished is swept, object and row.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 19a: a client holds a signed PUT before `upload_complete` runs, so an
-- object can land and be refused — wrong size, wrong type, or simply never completed. 0230
-- left both the row and the object for ever: 4 of 8 rows were incomplete after a0's probe
-- run. That is what turns a refused upload into storage somebody else pays for.
--
-- So the worker sweeps them, and the order is the only part that matters: the OBJECT goes
-- first, then the row. A row deleted before its object is a key nobody remembers, and the
-- object is then unreachable for ever; an object deleted before its row leaves a row whose
-- next sweep deletes nothing, which is harmless.
--
--   `uploads_stale(limit)`  — the worker's list: signatures older than an hour that never
--                             completed. An hour, not a minute: a client on a Saudi mobile
--                             network uploading 8 MB is not abandoned at minute two.
--   `upload_forget(id)`     — the row, once its object is gone.
--
-- A COMPLETED upload is never swept here. It belongs to whatever attached it (a profile
-- photo, a document), and deleting those objects is that feature's business — and, for a
-- deleted account, the purge the plan gives the outbox, which is not built.

-- Up Migration

CREATE FUNCTION uploads_stale(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.object_key FROM uploads u
   WHERE u.completed_at IS NULL AND u.created_at < now() - interval '1 hour'
   ORDER BY u.created_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

CREATE FUNCTION upload_forget(p_id uuid) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE gone int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'an upload id is required' USING ERRCODE = '22023';
  END IF;
  -- Incomplete only: a completed upload is somebody's photo, not litter.
  DELETE FROM uploads WHERE id = p_id AND completed_at IS NULL;
  GET DIAGNOSTICS gone = ROW_COUNT;
  RETURN gone;
END $$;

-- The worker's alone: the app signs and completes, and sweeps nothing.
REVOKE ALL ON FUNCTION uploads_stale(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
REVOKE ALL ON FUNCTION upload_forget(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_stale(int) TO mokawlon_worker;
GRANT EXECUTE ON FUNCTION upload_forget(uuid) TO mokawlon_worker;
