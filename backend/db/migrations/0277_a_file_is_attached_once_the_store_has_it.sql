-- Up Migration

-- 0277 — batch 44 (Q6): a complainant's file is attached once the store has it.
--
-- Elsaid's decision (2026-09-23): evidence is a PRESIGNED PUT like every other upload — the
-- plan's "server-side put" and the base64 JSON both clients send today are not built. The
-- seam's rule stands: the API never takes bytes. So a file has two moments, as an upload
-- does (0230–0234): `complaint_attach` MINTS the row and its key for a size and a type, the
-- API signs a PUT bound to exactly those, the client sends the bytes to the store, and
-- `complaint_evidence_complete` marks the row once the API has asked the store what arrived
-- and it matches. Nothing is listed, and no stage is written, until then.
--
-- What changes on the table, and why each is safe for a register:
--   * `completed_at` — NULL is "signed, not there yet". Every row that exists before this
--     migration IS there (the ETL loads files Firebase stored), so they are stamped with
--     their own `at`, under the append-only trigger disabled for that one statement.
--   * the append-only guard learns two exceptions and nothing else: an UPDATE that sets
--     `completed_at` from NULL and changes nothing else, and a DELETE of a row that never
--     completed (a signature nobody finished is not evidence). A completed row is as
--     immutable as before.
--   * the ordinal is the SMALLEST FREE one in 1..5, not max+1: a swept signature frees its
--     number, and max+1 after "delete then add" walks past the CHECK (a lesson from 0248).
--
-- The sweep (worker only, like uploads_stale/upload_forget): a row not completed within an
-- hour is listed with its key, the worker removes the object, then forgets the row.

ALTER TABLE complaint_evidence ADD COLUMN completed_at timestamptz;
COMMENT ON COLUMN complaint_evidence.completed_at IS
  'When the API confirmed the store holds the bytes the row was signed for; NULL while the signature is unfinished (0277). Only completed rows are evidence.';
ALTER TABLE complaint_evidence DISABLE TRIGGER complaint_evidence_append_only;
UPDATE complaint_evidence SET completed_at = at WHERE completed_at IS NULL;
ALTER TABLE complaint_evidence ENABLE TRIGGER complaint_evidence_append_only;
GRANT SELECT (completed_at) ON complaint_evidence TO mokawlon_ro;

CREATE OR REPLACE FUNCTION complaint_evidence_change_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.completed_at IS NULL THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'evidence the register holds is not removed' USING ERRCODE = '42501', CONSTRAINT = 'evidence_kept';
  END IF;
  -- The one UPDATE: completion, and nothing else moves.
  IF OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL
     AND NEW.complaint_id = OLD.complaint_id AND NEW.ordinal = OLD.ordinal AND NEW.object_path = OLD.object_path
     AND NEW.name = OLD.name AND NEW.content_type = OLD.content_type AND NEW.bytes = OLD.bytes AND NEW.at = OLD.at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'evidence is completed once and otherwise a record' USING ERRCODE = '42501', CONSTRAINT = 'evidence_record';
END $$;
DROP TRIGGER complaint_evidence_append_only ON complaint_evidence;
CREATE TRIGGER complaint_evidence_append_only BEFORE DELETE OR UPDATE ON complaint_evidence
  FOR EACH ROW EXECUTE FUNCTION complaint_evidence_change_guard();

