-- منصة مقاولون — 0525 (pathwalk round 5, batch B3): a complaint door reads the clock after it holds its case, so a request that waited for the lock is never refused by a pause that began meanwhile.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FAULT (the reviewer of pwR5-B1, a three-way race of 40 rounds on one case: 4 refusals on a moderator's decision, 2 on the complainant's reply).
-- `complaint_decide`, `complaint_respond`, `complaint_withdraw` and `complaint_appeal` took `v_now := now()` in their DECLARE section and only then waited
-- on the case's `FOR UPDATE`. `now()` is the START of the transaction, so a request that queued behind another's lock read a clock older than whatever
-- the winner committed. When the winner had paused the case (a request for a clarification sets `sla_paused_since`), the loser computed
-- `v_now - sla_paused_since`, a NEGATIVE interval, and `CHECK (sla_paused >= '00:00:00')` refused it: 23514 `complaints_sla_paused_check`, which core
-- maps to nothing. The moderator got a 500, and the complainant's reply failed although it was the answer the case was waiting for.
--
-- THE CHANGE. Each of the four reads `v_now := clock_timestamp()` right after its `SELECT … FOR UPDATE` on the case, and nowhere before it. Whoever holds the
-- row lock reads a clock later than anything a transaction that committed before it wrote: the pause's start (stamped by the transaction that held the
-- lock first), the closure, the registration. So an interval taken from a stored time is not negative, and every stamp is ordered by the lock, not by when
-- the request began. Everything else in each body is the previous migration's, character for character (the test applies the counted changes to the
-- previous text and compares). The grants are restated: a replaced definer loses them to the event trigger `mokawlon_functions_not_public`.
--
-- WHICH FUNCTION, AND WHY (the sweep: every function that UPDATEs `complaints` is one of these four, and the test pins that set):
--   complaint_decide    the fault itself: banks `v_now - sla_paused_since` when a case leaves `awaitingComplainant`, starts a pause at `v_now`, stamps `resolved_at`
--                       and `closed_at` on a closure, and measures the clock of a closed case with `complaint_processing(c, v_now)`.
--   complaint_respond   the fault itself: banks `v_now - sla_paused_since` when the answer resumes the case.
--   complaint_withdraw  cannot be refused by the race (it clears the pause without banking it, and `complaint_processing` takes `greatest(0, …)`), but it stamped
--                       `closed_at` with the transaction's start: earlier than the pause it had queued behind. Read after the lock like the others.
--   complaint_appeal    cannot be refused either (a negative `v_now - closed_at` is «not past the window»), but it measured the window and stamped `due_at` with the
--                       transaction's start. Read after the lock, the window is measured when the case is held: an appeal pressed in time that waited for the lock past
--                       the window's end is refused `appeal_closed` (409 `appeal_closed`, mapped), where it was accepted a few seconds late. That is the one behaviour this
--                       migration changes besides the fault, and only at the window's edge.
-- WHAT IS LEFT ALONE, ON PURPOSE: `complaint_register` (it inserts a row and subtracts no stored time), `complaint_attach`, `complaint_evidence_complete` and
-- `complaint_takes_evidence` (they write no clock onto the case, and `now() - closed_at <= window` only ever reads a negative as «inside», the complainant's side),
-- `complaint_processing` (pure: it is handed the time to measure at, and clamps its elapsed at zero) and the loader (ETL stamps recorded times, not the clock).
--
-- CORE NEEDS NO NEW MAPPING. After this, none of the four can raise `complaints_sla_paused_check`; every refusal each names is already mapped (the test reads
-- the names out of the installed bodies and finds each in `backend/core/src/complaints.ts` or `complaints-admin.ts`): a case closed since the page was read is
-- 409 `conflict` `closed` for the moderator and 409 `case_closed` for the complainant, and neither is a 500.
--
-- Up Migration

CREATE OR REPLACE FUNCTION public.complaint_decide(p_case text, p_status complaint_status, p_action complaint_action DEFAULT 'none'::complaint_action, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz;
        closes boolean; allowed boolean; conflicted boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'the register is decided by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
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
    RAISE EXCEPTION 'a decision names its case, its status and its action'
      USING ERRCODE = '22023', CONSTRAINT = 'decision_required';
  END IF;
  SELECT * INTO c FROM complaints WHERE case_number = upper(btrim(p_case)) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no case is registered under that number' USING ERRCODE = '23503', CONSTRAINT = 'case_missing';
  END IF;

  -- 0525: THE CLOCK IS READ HERE, AFTER THE LOCK, NEVER AT THE TOP. `now()` is the start of the transaction, and a request that queued
  -- for this row has been waiting since then: whoever held the lock may have paused the case meanwhile, and `v_now - sla_paused_since`
  -- was then negative, which `complaints_sla_paused_check` refused (23514, a 500 to the moderator). Read now, the clock is later than
  -- anything the winner of the lock committed: no interval taken from a stored time is negative, and every stamp below is ordered by
  -- the lock, not by when the request began.
  v_now := clock_timestamp();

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
    RAISE EXCEPTION 'this case is routed to a moderator without a connection to it' USING ERRCODE = '42501', CONSTRAINT = 'complaint_routed';
  END IF;

  SELECT by_moderator, NOT is_open INTO STRICT allowed, closes
    FROM complaint_statuses WHERE status = p_status;
  IF NOT allowed THEN
    RAISE EXCEPTION 'that status is the complainant''s to set, not a moderator''s'
      USING ERRCODE = '42501', CONSTRAINT = 'status_complainants';
  END IF;

  -- The same decision twice — a double-clicked button — is not a second stage.
  -- A different action or note on the same status IS one: that is الإجراءات
  -- التي تمت بشأنها, and Firestore's trigger recorded nothing at all for it.
  IF c.status = p_status AND c.last_action = p_action
     AND c.resolution_note = coalesce(left(p_note, 1000), c.resolution_note) THEN
    RETURN;
  END IF;

  -- A CLOSED CASE TAKES NO DECISION (0352). 0131's guard says a closed case reopens as a تظلم or not at all,
  -- and this door went round it: a move to an open status kept `closed_at`, so the guard, which refuses
  -- only `closed_at` going to NULL, never fired. A case the complainant withdrew came back `inReview`,
  -- with its closure date still set, and their own page said so; one another moderator closed after the
  -- page was read was closed again, or reopened, with a different answer. Asked of the status, as the queue
  -- asks it. AFTER the line above, so the same decision sent twice, the second after it closed the case,
  -- is still nothing at all rather than a refusal of what already happened.
  IF NOT (SELECT is_open FROM complaint_statuses WHERE status = c.status) THEN
    RAISE EXCEPTION 'a closed case takes no decision; it reopens as a تظلم or not at all'
      USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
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
      -- subtracted from one and not the other. None when either time is the
      -- loader's stand-in: that clock has no start, and a deadline nobody recorded
      -- is not one to meet (0328).
      met_sla = CASE WHEN c.registered_at = undated_stand_in() OR c.due_at = undated_stand_in() THEN NULL
                     ELSE clock.elapsed <= (c.due_at - c.registered_at) END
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

REVOKE ALL ON FUNCTION complaint_decide(text, complaint_status, complaint_action, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_decide(text, complaint_status, complaint_action, text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.complaint_respond(p_case text, p_phone text, p_message text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c complaints%ROWTYPE; v_now timestamptz; v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  IF length(btrim(coalesce(p_message, ''))) < 2 THEN
    RAISE EXCEPTION 'a response has two characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_message';
  END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  -- 0525: the clock is read after the case is locked, as complaint_decide reads it: the pause banked below runs from its start to now.
  v_now := clock_timestamp();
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
END $function$;

REVOKE ALL ON FUNCTION complaint_respond(text, text, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_respond(text, text, text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.complaint_withdraw(p_case text, p_phone text, p_reason text DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz; v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  -- 0525: the clock is read after the case is locked, as complaint_decide reads it: the closure is stamped when the case is held.
  v_now := clock_timestamp();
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
END $function$;

REVOKE ALL ON FUNCTION complaint_withdraw(text, text, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_withdraw(text, text, text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.complaint_appeal(p_case text, p_phone text, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c complaints%ROWTYPE; v_now timestamptz; v_id uuid;
BEGIN
  v_id := complaint_open(p_case, p_phone);
  IF v_id IS NULL THEN RETURN false; END IF;
  IF length(btrim(coalesce(p_reason, ''))) < 10 THEN
    RAISE EXCEPTION 'a grievance states its reason in ten characters at least' USING ERRCODE = '23514', CONSTRAINT = 'invalid_reason';
  END IF;
  SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;
  -- 0525: the clock is read after the case is locked, as complaint_decide reads it: the window is measured when the case is held.
  v_now := clock_timestamp();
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
END $function$;

REVOKE ALL ON FUNCTION complaint_appeal(text, text, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_appeal(text, text, text) TO mokawlon_app;
