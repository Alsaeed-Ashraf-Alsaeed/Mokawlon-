-- منصة مقاولون — TAP GAP, part 1: a notice that is about no one row still opens a page.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 7 Nov, first-hand (phone relayed it, main2 confirmed it): "pressing any notification on the bell
-- inside the app should redirect the user to the linked page", app and site. Every notice the new backend writes
-- carries a target except the ones that stand for no single row: the moderators' quarter-hour digests (0290's
-- «بلاغ جديد», 0298's three, 0373's three) and the welcome (0343). Each now names the page it opens.
--
-- A COLUMN, NOT MORE `notification_target` LABELS. That enum is not the inbox's alone: content_view, slug_resolve
-- and legacy_slugs.entity take it too, so a label «propertyQueue» there would be a content kind those doors accept.
-- `opens` is a type of its own, `notification_place`, beside the target:
--   the seven queues     — a listed moderator's queue for that kind; target_id NULL;
--   account              — the reader's own profile (the welcome); target_id NULL;
--   complaint            — one case, target_id its id (TAP GAP part 2 writes it; the read door comes with it).
-- A row has a content target or a place, never both (notifications_check1, restated). Core's K1 reports a place
-- as `targetType` with `targetId` null (or the case's id), so a client reads one field, and the push job carries it.
--
-- Existing rows: the digests and welcomes already written are given their place by title. A digest's title is
-- fixed by its writer and nothing else writes a by-system `system` notice with it; the welcome's title is its
-- writer's prefix. Rows from the old app (they have a legacy target or none) are left as they are.

-- Up Migration

CREATE TYPE notification_place AS ENUM
  ('propertyQueue', 'listingQueue', 'adQueue', 'reportQueue', 'projectQueue', 'verificationQueue', 'complaintQueue',
   'account', 'complaint');
COMMENT ON TYPE notification_place IS
  'What a tap on a notice opens when it is not one content row (0374): a moderator queue, the reader''s profile, or a complaint case.';

ALTER TABLE notifications ADD COLUMN opens notification_place;
COMMENT ON COLUMN notifications.opens IS
  'The page a tap opens when the notice is about no content row (0374); NULL for a content target or none.';
-- K1 and K3 read it as the caller, under notifications_own.
GRANT SELECT (opens) ON notifications TO mokawlon_app;

ALTER TABLE notifications DROP CONSTRAINT notifications_check1;
ALTER TABLE notifications ADD CONSTRAINT notifications_check1 CHECK (
  CASE WHEN opens IS NULL THEN (target_type IS NULL) = ((target_id IS NULL) AND (legacy_target IS NULL))
       ELSE target_type IS NULL AND legacy_target IS NULL AND (target_id IS NOT NULL) = (opens = 'complaint') END);

CREATE OR REPLACE FUNCTION trg_submission_tells_moderators() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title text; v_body text; v_opens notification_place;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  CASE TG_TABLE_NAME
    WHEN 'listings' THEN
      v_opens := 'listingQueue';
      v_title := 'عروض جديدة بانتظار المراجعة';
      v_body := 'وردت عروض جديدة للسوق بانتظار المراجعة في قائمة العروض.';
    WHEN 'properties' THEN
      v_opens := 'propertyQueue';
      v_title := 'عقارات جديدة بانتظار المراجعة';
      v_body := 'وردت عقارات جديدة بانتظار المراجعة في قائمة العقارات.';
    WHEN 'sponsored_ads' THEN
      v_opens := 'adQueue';
      v_title := 'إعلانات جديدة بانتظار المراجعة';
      v_body := 'وردت إعلانات ممولة جديدة بانتظار المراجعة في قائمة الإعلانات.';
    WHEN 'requests' THEN
      v_opens := 'projectQueue';
      v_title := 'مشاريع جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات مشاريع جديدة بانتظار المراجعة في قائمة المشاريع.';
    WHEN 'verification_requests' THEN
      v_opens := 'verificationQueue';
      v_title := 'طلبات توثيق جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات توثيق جديدة بانتظار المراجعة في قائمة التوثيق.';
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, by_system, opens)
  SELECT m.account_id, 'system', v_title, v_body, true, v_opens
    FROM moderators m
   WHERE m.revoked_at IS NULL
     AND m.account_id IS DISTINCT FROM app_account_id()
     -- Told already within the quarter hour: this submission rides that notice.
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                        AND n.title = v_title AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_submission_tells_moderators() IS
  'One notice per live moderator per kind per quarter hour when a listing, property, sponsored announcement '
  '(0298), project request or verification request (0373) is submitted or sent back to pending — never per submission; '
  'it opens that kind''s queue (0374).';