-- Mint: the row and its key, for a size and a type; no stage yet. Raises as 0275 named them.
CREATE OR REPLACE FUNCTION complaint_attach(p_case text, p_phone text, p_name text, p_content_type text, p_bytes bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; n int; ext text; key text; v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  IF NOT ((SELECT is_open FROM complaint_statuses WHERE status = c.status)
          OR (c.closed_at IS NOT NULL AND c.status <> 'withdrawn'
              AND now() - c.closed_at <= complaint_appeal_window())) THEN
    RAISE EXCEPTION 'this case is closed' USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
  END IF;
  -- The smallest free number, pending rows included: a signature holds its number until it
  -- completes or the sweep lets it go.
  SELECT min(g) INTO n FROM generate_series(1, 5) g
   WHERE NOT EXISTS (SELECT 1 FROM complaint_evidence e WHERE e.complaint_id = c.id AND e.ordinal = g);
  IF n IS NULL THEN
    RAISE EXCEPTION 'a case holds five files at most' USING ERRCODE = '23514', CONSTRAINT = 'too_many_files';
  END IF;
  ext := CASE p_content_type WHEN 'application/pdf' THEN 'pdf'
                             WHEN 'image/png'  THEN 'png'
                             WHEN 'image/webp' THEN 'webp'
                             WHEN 'image/jpeg' THEN 'jpg' END;
  IF ext IS NULL THEN
    RAISE EXCEPTION 'a file is a PDF, PNG, WebP or JPEG' USING ERRCODE = '23514', CONSTRAINT = 'unsupported_type';
  END IF;
  key := 'evidence/' || c.case_number || '/' || n || '.' || ext;
  INSERT INTO complaint_evidence (complaint_id, ordinal, object_path, name, content_type, bytes)
  VALUES (c.id, n, key,
          coalesce(nullif(left(btrim(coalesce(p_name, '')), 120), ''), 'مرفق ' || n),
          p_content_type, p_bytes);
  RETURN key;
END $$;

-- What was signed, for the API to ask the store about. A wrong pair, or no such row, reads
-- NOTHING — no row — the same nothing every pair-keyed reader answers.
CREATE FUNCTION complaint_evidence_completing(p_case text, p_phone text, p_ordinal int)
RETURNS TABLE(outcome text, object_path text, bytes bigint, content_type text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN e.completed_at IS NULL THEN 'pending' ELSE 'done' END, e.object_path, e.bytes, e.content_type
    FROM complaint_evidence e
   WHERE e.complaint_id = complaint_open(p_case, p_phone) AND e.ordinal = p_ordinal
$$;

-- The store has it: the row completes and the stage is written. `mismatch` leaves the row
-- pending for the sweep — what arrived is not what was signed, and it is not listed. A wrong
-- pair, or no such row, answers NULL: nothing.
CREATE FUNCTION complaint_evidence_complete(p_case text, p_phone text, p_ordinal int, p_bytes bigint, p_content_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e complaint_evidence%ROWTYPE; v_id uuid := complaint_open(p_case, p_phone); v_status complaint_status;
BEGIN
  IF v_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO e FROM complaint_evidence WHERE complaint_id = v_id AND ordinal = p_ordinal FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF e.completed_at IS NOT NULL THEN RETURN 'done'; END IF;
  IF p_bytes IS DISTINCT FROM e.bytes OR lower(p_content_type) IS DISTINCT FROM e.content_type THEN RETURN 'mismatch'; END IF;
  UPDATE complaint_evidence SET completed_at = now() WHERE complaint_id = v_id AND ordinal = p_ordinal;
  SELECT status INTO v_status FROM complaints WHERE id = v_id;
  PERFORM complaint_stage(v_id, v_status, 'none', 'complainant', 'أرفق مقدم الشكوى مستنداً.', true);
  RETURN 'completed';
END $$;

-- Only what completed is evidence, listed at the moment it completed.
CREATE OR REPLACE FUNCTION complaint_track_evidence(p_case text, p_phone text)
RETURNS TABLE(ordinal int, name text, at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.ordinal::int, e.name, e.completed_at
    FROM complaint_evidence e
   WHERE e.complaint_id = complaint_open(p_case, p_phone) AND e.completed_at IS NOT NULL
   ORDER BY e.ordinal
$$;

-- The sweep, the worker's: signatures nobody finished within an hour, then forgotten.
CREATE FUNCTION complaint_evidence_stale(p_limit int DEFAULT 200)
RETURNS TABLE(complaint_id uuid, ordinal int, object_path text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT e.complaint_id, e.ordinal::int, e.object_path FROM complaint_evidence e
     WHERE e.completed_at IS NULL AND e.at < now() - interval '1 hour'
     ORDER BY e.at LIMIT greatest(coalesce(p_limit, 200), 1);
END $$;

CREATE FUNCTION complaint_evidence_forget(p_complaint uuid, p_ordinal int)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  DELETE FROM complaint_evidence WHERE complaint_id = p_complaint AND ordinal = p_ordinal AND completed_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION complaint_attach(text, text, text, text, bigint), complaint_evidence_completing(text, text, int),
  complaint_evidence_complete(text, text, int, bigint, text), complaint_track_evidence(text, text)
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_attach(text, text, text, text, bigint), complaint_evidence_completing(text, text, int),
  complaint_evidence_complete(text, text, int, bigint, text), complaint_track_evidence(text, text)
  TO mokawlon_app;
REVOKE ALL ON FUNCTION complaint_evidence_stale(int), complaint_evidence_forget(uuid, int), complaint_evidence_change_guard()
  FROM PUBLIC, mokawlon_ro, mokawlon_app;
GRANT EXECUTE ON FUNCTION complaint_evidence_stale(int), complaint_evidence_forget(uuid, int) TO mokawlon_worker;
