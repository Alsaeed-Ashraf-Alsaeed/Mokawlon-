-- Up Migration
-- منصة مقاولون — 0581 (e2e E2 and E5, 12 Dec 2026): the complaint register's moves say what they are.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE FAULTS (the e2e walk of 12 Dec on the shared server, case MK-2026-000003). E2: a moderator closed a case «دون إجراء» with the
-- action «بدء دراسة الشكوى», and the complainant read «أُغلقت الشكوى دون إجراء» above «الإجراء المتخذ: بدء دراسة الشكوى»: the door took
-- any action with any status. E5: the complainant's appeal reached every moderator as «شكاوى جديدة بانتظار المراجعة — وردت شكاوى
-- جديدة…», the words of a new filing; nothing said a case they had already decided was reopened. The owner, 12 Dec: «fix them all».
--
-- THE CHANGE.
--   complaint_action_fits   new: which action each move a moderator makes may record. A closure «دون إجراء» (rejected) names why nothing
--                           was done; «تمت المعالجة» (resolved) what was done; a request for a clarification only itself; a case taken up
--                           (inReview) anything but a closing reason or a request. A status a moderator never sets from the app keeps
--                           every action. The app holds the same table (complaintActionsFitting) and refuses before sending.
--   complaint_decide        0527's text, refusing a NAMED action that does not fit its move: 22023 `action_unfit`. `none` is untouched.
--   trg_complaint_step_tells 0579's text: an appeal is no longer told as «شكاوى جديدة»; it is told by its number, «تظلم على الشكوى …»,
--                           to the moderators who may decide it, as a reply, an attachment and a withdrawal are (0523).

CREATE FUNCTION complaint_action_fits(p_status complaint_status, p_action complaint_action) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_status
    WHEN 'rejected' THEN p_action IN ('noViolationFound', 'outOfScope', 'duplicate')
    WHEN 'resolved' THEN p_action IN ('adCorrected', 'adRemoved', 'advertiserWarned', 'advertiserSuspended', 'listingLicenceChecked',
                                      'refunded', 'platformFixed', 'referredToAuthority')
    WHEN 'awaitingComplainant' THEN p_action = 'clarificationRequested'
    WHEN 'inReview' THEN p_action IN ('underStudy', 'adCorrected', 'adRemoved', 'advertiserWarned', 'advertiserSuspended',
                                      'listingLicenceChecked', 'refunded', 'platformFixed', 'referredToAuthority')
    ELSE p_action IS NOT NULL END
