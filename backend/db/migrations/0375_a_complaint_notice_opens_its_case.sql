-- منصة مقاولون — TAP GAP, part 2: a complaint's notice opens its case, for each of its two parties.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 7 Nov, first-hand: every tap opens the linked page (app and site), and for the account a complaint is
-- against, "The case's status only": the respondent may open a read-only page for that case — its number, its
-- status and its dates — and never the complainant's name, phone, details or files. The complainant's tap opens
-- their own case the same way; the full record stays behind /complaints/track (the case number and the phone).
--
-- THE DOOR, complaint_case_for_me(id): one row for a caller who is a party to that case, nothing for anyone else —
-- a stranger, a signed-out caller, an id that is no case — so the answer says nothing about whether a case exists.
-- Its columns ARE the disclosure, and the test holds them: the number, the caller's role, the status and its
-- label in the caller's words, and the three dates. The complainant is the live account whose phone filed the case
-- (complaint_register files by phone, signed in or not); the respondent is `against_id`. A caller who is both is
-- the complainant. The label is `complaint_statuses.label_ar`, which speaks to the complainant («بانتظار إيضاح منك»,
-- «مسحوبة بطلبك»), so the respondent's two are said of the complainant instead, as 0373's notice says the first.
--
-- THE NOTICES: every party notice 0373 writes now opens its case (`opens = 'complaint'`, `target_id` the case's
-- id; 0374's constraint holds a case to its id). Those written already are given their case by the number inside
-- their isolate, and only where the reader is a party to that case. The moderators' digest keeps its queue.

-- Up Migration

CREATE FUNCTION complaint_case_for_me(p_case uuid)
RETURNS TABLE(case_number text, role text, status complaint_status, status_label text,
              registered_at timestamptz, due_at timestamptz, closed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT c.case_number, r.role, c.status,
         CASE WHEN r.role = 'respondent' AND c.status = 'awaitingComplainant' THEN 'بانتظار إيضاح من مقدم الشكوى'
              WHEN r.role = 'respondent' AND c.status = 'withdrawn' THEN 'سحبها مقدم الشكوى'
              ELSE s.label_ar END,
         c.registered_at, c.due_at, c.closed_at
    FROM complaints c
    JOIN complaint_statuses s ON s.status = c.status
   CROSS JOIN LATERAL (SELECT CASE
           WHEN EXISTS (SELECT 1 FROM accounts a
                         WHERE a.id = app_account_id() AND a.phone = c.complainant_phone AND a.deleted_at IS NULL) THEN 'complainant'
           WHEN c.against_id = app_account_id() THEN 'respondent' END AS role) r
   WHERE c.id = p_case AND app_account_id() IS NOT NULL AND r.role IS NOT NULL
$$;
COMMENT ON FUNCTION complaint_case_for_me(uuid) IS
  'TAP GAP (0375; owner, 7 Nov: "The case''s status only"): a case''s number, the caller''s role, its status in the '
  'caller''s words and its dates — to a party to it, and nothing to anyone else. Never a name, phone, detail or file.';
REVOKE ALL ON FUNCTION complaint_case_for_me(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION complaint_case_for_me(uuid) TO mokawlon_app;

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
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT x.who, 'system', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || x.label || '.', true, 'complaint', c.id
      FROM (VALUES (v_complainant, v_label),
                   (v_respondent, CASE WHEN NEW.status = 'awaitingComplainant'
                                       THEN 'بانتظار إيضاح من مقدم الشكوى' ELSE v_label END)) x(who, label)
     WHERE x.who IS NOT NULL;
    RETURN NULL;
  END IF;

  IF v_respondent IS NOT NULL THEN
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT v_respondent, 'system', s.title, s.body, true, 'complaint', c.id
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

-- The party notices already written: the case by the number in their isolate, only to a party to it.
UPDATE notifications n SET opens = 'complaint', target_id = c.id
  FROM complaints c
 WHERE n.by_system AND n.type = 'system' AND n.opens IS NULL
   AND n.target_type IS NULL AND n.target_id IS NULL AND n.legacy_target IS NULL
   AND (n.title IN ('قُدّمت شكوى بحقك') OR n.title ~ ('^(صدر قرار في الشكوى|رد جديد على الشكوى|تظلّم على قرار الشكوى|سُحبت الشكوى|مرفقات جديدة على الشكوى) ' || chr(8294)))
   AND c.case_number = substring(n.title || ' ' || n.body FROM chr(8294) || '([^' || chr(8297) || ']+)' || chr(8297))
   AND (c.against_id = n.account_id
        OR EXISTS (SELECT 1 FROM accounts a WHERE a.id = n.account_id AND a.phone = c.complainant_phone));
