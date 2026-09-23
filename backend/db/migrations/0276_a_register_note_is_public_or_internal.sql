-- Up Migration

-- 0276 — batch 43 fix (mokawlon-c8): a register note is public or internal, and every writer
-- says which.
--
-- 0275 gave the complainant «الإجراءات التي تمت بشأنها» through `complaint_track_timeline`,
-- which published `note` verbatim for every stage. `actor` cannot partition them — `platform`
-- covers the registration line and the decision note, both written for the complainant, AND
-- the conflict-of-interest admission `complaint_decide` writes for the file when a related
-- moderator decides because nobody else is eligible: «بُت في الشكوى مع وجود صلة، لعدم وجود
-- وسيط آخر مؤهل». c8 built it as the app role holding only the pair, and the control showed
-- it was the ONE sentence newly published — the decision note was already on
-- `complaints_public.resolution_note`. Elsaid's decision (2026-09-23): the complainant does
-- not see it; notes carry a flag.
--
-- FAIL-CLOSED, not defaulted: `complaint_timeline.public` is NOT NULL with NO default (the
-- ADD backfills every existing row true — every note written before this migration was
-- complainant-facing; the ETL's are Firestore's `publicView` lines — and then the default is
-- dropped), and `complaint_stage` takes `p_public` as a REQUIRED positional argument ahead of
-- the optional `p_by`, so a writer that does not say is refused at the call, not published.
-- Every writer is restated here with its answer: the registration line, the four complainant
-- lines and the decision note are public; the conflict admission is internal. The public
-- view and the pair-keyed reader filter on the flag in ONE place (the view).

ALTER TABLE complaint_timeline ADD COLUMN public boolean NOT NULL DEFAULT true;
ALTER TABLE complaint_timeline ALTER COLUMN public DROP DEFAULT;
COMMENT ON COLUMN complaint_timeline.public IS
  'True when the note was written for the complainant (registration, their own lines, a decision); false for the register''s internal entries (a conflicted decision''s admission). No default: every writer states it (0276).';
-- Analytics holds column grants on this table (0130 hides `note`); a new column on a
-- column-granted table is ungranted until named.
GRANT SELECT (public) ON complaint_timeline TO mokawlon_ro;

-- The one writer, with the flag required. A DROP, because an argument list cannot be
-- changed in place; nothing depends on it by OID.
DROP FUNCTION complaint_stage(uuid, complaint_status, complaint_action, complaint_actor, text, uuid);
CREATE FUNCTION complaint_stage(p_id uuid, p_status complaint_status, p_action complaint_action,
                                p_actor complaint_actor, p_note text, p_public boolean, p_by uuid DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, public, by_id)
  SELECT p_id, coalesce(max(ordinal), 0) + 1, p_status, p_action, p_actor,
         left(coalesce(p_note, ''), 1500), p_public, p_by
    FROM complaint_timeline WHERE complaint_id = p_id
$$;
REVOKE ALL ON FUNCTION complaint_stage(uuid, complaint_status, complaint_action, complaint_actor, text, boolean, uuid)
  FROM PUBLIC, mokawlon_ro, mokawlon_worker, mokawlon_app;

-- The five complainant doors (0275), each stage public.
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

  INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, public)
  VALUES (v_id, 1, 'received', 'none', 'platform',
          'تم قيد الشكوى في السجل وإصدار رقم القيد.', true);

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
    'none', 'complainant', left(btrim(p_message), 1500), true);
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
                          'تظلم من نتيجة الشكوى: ' || left(btrim(p_reason), 1478), true);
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
                                   'سحب مقدم الشكوى شكواه.'), true);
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
                          'أرفق مقدم الشكوى مستنداً.', true);
  RETURN key;
END $$;