$$;
REVOKE ALL ON FUNCTION complaint_action_fits(complaint_status, complaint_action) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION complaint_action_fits(complaint_status, complaint_action) TO mokawlon_app;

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

  -- 0527: THE CLOCK IS READ HERE, AFTER THE LOCK, NEVER AT THE TOP. `now()` is the start of the transaction, and a request that queued
  -- for this row has been waiting since then: whoever held the lock may have paused the case meanwhile, and `v_now - sla_paused_since`
  -- was then negative, which `complaints_sla_paused_check` refused (23514, a 500 to the moderator). Read now, the clock is later than
  -- anything the winner of the lock committed: no interval taken from a stored time is negative, and every stamp below on the case row is
  -- ordered by the lock (the timeline line and updated_at keep the request's start).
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

  -- 0581 (e2e E2): THE ACTION RECORDED FITS THE MOVE. The register printed «أُغلقت الشكوى دون إجراء» above «الإجراء المتخذ: بدء دراسة
  -- الشكوى» to the complainant: any action was taken with any status. `none` keeps its old meaning (a move that names no action; the app
  -- names one on every move), so only a NAMED action that contradicts its move is refused. LAST of the refusals: a closed case still
  -- answers `case_closed`, and the same decision sent twice is still nothing.
  IF p_action <> 'none' AND NOT complaint_action_fits(p_status, p_action) THEN
    RAISE EXCEPTION 'the action % does not fit the move %', p_action, p_status
      USING ERRCODE = '22023', CONSTRAINT = 'action_unfit';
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

CREATE OR REPLACE FUNCTION public.trg_complaint_step_tells()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c complaints%ROWTYPE;
  v_case text;
  v_complainant uuid;
  v_respondent uuid;
  v_step text;
  v_label text;
  v_me uuid := app_account_id();
  v_before complaint_status;   -- 0523: the stage before this one, public or internal
  v_kind text;                 -- 0523: which move of a moderator's a decided step is
  v_undecidable boolean;       -- 0523: nobody is free to decide the case: every live moderator is tied to it (0165)
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  SELECT * INTO c FROM complaints WHERE id = NEW.complaint_id;
  v_case := chr(8294) || c.case_number || chr(8297);
  SELECT a.id INTO v_complainant FROM accounts a
   WHERE a.id = app_phone_holder(c.complainant_phone, c.registered_at) AND a.deleted_at IS NULL;
  SELECT a.id INTO v_respondent FROM accounts a WHERE a.id = c.against_id AND a.deleted_at IS NULL;
  -- Not "the other party" of their own case; and whoever did this step is not told of it.
  IF v_respondent IS NOT DISTINCT FROM v_complainant OR v_respondent IS NOT DISTINCT FROM v_me THEN v_respondent := NULL; END IF;
  IF v_complainant IS NOT DISTINCT FROM v_me THEN v_complainant := NULL; END IF;

  v_step := CASE
    WHEN NEW.ordinal = 1 THEN 'filed'
    WHEN NEW.status = 'withdrawn' THEN 'withdrawn'
    WHEN NEW.actor = 'platform' THEN 'decided'
    WHEN NEW.status = 'appealed'
         AND (SELECT t.status FROM complaint_timeline t
               WHERE t.complaint_id = NEW.complaint_id AND t.ordinal = NEW.ordinal - 1) IS DISTINCT FROM 'appealed'
      THEN 'appealed'
    WHEN EXISTS (SELECT 1 FROM complaint_evidence e
                  WHERE e.complaint_id = NEW.complaint_id AND e.completed_at = now()) THEN 'attached'
    ELSE 'replied' END;

  -- 0523: the stage before this one, public or internal. A conflicted decision writes its internal admission line after the public one
  -- with the same status, so the line before is always the last status the case had. The first stage has none.
  SELECT t.status INTO v_before FROM complaint_timeline t
   WHERE t.complaint_id = NEW.complaint_id AND t.ordinal = NEW.ordinal - 1;

  IF v_step = 'decided' THEN
    SELECT s.label_ar INTO v_label FROM complaint_statuses s WHERE s.status = NEW.status;
    -- 0523 (46): a moderator's move is named for what it is. A closure is a decision; a request for a clarification is a request; work
    -- starting is a start (any other status before it, an appealed case included); every other move is an update.
    v_kind := CASE
      WHEN NEW.status IN ('resolved', 'rejected') THEN 'closed'
      WHEN NEW.status = 'awaitingComplainant' THEN 'asked'
      WHEN NEW.status = 'inReview' AND v_before IS DISTINCT FROM 'inReview' THEN 'started'
      ELSE 'moved' END;
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT x.who, 'moderation', k.title, k.body, true, 'complaint', c.id
      FROM (VALUES (v_complainant, 'complainant'), (v_respondent, 'respondent')) x(who, side)
      JOIN (VALUES
        ('closed', 'complainant', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '.'),
        ('closed', 'respondent', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '.'),
        ('asked', 'complainant', 'مطلوب إيضاح منك في الشكوى ' || v_case,
         'طلبنا منك إيضاحًا لاستكمال دراسة الشكوى. افتح الشكوى لقراءة الطلب وإرسال ردك، ومدة المعالجة متوقفة حتى نستلم ردك.'),
        ('asked', 'respondent', 'طُلب إيضاح من مقدم الشكوى ' || v_case,
         'حالة الشكوى الآن: بانتظار إيضاح من مقدم الشكوى، ولا يلزمك أي إجراء الآن.'),
        ('started', 'complainant', 'بدأت معالجة الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. سنبلغك عند صدور القرار.'),
        ('started', 'respondent', 'بدأت معالجة الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. سنبلغك عند صدور القرار.'),
        ('moved', 'complainant', 'تحديث على الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. افتح الشكوى لمتابعة آخر ما تم فيها.'),
        ('moved', 'respondent', 'تحديث على الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. افتح الشكوى لمتابعة آخر ما تم فيها.')
      ) k(kind, side, title, body) ON k.kind = v_kind AND k.side = x.side
     WHERE x.who IS NOT NULL;
    RETURN NULL;
  END IF;

  IF v_respondent IS NOT NULL THEN
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT v_respondent, 'moderation', s.title, s.body, true, 'complaint', c.id
      FROM (VALUES
        ('filed', 'قُدّمت شكوى بحقك', 'سُجّلت الشكوى رقم ' || v_case || ' بحقك وهي قيد المراجعة.'),
        ('replied', 'رد جديد على الشكوى ' || v_case, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى.'),
        ('appealed', 'تظلّم على قرار الشكوى ' || v_case, 'قدّم مقدم الشكوى تظلمًا على القرار، وهو قيد النظر.'),
        ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه.'),
        ('attached', 'مرفقات جديدة على الشكوى ' || v_case, 'أرفق مقدم الشكوى مستندًا جديدًا بالشكوى.')
      ) s(step, title, body)
     WHERE s.step = v_step;
  END IF;

  -- 0581 (e2e E5): only a NEW case rides «شكاوى جديدة». An appeal reopens a case a moderator already decided, and it came in the same
  -- words as a new filing; it is told below, by its number, as the complainant's other steps are.
  IF v_step = 'filed' THEN
    INSERT INTO notifications (account_id, type, title, body, by_system, opens)
    SELECT m.account_id, 'system', 'شكاوى جديدة بانتظار المراجعة',
           'وردت شكاوى جديدة بانتظار المراجعة في سجل الشكاوى.', true, 'complaintQueue'
      FROM moderators m
     WHERE m.revoked_at IS NULL
       AND m.account_id IS DISTINCT FROM v_me
       AND m.account_id IS DISTINCT FROM (SELECT a.id FROM accounts a WHERE a.id = app_phone_holder(c.complainant_phone, c.registered_at) AND a.deleted_at IS NULL)
       -- Told already within the quarter hour, and not read yet: this case rides that notice (0298's rule; 0509: read, it is told
       -- again).
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = 'شكاوى جديدة بانتظار المراجعة' AND n.created_at > now() - interval '15 minutes'
                          AND NOT n.read);
  END IF;

  -- 0523 (47): a reply, an attachment and a withdrawal of the complainant's tell the moderators who may decide the case. The complainant,
  -- the respondent and the actor are the variables above, already nulled where they coincide, so each is excluded as himself.
  IF v_step IN ('replied', 'attached', 'withdrawn', 'appealed') THEN
    v_undecidable := complaint_undecidable(c.id);
    INSERT INTO notifications (account_id, type, title, body, by_system, opens)
    SELECT m.account_id, 'system', s.title, s.body, true, 'complaintQueue'
      FROM moderators m,
           (VALUES
             ('answered', 'رد على طلب الإيضاح في الشكوى ' || v_case,
              'ردّ مقدم الشكوى على طلب الإيضاح، فعادت الشكوى إلى «قيد المعالجة» واستؤنفت مدة المعالجة. اقرأ الرد في سجل الشكاوى.'),
             ('replied', 'رد جديد على الشكوى ' || v_case, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى. اقرأه في سجل الشكاوى.'),
             ('attached', 'مرفقات جديدة على الشكوى ' || v_case,
              'أضاف مقدم الشكوى مرفقات جديدة. افتح الشكوى في سجل الشكاوى لمعاينتها.'),
             ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه، فأُغلقت ولا يلزم اتخاذ قرار فيها.'),
             ('appealed', 'تظلم على الشكوى ' || v_case,
              'قدّم مقدم الشكوى تظلمًا على قرارها، فأُعيد فتحها وهي بانتظار إعادة النظر في سجل الشكاوى.')
           ) s(step, title, body)
     WHERE s.step = CASE WHEN v_step = 'replied' AND v_before = 'awaitingComplainant' THEN 'answered' ELSE v_step END
       AND m.revoked_at IS NULL
       AND m.account_id IS DISTINCT FROM v_me
       AND m.account_id IS DISTINCT FROM v_complainant
       AND m.account_id IS DISTINCT FROM v_respondent
       -- The decision door's own permit (0352): not tied to the case, or nobody is free to decide it.
       AND (v_undecidable OR NOT complaint_conflict(m.account_id, c.id))
       -- Told of this kind of step on this case within the quarter hour, and not read yet: this one rides that notice.
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = s.title AND n.created_at > now() - interval '15 minutes'
                          AND NOT n.read);
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_complaint_step_tells() FROM PUBLIC, mokawlon_app, mokawlon_ro, mokawlon_worker;
