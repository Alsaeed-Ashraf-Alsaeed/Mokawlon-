-- Up Migration
-- منصة مقاولون — 0533 (offrw, MOD-CANCEL, MC-S1): the READ side of a moderator's cancel of a project: the two marks, their CHECKs, the stays-closed trigger, `my_content_taken_down` and `request_replace` made to know them, and ONE helper, `request_replace_refusal`, that says who may replace a project. It WRITES NOTHING: no door sets a mark yet (MC-S2).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 30 Nov 2026, first-hand: «a customer has a visit booked for tomorrow with contractor أحمد on her project. A moderator then takes her project down … tell both with a notification that the project is cancelled by a moderator …
-- and the project is cancelled with cancel status on the cards and the offer cancelled too». The plan: .git/mokawlon-2a/offrw-plan/modcancel/PLAN.md v2.4 (§2.4, §2.6, §2.7, §6, §8: this is its migration A, batch MC-S1). Batch MC-S2 (migration B) is the cancel
-- definer and the two doors; it needs the columns below, so THIS DEPLOYS BEFORE IT. Nothing here changes what an old build draws: with no row marked, every reader answers as it did.
--
-- Every function below is RESTATED FROM ITS LIVE TEXT (`pg_get_functiondef` on a database built from every migration on origin up to 0528): `my_content_taken_down` (one definition, 0384, one overload) and `request_replace` (one definition live, 0521's, one overload;
-- 0511's is the one before it). Only the lines named here change; each is diffed in the hand-back. `CREATE OR REPLACE` keeps the owner and the config, and the event trigger `mokawlon_functions_not_public` strips EXECUTE from a replaced definer, so each GRANT is restated.
--
-- 1. THE MARKS. `requests.cancelled_by_moderator_at` and `applications.cancelled_by_moderator_at`, nullable, no default (metadata only). A project carrying the mark is `closed` with its `cancelled_at` (what the customer's own cancel is, so every reader that
--    knows «ملغي» draws it) AND hidden (`deleted_at`): «a marked project is never visible again» is a constraint, not only the restore door's refusal. ALL THREE ARE ONE CLOCK (the plan's 2.3): the mark, `cancelled_at` and `deleted_at` are equal, because `my_content_taken_down`'s new arm compares the mark with
--    `deleted_at` by equality and a mark one microsecond off would stop the customer's own row being a takedown (gone from D9, 404 on D10, no «عدّل وأعد الإرسال»); `report_resolve` hides with its own `now()`, so both doors meet it. Each NOT NULL is written out beside its equality: a CHECK passes on NULL. An offer carrying it is `rejected` (a pending one a cancel closed) or `approved` (the hire, which stays
--    approved), and neither turned out by a hire nor ended by a block: the three marks are mutually exclusive. The app role writes none of it (a new column has no UPDATE or INSERT grant: the cancel definer of MC-S2 is its only writer).
--    `trg_applications_moderator_cancelled_stays` (BEFORE UPDATE OF status) refuses to move a marked offer's status (`moderator_cancelled`, outside the loader), as 0525's does for a block-ended one.
--    GRANTS (the plan's delta NIT-2): `mokawlon_app` reads both marks through its table-wide SELECT and holds no UPDATE; `mokawlon_ro` has column grants on `requests` (0390's `cancelled_at` is one), so the new column is granted to it by name, and holds every column of
--    `applications` already, where a column grant would be a no-op and is not written.
--
-- 2. `my_content_taken_down` (0384) gains one alternative: the caller's own project a moderator cancelled (`cancelled_by_moderator_at = p_hidden_at`), which has no report behind it when the review door refused it. Every caller (the owner's four lists, D9, D10, the chat card's
--    gone status, `request_replace`, core's `editRequest`) follows with no edit. Its COMMENT is restated so it stops claiming a takedown is only ever a report's.
--
-- 3. `request_replace_refusal(p_id uuid) RETURNS text`: NULL when the caller may replace the project, else the refusal's NAME, in `request_replace`'s own order: `unknown` (not the caller's), `already_replaced` (a successor exists), `unknown` again (deleted, with no takedown standing),
--    `edit_hired` (in progress, completed, or `cancelled_at` set), `edit_locked` (neither deleted nor refused). ONE CARVE-OUT, the plan's 2.6: a project a moderator cancelled (`cancelled_at` AND the mark) is replaceable unless an APPROVED offer on it carries the mark (a hire was cancelled
--    with it): the probe is `applications (request_id, …)` by its unique key, and it is the hire that decides, never «an engagement ever existed» (an un-hire keeps a cancelled engagement row and puts its offer back to pending). Its three callers hold no copy of the order:
--    `request_replace` (below), under the project's lock; core's `editRequest` (the read with no lock); D9/D10's `replaceable`. STABLE SECURITY DEFINER, scoped to the caller's own projects (`customer_id = app_account_id()`), EXECUTE for the app only, as `my_content_taken_down`; with no session it RAISES 42501 (`not_signed_in`), like `request_replace`.
--
-- 4. `request_replace` asks the helper under the old project's lock instead of holding its own copy of the checks, takes the successor's id itself when the answer is `already_replaced`, and does not tell a CANCELLED project's invitees that it was deleted (they were told when it was cancelled: LOW-6).
--
-- THE ETL: the new trigger fires on UPDATE and never on INSERT, so it joins the ones the loader's verifier T plans for or excuses (src/transitions.mjs): the loader never writes a mark and the trigger returns at once under ETL.
-- No index: the helper's one probe is `applications_request_id_contractor_id_key`'s prefix and `requests_replaces_key`, the chip predicates read one more column of a row already read, and every statement of MC-S2 is by a unique key.

