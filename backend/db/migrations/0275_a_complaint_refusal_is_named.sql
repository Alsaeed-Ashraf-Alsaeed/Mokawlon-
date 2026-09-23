-- Up Migration

-- 0275 — batch 43 (Q1–Q5): a complainant's refusals are named, and the actions taken on a
-- case are readable by the pair that filed it.
--
-- The five complainant doors (0130) raised their refusals as bare words — `invalid_name`,
-- `case_closed` — which core could only tell apart by matching the words, the class the
-- matcher gate in schema-audit exists to refuse. Each refusal now carries its name as
-- CONSTRAINT and says something a reader can act on; the names are the HTTP codes the two
-- clients already switch on (`ComplaintApiResult.message`, `webapp/src/lib/complaints.ts`),
-- kept distinct on purpose. Bodies otherwise 0130's, to the character: the register's
-- truncation, digest and first stage; the clock; the window.
--
-- And a second reader. `complaints_public` carries the decision and its date and never the
-- moderator (0130's stance), but the tracking page the two clients render also lists
-- «الإجراءات التي تمت بشأنها» in order with dates, and the attached files by name — from a
-- `timeline` the base table's moderator-only policy withholds from the complainant. So
-- `complaint_track_timeline(case, phone)` answers the pair with every stage's status,
-- action, actor, moment and note and NO `by_id`, and `complaint_track_evidence(case, phone)`
-- the file names and moments; both keyed on the credential pair exactly as `complaint_track`
-- is, so a wrong pair reads nothing rather than "no such case".

CREATE OR REPLACE FUNCTION complaint_register(
  p_name text, p_phone text, p_category complaint_category, p_subject text, p_details text,
  p_email text DEFAULT '', p_national_id_enc bytea DEFAULT NULL, p_against_phone text DEFAULT NULL,
  p_reference text DEFAULT '', p_source text DEFAULT 'web', p_ip inet DEFAULT NULL)
RETURNS TABLE(case_number text, registered_at timestamptz, due_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text := left(btrim(coalesce(p_name, '')), 80);
  v_phone text := complaint_phone(p_phone);
  v_email text := left(btrim(coalesce(p_email, '')), 120);
  v_subject text := left(btrim(coalesce(p_subject, '')), 120);
  v_details text := left(btrim(coalesce(p_details, '')), 2000);
  v_reference text := left(btrim(coalesce(p_reference, '')), 200);
  v_against text := complaint_phone(p_against_phone);
  v_year smallint := riyadh_year();
  v_seq int; v_id uuid; v_now timestamptz := now();
BEGIN
  IF length(v_name) < 2 THEN
    RAISE EXCEPTION 'a complainant has a name of two letters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_name';
  END IF;
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'a complainant is reached by a phone number' USING ERRCODE = '23514', CONSTRAINT = 'invalid_phone';
  END IF;
  IF v_email <> '' AND v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-zA-Z]{2,}$' THEN
    RAISE EXCEPTION 'an email address is one or nothing' USING ERRCODE = '23514', CONSTRAINT = 'invalid_email';
  END IF;
  IF length(v_subject) < 5 THEN
    RAISE EXCEPTION 'a subject has five characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_subject';
  END IF;
  IF length(v_details) < 20 THEN
    RAISE EXCEPTION 'the details have twenty characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_details';
  END IF;

  INSERT INTO complaint_counters (reg_year, seq) VALUES (v_year, 1)
  ON CONFLICT (reg_year) DO UPDATE
    SET seq = complaint_counters.seq + 1, updated_at = now()
  RETURNING seq INTO v_seq;

  INSERT INTO complaints (
    reg_year, reg_seq, case_token, complainant_name, complainant_phone,
    complainant_email, complainant_national_id_enc, against_id, against_phone,
    category, subject, details, reference, source, registered_at, due_at,
    intake_ip, source_digest)
  VALUES (
    v_year, v_seq, case_token(), v_name, v_phone, v_email,
    p_national_id_enc,
    (SELECT id FROM accounts WHERE phone = v_against AND deleted_at IS NULL),
    coalesce(v_against, ''),
    p_category, v_subject, v_details, v_reference,
    CASE WHEN p_source = 'app' THEN 'app' ELSE 'web' END,
    v_now, add_business_days(v_now, complaint_sla_days()),
    p_ip,
    complaint_digest(v_name, v_phone, v_email, p_category, v_subject, v_details,
                     v_reference, coalesce(v_against, '')))
  RETURNING id INTO v_id;

  INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note)
  VALUES (v_id, 1, 'received', 'none', 'platform',
          'تم قيد الشكوى في السجل وإصدار رقم القيد.');

  RETURN QUERY SELECT c.case_number, c.registered_at, c.due_at
                 FROM complaints c WHERE c.id = v_id;
END $$;