REVOKE ALL ON FUNCTION trg_submission_tells_moderators() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION trg_reports_tell_moderators()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  INSERT INTO notifications (account_id, type, title, body, by_system, opens)
  SELECT m.account_id, 'system', 'بلاغ جديد',
         'وردت بلاغات جديدة بانتظار المراجعة في قائمة البلاغات.', true, 'reportQueue'
    FROM moderators m
   WHERE m.revoked_at IS NULL
     AND m.account_id IS DISTINCT FROM NEW.reporter_id
     -- Told already within the quarter hour: this filing rides that notice.
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                        AND n.title = 'بلاغ جديد' AND n.created_at > now() - interval '15 minutes');
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_reports_tell_moderators() IS
  'One «بلاغ جديد» notice per live moderator per quarter hour, never per filing (0290): a system notice has no actor, so the push meter cannot bound it; the coalescing does. It opens the reports queue (0374).';
REVOKE ALL ON FUNCTION trg_reports_tell_moderators() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION trg_complaint_step_tells() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c complaints%ROWTYPE;
  v_case text;
  v_complainant uuid;
  v_respondent uuid;
  v_step text;
  v_label text;
  v_me uuid := app_account_id();
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  SELECT * INTO c FROM complaints WHERE id = NEW.complaint_id;
  v_case := chr(8294) || c.case_number || chr(8297);
  SELECT a.id INTO v_complainant FROM accounts a WHERE a.phone = c.complainant_phone AND a.deleted_at IS NULL;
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

  IF v_step = 'decided' THEN
    SELECT s.label_ar INTO v_label FROM complaint_statuses s WHERE s.status = NEW.status;
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT x.who, 'system', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || x.label || '.', true
      FROM (VALUES (v_complainant, v_label),
                   (v_respondent, CASE WHEN NEW.status = 'awaitingComplainant'
                                       THEN 'بانتظار إيضاح من مقدم الشكوى' ELSE v_label END)) x(who, label)
     WHERE x.who IS NOT NULL;
    RETURN NULL;
  END IF;

  IF v_respondent IS NOT NULL THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT v_respondent, 'system', s.title, s.body, true
      FROM (VALUES
        ('filed', 'قُدّمت شكوى بحقك', 'سُجّلت الشكوى رقم ' || v_case || ' بحقك وهي قيد المراجعة.'),
        ('replied', 'رد جديد على الشكوى ' || v_case, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى.'),
        ('appealed', 'تظلّم على قرار الشكوى ' || v_case, 'قدّم مقدم الشكوى تظلمًا على القرار، وهو قيد النظر.'),
        ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه.'),
        ('attached', 'مرفقات جديدة على الشكوى ' || v_case, 'أرفق مقدم الشكوى مستندًا جديدًا بالشكوى.')
      ) s(step, title, body)
     WHERE s.step = v_step;
  END IF;

  IF v_step IN ('filed', 'appealed') THEN
    INSERT INTO notifications (account_id, type, title, body, by_system, opens)
    SELECT m.account_id, 'system', 'شكاوى جديدة بانتظار المراجعة',
           'وردت شكاوى جديدة بانتظار المراجعة في سجل الشكاوى.', true, 'complaintQueue'
      FROM moderators m
     WHERE m.revoked_at IS NULL
       AND m.account_id IS DISTINCT FROM v_me
       AND m.account_id IS DISTINCT FROM (SELECT a.id FROM accounts a WHERE a.phone = c.complainant_phone AND a.deleted_at IS NULL)
       -- Told already within the quarter hour: this case rides that notice (0298's rule).
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = 'شكاوى جديدة بانتظار المراجعة' AND n.created_at > now() - interval '15 minutes');
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION trg_complaint_step_tells() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION account_welcome() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); acc accounts%ROWTYPE; welcome uuid;
BEGIN
  IF app_is_etl() OR me IS NULL THEN RETURN 0; END IF;
  SELECT * INTO acc FROM accounts WHERE id = me;
  IF NOT FOUND OR acc.created_at IS DISTINCT FROM now() THEN RETURN 0; END IF;
  INSERT INTO notifications (account_id, type, title, body, by_system, opens)
  SELECT me, 'system', 'أهلًا بك في مقاولون، ' || coalesce(nullif(app_trim(acc.name), ''), 'أحد المستخدمين'),
         CASE WHEN EXISTS (SELECT 1 FROM contractor_profiles p WHERE p.account_id = me)
              THEN 'أكمل ملفك وأضف خدماتك، وسيصلك إشعار بكل طلب جديد يناسبك'
              ELSE 'انشر طلبك الأول وسيصلك إشعار فور تقديم المقاولين لعروضهم' END,
         true, 'account'
   WHERE NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = me AND n.type = 'system' AND n.by_system
                        AND n.title LIKE 'أهلًا بك في مقاولون، %')
  RETURNING id INTO welcome;
  IF welcome IS NULL THEN RETURN 0; END IF;
  DELETE FROM outbox WHERE dedupe_key = 'push:' || welcome::text;
  RETURN 1;
