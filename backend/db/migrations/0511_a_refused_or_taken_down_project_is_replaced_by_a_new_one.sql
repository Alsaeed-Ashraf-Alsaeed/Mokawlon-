-- Up Migration
-- منصة مقاولون — 0511: nobody edits a project; one a moderator refused or took down is REPLACED by a new project, sent to the moderators as new, and the old one is deleted, in one transaction.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand: «a customer can;t edit a published project», and, asked what happens to a project a moderator
-- took down: «if the moderator took it down and sent a reason , the user will can edit it and resubmit but when they do so the old
-- one is softdelete and the new one should be sent to the admin as new project so a user can't edit a project unless a moderator
-- took it down and when the modrator takes it down the user will edit the old one but you will creae a fresh new project and delete
-- the only one». And of the website's quick request: «the site should be the same as he phone righ» (the full brief before it is sent).
--
-- THE RULE. A project is edited by nobody, in any state, except one a moderator refused (`status = 'rejected'`, a first-review refusal
-- or the takedown of an open project, request_review) or took down on a report (`deleted_at` written by report_resolve, a takedown that
-- still stands as my_content_taken_down says, 0384) — and a hired one never (`edit_hired`, core's, asked first). Saving that edit
-- makes a NEW project: a fresh row, `pending`, never published, sent to the moderators as new, carrying the edited content and the
-- photographs it kept; and the OLD one is soft-deleted (marked, nothing erased). A project waiting for its first review is locked too
-- (the owner's answer to question 16, «the site should be the same as he phone»): nothing is edited after it is sent.
--
-- 1. requests.replaces — the new project's hidden link to the one it replaces, for the record and the moderators' card: never shown to
--    contractors, never written by anybody but request_replace (the app role holds no column grant: 0308's rule for a new column; it
--    may read it, to find its own replacement and to read the previous refusal through it). UNIQUE: one project is replaced once, so a
--    double tap or a timeout retry meets the first one's row (`already_replaced`), and the key is also the index of the foreign key's
--    referencing side and of the queue's one read through the link. CHECK: a project does not replace itself. NO ACTION on delete: a
--    project with a successor is never hard-deleted by anything but the account that owns both, in one statement.
--
-- 2. request_replace(old, slug, draft, trades, site, inspiration) — THE ONE DOOR, a definer, the customer's alone. In this order, and
--    one transaction:
--      a. the old project FOR UPDATE, and asked again under the lock (a moderator's put-back and the customer's replacement both take
--         the row: the first commit wins, the other answers by name). Not the caller's, not there, or deleted by its owner: ONE answer,
--         `unknown`. A project with a successor already: `already_replaced`, with the successor's id (200, not a refusal). Hired:
--         `edit_hired`. Not refused, not taken down: `edit_locked`.
--      b. the meter `rate_limit_take('request_replace', customer, 4 an hour, 12 a day)`, after the checks, so a project that is not
--         replaceable never spends it, and INSIDE the door's own sub-transaction (c to f), so a replacement refused after it — a
--         duplicate, a photograph — gives the take back with everything else: a refused replace is not charged. `replace_limit`.
--      c. INSERT the new project (pending, published_at NULL, posted_at now, replaces = old). The duplicate check of createRequest —
--         the same customer, a live project posted within 24 hours, the same trades, details more than 0.85 alike — EXCLUDES the old
--         project: a refused project is usually refused inside that window and its fix is small, so without the exclusion every
--         replacement would be `duplicate_request` against the project it replaces. A loaded project's `location_raw` (a place the
--         catalogue never matched, no city) is copied when the draft names no city, so the replacement does not lose it.
--      d. trades, then photographs: the kept migrated addresses are copied from the old project first (same gallery, same address, no
--         upload behind it: request_photos_put keeps an address only a project already holds), then request_photos_put claims the
--         uploads through the existing door, unchanged. An upload is held by both rows at this point, which is harmless (0304).
--      e. the old project's contractors are told once by the deletion notice that already exists (request_withdraw_tells_applicants,
--         0469: «حذف X الطلب الذي قدّمت عليه», for each live quote holder and each invited contractor who never quoted), and then
--         every live (`pending`) offer on it is ended by name: refused, decided now, its booked visit ended (0479's way). A deletion
--         closes nothing by itself; this does. The new project starts with no offers and no invitations: contractors may apply to it
--         once it is published (a different project, so 0510's closed-for-good rule does not follow).
--      f. the old project is soft-deleted through request_withdraw, so its photographs' release finds them held by the new rows and
--         lets nothing go (deleting first would detach every kept upload and the new gallery would fail `unknown_photo`). One hidden
--         by a report's takedown is deleted already: step f is skipped for it, and its contractors are told by the same notice,
--         written here, since request_withdraw_tells_applicants refuses a deleted project.
--    Every refusal after the meter is raised inside the sub-transaction and answered by name, so the door is atomic by itself and a
--    caller that does not roll back (a test, a later door) is left with nothing, not with half a replacement. A slug already taken
--    (23505 on requests_slug_key) is core's to retry with another, as createRequest does.
--
-- 3. trg_submission_tells_moderators — the new project is told to each live moderator on its own, never ridden on the quarter-hour
--    digest (0507 made that so for a return to the queue; a replacement is an INSERT, and an INSERT rides the digest, which a
--    moderator who has already read this quarter hour's would never hear of again as news: 0509 told again after a READ, but a
--    moderator who has not read it is told nothing). v_back is true for an INSERT whose `replaces` is set. The words stay «مشروع أُعيد
--    إرساله للمراجعة», which are true. The customer who sent it is excluded already (app_account_id()). Restated from 0509's text.
--
-- 4. report_restore — a takedown of a project that was replaced is never undone: `restore_replaced` (a named refusal), asked after
--    the restore's own «nothing hidden here». Restated from 0400's text. request_review needs no change: the old project is deleted,
--    and it answers `request_reviewable` (404) for a deleted row.
--
-- 5. request_resubmit (0486) stays in SQL and is called by nobody: core's edit no longer moves a refused project back in place,
--    because a refused project is replaced. request_edit_tells_applicants (0299, 0469, 0475) likewise has no caller and no possible
--    recipient (a quote needs an open project, an invitation too): a replacement writes none of its notices.
--
-- 6. THREE THINGS THE REVIEW OF THIS BATCH FOUND (23 Nov 2026), each in the text below:
--    a. report_restore takes the old project's row FOR UPDATE before it asks `restore_replaced`. The replacement of a takedown never WRITES the old
--       row (a takedown's project is already deleted), so a restore that read its report before the replacement committed waited at the
--       restore's own UPDATE, then found `deleted_at = took_down_at` still true and brought the replaced project back beside its replacement.
--       Locking the row first makes the restore wait HERE and then see the successor. Lock order reports -> requests; request_replace never locks reports.
--    b. a takedown's replacement lets go of the old project's uploads as request_withdraw does for a refused one (its release finds the kept ones held by the
--       new rows and keeps them): the door skips request_withdraw for a deleted project, and a photograph the edit dropped stayed claimed and served for good.
--    c. request_replace takes the caller's account FOR SHARE as its FIRST statement (0440/0444's shape). Its INSERT reads the owner FOR SHARE (trg_set_owner_visible)
--       after the old project is locked; account_delete locks the account FIRST and then every `open` project, and a takedown keeps status `open`: a cycle, 40P01.
--       Account first, then project, is account_delete's order. A caller whose account has left is answered `unknown`.
--
-- 7. request_resubmit and request_edit_tells_applicants have no caller (5): EXECUTE is revoked from every app-facing role, so nothing can reach them by hand either.
--    The functions stay in SQL (their bodies are 0486's and 0299/0475's, held by their own tests, which call them as the owner).
--
-- WHO IS TOLD (every action tells, the owner's rule of 12 Nov 2026): each live moderator, a notice of its own (3); each contractor
-- of the old project, once (2e); nobody else — the customer is the one who acted. The ETL tells nobody (app_is_etl() in every
-- notice path used here).
--
-- READ COST. The old project and its successor by their keys; one probe of requests_replaces_key per taken-down row in the owner's
-- list (D9, only where a takedown stands), per D4 and per D10; one key read of the predecessor per queue card. Nothing scans.

ALTER TABLE requests ADD COLUMN replaces uuid UNIQUE REFERENCES requests(id);
ALTER TABLE requests ADD CONSTRAINT requests_replaces_not_self CHECK (replaces IS NULL OR replaces <> id);
COMMENT ON COLUMN requests.replaces IS
  'The project this one replaces (0511; the owner, 23 Nov 2026): a customer''s edit of a project a moderator refused or took down '
  'creates a NEW project and deletes the old one, and this is the link from the new to the old — for the record and the moderators'' '
  'card (the previous refusal), never shown to contractors. Written by request_replace alone (no column grant). UNIQUE: a project is '
  'replaced once. NULL for every other project.';
-- The app reads it (its own replacement, the queue's previous refusal); it writes it through no grant.
GRANT SELECT (replaces) ON requests TO mokawlon_app;
-- The reporting login reads every column of `requests` but the ones hidden on purpose (0312's test names them), and this is not one of them.
GRANT SELECT (replaces) ON requests TO mokawlon_ro;

CREATE FUNCTION request_replace(p_old uuid, p_slug text, p_draft jsonb, p_trades smallint[], p_site jsonb, p_inspiration jsonb,
                                OUT outcome text, OUT new_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  -- A replacement exists already: the double tap, or the retry after a timeout, meets the first one's row.
  SELECT n.id INTO new_id FROM requests n WHERE n.replaces = p_old;
  IF FOUND THEN outcome := 'already_replaced'; RETURN; END IF;
  -- Deleted by its owner, and no takedown standing: not there.
  IF o.deleted_at IS NOT NULL AND NOT my_content_taken_down('askedService', o.id, o.deleted_at) THEN
    outcome := 'unknown'; RETURN;
  END IF;
  -- Hired (in progress, completed, or cancelled after a hire, 0390): its own sentence.
  IF o.status IN ('inProgress', 'completed') OR o.cancelled_at IS NOT NULL THEN outcome := 'edit_hired'; RETURN; END IF;
  -- Replaceable: refused by a moderator and live, or hidden by a report's takedown that still stands.
  IF NOT (o.deleted_at IS NOT NULL OR o.status = 'rejected') THEN outcome := 'edit_locked'; RETURN; END IF;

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
      -- Hidden by a takedown already: the door above refuses a deleted project, so the same two notices, in the same words.
      SELECT coalesce(nullif(app_trim(name), ''), 'أحد العملاء') INTO v_name FROM accounts WHERE id = me;
      INSERT INTO notifications (account_id, type, title, body, opens, actor_id, by_system)
      SELECT a.contractor_id, 'requestUpdate', 'تم حذف الطلب',
             'حذف ' || v_name || ' الطلب الذي قدّمت عليه', 'myOffers'::notification_place, me, false
        FROM applications a
       WHERE a.request_id = p_old AND a.status IN ('pending', 'approved') AND a.contractor_id <> me;
      INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)
      SELECT i.contractor_id, 'requestUpdate', 'تم حذف الطلب',
             'حذف ' || v_name || ' الطلب الذي دُعيت إليه', me, false
        FROM request_invitations i
       WHERE i.request_id = p_old AND i.contractor_id <> me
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
END $$;
COMMENT ON FUNCTION request_replace(uuid, text, jsonb, smallint[], jsonb, jsonb) IS
  'A project a moderator refused or took down, edited by its customer, becomes a NEW pending project and the old one is deleted, in '
  'one transaction (0511; the owner, 23 Nov 2026): lock the old, meter, insert the new (the duplicate check excludes the old), '
  'trades and photographs, tell the old project''s contractors and end its live offers, delete the old. Answers (outcome, new_id): '
  'replaced, already_replaced (the first one''s id), edit_locked, edit_hired, unknown, replace_limit, duplicate_request, or a '
  'photograph''s own refusal. The customer''s alone; the moderators are told by 0373''s doorbell (0511 3).';
REVOKE ALL ON FUNCTION request_replace(uuid, text, jsonb, smallint[], jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_replace(uuid, text, jsonb, smallint[], jsonb, jsonb) TO mokawlon_app;

COMMENT ON FUNCTION request_resubmit(uuid) IS
  'A refused project its customer edited goes back to the moderators'' queue (0486): rejected -> pending, nothing else moved. '
  'NO CALLER since 0511: a refused project is replaced by a new one (request_replace), not moved back in place; kept in SQL, '
  'uncalled, pinned so by a test.';
-- 7: no app-facing role may call the two uncalled functions (the owner role, which the tests of their bodies use, still can).
REVOKE ALL ON FUNCTION request_resubmit(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION request_edit_tells_applicants(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- 3. trg_submission_tells_moderators: 0509's text, the requests branch changed.
CREATE OR REPLACE FUNCTION trg_submission_tells_moderators() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title text; v_body text; v_opens notification_place;
  v_back boolean := false;  -- 0507: a move back to pending after a decision, told on its own; 0511: so is a replacement
  v_name text;              -- 0507: the item, cut at a word, for that notice
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  -- Each table's columns are read only in its own branch (a field the row does not have is an error when its statement runs),
  -- and OLD only on an UPDATE.
  CASE TG_TABLE_NAME
    WHEN 'listings' THEN
      v_opens := 'listingQueue';
      v_title := 'عروض جديدة بانتظار المراجعة';
      v_body := 'وردت عروض جديدة للسوق بانتظار المراجعة في قائمة العروض.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.title, '')), 40);
        v_title := 'عرض أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال العرض' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة العروض.';
      END IF;
    WHEN 'properties' THEN
      v_opens := 'propertyQueue';
      v_title := 'عقارات جديدة بانتظار المراجعة';
      v_body := 'وردت عقارات جديدة بانتظار المراجعة في قائمة العقارات.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.title, '')), 40);
        v_title := 'عقار أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال العقار' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة العقارات.';
      END IF;
    WHEN 'sponsored_ads' THEN
      v_opens := 'adQueue';
      v_title := 'إعلانات جديدة بانتظار المراجعة';
      v_body := 'وردت إعلانات ممولة جديدة بانتظار المراجعة في قائمة الإعلانات.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.title, '')), 40);
        v_title := 'إعلان أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال الإعلان' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة الإعلانات.';
      END IF;
    WHEN 'requests' THEN
      v_opens := 'projectQueue';
      v_title := 'مشاريع جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات مشاريع جديدة بانتظار المراجعة في قائمة المشاريع.';
      -- 0511: a project that REPLACES a refused or taken-down one is told on its own, never on the digest: it is a new row, an
      -- INSERT, but the moderator's queue has just lost one and must hear of this one as the return it is (0507's reason).
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; ELSE v_back := NEW.replaces IS NOT NULL; END IF;
      IF v_back THEN
        -- A project has no title: its description names it, as the customer's own decision notice does (0466).
        v_name := notice_cut(app_trim(coalesce(NEW.details, '')), 40);
        v_title := 'مشروع أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال المشروع' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة المشاريع.';
      END IF;
    WHEN 'verification_requests' THEN
      v_opens := 'verificationQueue';
      v_title := 'طلبات توثيق جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات توثيق جديدة بانتظار المراجعة في قائمة التوثيق.';
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending' AND OLD.decided_by IS NOT NULL; END IF;
      IF v_back THEN
        v_name := notice_cut(app_trim(coalesce(NEW.contractor_name, '')), 40);
        v_title := 'طلب توثيق أُعيد إرساله للمراجعة';
        v_body := 'أُعيد إرسال طلب التوثيق' || CASE WHEN v_name <> '' THEN ' "' || v_name || '"' ELSE '' END
                  || ' وهو بانتظار المراجعة في قائمة التوثيق.';
      END IF;
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, by_system, opens)
  SELECT m.account_id, 'system', v_title, v_body, true, v_opens
    FROM moderators m
   WHERE m.revoked_at IS NULL
     AND m.account_id IS DISTINCT FROM app_account_id()
     -- A new submission rides a notice of its kind from the quarter hour while that moderator has not read it (0509: read, it
     -- is told again); a return to the queue is told on its own (0507).
     AND (v_back OR NOT EXISTS (SELECT 1 FROM notifications n
                                 WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                                   AND n.title = v_title AND n.created_at > now() - interval '15 minutes'
                                   AND NOT n.read));
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_submission_tells_moderators() IS
  'A listing, property, sponsored announcement (0298), project request or verification request (0373) submitted tells each live '
  'moderator once per kind per quarter hour while that notice is unread, and again once they have read it (0509); one sent BACK '
  'to pending after a decision tells each of them on its own, naming it (0507), and so does a project that REPLACES a refused or '
  'taken-down one (0511). Either opens that kind''s queue (0374).';
REVOKE ALL ON FUNCTION trg_submission_tells_moderators() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- 4. report_restore: 0400's text, `restore_replaced` added.
CREATE OR REPLACE FUNCTION public.report_restore(p_report uuid, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; t report_targets%ROWTYPE; back int;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'a takedown is restored by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  SELECT * INTO r FROM reports WHERE id = p_report FOR UPDATE;

  -- 0400 (NOTIFY-ALL D1): DECISION W, which this door never had. A restore DECIDES the report it puts back (the last statement
  -- below dismisses it), so a moderator tied to either party is refused here exactly as report_resolve refuses them (0387): the
  -- same two accounts_related calls, the moderator's id FIRST so that only the arms the moderator created can bar, and either
  -- party may be gone (a departed party is related to nobody). It comes before every other answer, so a tied moderator learns
  -- nothing of the report's state, and before anything is written.
  IF FOUND AND (accounts_related(app_account_id(), r.reported_id)
                OR accounts_related(app_account_id(), r.reporter_id)) THEN
    RAISE EXCEPTION 'this report is routed to a moderator without a connection to either party' USING ERRCODE = '42501', CONSTRAINT = 'report_routed';
  END IF;
  IF NOT FOUND OR NOT r.took_down OR r.content_id IS NULL THEN
    RAISE EXCEPTION 'there is nothing hidden under this report to restore' USING ERRCODE = '23514', CONSTRAINT = 'restore_nothing';
  END IF;
  SELECT * INTO t FROM report_targets WHERE kind = r.kind;
  -- 0511: A PROJECT ITS CUSTOMER REPLACED IS NOT PUT BACK. A takedown they answered by editing into a new project is over: the
  -- old row stays deleted for good (a successor holds `replaces` = it), whatever this report's takedown stamp still says.
  -- THE PROJECT'S ROW FIRST, FOR UPDATE (6a): a replacement of a takedown holds the old row without writing it, and the restore must wait for its commit
  -- HERE, where the next statement sees the successor, and not at its own UPDATE below, where `deleted_at = took_down_at` is still true.
  IF r.kind = 'askedService' THEN
    PERFORM 1 FROM requests WHERE id = r.content_id FOR UPDATE;
    IF EXISTS (SELECT 1 FROM requests n WHERE n.replaces = r.content_id) THEN
      RAISE EXCEPTION 'this project was replaced by its customer and is not restored' USING ERRCODE = '23514', CONSTRAINT = 'restore_replaced';
    END IF;
  END IF;
  -- Only the hiding this report did. A timestamp that is no longer the one the
  -- takedown wrote means somebody else — very likely the owner — has acted
  -- since, and undoing that is not this function's business. The takedown is
  -- undone WHOLE: where it recorded who made it, that goes too (0315) — a review
  -- restored with its `deleted_by` still set broke reviews_check3, and the
  -- restore answered 500 with the review still down.
  EXECUTE format('UPDATE %I SET %I = %s%s WHERE id = $1 AND %I IS NOT DISTINCT FROM %s',
                 t.target_table,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL THEN 'NULL' ELSE 'false' END,
                 CASE WHEN t.actor_column IS NOT NULL THEN format(', %I = NULL', t.actor_column) ELSE '' END,
                 coalesce(t.hide_at_column, t.hide_flag_column),
                 CASE WHEN t.hide_at_column IS NOT NULL
                      THEN quote_literal(r.took_down_at) || '::timestamptz' ELSE 'true' END)
    USING r.content_id;
  GET DIAGNOSTICS back = ROW_COUNT;
  UPDATE reports
     SET status = 'dismissed',
         resolution_note = coalesce(left(p_note, 300), 'أعيد المحتوى بعد المراجعة'),
         resolved_by = app_account_id(), resolved_at = now()
   WHERE id = p_report;
  -- NOTIFY-ALL C3 (0377): the owner is told the content is back — only when this restore is what put it back.
  IF back > 0 THEN PERFORM report_tells_owner(p_report, true); END IF;
  -- 0400 (NOTIFY-ALL D2): the reporter is told the report was looked at again, whether or not this restore is what put the
  -- content back: the report's own decision changed either way. Not the outcome (0387's rule); told once as the closing is.
  PERFORM report_restore_tells_reporter(p_report);
END $function$;

-- report_restore's grants, restated as 0400 left them: a CREATE OR REPLACE of a definer takes EXECUTE from every role (bootstrap's
-- event trigger mokawlon_functions_not_public), so it is the app's again, by name.
REVOKE ALL ON FUNCTION report_restore(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION report_restore(uuid, text) TO mokawlon_app;

