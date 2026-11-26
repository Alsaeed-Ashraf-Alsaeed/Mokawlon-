-- Up Migration
-- منصة مقاولون — 0519 (pathwalk batch P, item 40): a moderator tied to a report's party decides it ONLY when no other moderator is free, and the decision says so.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 25 Nov 2026, first-hand, on the walk's stuck report (F50): «Reports get stuck because both moderators have chatted with both sides:
-- (a) the moderator can still decide, with a warning on the card, or (b) keep the block». He chose (a). Told that this relaxes his rule of 12 Sep
-- (Decision W, «refuse it»: a moderator does not decide a case they are part of), and asked for (a1) only when no other moderator is free or (a2) always,
-- he answered «do the best». The call is (a1), and it is what W ALREADY gives the complaints door (0130, 0165, 0352): the bar stands; at deadlock, and
-- only there, a tied moderator may decide, and the decision is recorded and told to the owner. This file gives the reports door the same exception.
-- Away from deadlock W is unchanged: a free moderator exists, the tied one is refused `report_routed`, nothing is written.
--
-- A SECOND CALL, THE SAME DAY (pathwalk, the owner having left the scope of item 40 to it): A MODERATOR WHO IS A PARTY HIMSELF NEVER DECIDES THE
-- REPORT, deadlock or not. «Tied» covers a chat, a job, a report once made; to BE the reported party or the reporter is the worst form of the
-- conflict W exists for, and the walk's own report is against a moderator. `report_resolve` refuses him `report_party` (42501) before it asks
-- anything else, so at deadlock it is the OTHER tied moderator who decides. If every live moderator is a party himself nobody may decide the
-- report, and that is made visible (4. below). The complaints door (`complaint_decide`, 0130/0352, through `complaint_conflict` and
-- `accounts_related`'s identity arm, 0165) still lets a moderator who is the complained-of party himself decide at deadlock: not changed here.
--
-- 1. THE PREDICATE, in three functions of the reports' own (0165's `complaint_conflict`, `complaint_has_decider`, `complaint_undecidable`, one for one).
--    `report_conflict(moderator, report)` is the door's own test, moved out of the door so that the door and the two reads the card asks share ONE
--    body and cannot disagree: the moderator is tied to the reported party OR to the reporter, `accounts_related` with the MODERATOR'S id FIRST, so only
--    the arms the moderator made can bar (0165: reversed, a party could veto a moderator by naming them). A party who has gone is related to nobody.
--    `report_has_decider(report)`: some live moderator is not tied. `report_undecidable(report)`: the permit, EXISTS (a live moderator) AND NOT
--    report_has_decider. The existence clause is not decoration (W's note, e6): «every live moderator is tied» is a universal, and a universal over no
--    moderators is true, so without it a conflicted decision would be permitted by the absence of moderators. Through the door that state cannot be
--    reached on its own (the caller is a live moderator, `app_is_moderator()`), but the door's two statements each take their own snapshot in READ
--    COMMITTED, and a revocation that commits between them is exactly that state; so the clause is kept, and pinned by calling the predicate itself.
--    The three are STABLE and the test pins it (an equivalence argument rests on a premise, and a premise in a comment is not asserted).
--    Unlike the complaints', `report_has_decider` has no «the platform account does not count» argument: it serves the complaints' sweep, which asks a
--    second question about the platform's own account; reports have no clock and no marker to ask, so there is one question and one body.
--    `report_is_party(moderator, report)` is the identity alone: the moderator IS the reported party or the reporter. A party is tied (the identity arm
--    of `accounts_related`) and so is NOT free, and `report_has_decider` therefore never counts one as a decider: asked of «a free moderator exists»
--    a party-moderator is a no, so a deadlock whose only untied-by-others moderator is a party is a deadlock, decided by the tied moderators who are
--    not parties, and by nobody when there are none (4.).
--

-- 2. THE DOOR. `report_resolve` is 0387's body, change for change, with the bar made the permit: a PARTY is refused `report_party` first, always;
--    tied AND NOT undecidable is refused as before (`report_routed`, 42501, before anything is read or written); tied at deadlock is let
--    through, and then the decision is
--    (a) FLAGGED: `reports.decided_in_conflict_at`, set to the decision's moment and, like `took_down_at`, a fact that is never cleared (a reopened report
--        keeps it, and a later free moderator's decision does not wipe the record that one was made while tied), and
--    (b) TOLD: the outbox event `report.decided_in_conflict` (payload: the report, the moderator who decided, the status), which `owner_alerts_sweep` turns
--        into ONE moderation notice to each marked owner account except the moderator who decided, opening the reports queue. The words are the
--        complaints' (0431), neutral on purpose (W: a deadlock arises from ordinary business ties, with no adversary, and an accusing word is itself a payload):
--        «قرار في بلاغ للمراجعة» / «بُتّ في بلاغ مع وجود صلة بين المشرف وأحد طرفيه، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.» No name, no party.
--    The emit sits on the DECISION, not at a refusal: a refusal RAISEs and rolls back the outbox row with the transaction (0165, the same reason the
--    complaints door emits where it decides).
--    The key says WHICH decision: a second decision on the same report is a second event (clock_timestamp at microseconds, as 0165's no_decider key).
--    A permitted conflicted call is flagged and told whatever status it moves to: a reopen to pending is the moderator acting on a report they are tied to.
--
-- 3. THE CARD, BEFORE THE PRESS. `reports_routed_away` (0399) is the door's refusal read ahead, and its job is unchanged: it names the reports the door
--    WOULD refuse the caller on, by either refusal. So it leaves out a deadlocked report the caller is only tied to, which the door lets them decide (0399's
--    test runs the door beside it on every case and demands the same answer). `reports_decidable_despite_tie(ids)` is the second half, new: the reports
--    the caller is tied to, is not a party of, and may decide ANYWAY because no other moderator is free. `reports_party_to(ids)` is the third, new: of the
--    refused ones, those the caller is a PARTY of, so the card can say that and not «another moderator decides». The first and second are disjoint, the
--    third is inside the first. Same bounds as 0399 (at most 100 ids, ids only, the caller alone, nobody else). The app draws from these, so the server
--    says it and the app guesses nothing.
--
-- 4. THE NET: NOBODY MAY DECIDE. When every live moderator is a party of a report (and one exists), the door refuses all of them and the report stays
--    where it is. A refusal rolls its outbox row back (0165), so the state is read the way the complaints' is: `report_nobody_may_decide(report)` and a
--    worker sweep, `reports_undecided_alert()`, which raises `report.no_decider` once in a rolling 24 hours per report, and `owner_alerts_sweep`'s fifth arm
--    turns it into one moderation notice to each marked owner account: «بلاغ لا يبتّ فيه أحد» / «لا يوجد مشرف ليس طرفًا في بلاغ بانتظار القرار ليبتّ فيه.
--    يُرجى متابعته.», opening the reports queue; neutral, naming no party and no moderator. The sweep reads only the pending reports that name a live
--    moderator (the live moderators are all parties, so there are at most two of them to look for, by the indexes `reports_against` and `reports_reporter`),
--    not the whole queue. With NO live moderator the net is silent: nobody is stuck on a party, there is simply nobody, and that is the owner's to know.
--    The 24 hours rest on outbox rows surviving a day, as 0165's do.
--
-- NOT HERE, ON PURPOSE.
--   `report_restore` (0400, 0511) keeps W unchanged: a tied moderator is refused it, deadlock or not. The owner asked for a report to be DECIDED, the
--    app calls only `report_resolve`, and putting a takedown back is a second decision nobody is stuck on (a free moderator who appears later does it).
--   `verification_decide`, `review_delete` and `complaint_decide` are not changed (item 41 is not decided; complaints already had this exception).
--   «Live moderator» is 0165's: listed and not revoked. A deleted account cannot be one (`account_delete` revokes the moderator row) and a live
--    moderator cannot be suspended (`account_suspend` refuses: take them off the list first), so the list never holds a gone or suspended moderator,
--    but for an account suspended BEFORE it was enrolled. What does count as free and cannot act is a listed moderator who never signs in or never
--    steps up, as it does for complaints; taking them off the list is the owner's act.
--
-- THE COLUMN'S GUARD. `trg_reports_insert` (0120) refuses a report that arrives already closed; it now refuses one that arrives already flagged too, so
-- nobody can forge the moderators' audit mark by filing a report with it set. (The loader is exempt, as it always was.)
--
-- THE INDEX. `outbox_owner_alerts` (0431) holds the owner's alerts while they wait, so the sweep reads them without walking the push queue. Its
-- predicate names the kinds, so a fourth and a fifth kind need it named too, or the sweep's query no longer implies the index and walks the queue. Same
-- name, same columns, five kinds.

-- Column: when a moderator tied to a party decided this report because nobody else was free.
ALTER TABLE reports ADD COLUMN decided_in_conflict_at timestamptz;
COMMENT ON COLUMN reports.decided_in_conflict_at IS
  '0519: the moment a moderator tied to a party of this report decided it because no other live moderator was free (Decision W''s deadlock permit). Like took_down_at, a fact about that moment that is never cleared. NULL: never.';

-- The report arrives open and unmarked, whoever files it.
CREATE OR REPLACE FUNCTION trg_reports_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF NEW.reported_id IS NULL THEN
    RAISE EXCEPTION 'a report names the party it is about' USING ERRCODE = '23502';
  END IF;
  IF NEW.status <> 'pending' OR NEW.resolved_by IS NOT NULL
     OR NEW.resolved_at IS NOT NULL OR NEW.resolution_note <> ''
     OR NEW.took_down OR NEW.decided_in_conflict_at IS NOT NULL THEN
    RAISE EXCEPTION 'a report is filed, not closed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

-- 1. The predicate.
CREATE FUNCTION report_conflict(p_moderator uuid, p_report uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM reports r
                  WHERE r.id = p_report
                    AND (accounts_related(p_moderator, r.reported_id)
                         OR accounts_related(p_moderator, r.reporter_id)))
$$;
REVOKE ALL ON FUNCTION report_conflict(uuid, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- The identity alone: the moderator IS the reported party or the reporter. No direction to get wrong (it is one person on either side), and a party
-- who has gone (NULL) is nobody's: a NULL moderator is never a party.
CREATE FUNCTION report_is_party(p_moderator uuid, p_report uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM reports r
                  WHERE r.id = p_report
                    AND (r.reported_id = p_moderator OR r.reporter_id = p_moderator))
$$;
REVOKE ALL ON FUNCTION report_is_party(uuid, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION report_has_decider(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM moderators m
                  WHERE m.revoked_at IS NULL
                    AND NOT report_conflict(m.account_id, p_report))
$$;
REVOKE ALL ON FUNCTION report_has_decider(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION report_undecidable(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM moderators WHERE revoked_at IS NULL)
     AND NOT report_has_decider(p_report)
$$;
REVOKE ALL ON FUNCTION report_undecidable(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- THE NET (4.): nobody may decide this report, because every live moderator is a party of it (and one exists). Someone may decide iff a live moderator
-- is not a party: a free one decides it, and when none is free the tied ones do. So «nobody» is «no live moderator who is not a party», and the
-- existence clause keeps the state from being read on an empty bench.
CREATE FUNCTION report_nobody_may_decide(p_report uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM moderators WHERE revoked_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM moderators m
                      WHERE m.revoked_at IS NULL
                        AND NOT report_is_party(m.account_id, p_report))
$$;
REVOKE ALL ON FUNCTION report_nobody_may_decide(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- 2. The door: 0387's body, the bar made the permit, the decision flagged and told.
CREATE OR REPLACE FUNCTION public.report_resolve(p_report uuid, p_status report_status, p_note text DEFAULT NULL::text, p_takedown boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE; hidden int := 0; owner uuid;
        v_now timestamptz := now(); conflicted boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a report is closed by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no report is filed under that id' USING ERRCODE = '23503', CONSTRAINT = 'report_missing';
  END IF;
  -- DECISION W, AND ITS DEADLOCK PERMIT (0519). A moderator tied to either party does not decide the report, as 0387 had it: `report_conflict` is the
  -- two `accounts_related` calls that stood here, the MODERATOR'S id FIRST (0165: only the arms the moderator made can bar). The exception is the
  -- one the complaints door has had since 0165: when `report_undecidable` says every live moderator is tied (and some live moderator exists), the tied
  -- moderator is the only kind of decider there is, and the report is decided, flagged and told below instead of staying stuck for ever.
  -- A PARTY NEVER DECIDES (0519): the moderator who is the reported party or the reporter is refused, deadlock or not, before anything else is asked.
  IF report_is_party(app_account_id(), p_report) THEN
    RAISE EXCEPTION 'a moderator who is a party to a report does not decide it' USING ERRCODE = '42501', CONSTRAINT = 'report_party';
  END IF;
  conflicted := report_conflict(app_account_id(), p_report);
  IF conflicted AND NOT report_undecidable(p_report) THEN
    RAISE EXCEPTION 'this report is routed to a moderator without a connection to either party' USING ERRCODE = '42501', CONSTRAINT = 'report_routed';
  END IF;

  IF p_takedown THEN
    SELECT * INTO t FROM report_targets WHERE kind = r.kind;
    IF num_nonnulls(t.hide_at_column, t.hide_flag_column) = 0 THEN
      RAISE EXCEPTION 'a % report is acted on through the account, not a takedown',
        r.kind USING ERRCODE = '23514', CONSTRAINT = 'takedown_unavailable';
    END IF;
    IF r.content_id IS NULL THEN
      RAISE EXCEPTION 'this report points at no content'
        USING ERRCODE = '23514', CONSTRAINT = 'takedown_target_required';
    END IF;
    -- The reporter chose both the party and the row. They have to be the same
    -- person, or a takedown is a way to remove anybody's content by naming its
    -- owner in one field and their rival's row in the other.
    IF t.owner_column IS NOT NULL THEN
      EXECUTE format('SELECT %I FROM %I WHERE id = $1', t.owner_column, t.target_table)
        INTO owner USING r.content_id;
      IF owner IS DISTINCT FROM r.reported_id THEN
        RAISE EXCEPTION 'the content named is somebody else''s, not the reported party''s'
          USING ERRCODE = '42501', CONSTRAINT = 'takedown_not_theirs';
      END IF;
    END IF;
    EXECUTE format('UPDATE %I SET %I = %s%s WHERE id = $2 AND %I IS %s',
                   t.target_table,
                   coalesce(t.hide_at_column, t.hide_flag_column),
                   CASE WHEN t.hide_at_column IS NOT NULL THEN quote_literal(v_now) ELSE 'true' END,
                   CASE WHEN t.actor_column IS NOT NULL
                        THEN format(', %I = $1', t.actor_column) ELSE '' END,
                   coalesce(t.hide_at_column, t.hide_flag_column),
                   CASE WHEN t.hide_at_column IS NOT NULL THEN 'NULL' ELSE 'FALSE' END)
      USING app_account_id(), r.content_id;
    GET DIAGNOSTICS hidden = ROW_COUNT;
  END IF;

  UPDATE reports
     SET status = p_status,
         resolution_note = coalesce(left(p_note, 300), ''),
         resolved_by = CASE WHEN p_status = 'pending' THEN NULL ELSE app_account_id() END,
         resolved_at = CASE WHEN p_status = 'pending' THEN NULL ELSE now() END,
         took_down = took_down OR hidden > 0,
         took_down_at = CASE WHEN hidden > 0 THEN v_now ELSE took_down_at END,
         decided_in_conflict_at = CASE WHEN conflicted THEN v_now ELSE decided_in_conflict_at END
   WHERE id = p_report;
  -- NOTIFY-ALL C2 (0377): a takedown that hid something tells its owner. A second report on content already hidden
  -- hides nothing (hidden = 0) and tells nobody again.
  IF hidden > 0 THEN PERFORM report_tells_owner(p_report, false); END IF;
  -- 0387: the reporter is told the report was looked at, when it leaves the queue (not when it is put back in it).
  IF r.status = 'pending' AND p_status IS DISTINCT FROM 'pending' THEN PERFORM report_tells_reporter(p_report); END IF;
  -- 0519: A DEADLOCK DECISION SAYS SO, TO THE OWNER. Reaching here while tied means no other live moderator could have decided it. The emit is
  -- HERE and not at the refusal: a refusal RAISEs, which rolls the outbox row back with it (0165). `owner_alerts_sweep` turns it into the owner's notice.
  IF conflicted THEN
    PERFORM outbox_emit('report.decided_in_conflict', 'report', p_report::text,
      'reportconflict:' || p_report::text || ':' || to_char(clock_timestamp(), 'YYYY-MM-DD"T"HH24:MI:SS.US'),
      jsonb_build_object('report', p_report, 'by', app_account_id(), 'status', p_status));
  END IF;
END $function$;
-- As 0387 left them: a CREATE OR REPLACE of a definer takes EXECUTE from every role (bootstrap's event trigger), so it is the app's again, by name.
REVOKE ALL ON FUNCTION report_resolve(uuid, report_status, text, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION report_resolve(uuid, report_status, text, boolean) TO mokawlon_app;

-- 3. The card, before the press.
CREATE OR REPLACE FUNCTION reports_routed_away(p_ids uuid[]) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id
    FROM reports r
   WHERE app_is_moderator()
     AND r.id = ANY (p_ids[1:100])
     AND (report_is_party(app_account_id(), r.id)
          OR (report_conflict(app_account_id(), r.id)
              AND NOT report_undecidable(r.id)))
$$;
COMMENT ON FUNCTION reports_routed_away(uuid[]) IS
  'Which of these reports (at most 100) the door refuses the CALLER: they are a party of it, or tied to a party while a free moderator exists (report_resolve, 0519), as a read. Moderator-only, ids only, no party or moderator named.';
REVOKE ALL ON FUNCTION reports_routed_away(uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION reports_routed_away(uuid[]) TO mokawlon_app;

CREATE FUNCTION reports_decidable_despite_tie(p_ids uuid[]) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id
    FROM reports r
   WHERE app_is_moderator()
     AND r.id = ANY (p_ids[1:100])
     AND NOT report_is_party(app_account_id(), r.id)
     AND report_conflict(app_account_id(), r.id)
     AND report_undecidable(r.id)
$$;
COMMENT ON FUNCTION reports_decidable_despite_tie(uuid[]) IS
  'Which of these reports (at most 100) the CALLER is tied to a party of, is not a party of, and may decide anyway, because no other live moderator is free (report_resolve, 0519): the card warns before the press. Moderator-only, ids only, no party or moderator named.';
REVOKE ALL ON FUNCTION reports_decidable_despite_tie(uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION reports_decidable_despite_tie(uuid[]) TO mokawlon_app;

CREATE FUNCTION reports_party_to(p_ids uuid[]) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.id
    FROM reports r
   WHERE app_is_moderator()
     AND r.id = ANY (p_ids[1:100])
     AND report_is_party(app_account_id(), r.id)
$$;
COMMENT ON FUNCTION reports_party_to(uuid[]) IS
  'Which of these reports (at most 100) the CALLER is himself the reported party or the reporter of (report_resolve, 0519: a party never decides): the card says so, and not «another moderator decides». Moderator-only, ids only, the caller alone.';
REVOKE ALL ON FUNCTION reports_party_to(uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION reports_party_to(uuid[]) TO mokawlon_app;

-- 4. The net's sweep: the worker's, as complaints_undecided_alert (0165). A pending report that names a live moderator on a side, of which nobody may
-- decide (every live moderator is a party), is raised once in a rolling 24 hours. The candidates are read by the two indexes of the party columns, not by
-- walking the queue.
CREATE FUNCTION reports_undecided_alert() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE raised int := 0; r record; live uuid[];
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the worker raises these' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(array_agg(m.account_id), '{}') INTO live FROM moderators m WHERE m.revoked_at IS NULL;
  -- Every live moderator is a party, and a report has two sides: more than two live moderators cannot all be parties, and none is no bench at all.
  IF cardinality(live) NOT BETWEEN 1 AND 2 THEN RETURN 0; END IF;
  FOR r IN SELECT rp.id
             FROM reports rp
            WHERE rp.status = 'pending'
              AND (rp.reported_id = ANY (live) OR rp.reporter_id = ANY (live))
              AND report_nobody_may_decide(rp.id)
  LOOP
    -- A ROLLING 24 HOURS, as 0165's (two statements: the emit writes, and PostgreSQL does not promise to short-circuit AND).
    IF EXISTS (SELECT 1 FROM outbox o
                WHERE o.event_type = 'report.no_decider'
                  AND o.aggregate_id = r.id::text
                  AND o.created_at > now() - interval '24 hours') THEN
      CONTINUE;
    END IF;
    IF outbox_emit('report.no_decider', 'report', r.id::text,
                   'reportnodecider:' || r.id::text || ':'
                     || to_char(clock_timestamp(), 'YYYY-MM-DD"T"HH24:MI:SS.US'),
                   jsonb_build_object('report', r.id))
       IS NOT NULL THEN
      raised := raised + 1;
    END IF;
  END LOOP;
  RETURN raised;
END $$;
REVOKE ALL ON FUNCTION reports_undecided_alert() FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION reports_undecided_alert() TO mokawlon_worker;

-- The owner's alerts: 0454's owner_alerts_sweep with its fourth and fifth arms, and the index naming five kinds.
DROP INDEX outbox_owner_alerts;
CREATE INDEX outbox_owner_alerts ON outbox (run_after, id)
  WHERE status IN ('pending', 'processing')
    AND event_type IN ('account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider', 'report.decided_in_conflict', 'report.no_decider');
COMMENT ON INDEX outbox_owner_alerts IS
  'owner_alerts_sweep (0431, 0519): the five owner alerts while they wait, oldest first, without walking the push queue.';

CREATE OR REPLACE FUNCTION public.owner_alerts_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE taken int := 0; r record; title_ text; body_ text; opens_ notification_place; case_ text;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;
  FOR r IN
    SELECT o.id, o.event_type, o.payload
      FROM outbox o
     WHERE o.status IN ('pending', 'processing')
       AND o.event_type IN ('account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider', 'report.decided_in_conflict', 'report.no_decider')
       AND o.run_after <= now()
       AND (o.locked_until IS NULL OR o.locked_until <= now())
     ORDER BY o.run_after, o.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE OF o SKIP LOCKED
  LOOP
    title_ := NULL; opens_ := NULL;
    -- Isolated (FSI … PDI), as the complaint's own notices set it (trg_complaint_step_tells): a Latin case number inside Arabic.
    case_ := chr(8294) || notice_cut(coalesce(r.payload->>'case', ''), 40) || chr(8297);
    IF r.event_type = 'account.moderated' THEN
      IF jsonb_typeof(r.payload->'conflicts') = 'array' AND jsonb_array_length(r.payload->'conflicts') > 0 THEN
        IF r.payload->>'action' = 'unsuspend' THEN
          title_ := 'رفع إيقاف للمراجعة';
          body_ := 'رفع أحد المشرفين الإيقاف عن حساب بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        ELSE
          title_ := 'إيقاف حساب للمراجعة';
          body_ := 'أوقف أحد المشرفين حسابًا بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.';
        END IF;
      END IF;
    ELSIF r.event_type = 'complaint.decided_in_conflict' THEN
      title_ := 'قرار في شكوى للمراجعة';
      body_ := 'بُتّ في الشكوى رقم ' || case_ || ' مع وجود صلة بين المشرف وأحد طرفيها، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.';
      opens_ := 'complaintQueue';
    ELSIF r.event_type = 'complaint.no_decider' THEN
      title_ := 'شكوى لا يبتّ فيها أحد';
      body_ := 'لا يوجد مشرف بلا صلة بطرفي الشكوى رقم ' || case_ || ' ليبتّ فيها. يُرجى متابعتها.';
      opens_ := 'complaintQueue';
    -- 0519: a report decided by a moderator tied to a party, because no other moderator was free. A report has no case number, and the
    -- notice names no party and no moderator: it says a decision coincided with a tie, and asks for a review.
    ELSIF r.event_type = 'report.decided_in_conflict' THEN
      title_ := 'قرار في بلاغ للمراجعة';
      body_ := 'بُتّ في بلاغ مع وجود صلة بين المشرف وأحد طرفيه، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.';
      opens_ := 'reportQueue';
    -- 0519: a pending report of which nobody may decide, because every live moderator is a party of it (the net, 4.). Neutral, naming nobody.
    ELSIF r.event_type = 'report.no_decider' THEN
      title_ := 'بلاغ لا يبتّ فيه أحد';
      body_ := 'لا يوجد مشرف ليس طرفًا في بلاغ بانتظار القرار ليبتّ فيه. يُرجى متابعته.';
      opens_ := 'reportQueue';
    END IF;
    IF title_ IS NOT NULL THEN
      INSERT INTO notifications (account_id, type, title, body, opens, by_system)
      SELECT a.id, 'moderation', title_, body_, opens_, true
        FROM accounts a
       WHERE a.is_platform AND a.deleted_at IS NULL
         AND a.id IS DISTINCT FROM (r.payload->>'by')::uuid;
    END IF;
    UPDATE outbox SET status = 'done', done_at = now(), locked_until = NULL WHERE id = r.id;
    taken := taken + 1;
  END LOOP;
  RETURN taken;
END $function$;
REVOKE ALL ON FUNCTION owner_alerts_sweep(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION owner_alerts_sweep(integer) TO mokawlon_worker;