CREATE OR REPLACE FUNCTION complaint_respond(p_case text, p_phone text, p_message text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; v_now timestamptz := now(); v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  IF length(btrim(coalesce(p_message, ''))) < 2 THEN
    RAISE EXCEPTION 'a response has two characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_message';
  END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  IF NOT (SELECT is_open FROM complaint_statuses WHERE status = c.status) THEN
    RAISE EXCEPTION 'this case is closed' USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
  END IF;

  IF c.status = 'awaitingComplainant' THEN
    UPDATE complaints SET
      status = 'inReview',
      sla_paused = c.sla_paused + CASE WHEN c.sla_paused_since IS NOT NULL
                                       THEN v_now - c.sla_paused_since
                                       ELSE interval '0' END,
      sla_paused_since = NULL
    WHERE id = c.id;
  END IF;

  PERFORM complaint_stage(c.id,
    CASE WHEN c.status = 'awaitingComplainant' THEN 'inReview' ELSE c.status END,
    'none', 'complainant', left(btrim(p_message), 1500));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION complaint_appeal(p_case text, p_phone text, p_reason text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; v_now timestamptz := now(); v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  IF length(btrim(coalesce(p_reason, ''))) < 10 THEN
    RAISE EXCEPTION 'a grievance states its reason in ten characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_reason';
  END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  IF (SELECT is_open FROM complaint_statuses WHERE status = c.status)
     OR c.status = 'withdrawn' OR c.closed_at IS NULL
     OR v_now - c.closed_at > complaint_appeal_window() THEN
    RAISE EXCEPTION 'the window for a grievance on this case has passed, or it has nothing to appeal against' USING ERRCODE = '23514', CONSTRAINT = 'appeal_closed';
  END IF;

  UPDATE complaints SET
    status = 'appealed',
    due_at = add_business_days(v_now, complaint_sla_days()),
    closed_at = NULL, met_sla = NULL, last_action = 'none',
    appeal_count = c.appeal_count + 1
  WHERE id = c.id;

  PERFORM complaint_stage(c.id, 'appealed', 'none', 'complainant',
                          'تظلم من نتيجة الشكوى: ' || left(btrim(p_reason), 1478));
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION complaint_withdraw(p_case text, p_phone text, p_reason text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz := now(); v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  IF NOT (SELECT is_open FROM complaint_statuses WHERE status = c.status) THEN
    RAISE EXCEPTION 'this case is closed' USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
  END IF;

  c.closed_at := v_now;
  clock := complaint_processing(c, v_now);
  UPDATE complaints SET
    status = 'withdrawn', closed_at = v_now, sla_paused_since = NULL,
    processing_minutes = round(extract(epoch FROM clock.elapsed) / 60)::int,
    processing_label = clock.label,
    met_sla = NULL
  WHERE id = c.id;

  PERFORM complaint_stage(c.id, 'withdrawn', 'none', 'complainant',
                          coalesce(nullif(btrim(coalesce(p_reason, '')), ''),
                                   'سحب مقدم الشكوى شكواه.'));
  RETURN true;
END $$;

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
  SELECT coalesce(max(ordinal), 0) INTO n FROM complaint_evidence WHERE complaint_id = c.id;
  IF n >= 5 THEN
    RAISE EXCEPTION 'a case holds five files at most' USING ERRCODE = '23514', CONSTRAINT = 'too_many_files';
  END IF;
  ext := CASE p_content_type WHEN 'application/pdf' THEN 'pdf'
                             WHEN 'image/png'  THEN 'png'
                             WHEN 'image/webp' THEN 'webp'
                             WHEN 'image/jpeg' THEN 'jpg' END;
  IF ext IS NULL THEN
    RAISE EXCEPTION 'a file is a PDF, PNG, WebP or JPEG' USING ERRCODE = '23514', CONSTRAINT = 'unsupported_type';
  END IF;
  key := 'evidence/' || c.case_number || '/' || (n + 1) || '.' || ext;
  INSERT INTO complaint_evidence (complaint_id, ordinal, object_path, name, content_type, bytes)
  VALUES (c.id, n + 1, key,
          coalesce(nullif(left(btrim(coalesce(p_name, '')), 120), ''), 'مرفق ' || (n + 1)),
          p_content_type, p_bytes);
  PERFORM complaint_stage(c.id, c.status, 'none', 'complainant',
                          'أرفق مقدم الشكوى مستنداً.');
  RETURN key;
END $$;

-- The actions taken on a case, for the pair that filed it. Never `by_id`.
CREATE FUNCTION complaint_track_timeline(p_case text, p_phone text)
RETURNS TABLE(ordinal int, status complaint_status, status_label text, action complaint_action,
              action_label text, actor complaint_actor, at timestamptz, note text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.ordinal, t.status, s.label_ar, t.action, a.label_ar, t.actor, t.at, t.note
    FROM complaint_timeline t
    JOIN complaint_statuses s ON s.status = t.status
    JOIN complaint_actions a ON a.action = t.action
   WHERE t.complaint_id = complaint_open(p_case, p_phone)
   ORDER BY t.ordinal
$$;

-- The files attached, by name and moment: never the object path.
CREATE FUNCTION complaint_track_evidence(p_case text, p_phone text)
RETURNS TABLE(ordinal int, name text, at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.ordinal::int, e.name, e.at
    FROM complaint_evidence e
   WHERE e.complaint_id = complaint_open(p_case, p_phone)
   ORDER BY e.ordinal
$$;

REVOKE ALL ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet),
  complaint_respond(text, text, text), complaint_appeal(text, text, text), complaint_withdraw(text, text, text),
  complaint_attach(text, text, text, text, bigint), complaint_track_timeline(text, text), complaint_track_evidence(text, text)
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet),
  complaint_respond(text, text, text), complaint_appeal(text, text, text), complaint_withdraw(text, text, text),
  complaint_attach(text, text, text, text, bigint), complaint_track_timeline(text, text), complaint_track_evidence(text, text)
  TO mokawlon_app;
