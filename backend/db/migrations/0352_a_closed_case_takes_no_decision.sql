-- منصة مقاولون — a closed complaint takes no moderator's decision (rev22's O-1, relayed by the phone lane).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE DEFECT. `complaint_decide` (0328, after 0279) asked whether the STATUS ASKED FOR is a moderator's, and
-- never what the case's status is NOW. A move to an open status keeps `closed_at`
-- (`CASE WHEN closes THEN v_now ELSE c.closed_at END`), so `complaints_guard` (0131), which refuses only
-- `closed_at` going to NULL outside a تظلم, never fired. Measured on the phone lane's device by its reviewer:
-- a case withdrawn through the complainant's own door (`complaint_withdraw`), then «بدء المعالجة» on the
-- moderator's stale row, answered 200 «تم حفظ القرار». The row read `inReview` with `closed_at` still set,
-- the timeline [received, withdrawn by the complainant, inReview by the platform], and the complainant's Q2
-- said «قيد المعالجة» for a complaint they had withdrawn. The same path closed again, with a different
-- answer, a case another moderator had closed since the page was read: the second closure stamps a new
-- `closed_at`, a new clock and a new verdict, and the register shows only the second. That is the thing
-- 0131's guard was written to stop («a moderator who could reopen a case they closed could close it again
-- with a different answer»), reached through a door that never cleared the column it watches.
--
-- THE CHANGE. One refusal, `case_closed`, when the case's current status is closed (`complaint_statuses.is_open`
-- false: resolved, rejected, withdrawn). It sits after the check that makes the same decision twice a no-op,
-- so a double-clicked or retried closure still answers as the first did. Everything else is 0328's,
-- character for character. Q9 answers it 409 `conflict` with `reason: closed`.
--
-- Firebase let it happen: its rule held only the status asked for, and `onComplaintDecided` set `closedAt`
-- only on a closure. On this side the register's own guard says otherwise, and the door now agrees with it.
--
-- Every database today is built from empty, so the replacement meets no rows.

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
