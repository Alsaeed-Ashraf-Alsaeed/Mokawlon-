-- منصة مقاولون — NOTIFY-ALL, batch A + D: a project request and a verification request tell the
-- moderators they are waiting, and every step of a complaint tells the parties it is not theirs.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 6 Nov, first-hand: every action tells "everyone it affects" — the item's owner, the other
-- party, and the moderators for anything awaiting review; never the one who did it. And on complaints,
-- 7 Nov, first-hand: "both and every single action should push a notifcation" — the complainant and the
-- account the complaint is against are each told of every step that is not their own.
--
-- A. THE MODERATORS. 0298's digest (one notice per live moderator per kind per quarter hour, the
-- submitter left out, no target) gains two kinds it did not know: a PROJECT REQUEST is born pending and
-- waits in the projects queue, and a VERIFICATION REQUEST waits in the verification queue. A project's
-- edit never changes its status (D4: contractors have applied to it), so its queue is reached by a
-- filing, or by a moderator putting one back; a verification is reached by a submission and by every
-- RESUBMISSION, which `trg_verification_submit` (0110) counts in `submissions` and sends back to
-- pending — and a malformed number it rejects in the same statement never waits, so tells nobody.
-- A complaint filed or appealed waits in the register: the complaint trigger below tells the
-- moderators of those two, with the same quarter hour, so an appeal rides a filing's notice.
--
-- D. THE PARTIES. Every step of a case is a row of `complaint_timeline`, written by exactly seven
-- doors: complaint_register (ordinal 1), complaint_respond, complaint_decide (twice when conflicted, the
-- second INTERNAL), complaint_appeal, complaint_withdraw and complaint_evidence_complete (internal once
-- the case no longer takes evidence, 0278). So the notice is one AFTER INSERT trigger on the timeline,
-- for PUBLIC rows only — an internal line is the register's own and tells nobody — and no door is
-- restated. Which step a row is, read from the row:
--   ordinal 1                                   → filed      (the respondent; the moderators)
--   status withdrawn (only the complainant's)   → withdrawn  (the respondent)
--   actor platform                              → decided    (both)
--   status appealed, the row before not         → appealed   (the respondent; the moderators)
--   a file of this case completed in this tx    → attached   (the respondent)
--   any other complainant line                  → replied    (the respondent)
-- The complainant only ever acts as the complainant: the respondent has no door into a case, so "the
-- other party" of a complainant's step is the respondent, and of a moderator's decision, both.
--
-- WHO THEY ARE. The complainant is the live account whose phone filed the case — a complaint is filed
-- by phone, signed in or not, and one filed by a phone with no account tells nobody. The respondent is
-- `against_id`, the live account `against_phone` named at filing (complaint_register resolves it then).
-- The account that did the step — `app_account_id()`, a deciding moderator or a signed-in filer — is
-- never told of it, and the respondent is not told as "the other party" of a case they filed.
--
-- WHAT THEY ARE TOLD. `system`, by the system, no actor (nobody's identity travels: not the
-- complainant's to the respondent, not the moderator's), and NO TARGET: a case is followed by its
-- number at /complaints/track, which the complainant can open and the respondent cannot. The case
-- number is in every title, inside an LTR isolate (U+2066…U+2069): «MK-2026-000123-ABCD» is Latin,
-- digits and hyphens, which an RTL line would reorder on both clients (phone's N1). A decision's body
-- is the case's status in `complaint_statuses.label_ar` — the complainant's own wording, so the
-- respondent's copy says «بانتظار إيضاح من مقدم الشكوى» where the complainant's says «بانتظار إيضاح منك».
-- One notice per step: a step is something a person did, already metered at its door (the intake
-- quota, the track quota), and coalescing it would hide which case moved.

-- Up Migration

CREATE OR REPLACE FUNCTION trg_submission_tells_moderators() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_title text; v_body text;
BEGIN
  IF app_is_etl() THEN RETURN NULL; END IF;
  CASE TG_TABLE_NAME
    WHEN 'listings' THEN
      v_title := 'عروض جديدة بانتظار المراجعة';
      v_body := 'وردت عروض جديدة للسوق بانتظار المراجعة في قائمة العروض.';
    WHEN 'properties' THEN
      v_title := 'عقارات جديدة بانتظار المراجعة';
      v_body := 'وردت عقارات جديدة بانتظار المراجعة في قائمة العقارات.';
    WHEN 'sponsored_ads' THEN
      v_title := 'إعلانات جديدة بانتظار المراجعة';
      v_body := 'وردت إعلانات ممولة جديدة بانتظار المراجعة في قائمة الإعلانات.';
    WHEN 'requests' THEN
      v_title := 'مشاريع جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات مشاريع جديدة بانتظار المراجعة في قائمة المشاريع.';
    WHEN 'verification_requests' THEN
      v_title := 'طلبات توثيق جديدة بانتظار المراجعة';
      v_body := 'وردت طلبات توثيق جديدة بانتظار المراجعة في قائمة التوثيق.';
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT m.account_id, 'system', v_title, v_body, true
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
  '(0298), project request or verification request (0373) is submitted or sent back to pending — never per submission.';
REVOKE ALL ON FUNCTION trg_submission_tells_moderators() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER requests_tell_moderators AFTER INSERT ON requests
  FOR EACH ROW WHEN (NEW.status = 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
CREATE TRIGGER requests_tell_moderators_again AFTER UPDATE ON requests
  FOR EACH ROW WHEN (NEW.status = 'pending' AND OLD.status IS DISTINCT FROM 'pending' AND NEW.deleted_at IS NULL)
  EXECUTE FUNCTION trg_submission_tells_moderators();
CREATE TRIGGER verification_requests_tell_moderators AFTER INSERT ON verification_requests
  FOR EACH ROW WHEN (NEW.status = 'pending')
  EXECUTE FUNCTION trg_submission_tells_moderators();
-- A resubmission is the one update that counts one more submission (trg_verification_submit); a scan's
-- mirror, a decision, or a claim moves nothing a moderator has not seen.
CREATE TRIGGER verification_requests_tell_moderators_again AFTER UPDATE ON verification_requests
  FOR EACH ROW WHEN (NEW.status = 'pending' AND NEW.submissions IS DISTINCT FROM OLD.submissions)
  EXECUTE FUNCTION trg_submission_tells_moderators();

CREATE FUNCTION trg_complaint_step_tells() RETURNS trigger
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
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT m.account_id, 'system', 'شكاوى جديدة بانتظار المراجعة',
           'وردت شكاوى جديدة بانتظار المراجعة في سجل الشكاوى.', true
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
COMMENT ON FUNCTION trg_complaint_step_tells() IS
  'Every public step of a complaint tells the parties it is not theirs — the respondent of each complainant step, '
  'both of a decision — and a filing or appeal tells the moderators once a quarter hour (0373; owner, 7 Nov).';
REVOKE ALL ON FUNCTION trg_complaint_step_tells() FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE TRIGGER complaint_timeline_tells AFTER INSERT ON complaint_timeline
  FOR EACH ROW WHEN (NEW.public)
  EXECUTE FUNCTION trg_complaint_step_tells();
