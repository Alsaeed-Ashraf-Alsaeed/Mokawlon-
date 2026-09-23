-- Up Migration

-- 0288 — batch 47 (O1, O2, O3): a report's two doors refuse by name, and the moderators hear
-- of a filing.
--
-- `report_resolve` and `report_restore` (0120) raised eight refusals as words, three shared
-- with the sibling decision doors. Each carries its name now — moderator_elevated,
-- report_missing, report_routed, takedown_unavailable, takedown_target_required,
-- takedown_not_theirs, restore_nothing — with its own sentence. Bodies otherwise 0120's to
-- the character.
--
-- And the filing is heard. Firebase's `onContentReportCreated` pushed the moderators; here
-- a report is a row the app role inserts (0120: anyone may file, nobody may touch it after),
-- so an AFTER INSERT trigger writes one inbox row per live moderator — `system`, by the
-- platform, no target, «بلاغ جديد» — and the push rides the outbox as every inbox row does
-- (0160). No new notification type: a report is not a thing the inbox opens, and the
-- moderator's queue (O2) is where it is read. Decided here (batch 47).

CREATE OR REPLACE FUNCTION report_resolve(p_report uuid, p_status report_status, p_note text DEFAULT NULL::text, p_takedown boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE; hidden int := 0; owner uuid;
        v_now timestamptz := now();
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a report is closed by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no report is filed under that id' USING ERRCODE = '23503', CONSTRAINT = 'report_missing';
  END IF;
  -- DECISION W: a moderator does not decide a case they are part of. The rule,
  -- its direction and why both parties are checked live above `accounts_related`
  -- in 0165 — including the invariant this line depends on: `app_account_id()`
  -- is ALWAYS the first argument, so only arms the MODERATOR created can bar.
  -- Reversed, it would count arms the other party created and hand them a veto.
  --
  -- Calling forward into 0165 from here works because this body is plpgsql and
  -- resolves its names when it RUNS, not when it is created; 0165's header
  -- explains why the same call from a `LANGUAGE sql` body would not.
  --
  -- BOTH parties. Barring only on the reported side leaves protect-my-side open:
  -- a moderator tied to the REPORTER who upholds the report has favoured their
  -- own counterparty, which is the same fault mirrored. Either id may be NULL —
  -- both are ON DELETE SET NULL — and relatedness to nobody is false, so a
  -- departed party cannot bar.
  IF accounts_related(app_account_id(), r.reported_id)
     OR accounts_related(app_account_id(), r.reporter_id) THEN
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
         took_down_at = CASE WHEN hidden > 0 THEN v_now ELSE took_down_at END
   WHERE id = p_report;
END $function$;

CREATE OR REPLACE FUNCTION report_restore(p_report uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a takedown is restored by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND OR NOT r.took_down OR r.content_id IS NULL THEN
    RAISE EXCEPTION 'there is nothing hidden under this report to restore' USING ERRCODE = '23514', CONSTRAINT = 'restore_nothing';
  END IF;
  SELECT * INTO t FROM report_targets WHERE kind = r.kind;
  -- Only the hiding this report did. A timestamp that is no longer the one the
  -- takedown wrote means somebody else — very likely the owner — has acted
  -- since, and undoing that is not this function's business.
  EXECUTE format('UPDATE %I SET %I = %s WHERE id = $1 AND %I IS NOT DISTINCT FROM %s',
                 t.target_table,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL THEN 'NULL' ELSE 'false' END,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL
                      THEN quote_literal(r.took_down_at) || '::timestamptz' ELSE 'true' END)
    USING r.content_id;
  UPDATE reports
     SET status = 'dismissed',
         resolution_note = coalesce(left(p_note, 300), 'أعيد المحتوى بعد المراجعة'),
         resolved_by = app_account_id(), resolved_at = now()
   WHERE id = p_report;
END $function$;

CREATE FUNCTION trg_reports_tell_moderators()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT m.account_id, 'system', 'بلاغ جديد',
         'ورد بلاغ جديد (' || t.label_ar || ' — ' || rr.label_ar || ') بانتظار المراجعة.', true
    FROM moderators m
    CROSS JOIN report_targets t
    CROSS JOIN report_reasons rr
   WHERE m.revoked_at IS NULL AND t.kind = NEW.kind AND rr.reason = NEW.reason
     AND m.account_id IS DISTINCT FROM NEW.reporter_id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_reports_tell_moderators() FROM PUBLIC, mokawlon_ro, mokawlon_app, mokawlon_worker;
CREATE TRIGGER reports_tell_moderators AFTER INSERT ON reports FOR EACH ROW EXECUTE FUNCTION trg_reports_tell_moderators();

REVOKE ALL ON FUNCTION report_resolve(uuid, report_status, text, boolean), report_restore(uuid, text) FROM PUBLIC, mokawlon_ro, mokawlon_worker;
GRANT EXECUTE ON FUNCTION report_resolve(uuid, report_status, text, boolean), report_restore(uuid, text) TO mokawlon_app;