-- (1) The marks, their CHECKs, the trigger that keeps an offer's, and the one grant.
ALTER TABLE requests ADD COLUMN cancelled_by_moderator_at timestamptz;
ALTER TABLE requests
  ADD CONSTRAINT requests_cancelled_by_moderator CHECK (cancelled_by_moderator_at IS NULL OR (status = 'closed' AND cancelled_at IS NOT NULL AND cancelled_at = cancelled_by_moderator_at AND deleted_at IS NOT NULL AND deleted_at = cancelled_by_moderator_at));
COMMENT ON COLUMN requests.cancelled_by_moderator_at IS
  '0533: when a moderator''s takedown CANCELLED this project (the owner, 30 Nov 2026): closed with cancelled_at, and hidden (deleted_at), all from one now(). Only ever on a closed, hidden project whose cancelled_at and deleted_at ARE the mark (one clock: the CHECK); the app role writes none of it. NULL for every project the customer cancelled and for every one a takedown only hid.';
GRANT SELECT (cancelled_by_moderator_at) ON requests TO mokawlon_ro;

ALTER TABLE applications ADD COLUMN cancelled_by_moderator_at timestamptz;
ALTER TABLE applications
  ADD CONSTRAINT applications_cancelled_by_moderator CHECK (cancelled_by_moderator_at IS NULL OR (status IN ('rejected', 'approved') AND lost_to_hire_at IS NULL AND closed_by_block_at IS NULL));
COMMENT ON COLUMN applications.cancelled_by_moderator_at IS
  '0533: when a moderator''s cancel of the project ended this offer (a waiting offer: rejected; the hire: approved, and it stays approved). Mutually exclusive with lost_to_hire_at and closed_by_block_at (the CHECK); closed for good: its status never moves again outside the loader (applications_moderator_cancelled_stays). NULL for every other offer.';

CREATE FUNCTION trg_applications_moderator_cancelled_stays() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'an offer a moderator''s cancel of the project ended stays as it is'
    USING ERRCODE = '23514', CONSTRAINT = 'moderator_cancelled';
END $$;
COMMENT ON FUNCTION trg_applications_moderator_cancelled_stays() IS
  '0533: an offer a moderator''s cancel of the project closed (cancelled_by_moderator_at) keeps its status for good, outside the loader. Fired by applications_moderator_cancelled_stays.';
