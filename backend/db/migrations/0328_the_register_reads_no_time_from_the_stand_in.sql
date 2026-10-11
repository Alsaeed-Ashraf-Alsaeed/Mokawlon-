-- منصة مقاولون — the register reads no time from the loader's stand-in.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch LB-5, mokawlon-2a's reviewer, L1 (MEDIUM). LB-5 loads a complaint whose registration time the source
-- never readably recorded at the loader's stand-in, 1 January 2000, Riyadh (`UNDATED_PHOTO_AT`,
-- backend/etl/src/load/contractors.mjs), and its deadline too when that is unreadable as well. The register's
-- clock counted from it. An open case showed 9,780 days in the making, and late. The first door to close it,
-- a moderator's decision (`complaint_decide`) or the complainant's withdrawal (`complaint_withdraw`), froze
-- that figure onto the row, and the decision stored `met_sla = false` beside it. Both are permanent values on
-- the evidence register: shown to the complainant through Q2, and counted against the platform. A screen
-- that prints no date for the stand-in could hide the label, never the row.
--
-- Firebase's `processingOf` (backend/functions/complaints.js) answered such a case with no time at all:
-- `{ms: 0, label: '—', overdue: false, paused: false}` when `createdAt` does not parse, and late only with a
-- `dueAt`. So its close stored `processingMinutes` 0 and `processingLabel` '—', and `metSla` was
-- `due ? now <= due : null`.
--
-- The register now reads the stand-in as no time, as Firebase read an absent one:
-- - `undated_stand_in()`: the stand-in, defined once on this side. 0328's test holds it equal to the
--   loader's constant.
-- - `complaint_processing`: a registration at the stand-in counts nothing, «—», never late, never paused,
--   and a deadline at the stand-in is never passed. Both views that print the clock (`complaints_public`,
--   `complaint_queue`) and both doors that freeze it read this one function.
-- - `complaint_decide`: `met_sla` is NULL when either time is the stand-in. The verdict is measured on the
--   clock beside it, which here has no start; and a deadline nobody recorded is not one to meet. Firebase
--   stored a verdict for an undated case with a readable deadline, `now <= due` in raw wall time. The
--   register's verdict subtracts the time spent waiting on the complainant, which needs the start, so it
--   stores none rather than a different measure. `complaint_withdraw` stores NULL already.
-- Every other case reads as before: the clock's arithmetic is 0130's and the decision is 0279's, character
-- for character, apart from these lines. 0130's own test of the verdict still pins it.
--
-- Measured with the reviewer's own probe (rv-stored-clock-probe.mjs), run against two copies of the gate's
-- database, the second with this migration. Two open complaints with neither time readable go in through the
-- real loader; then the complainant withdraws one and an elevated moderator decides the other. Before → after:
--   Q2, before any close      «9780 يوماً و14 ساعة», 14,084,015 minutes, late   →  «—», 0, not late
--   stored by the withdrawal  14,084,015 minutes, «9780 يوماً و14 ساعة», no verdict   →  0, «—», no verdict
--   stored by the decision    14,084,015 minutes, «9780 يوماً و14 ساعة», met_sla false →  0, «—», no verdict
--
-- Every database today is built from empty, so the replacement meets no rows.

-- The loader's stand-in for a time the source never readably recorded (`UNDATED_PHOTO_AT`), defined once for
-- the register's arithmetic. A number printed nowhere: it marks an absence, and 0328's test holds it to the
-- loader's.
CREATE FUNCTION undated_stand_in() RETURNS timestamptz
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT timestamptz '2000-01-01 00:00:00+03' $$;

CREATE OR REPLACE FUNCTION complaint_processing(p_closed_at timestamptz, p_paused_since timestamptz,
                                     p_paused interval, p_registered_at timestamptz,
                                     p_due_at timestamptz, at timestamptz DEFAULT now())
RETURNS complaint_clock LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE ends timestamptz; paused_total interval; is_paused boolean; out_row complaint_clock;
BEGIN
  -- No start, no clock: what `processingOf` answers when `createdAt` does not parse (0328). A NULL is no
  -- stand-in, and reads as it always did.
  IF p_registered_at IS NOT DISTINCT FROM undated_stand_in() THEN
    out_row.elapsed := interval '0';
    out_row.label := '—';
    out_row.overdue := false;
    out_row.paused := false;
    RETURN out_row;
  END IF;
  ends := coalesce(p_closed_at, at);
  is_paused := p_paused_since IS NOT NULL AND p_closed_at IS NULL;
  paused_total := p_paused
    + CASE WHEN is_paused THEN ends - p_paused_since ELSE interval '0' END;
  out_row.elapsed := greatest(interval '0', ends - p_registered_at - paused_total);
  out_row.label := arabic_duration(out_row.elapsed);
  -- "Only an open case can be late. A closed one either met the commitment or
  -- did not, and that is recorded on the row as `metSla`." And only a case with a
  -- deadline, as `processingOf` asked `Boolean(due)` first (0328).
  out_row.overdue := p_closed_at IS NULL AND NOT is_paused AND p_due_at IS DISTINCT FROM undated_stand_in()
                     AND at > p_due_at;
  out_row.paused := is_paused;
  RETURN out_row;
END $$;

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