-- The moderator's door (0130): the decision public, the admission internal.
CREATE OR REPLACE FUNCTION complaint_decide(p_case text, p_status complaint_status, p_action complaint_action DEFAULT 'none'::complaint_action, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz := now();
        closes boolean; allowed boolean; conflicted boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- A decision is three values and none of them is optional. Without this the
  -- refusals still happened, but by accident and in three different dialects: a
  -- NULL status fell through to `INTO STRICT` and said «query returned no
  -- rows», a NULL action reached the UPDATE and said «null value in column
  -- last_action», and the idempotency short-circuit below quietly stopped being
  -- an equality at all. Each of those is an argument check written by the
  -- component that happened to be standing next to the mistake. This one says
  -- what it means, and it is what makes the short-circuit below an equality
  -- rather than a three-valued expression. (`mokawlon-90`'s lint, which listed
  -- that short-circuit among the guards nothing was looking at.)
  IF p_case IS NULL OR p_status IS NULL OR p_action IS NULL THEN
    RAISE EXCEPTION 'a decision needs a case, a status and an action'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO c FROM complaints WHERE case_number = upper(btrim(p_case)) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such case' USING ERRCODE = '23503';
  END IF;

  -- DECISION W ON THE REGISTER, AND THE ONE DOOR WHERE THE BAR HAS AN EXCEPTION.
  -- The other three refuse outright: another moderator decides, and nothing is
  -- lost but a routing hop. Here the artefact is regulated and carries a clock,
  -- so refusing when NOBODY may decide would breach an SLA silently rather than
  -- delay something.
  --
  -- But the exception is deadlock alone. A bar on one moderator is routing, not
  -- an SLA risk. Permitting a conflicted decision as the ordinary path would put
  -- the weakest conflict protection on the highest-stakes door, and a decision
  -- on this register is not unwindable — "reviewed by whom, on what trigger, and
  -- with what remedy once the complainant has already been answered by their own
  -- counterparty?" has no good answer (`mokawlon-2f`). A suspension is
  -- reversible and can carry a flag; this cannot (`mokawlon-e6`, correcting
  -- their own position).
  conflicted := complaint_conflict(app_account_id(), c.id);
  IF conflicted AND NOT complaint_undecidable(c.id) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  SELECT by_moderator, NOT is_open INTO STRICT allowed, closes
    FROM complaint_statuses WHERE status = p_status;
  IF NOT allowed THEN
    RAISE EXCEPTION 'a moderator may not set %; that is the complainant''s', p_status
      USING ERRCODE = '42501';
  END IF;

  -- The same decision twice — a double-clicked button — is not a second stage.
  -- A different action or note on the same status IS one: that is الإجراءات
  -- التي تمت بشأنها, and Firestore's trigger recorded nothing at all for it.
  IF c.status = p_status AND c.last_action = p_action
     AND c.resolution_note = coalesce(left(p_note, 1000), c.resolution_note) THEN
    RETURN;
  END IF;

  UPDATE complaints SET
    status = p_status,
    last_action = p_action,
    -- A move with no note keeps the note the complainant has been reading.
    resolution_note = coalesce(left(p_note, 1000), c.resolution_note),
    -- Only a closure resolves anything. Stamping these on a move to `inReview`
    -- dates a live case as resolved on the page its complainant is watching;
    -- who moved it is on the stage, which is where that belongs.
    resolved_by = CASE WHEN closes THEN app_account_id() ELSE c.resolved_by END,
    resolved_at = CASE WHEN closes THEN v_now ELSE c.resolved_at END,
    -- The clock stops while we are waiting on them, and starts again when they
    -- answer or when a moderator moves the case on regardless.
    sla_paused = c.sla_paused + CASE
        WHEN c.status = 'awaitingComplainant' AND p_status <> 'awaitingComplainant'
             AND c.sla_paused_since IS NOT NULL
        THEN v_now - c.sla_paused_since ELSE interval '0' END,
    sla_paused_since = CASE WHEN p_status = 'awaitingComplainant' AND NOT closes
                            THEN coalesce(c.sla_paused_since, v_now) END,
    closed_at = CASE WHEN closes THEN v_now ELSE c.closed_at END
  WHERE id = c.id
  RETURNING * INTO c;

  IF closes THEN
    clock := complaint_processing(c, v_now);
    UPDATE complaints SET
      processing_minutes = round(extract(epoch FROM clock.elapsed) / 60)::int,
      processing_label = clock.label,
      -- Measured on the same clock as the label beside it. Raw wall time
      -- against `due_at` would print «يومان» and `met_sla = false` on one row,
      -- because the eleven days the case spent waiting on the complainant are
      -- subtracted from one and not the other.
      met_sla = clock.elapsed <= (c.due_at - c.registered_at)
    WHERE id = c.id;
  END IF;

  PERFORM complaint_stage(c.id, p_status, p_action, 'platform', p_note, true, app_account_id());

  -- A DEADLOCK DECISION SAYS SO, ON THE RECORD AND TO THE OWNER. Reaching here
  -- while related means no other live moderator could have decided, so the
  -- conflict is documented as the reason rather than discovered later.
  --
  -- The emit is HERE and not at the refusal, and that is forced rather than
  -- chosen: a refusal RAISEs, which rolls the transaction back and takes the
  -- outbox row with it — the same reason the moderation record cannot hold a
  -- refusal. So an untouched undecidable case is surfaced by
  -- `complaints_no_decider` on the clock's own schedule, and this event covers
  -- only the decisions that actually happened.
  IF conflicted THEN
    -- INTERNAL (0276): the register's own admission, for the file and the alert — never the
    -- complainant's timeline (Elsaid, 2026-09-23, on mokawlon-c8's finding).
    PERFORM complaint_stage(c.id, p_status, 'none', 'platform',
      'بُت في الشكوى مع وجود صلة، لعدم وجود وسيط آخر مؤهل.', false, app_account_id());
    PERFORM outbox_emit('complaint.decided_in_conflict', 'complaint', c.id::text,
      'conflict:' || c.id::text || ':'
        || (SELECT max(ordinal) FROM complaint_timeline WHERE complaint_id = c.id)::text,
      jsonb_build_object('case', c.case_number, 'by', app_account_id(),
                         'status', p_status));
  END IF;
