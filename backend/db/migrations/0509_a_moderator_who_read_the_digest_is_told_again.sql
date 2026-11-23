-- منصة مقاولون — 0509: a moderator who has READ the quarter hour's digest is told again of the next new submission; while it is unread, the next one rides it.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 23 Nov 2026, first-hand (pathwalk, the open decision after 0507): «alert again». A new submission that arrives
-- after a moderator has already read the quarter hour's digest of its kind gives THAT moderator a new unread notice and its push;
-- while their digest is still unread, new submissions keep riding it, as before, so nobody is flooded. Per moderator: one may have
-- read it and another not.
--
-- THE THREE DIGEST WRITERS, each its latest definition with one condition added to its «told already» check and nothing else:
--   trg_submission_tells_moderators  listings, properties, sponsored ads (0298), project and verification requests (0373), as 0507
--                                    left it (a return to the queue is still told on its own, 0507)
--   trg_reports_tell_moderators      «بلاغ جديد» (0290), as 0374 left it
--   trg_complaint_step_tells         «شكاوى جديدة بانتظار المراجعة», a complaint filed or appealed (0373), as 0407 left it
-- The condition: the notice that stands for the quarter hour must also be UNREAD (`NOT n.read`). Read — by the inbox's «read all»,
-- by its row, or by a tap on its push (K3, K4) — it stands for nothing new, and the next arrival writes a fresh notice, which the
-- ones after it ride while it is unread. Deleted, it is not there, as before.
--
-- THE BOUND. 0290 coalesced because a by-system notice has no actor for the push meter to count, so a stranger filing in numbers
-- would buzz every moderator per filing. It still cannot: a moderator hears again only after reading, so at most one notice per
-- kind per read of theirs, a human pace, and a moderator who does not read gets one per quarter hour, as before.
--
-- Read cost: the check still reads `notifications_system_recent` (account_id, title, created_at), the few notices of that title
-- in the quarter hour; `read` is checked on those rows, not indexed. Putting `read` in the partial index's predicate would make
-- every «mark read» of ANY notice a non-HOT update (a column in an index predicate counts as indexed), to save a heap check on
-- rows bounded by one per read.

-- Up Migration

CREATE OR REPLACE FUNCTION trg_submission_tells_moderators() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title text; v_body text; v_opens notification_place;
  v_back boolean := false;  -- 0507: a move back to pending after a decision, told on its own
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
      IF TG_OP = 'UPDATE' THEN v_back := OLD.status IS DISTINCT FROM 'pending'; END IF;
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
  'to pending after a decision tells each of them on its own, naming it (0507). Either opens that kind''s queue (0374).';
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
     -- Told already within the quarter hour, and not read yet: this filing rides that notice (0509: read, it is told again).
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                        AND n.title = 'بلاغ جديد' AND n.created_at > now() - interval '15 minutes'
                        AND NOT n.read);
  RETURN NULL;
END $$;
COMMENT ON FUNCTION trg_reports_tell_moderators() IS
  'One «بلاغ جديد» notice per live moderator per quarter hour while it is unread, never per filing (0290): a system notice has no actor, so the push meter cannot bound it; the coalescing does, and a moderator who has read it is told again (0509), at most once per read. It opens the reports queue (0374).';
REVOKE ALL ON FUNCTION trg_reports_tell_moderators() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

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
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT x.who, 'moderation', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || x.label || '.', true, 'complaint', c.id
      FROM (VALUES (v_complainant, v_label),
                   (v_respondent, CASE WHEN NEW.status = 'awaitingComplainant'
                                       THEN 'بانتظار إيضاح من مقدم الشكوى' ELSE v_label END)) x(who, label)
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

  IF v_step IN ('filed', 'appealed') THEN
    INSERT INTO notifications (account_id, type, title, body, by_system, opens)
    SELECT m.account_id, 'system', 'شكاوى جديدة بانتظار المراجعة',
           'وردت شكاوى جديدة بانتظار المراجعة في سجل الشكاوى.', true, 'complaintQueue'
      FROM moderators m
     WHERE m.revoked_at IS NULL
       AND m.account_id IS DISTINCT FROM v_me
       AND m.account_id IS DISTINCT FROM (SELECT a.id FROM accounts a WHERE a.phone = c.complainant_phone AND a.deleted_at IS NULL)
       -- Told already within the quarter hour, and not read yet: this case rides that notice (0298's rule; 0509: read, it is told
       -- again).
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = 'شكاوى جديدة بانتظار المراجعة' AND n.created_at > now() - interval '15 minutes'
                          AND NOT n.read);
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_complaint_step_tells() FROM PUBLIC;