REVOKE ALL ON FUNCTION trg_applications_moderator_cancelled_stays() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
CREATE TRIGGER applications_moderator_cancelled_stays BEFORE UPDATE OF status ON applications
  FOR EACH ROW WHEN (OLD.cancelled_by_moderator_at IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status) EXECUTE FUNCTION trg_applications_moderator_cancelled_stays();

-- (2) `my_content_taken_down`, from 0384's live text; its COMMENT restated.
CREATE OR REPLACE FUNCTION public.my_content_taken_down(p_kind report_kind, p_content uuid, p_hidden_at timestamp with time zone)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM reports r
     WHERE r.kind = p_kind AND r.content_id = p_content
       AND r.took_down AND r.took_down_at = p_hidden_at
       AND r.reported_id = app_account_id())
     -- MOD-CANCEL, MC-S1: or a moderator's CANCEL of the caller's own project (the review door has no report): the mark is written with the project's own `deleted_at` in one transaction, so the
     -- row says by itself that it is the cancel which hides it.
     OR (p_kind = 'askedService' AND EXISTS (
       SELECT 1 FROM requests q
        WHERE q.id = p_content AND q.customer_id = app_account_id() AND q.cancelled_by_moderator_at = p_hidden_at))
$function$;
COMMENT ON FUNCTION my_content_taken_down(report_kind, uuid, timestamptz) IS
  'TAKEDOWN-RO (0384; owner, 8 Nov: "Show it read-only"; 0533: a moderator''s cancel): whether the caller''s own row was hidden by a takedown that still stands: a report''s (its took_down_at is the row''s deleted_at, report_restore''s test), or, for a project, a moderator''s cancel of it (cancelled_by_moderator_at is the row''s deleted_at). False for anybody else''s row. Never the report itself. The owner lists call it to keep such a row, read-only, and request_replace_refusal asks it.';
REVOKE ALL ON FUNCTION my_content_taken_down(report_kind, uuid, timestamptz) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION my_content_taken_down(report_kind, uuid, timestamptz) TO mokawlon_app;

