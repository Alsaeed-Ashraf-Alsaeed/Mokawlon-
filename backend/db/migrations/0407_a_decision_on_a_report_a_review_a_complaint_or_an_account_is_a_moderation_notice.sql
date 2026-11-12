-- Up Migration
-- A moderator's decision on a report, a review, a complaint or an account reaches the person as a `moderation` notice (M2; the owner, 11 Nov
-- 2026, first-hand: "6 make them always show").
--
-- THE OWNER'S ANSWER. What a moderator decided about someone must always show on their phone, so it has a notification type of its own,
-- `moderation` (0404): the settings page lists it but never lets a person switch it off, and the badge never hides it. 0404 added the type and
-- the channel and nothing wrote it yet. This migration moves the WRITERS of the small ones; 0408 moves the project and advert doors. A writer
-- that has not moved keeps the type it had (system, requestUpdate, ...), which a person CAN mute. The list was agreed with the app lane
-- (mokawlon-25) on 11 Nov: list A (ten writers) and list B (the three advert doors), read from the installed definers.
--
-- WHAT MOVES is the TYPE of the notice and nothing else: the title, the body, the target, who is told and who is not, and every condition and
-- every dedupe are as they were. Nine definers, each its installed body with the counted substitutions below (the test applies the same
-- substitutions to the previous migration's text and compares the result with this file's body and with the installed function, 0301's method):
--   report_tells_owner         a takedown or a restore, told to the owner of the reported content. It chose a type by the KIND of content
--                              (system, propertyUpdate, listingUpdate, sponsoredAdUpdate, requestUpdate); all five now say moderation, so
--                              the choosing is gone and the variable keeps the one value.
--   report_tells_reporter      «راجعنا بلاغك»              report_restore_tells_reporter   «أُعيد النظر في بلاغك»
--   review_delete              the writer of a deleted review     review_tells_subject    the account a review is about (0400 D3)
--   verification_decide        «تم توثيق حسابك» / «لم يتم قبول طلب التوثيق» (this is also the «not open yet» refusal of a new sign-up)
--   trg_complaint_step_tells   the decision notice to both parties and the respondent's five steps
--   account_unsuspend, suspension_end_sweep   «انتهى إيقاف حسابك» (a suspension's START writes no notice; only its END is told)
--
-- WHAT STAYS. The doorbell inside trg_complaint_step_tells that tells the MODERATORS «شكاوى جديدة بانتظار المراجعة» stays `system`: it is not a
-- decision about anybody, and its dedupe reads that type (n.type = 'system'), so the two must stay together. Also unchanged: the other doorbells
-- to moderators (trg_reports_tell_moderators, trg_submission_tells_moderators), matchingProject, property_licence_sweep (0227), nafath_bind
-- (0293), ended_runs_tell_owners (0394), the notices to the other side of a deal, an application or a request, and account_welcome.
--
-- WHY NOTHING ELSE HAS TO MOVE WITH IT. No dedupe of a moved writer reads its type (they key on the title and the time), the server writes every
-- row whatever a device mutes (the badge takes the muted types from the device, stream-routes.ts), and a row already written keeps the type it
-- was written with: the notices before this migration stay as they were, mutable, as history.
--
-- Restated, because the event trigger revokes a replaced definer's grants: each as it was (owner only for the internal helpers and the trigger
-- function; the app role for the doors; the worker for the sweep).


-- report_tells_owner
CREATE OR REPLACE FUNCTION public.report_tells_owner(p_report uuid, p_restored boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_type notification_type := 'moderation';
        v_place notification_place; v_target notification_target; v_target_id uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.content_id IS NULL OR r.reported_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلانك العقاري';
      IF p_restored THEN v_target := 'property'; v_target_id := r.content_id; ELSE v_place := 'myProperties'; END IF;
    WHEN 'good' THEN v_what := 'إعلانك في سوق المواد';
      IF p_restored THEN v_target := 'listing'; v_target_id := r.content_id; ELSE v_place := 'myListings'; END IF;
    WHEN 'sponsoredAd' THEN v_what := 'إعلانك الممول';
      IF p_restored THEN v_target := 'sponsoredAd'; v_target_id := r.content_id; ELSE v_place := 'myAds'; END IF;
    WHEN 'askedService' THEN v_what := 'طلبك';
      IF p_restored THEN v_target := 'request'; v_target_id := r.content_id; ELSE v_place := 'myRequests'; END IF;
    WHEN 'ideaPhoto' THEN v_what := 'مشروعك في أعمالك السابقة';
      IF p_restored THEN v_target := 'worker'; v_target_id := r.reported_id; ELSE v_place := 'myPortfolio'; END IF;
    WHEN 'chatMessage' THEN v_what := 'رسالتك'; v_place := 'myChats';
    WHEN 'review' THEN v_what := 'تقييمك'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v WHERE v.id = r.content_id;
      IF v_target_id IS NULL THEN v_target := NULL; v_place := 'account'; END IF;
    WHEN 'comment' THEN v_what := 'تعليقك'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, v_type,
         CASE WHEN p_restored THEN 'أُعيد محتواك بعد المراجعة' ELSE 'تم إخفاء محتوى لك بعد مراجعة بلاغ' END,
         CASE WHEN p_restored THEN 'أُعيد ' || v_what || ' بعد المراجعة.' ELSE 'أُخفي ' || v_what || ' بعد مراجعة بلاغ عليه.' END,
         v_target, v_target_id, v_place, true
    FROM accounts a WHERE a.id = r.reported_id AND a.deleted_at IS NULL;
  -- 0400 (NOTIFY-ALL D3): a review is about somebody, and their rating moved with it: the reviewed account is told too.
  IF r.kind = 'review' THEN PERFORM review_tells_subject(r.content_id, p_restored); END IF;
END $function$;
REVOKE ALL ON FUNCTION report_tells_owner(uuid,boolean) FROM PUBLIC;

-- report_tells_reporter
CREATE OR REPLACE FUNCTION public.report_tells_reporter(p_report uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_place notification_place;
        v_target notification_target; v_target_id uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.reporter_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلان عقاري'; v_target := 'property'; v_target_id := r.content_id;
    WHEN 'good' THEN v_what := 'إعلان في سوق المواد'; v_target := 'listing'; v_target_id := r.content_id;
    WHEN 'sponsoredAd' THEN v_what := 'إعلان ممول'; v_target := 'sponsoredAd'; v_target_id := r.content_id;
    WHEN 'askedService' THEN v_what := 'طلب مشروع'; v_target := 'request'; v_target_id := r.content_id;
    WHEN 'offer' THEN v_what := 'عرض سعر'; v_target := 'request';
      SELECT a.request_id INTO v_target_id FROM applications a WHERE a.id = r.content_id;
    WHEN 'profile' THEN v_what := 'حساب'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'ideaPhoto' THEN v_what := 'عمل في الأعمال السابقة'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'review' THEN v_what := 'تقييم'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v WHERE v.id = r.content_id;
    WHEN 'chatMessage' THEN v_what := 'رسالة'; v_place := 'myChats';
    WHEN 'comment' THEN v_what := 'تعليق'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  IF v_target IS NOT NULL AND (v_target_id IS NULL OR (v_target = 'worker' AND NOT EXISTS (
       SELECT 1 FROM contractor_profiles c WHERE c.account_id = v_target_id))) THEN
    v_target := NULL; v_target_id := NULL; v_place := 'account';
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, 'moderation', 'راجعنا بلاغك', 'راجع فريق مقاولون بلاغك عن ' || v_what || '. شكرًا لك.',
         v_target, v_target_id, v_place, true
    FROM accounts a
   WHERE a.id = r.reporter_id AND a.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = a.id AND n.title = 'راجعنا بلاغك' AND n.created_at >= r.filed_at
                        AND n.target_type IS NOT DISTINCT FROM v_target
                        AND n.target_id IS NOT DISTINCT FROM v_target_id
                        AND n.opens IS NOT DISTINCT FROM v_place);
END $function$;
REVOKE ALL ON FUNCTION report_tells_reporter(uuid) FROM PUBLIC;

-- report_restore_tells_reporter
CREATE OR REPLACE FUNCTION public.report_restore_tells_reporter(p_report uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_place notification_place;
        v_target notification_target; v_target_id uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.reporter_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلان عقاري'; v_target := 'property'; v_target_id := r.content_id;
    WHEN 'good' THEN v_what := 'إعلان في سوق المواد'; v_target := 'listing'; v_target_id := r.content_id;
    WHEN 'sponsoredAd' THEN v_what := 'إعلان ممول'; v_target := 'sponsoredAd'; v_target_id := r.content_id;
    WHEN 'askedService' THEN v_what := 'طلب مشروع'; v_target := 'request'; v_target_id := r.content_id;
    WHEN 'ideaPhoto' THEN v_what := 'عمل في الأعمال السابقة'; v_target := 'worker'; v_target_id := r.reported_id;
    WHEN 'review' THEN v_what := 'تقييم'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v WHERE v.id = r.content_id;
    WHEN 'chatMessage' THEN v_what := 'رسالة'; v_place := 'myChats';
    WHEN 'comment' THEN v_what := 'تعليق'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  IF v_target IS NOT NULL AND (v_target_id IS NULL OR (v_target = 'worker' AND NOT EXISTS (
       SELECT 1 FROM contractor_profiles c WHERE c.account_id = v_target_id))) THEN
    v_target := NULL; v_target_id := NULL; v_place := 'account';
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, 'moderation', 'أُعيد النظر في بلاغك', 'أعاد فريق مقاولون النظر في بلاغك عن ' || v_what || '. شكرًا لك.',
         v_target, v_target_id, v_place, true
    FROM accounts a
   WHERE a.id = r.reporter_id AND a.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = a.id AND n.title = 'أُعيد النظر في بلاغك' AND n.created_at >= r.filed_at
                        AND n.target_type IS NOT DISTINCT FROM v_target
                        AND n.target_id IS NOT DISTINCT FROM v_target_id
                        AND n.opens IS NOT DISTINCT FROM v_place);
END $function$;
REVOKE ALL ON FUNCTION report_restore_tells_reporter(uuid) FROM PUBLIC;

-- review_delete
CREATE OR REPLACE FUNCTION public.review_delete(p_review uuid, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE subj uuid; rater uuid; gone int;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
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
  -- BOTH parties, because deleting a review moves both interests: the subject's
  -- reputation and the author's word. A moderator tied to either has a side.
  -- A missing review stays a silent no-op, as before — that is not W's business.
  SELECT r.subject_id, r.rater_id INTO subj, rater FROM reviews r WHERE r.id = p_review;
  IF FOUND AND (accounts_related(app_account_id(), subj)
                OR accounts_related(app_account_id(), rater)) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;
  UPDATE reviews
     SET deleted_at = now(), deleted_by = app_account_id(),
         delete_reason = left(p_reason, 300)
   WHERE id = p_review AND deleted_at IS NULL;
  GET DIAGNOSTICS gone = ROW_COUNT;
  -- NOTIFY-ALL C4 (0377): the review's writer is told, never the moderator's reason; the tap opens the contractor the
  -- review was about. Only the delete that removed it, and only to a writer whose account is not deleted.
  IF gone > 0 AND NOT app_is_etl() THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT a.id, 'moderation', 'تم حذف تقييمك بعد المراجعة', 'حذفت الإدارة تقييمك بعد مراجعته.', 'worker', subj, true
      FROM accounts a WHERE a.id = rater AND a.deleted_at IS NULL AND subj IS NOT NULL;
    -- 0400 (NOTIFY-ALL D3): and the account the review is about, whose rating moved with it.
    PERFORM review_tells_subject(p_review, false);
  END IF;
END $function$;
REVOKE ALL ON FUNCTION review_delete(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION review_delete(uuid,text) TO mokawlon_app;

-- review_tells_subject
CREATE OR REPLACE FUNCTION public.review_tells_subject(p_review uuid, p_restored boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- A caller that lost the flag must not write the removal by default: a NULL would read as «not restored» and say a review
  -- was removed (the one-NULL probe: a definer handed NULL in a required position changes nothing).
  IF p_restored IS NULL THEN
    RAISE EXCEPTION 'a review notice says whether the review was removed or put back' USING ERRCODE = '22023', CONSTRAINT = 'restored_required';
  END IF;
  IF app_is_etl() THEN RETURN; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT s.id, 'moderation'::notification_type,
         CASE WHEN p_restored THEN 'أُعيد أحد التقييمات إلى ملفك' ELSE 'أُزيل أحد التقييمات من ملفك' END,
         CASE WHEN p_restored THEN 'أعادت الإدارة أحد التقييمات إلى ملفك بعد المراجعة.'
              ELSE 'أزالت الإدارة أحد التقييمات من ملفك بعد المراجعة.' END,
         CASE WHEN c.account_id IS NOT NULL THEN 'worker'::notification_target END,
         CASE WHEN c.account_id IS NOT NULL THEN s.id END,
         CASE WHEN c.account_id IS NULL THEN 'account'::notification_place END,
         true
    FROM reviews v
    JOIN accounts s ON s.id = v.subject_id AND s.deleted_at IS NULL
    LEFT JOIN contractor_profiles c ON c.account_id = s.id
   WHERE v.id = p_review;
END $function$;
REVOKE ALL ON FUNCTION review_tells_subject(uuid,boolean) FROM PUBLIC;

-- verification_decide
CREATE OR REPLACE FUNCTION public.verification_decide(p_account uuid, p_submissions integer, p_status verification_status, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE seen int; was verification_status; was_by uuid; note_ text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'the badge is given by an elevated moderator' USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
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
  -- The only door of the four with ONE party: the account being judged is named
  -- in the argument, so there is no second interest to forget.
  IF accounts_related(app_account_id(), p_account) THEN
    RAISE EXCEPTION 'this request is routed to a moderator without a connection to it' USING ERRCODE = '42501', CONSTRAINT = 'verification_routed';
  END IF;
  IF p_status NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'a verdict is one of two words' USING ERRCODE = '23514', CONSTRAINT = 'verdict_status';
  END IF;
  IF p_submissions IS NULL THEN
    RAISE EXCEPTION 'a verdict says which submission it read' USING ERRCODE = '22023', CONSTRAINT = 'verdict_submission';
  END IF;
  -- A VERDICT IS ON THE SUBMISSION THE MODERATOR OPENED. A moderator's screen
  -- stays open for minutes, and the click verified whatever the row held at
  -- that instant, a number swapped in after they looked included
  -- (`mokawlon-2f`). The queue shows `submissions`, and the verdict carries it
  -- back. A request that has moved on is refused, distinctly from one that does
  -- not exist, as `plan_accept` does. A moderator may still change their mind
  -- about the submission they looked at.
  SELECT r.submissions, r.status, r.decided_by INTO seen, was, was_by FROM verification_requests r
   WHERE r.account_id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no request to verify is open under that account' USING ERRCODE = '23503', CONSTRAINT = 'verification_missing';
  END IF;
  IF seen <> p_submissions THEN
    RAISE EXCEPTION 'the submission was replaced since the request was read; read it again'
      USING ERRCODE = '23514', CONSTRAINT = 'verification_replaced';
  END IF;
  note_ := left(coalesce(nullif(btrim(coalesce(p_note, '')), ''),
                         CASE WHEN p_status = 'verified'
                              THEN 'تم توثيق حسابك بعد المراجعة'
                              ELSE 'لم يتم قبول طلب التوثيق بعد المراجعة' END), 500);
  UPDATE verification_requests
     SET status = p_status,
         note = note_,
         decided_by = app_account_id(), decided_at = now()
   WHERE account_id = p_account;

  -- The contractor is told (0351): Firebase's notice, once per decision.
  IF was IS DISTINCT FROM p_status OR was_by IS DISTINCT FROM app_account_id() THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    VALUES (p_account, 'moderation',
            CASE WHEN p_status = 'verified' THEN 'تم توثيق حسابك' ELSE 'لم يتم قبول طلب التوثيق' END,
            note_, 'worker', p_account, true);
  END IF;
END $function$;
REVOKE ALL ON FUNCTION verification_decide(uuid,integer,verification_status,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION verification_decide(uuid,integer,verification_status,text) TO mokawlon_app;

-- trg_complaint_step_tells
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
       -- Told already within the quarter hour: this case rides that notice (0298's rule).
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = 'شكاوى جديدة بانتظار المراجعة' AND n.created_at > now() - interval '15 minutes');
  END IF;
  RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION trg_complaint_step_tells() FROM PUBLIC;

-- account_unsuspend
CREATE OR REPLACE FUNCTION public.account_unsuspend(p_account uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id();
        reason text := btrim(coalesce(p_reason, ''));
        subject accounts%ROWTYPE;
        logged uuid; arms text[];
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  IF length(reason) < 3 THEN
    RAISE EXCEPTION 'lifting a suspension is recorded with its reason'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such account' USING ERRCODE = '23503';
  END IF;
  IF subject.suspended_at IS NULL THEN
    RAISE EXCEPTION 'this account is not suspended' USING ERRCODE = '23514';
  END IF;
  IF accounts_related(me, p_account) THEN
    RAISE EXCEPTION 'another moderator decides this one' USING ERRCODE = '42501';
  END IF;

  UPDATE accounts
     SET suspended_at = NULL, suspended_until = NULL,
         suspended_by = NULL, suspension_reason = NULL
   WHERE id = p_account;

  INSERT INTO account_moderation (account_id, action, reason, by_id, conflicts)
  VALUES (p_account, 'unsuspend', left(reason, 500), me,
          accounts_conflict_arms(me, p_account))
  RETURNING id, conflicts INTO logged, arms;

  -- The same words as an automatic end (0211), never the moderator's reason, and
  -- only to an account that is not deleted: nobody is there to tell (0212).
  IF subject.deleted_at IS NULL THEN
    INSERT INTO notifications (account_id, type, title, body, by_system)
    VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true);
  END IF;

  PERFORM outbox_emit('account.moderated', 'account', p_account::text,
                      'moderation:' || logged::text,
                      jsonb_build_object('action', 'unsuspend', 'record', logged,
                                         'by', me, 'conflicts', to_jsonb(arms)));
END $function$;
REVOKE ALL ON FUNCTION account_unsuspend(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION account_unsuspend(uuid,text) TO mokawlon_app;

-- suspension_end_sweep
CREATE OR REPLACE FUNCTION public.suspension_end_sweep(p_limit integer DEFAULT 200)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE ended int;
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller'
      USING ERRCODE = '42501';
  END IF;

  WITH due AS (
    SELECT a.id FROM accounts a
     WHERE a.suspended_at IS NOT NULL
       AND a.suspended_until IS NOT NULL
       AND a.suspended_until <= now()
       AND a.deleted_at IS NULL
     ORDER BY a.suspended_until, a.id
     LIMIT app_batch(p_limit, 200)
     FOR UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE accounts a
       SET suspended_at = NULL, suspended_until = NULL,
           suspended_by = NULL, suspension_reason = NULL
      FROM due WHERE a.id = due.id
    RETURNING a.id
  ), told AS (
    INSERT INTO notifications (account_id, type, title, body, by_system)
    SELECT id, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true
      FROM cleared
    RETURNING 1
  )
  SELECT count(*) INTO ended FROM told;
  RETURN ended;
END $function$;
REVOKE ALL ON FUNCTION suspension_end_sweep(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION suspension_end_sweep(integer) TO mokawlon_worker;

