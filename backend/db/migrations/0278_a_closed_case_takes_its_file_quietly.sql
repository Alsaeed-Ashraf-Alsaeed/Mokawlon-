-- Up Migration

-- 0278 — batch 44 fixes (mokawlon-c8): the finish door asks whether the case is closed, and
-- the change guard compares the row.
--
-- 1. THE TWO HALVES OF ONE ACTION DISAGREED. `complaint_attach` refuses a closed case
--    (`case_closed`, with the appeal-window carve-out) and `complaint_evidence_complete`
--    asked nothing about the case: a signature minted while the case was open could be
--    finished after it was withdrawn, and the finish wrote a PUBLIC stage — «أرفق مقدم
--    الشكوى مستنداً» — after the withdrawal line, on a regulator-facing register. c8 built
--    it. The decision (mine, on c8's suggestion, 2026-09-23): the row still completes — the
--    bytes are in the store and refusing would leave an orphan for the sweep — and the stage
--    is written INTERNAL when the case no longer takes evidence, by the SAME predicate the
--    mint door uses. The register stays accurate; a closed case gains no complainant-facing
--    line; the two doors answer the same question the same way.
--
-- 2. THE GUARD LISTED SEVEN COLUMN NAMES. All eight columns were covered today, so it was
--    latent — and c8 demonstrated it anyway: a column added tomorrow would be writable in
--    the one UPDATE the guard admits. Now the whole row is compared minus `completed_at`,
--    so a new column is compared the day it exists.

-- The one question, asked once: does this case still take evidence?
CREATE FUNCTION complaint_takes_evidence(p_case uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (SELECT s.is_open FROM complaint_statuses s WHERE s.status = c.status)
      OR (c.closed_at IS NOT NULL AND c.status <> 'withdrawn' AND now() - c.closed_at <= complaint_appeal_window())
    FROM complaints c WHERE c.id = p_case
$$;
REVOKE ALL ON FUNCTION complaint_takes_evidence(uuid) FROM PUBLIC, mokawlon_ro, mokawlon_worker, mokawlon_app;

CREATE OR REPLACE FUNCTION complaint_evidence_change_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN coalesce(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.completed_at IS NULL THEN RETURN OLD; END IF;
    RAISE EXCEPTION 'evidence the register holds is not removed' USING ERRCODE = '42501', CONSTRAINT = 'evidence_kept';
  END IF;
  -- The one UPDATE: completion, and nothing else moves — the WHOLE row, so a column added
  -- later is compared the day it exists (c8, batch 44).
  IF OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL
     AND to_jsonb(NEW) - 'completed_at' = to_jsonb(OLD) - 'completed_at' THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'evidence is completed once and otherwise a record' USING ERRCODE = '42501', CONSTRAINT = 'evidence_record';
END $$;

CREATE OR REPLACE FUNCTION complaint_attach(p_case text, p_phone text, p_name text, p_content_type text, p_bytes bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; n int; ext text; key text; v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  IF NOT complaint_takes_evidence(c.id) THEN
    RAISE EXCEPTION 'this case is closed' USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
  END IF;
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

CREATE OR REPLACE FUNCTION complaint_evidence_complete(p_case text, p_phone text, p_ordinal int, p_bytes bigint, p_content_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e complaint_evidence%ROWTYPE; v_id uuid := complaint_open(p_case, p_phone); v_status complaint_status;
BEGIN
  IF v_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO e FROM complaint_evidence WHERE complaint_id = v_id AND ordinal = p_ordinal FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF e.completed_at IS NOT NULL THEN RETURN 'done'; END IF;
  IF p_bytes IS DISTINCT FROM e.bytes OR lower(p_content_type) IS DISTINCT FROM e.content_type THEN RETURN 'mismatch'; END IF;
  UPDATE complaint_evidence SET completed_at = now() WHERE complaint_id = v_id AND ordinal = p_ordinal;
  SELECT status INTO v_status FROM complaints WHERE id = v_id FOR UPDATE;
  -- The stage is the complainant's while the case takes evidence; once it does not, the
  -- file still lands (the bytes are there) and the line is the register's own (0278).
  PERFORM complaint_stage(v_id, v_status, 'none', 'complainant', 'أرفق مقدم الشكوى مستنداً.',
                          complaint_takes_evidence(v_id));
  RETURN 'completed';
END $$;

REVOKE ALL ON FUNCTION complaint_attach(text, text, text, text, bigint), complaint_evidence_complete(text, text, int, bigint, text)
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_attach(text, text, text, text, bigint), complaint_evidence_complete(text, text, int, bigint, text)
  TO mokawlon_app;