-- (3) The one answer to «may this project be replaced?».
CREATE FUNCTION request_replace_refusal(p_id uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o record;
BEGIN
  -- No session is refused, as request_replace's first line refuses it (it asks this after that line, and D4, D9 and D10 sit behind the sign-in).
  IF app_account_id() IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- Not the caller's, or no such project: one answer, so this cannot be asked whose a project is. A deleted row is read too: a takedown is one.
  SELECT r.status, r.cancelled_at, r.deleted_at, r.cancelled_by_moderator_at INTO o
    FROM requests r WHERE r.id = p_id AND r.customer_id = app_account_id();
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  -- A replacement exists already: the double tap, or the retry after a timeout, meets the first one's row.
  IF EXISTS (SELECT 1 FROM requests n WHERE n.replaces = p_id) THEN RETURN 'already_replaced'; END IF;
  -- Deleted by its owner, and no takedown standing: not there.
  IF o.deleted_at IS NOT NULL AND NOT my_content_taken_down('askedService', p_id, o.deleted_at) THEN RETURN 'unknown'; END IF;
  -- Hired (in progress, completed, or cancelled after a hire, 0390): its own sentence. A project a moderator cancelled is hired only when its HIRE was cancelled with it: an approved offer carrying the mark.
  IF o.status IN ('inProgress', 'completed')
     OR (o.cancelled_at IS NOT NULL
         AND (o.cancelled_by_moderator_at IS NULL
              OR EXISTS (SELECT 1 FROM applications a
                          WHERE a.request_id = p_id AND a.status = 'approved' AND a.cancelled_by_moderator_at IS NOT NULL))) THEN
    RETURN 'edit_hired';
  END IF;
  -- Replaceable: refused by a moderator and live, or hidden by a takedown that still stands.
  IF NOT (o.deleted_at IS NOT NULL OR o.status = 'rejected') THEN RETURN 'edit_locked'; END IF;
  RETURN NULL;
END $$;
COMMENT ON FUNCTION request_replace_refusal(uuid) IS
  '0533: NULL when the caller may replace this project of theirs (request_replace would answer none of unknown, already_replaced, edit_hired, edit_locked), else the refusal''s name, in request_replace''s own order. The ONE place the order lives: request_replace asks it under the project''s lock, core''s editRequest asks it without one, and D9/D10''s replaceable is its NULL for a hidden or refused row. A project a moderator cancelled is replaceable unless an approved offer on it carries the mark. Never anybody else''s project; with no session it raises 42501.';
REVOKE ALL ON FUNCTION request_replace_refusal(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_replace_refusal(uuid) TO mokawlon_app;

-- (4) `request_replace`, from 0521's live text.
CREATE OR REPLACE FUNCTION public.request_replace(p_old uuid, p_slug text, p_draft jsonb, p_trades smallint[], p_site jsonb, p_inspiration jsonb, OUT outcome text, OUT new_id uuid)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id();
  o requests%ROWTYPE;
  v_was uuid[];
  v_trades smallint[];
  v_photos text;
  v_withdrawn text;
  v_refused text;
  v_constraint text;
  v_name text;
  ended_ uuid[] := '{}';
  v_refusal text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_old IS NULL OR p_slug IS NULL OR p_draft IS NULL OR p_trades IS NULL OR p_site IS NULL OR p_inspiration IS NULL
     OR jsonb_typeof(p_draft) <> 'object' OR jsonb_typeof(p_site) <> 'array' OR jsonb_typeof(p_inspiration) <> 'array' THEN
    RAISE EXCEPTION 'a project, its address, its draft, its trades and both picture lists are required' USING ERRCODE = '22023';
  END IF;

  -- 0. THE CALLER'S ACCOUNT, FOR SHARE, BEFORE ANY PROJECT (6c): account_delete's order. A caller that has left is not there.
  PERFORM 1 FROM accounts WHERE id = me AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;

  -- a. The old project first and locked: one lock order everywhere (0223). Deleted rows are read too: a takedown is one.
  SELECT * INTO o FROM requests WHERE id = p_old AND customer_id = me FOR UPDATE;
  -- Not the caller's, or no such project: one answer, so this cannot be asked whose a project is.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- MOD-CANCEL, MC-S1: EVERY REFUSAL BELOW IS `request_replace_refusal`'S, asked under the lock just taken: the one place that holds the order (a successor, a deletion with no takedown standing, a hire, a project
  -- nobody took down), so core's `editRequest` and the owner's two reads (D9, D10) cannot drift from the call that counts. A replacement that exists already is the double tap, or the retry
  -- after a timeout, and meets the first one's row.
  v_refusal := request_replace_refusal(p_old);
  IF v_refusal IS NOT NULL THEN
    IF v_refusal = 'already_replaced' THEN SELECT n.id INTO new_id FROM requests n WHERE n.replaces = p_old; END IF;
    outcome := v_refusal; RETURN;
  END IF;

  BEGIN
    -- b. The meter, after the checks and inside this block: a refusal below rolls its take back with the rest.
    IF NOT rate_limit_take('request_replace', me::text, 4, interval '1 hour', 12) THEN
      outcome := 'replace_limit'; RETURN;
    END IF;

    -- c. The new project. The duplicate check is createRequest's, without the project this one replaces.
    v_trades := ARRAY(SELECT t FROM unnest(p_trades) t ORDER BY t);
    IF EXISTS (SELECT 1 FROM requests r
                WHERE r.customer_id = me AND r.deleted_at IS NULL AND r.id <> p_old
                  AND r.posted_at > now() - interval '24 hours'
                  AND similarity(r.details, p_draft->>'details') > 0.85
                  AND coalesce((SELECT array_agg(t.trade_id ORDER BY t.trade_id)
                                  FROM request_trades t WHERE t.request_id = r.id), '{}') = v_trades) THEN
      RAISE EXCEPTION 'replace refused' USING ERRCODE = 'MK001', DETAIL = 'duplicate_request';
    END IF;
    INSERT INTO requests (customer_id, slug, details, city_id, region_id, district_id, location_raw, location, location_url,
                          project_type_key, contract_scope, budget_min, budget_max, is_urgent, specs, replaces)
    VALUES (me, p_slug, p_draft->>'details',
            (p_draft->>'cityId')::smallint, (p_draft->>'regionId')::smallint, (p_draft->>'districtId')::int,
            -- A loaded project's place that no city matched: kept when the draft names no city (requests_check: one or the other).
            CASE WHEN p_draft->>'cityId' IS NULL THEN o.location_raw END,
            CASE WHEN p_draft->>'lat' IS NULL OR p_draft->>'lng' IS NULL THEN NULL
                 ELSE point((p_draft->>'lng')::float8, (p_draft->>'lat')::float8) END,
            coalesce(p_draft->>'locationUrl', ''), p_draft->>'projectTypeKey', p_draft->>'contractScope',
            coalesce((p_draft->>'budgetMin')::numeric, 0), coalesce((p_draft->>'budgetMax')::numeric, 0),
            coalesce((p_draft->>'isUrgent')::boolean, false),
            CASE WHEN jsonb_typeof(p_draft->'specs') = 'object' THEN p_draft->'specs' ELSE '{}'::jsonb END,
            p_old)
    RETURNING id INTO new_id;

    -- d. Its trades, then its photographs.
    INSERT INTO request_trades (request_id, trade_id, ordinal)
    SELECT new_id, t.id, t.n::smallint FROM unnest(p_trades) WITH ORDINALITY AS t(id, n);
    IF jsonb_array_length(p_site) + jsonb_array_length(p_inspiration) > 0 THEN
      -- An UPLOADED photograph sent as an address is refused by its own name, as the door does (0304): copied across it would
      -- re-enter as an address with no upload behind it, and the upload's lifecycle and its moderation would be bypassed.
      IF EXISTS (SELECT 1 FROM request_photos o2
                  WHERE o2.request_id = p_old AND o2.upload_id IS NOT NULL
                    AND EXISTS (SELECT 1 FROM (VALUES ('site'::request_photo_kind, p_site),
                                                      ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, list)
                                       CROSS JOIN LATERAL jsonb_array_elements(k.list) AS e(v)
                                 WHERE e.v ? 'keep' AND e.v->>'keep' = o2.url)) THEN
        RAISE EXCEPTION 'replace refused' USING ERRCODE = 'MK001', DETAIL = 'photo_has_upload';
      END IF;
      -- A kept address is one THIS project holds with no upload behind it: the old project's migrated photographs the form kept
      -- are copied across first, in their own gallery and at their own place (request_photos_put then lays the whole list).
      INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id)
      SELECT new_id, o2.kind, o2.ordinal, o2.url, NULL
        FROM request_photos o2
       WHERE o2.request_id = p_old AND o2.upload_id IS NULL
         AND EXISTS (SELECT 1 FROM (VALUES ('site'::request_photo_kind, p_site),
                                           ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, list)
                            CROSS JOIN LATERAL jsonb_array_elements(k.list) AS e(v)
                      WHERE k.kind = o2.kind AND e.v ? 'keep' AND e.v->>'keep' = o2.url);
      SELECT s.outcome INTO v_photos FROM request_photos_put(new_id, p_site, p_inspiration) s;
      IF v_photos IS DISTINCT FROM 'set' THEN
        -- Only a photograph's own refusals: the same names the door answers, and `unknown` (not reachable) as an unknown photo.
        RAISE EXCEPTION 'replace refused'
          USING ERRCODE = 'MK001', DETAIL = CASE WHEN v_photos = 'unknown' OR v_photos IS NULL THEN 'unknown_photo' ELSE v_photos END;
      END IF;
    END IF;

    -- e. The old project's contractors are told once, then its live offers are ended. The telling reads the offers, so it comes first.
    IF o.deleted_at IS NULL THEN
      PERFORM request_withdraw_tells_applicants(p_old);
    ELSE
      -- Hidden by a takedown already: the door above refuses a deleted project, so the same two notices, in the same words as request_withdraw_tells_applicants
      -- (0521, B7 review A, MEDIUM-1: the customer is named by his first name, with no verb for the name to agree with; the takedown said «حذف {full name} الطلب…» with no
      -- clause for a visit it ended).
      v_name := notice_first_name(o.poster_first_name);
      -- 0521: THE REPLACEMENT ENDS EVERY LIVE VISIT on the old project's offers (`visit_status` to none, `visit_at` kept), as the taking down it stands in for does, and the
      -- notice each contractor gets says so in the same line. A visit-only statement beside the status move below (which is the old text, unmoved): the old project is locked (a.).
      WITH e AS (
        UPDATE applications v SET visit_status = 'none'
         WHERE v.request_id = p_old AND v.status IN ('pending', 'approved') AND v.visit_status IN ('proposed', 'confirmed')
        RETURNING v.id)
      SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
      INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
      SELECT a.contractor_id, 'requestUpdate', 'تم حذف الطلب',
             'تم حذف طلب ' || v_name || ' الذي قدّمت عليه' || CASE WHEN a.id = ANY (ended_) THEN '، وأُلغيت المعاينة' ELSE '' END,
             'myOffers'::notification_place, me, false
        FROM applications a
       WHERE a.request_id = p_old AND a.status IN ('pending', 'approved') AND a.contractor_id <> me;
      -- MOD-CANCEL, MC-S1 (LOW-6): a project a moderator CANCELLED (the mark) told its invitees already, when it was cancelled; they are not told again here.
      INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)
      SELECT i.contractor_id, 'requestUpdate', 'تم حذف الطلب',
             'تم حذف طلب ' || v_name || ' الذي دُعيت إليه', me, false
        FROM request_invitations i
       WHERE i.request_id = p_old AND i.contractor_id <> me AND o.cancelled_by_moderator_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.request_id = p_old AND a.contractor_id = i.contractor_id);
    END IF;
    UPDATE applications
       SET status = 'rejected', decided_at = now(),
           visit_status = CASE WHEN visit_status IN ('proposed', 'confirmed') THEN 'none'::visit_status ELSE visit_status END
     WHERE request_id = p_old AND status = 'pending';

    -- f. The old project is deleted, once its photographs are held by the new rows.
    IF o.deleted_at IS NULL THEN
      SELECT request_withdraw(p_old) INTO v_withdrawn;
      IF v_withdrawn IS DISTINCT FROM 'withdrawn' THEN
        RAISE EXCEPTION 'request_withdraw answered %', coalesce(v_withdrawn, 'NULL');
      END IF;
    ELSE
      -- Hidden by a takedown: request_withdraw refuses a deleted project, so its release is done here, the same way (6b): the old rows lose
      -- their claim and each upload nothing else holds is let go; the ones the new rows claim are held and stay.
      v_was := ARRAY(SELECT i.upload_id FROM request_photos i WHERE i.request_id = p_old AND i.upload_id IS NOT NULL);
      UPDATE request_photos SET upload_id = NULL WHERE request_id = p_old;
      PERFORM uploads_release(v_was);
    END IF;
    outcome := 'replaced';
    RETURN;
  EXCEPTION
    WHEN SQLSTATE 'MK001' THEN
      GET STACKED DIAGNOSTICS v_refused = PG_EXCEPTION_DETAIL;
      outcome := v_refused; new_id := NULL;
      RETURN;
    WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      -- Only the link's own key is an answer (a second replacement of the same project); a slug taken is core's to retry.
      IF v_constraint IS DISTINCT FROM 'requests_replaces_key' THEN RAISE; END IF;
      SELECT n.id INTO new_id FROM requests n WHERE n.replaces = p_old;
      outcome := 'already_replaced';
      RETURN;
  END;
END $function$;
REVOKE ALL ON FUNCTION request_replace(uuid, text, jsonb, smallint[], jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_replace(uuid, text, jsonb, smallint[], jsonb, jsonb) TO mokawlon_app;