END $function$;

-- The public view filters in one place; the reader reads through it (a definer, so the
-- invoker is the owner and the pair is the only key). WITH repeated on the replace (0246).
CREATE OR REPLACE VIEW complaint_timeline_public WITH (security_invoker = true) AS
  SELECT t.complaint_id, t.ordinal, t.status, s.label_ar AS status_label,
         t.action, a.label_ar AS action_label, t.actor, t.note, t.at
    FROM complaint_timeline t
    JOIN complaint_statuses s ON s.status = t.status
    JOIN complaint_actions a ON a.action = t.action
   WHERE t.public;

CREATE OR REPLACE FUNCTION complaint_track_timeline(p_case text, p_phone text)
RETURNS TABLE(ordinal int, status complaint_status, status_label text, action complaint_action,
              action_label text, actor complaint_actor, at timestamptz, note text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.ordinal, p.status, p.status_label, p.action, p.action_label, p.actor, p.at, p.note
    FROM complaint_timeline_public p
   WHERE p.complaint_id = complaint_open(p_case, p_phone)
   ORDER BY p.ordinal
$$;

REVOKE ALL ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet),
  complaint_respond(text, text, text), complaint_appeal(text, text, text), complaint_withdraw(text, text, text),
  complaint_attach(text, text, text, text, bigint), complaint_track_timeline(text, text),
  complaint_decide(text, complaint_status, complaint_action, text)
  FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet),
  complaint_respond(text, text, text), complaint_appeal(text, text, text), complaint_withdraw(text, text, text),
  complaint_attach(text, text, text, text, bigint), complaint_track_timeline(text, text),
  complaint_decide(text, complaint_status, complaint_action, text)
  TO mokawlon_app;