END $$;
REVOKE ALL ON FUNCTION account_welcome() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_welcome() TO mokawlon_app;

-- The push carries the place as the clients' targetType (the app opens a pushed notice as it opens a tapped one).
-- The row type changes, so the function is dropped and made again, with its one grant.
DROP FUNCTION push_job(uuid);
CREATE FUNCTION push_job(p_notification uuid)
 RETURNS TABLE(recipient uuid, actor uuid, by_system boolean, token text, platform device_platform, title text, body text,
               target_type notification_target, target_id uuid, opens notification_place)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n notifications%ROWTYPE; legacy_until timestamptz;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'a push answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  IF p_notification IS NULL THEN
    RAISE EXCEPTION 'a notification id is required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO n FROM notifications WHERE id = p_notification;
  -- Gone, or read before the queue reached it: nothing to send, and not an error.
  IF NOT FOUND OR n.read THEN RETURN; END IF;
  IF NOT account_is_live(n.account_id) THEN RETURN; END IF;
  -- The block, which fails closed inside `push_allowed`.
  IF NOT push_allowed(n.actor_id, n.account_id) THEN RETURN; END IF;
  -- The ceiling is NOT taken here (0229): the worker takes it when a push is about to go.
  legacy_until := push_legacy_until();
  RETURN QUERY
  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id, n.opens
    FROM push_tokens t
   WHERE t.account_id = n.account_id AND t.dead_at IS NULL
     -- Only where a sign-in still lives, or inside the legacy window (0294).
     AND push_token_deliverable(t.legacy, t.family_id, legacy_until)
   ORDER BY t.updated_at DESC, t.token
   LIMIT 20;
END $$;
REVOKE ALL ON FUNCTION push_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;

-- The rows already written. Exact titles, by-system `system` notices with no target of any kind.
UPDATE notifications n SET opens = x.opens
  FROM (VALUES ('بلاغ جديد', 'reportQueue'::notification_place),
               ('عروض جديدة بانتظار المراجعة', 'listingQueue'), ('عقارات جديدة بانتظار المراجعة', 'propertyQueue'),
               ('إعلانات جديدة بانتظار المراجعة', 'adQueue'), ('مشاريع جديدة بانتظار المراجعة', 'projectQueue'),
               ('طلبات توثيق جديدة بانتظار المراجعة', 'verificationQueue'),
               ('شكاوى جديدة بانتظار المراجعة', 'complaintQueue')) x(title, opens)
 WHERE n.title = x.title AND n.by_system AND n.type = 'system'
   AND n.target_type IS NULL AND n.target_id IS NULL AND n.legacy_target IS NULL AND n.opens IS NULL;
UPDATE notifications n SET opens = 'account'
 WHERE n.title LIKE 'أهلًا بك في مقاولون، %' AND n.by_system AND n.type = 'system'
   AND n.target_type IS NULL AND n.target_id IS NULL AND n.legacy_target IS NULL AND n.opens IS NULL;
