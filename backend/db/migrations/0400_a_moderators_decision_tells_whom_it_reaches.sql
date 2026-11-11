-- منصة مقاولون — NOTIFY-ALL, batch D: a moderator's decision tells whom it reaches.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 10 Nov, first-hand: "every single action should send a notification". Four moderator decisions still reached
-- somebody in silence, and one of them could be made by a moderator who must not make it:
--
--   D1. report_restore DECIDES the report it puts back (its last statement dismisses it), yet it had none of Decision W's
--       refusal: a moderator tied to either party could put a takedown back, which report_resolve (0387) refuses them. The
--       same two accounts_related calls now refuse it, `report_routed` (42501), the moderator's id FIRST. Phone's 0399 says in
--       its header that restore "has NO such refusal in the database today"; with this migration it has one, and that
--       sentence is no longer true. The route already answers a `report_routed` from either door with the same 409 (core's
--       reports-admin.ts lists it for both), and no client sends a restore yet, so nothing else changes.
--   D2. report_restore tells the REPORTER «أُعيد النظر في بلاغك», as a closing tells them «راجعنا بلاغك» (0387): never the
--       outcome, never the moderator, told once as the closing is (see "Who is told": a notice carries no report id), and
--       whether or not this restore is what put the content back, because the report's own decision changed either way. The
--       tap opens what the closing's opens.
--   D3. A REVIEW taken down (review_delete, or a report's takedown) or put back (report_restore) told its WRITER (0377) and nobody
--       else, though the review is ABOUT someone whose rating moved with it. That account is told too, in one set of words for
--       both ways in: «أُزيل أحد التقييمات من ملفك» / «أُعيد أحد التقييمات إلى ملفك», with no writer named, no reason and no
--       moderator. The tap opens their contractor page, or the account page when they have no contractor profile (a customer
--       rated by a contractor), as 0387's notice for a review does.
--   D4. request_review (0264, 0392) lets a moderator turn down a project that is OPEN. The customer was told; the contractors
--       whose quote was waiting on it were not, and the project simply left them (row security hides a rejected project, 0309).
--       Each is now told once, «لم يعد الطلب متاحًا», and the tap opens nothing, because the page is not there for them. If a
--       moderator approves it again (it was published once, so this is not a first publication and the announcement does not
--       run), they are told «عاد الطلب متاحًا» and the tap opens the project.
--
-- ## Who is told, and nobody else
--   - D2: the report's reporter, if their account is not deleted. A guest's report (no reporter) and a deleted reporter tell
--     nobody. A restore refused for D1 or for having nothing to restore tells nobody.
--   - D2, ONCE: not "once per report", which a notice cannot say (it carries no report id; 0387 says the same of the closing).
--     "Again" is this title to this reporter with this tap, created since the report was filed. So a second restore of a report,
--     and a report put back in the queue and restored again, tell nobody twice, and a later report of the same thing is told
--     again. The tap is the thing: a project, an ad, a contractor's page (an idea photo and a review both open the contractor's)
--     or, for a chat message and a comment, which have no target, the PLACE (myChats, the account page). One reporter's reports
--     of two messages, two comments, or two photos of one contractor, all filed before the first restore, are therefore told
--     once. Telling them apart would take a report id on the notice; the closing has the same limit.
--   - D3: the reviewed account, if it is not deleted, and nobody else: the writer is told what 0377 says, and the moderator nothing.
--   - D4: a contractor with a PENDING quote on the project, whose account is not deleted, and who is not the moderator. A
--     rejected, withdrawn or hired quote has been answered; a project turned down for the first time (it was never open) has no
--     quotes; open to open and rejected to rejected change nothing.
--   - Never: anything a LOADER does through D2 and D3 (both helpers skip in ETL mode, as 0377's and 0387's do; the loader does not
--     call request_review); a property review (there is none yet).
--
-- ## Decisions for the owner, named here so they are not discovered
--   - The reporter learns that their report was looked at AGAIN, not that the content is back. 0387 kept the outcome out of the
--     closing notice for the same reason.
--   - The reviewed account is told of a removal AND of a return. A removal of a bad review is good news and of a good one bad
--     news; the words are the same for both and say only that something changed.
--   - The contractors waiting on a project a moderator turned down are told it is not available, not why.
--
-- ## The definers are restated
-- `report_restore` and `review_delete` (0377), `report_tells_owner` (0377) and `request_review` (0392) are each their previous
-- body plus the inserted blocks, and nothing else: the test strips every block that names 0400 and compares what is left to the
-- previous migration's text (0301's method). Bootstrap's event trigger revokes every role's EXECUTE from a definer a CREATE OR
-- REPLACE touches, so the grants are restated at the end, each as its previous migration left it: the three doors are the app's,
-- `report_tells_owner` stays internal, and the two helpers (`review_tells_subject`, `report_restore_tells_reporter`) are nobody's.

-- Up Migration

-- D3: the one place that says it to the account a review is ABOUT, so a review_delete and a report's takedown use the same
-- words to the byte, and so does the putting back. Called by review_delete and report_tells_owner only; granted to no role.
-- Where the tap goes follows 0387's rule for a review: the reviewed contractor's page, or the account page when the reviewed
-- account has no contractor profile (a customer rated by a contractor). Not an account that is deleted; none from the loader.
CREATE FUNCTION review_tells_subject(p_review uuid, p_restored boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- A caller that lost the flag must not write the removal by default: a NULL would read as «not restored» and say a review
  -- was removed (the one-NULL probe: a definer handed NULL in a required position changes nothing).
  IF p_restored IS NULL THEN
    RAISE EXCEPTION 'a review notice says whether the review was removed or put back' USING ERRCODE = '22023', CONSTRAINT = 'restored_required';
  END IF;
  IF app_is_etl() THEN RETURN; END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT s.id, 'system'::notification_type,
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
END $$;
COMMENT ON FUNCTION review_tells_subject(uuid, boolean) IS
  'NOTIFY-ALL D3 (0400): a review taken down, or put back, tells the account it is about (the writer is told by report_tells_owner and review_delete, 0377). '
  'Called by review_delete and report_tells_owner only; granted to no role; none from the loader.';

-- D2: the reporter, told their report was looked at AGAIN. report_tells_reporter's (0387) shape, for the kinds a restore can
-- put back (the eight with a takedown in report_targets; a profile and an offer are acted on through the account and are never
-- restored): by the system, no actor, the reported thing's page as the target where it has one, and the same fallback to the
-- account page when the target is gone. Told once as the closing is: a notice carries no report id, so "again" is this title to
-- this reporter with this tap since the report was filed (a chat message and a comment have no target, so for them the tap is
-- the place, and two such reports filed before the first restore are told once; see the header). Not the outcome, as 0387 does
-- not tell it. Called by report_restore only.
CREATE FUNCTION report_restore_tells_reporter(p_report uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  SELECT a.id, 'system', 'أُعيد النظر في بلاغك', 'أعاد فريق مقاولون النظر في بلاغك عن ' || v_what || '. شكرًا لك.',
         v_target, v_target_id, v_place, true
    FROM accounts a
   WHERE a.id = r.reporter_id AND a.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM notifications n
                      WHERE n.account_id = a.id AND n.title = 'أُعيد النظر في بلاغك' AND n.created_at >= r.filed_at
                        AND n.target_type IS NOT DISTINCT FROM v_target
                        AND n.target_id IS NOT DISTINCT FROM v_target_id
                        AND n.opens IS NOT DISTINCT FROM v_place);
END $$;
COMMENT ON FUNCTION report_restore_tells_reporter(uuid) IS
  'NOTIFY-ALL D2 (0400): a restore tells its reporter the report was looked at again, never the outcome, once for each tap since the report was filed (a notice carries no report id; the closing has the same limit); called by report_restore only.';

-- report_tells_owner: 0377's body, and the block that tells the account a review is about (D3).
CREATE OR REPLACE FUNCTION report_tells_owner(p_report uuid, p_restored boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r reports%ROWTYPE; v_what text; v_type notification_type := 'system';
        v_place notification_place; v_target notification_target; v_target_id uuid;
BEGIN
  IF app_is_etl() THEN RETURN; END IF;
  SELECT * INTO r FROM reports WHERE id = p_report;
  IF NOT FOUND OR r.content_id IS NULL OR r.reported_id IS NULL THEN RETURN; END IF;
  CASE r.kind
    WHEN 'property' THEN v_what := 'إعلانك العقاري'; v_type := 'propertyUpdate';
      IF p_restored THEN v_target := 'property'; v_target_id := r.content_id; ELSE v_place := 'myProperties'; END IF;
    WHEN 'good' THEN v_what := 'إعلانك في سوق المواد'; v_type := 'listingUpdate';
      IF p_restored THEN v_target := 'listing'; v_target_id := r.content_id; ELSE v_place := 'myListings'; END IF;
    WHEN 'sponsoredAd' THEN v_what := 'إعلانك الممول'; v_type := 'sponsoredAdUpdate';
      IF p_restored THEN v_target := 'sponsoredAd'; v_target_id := r.content_id; ELSE v_place := 'myAds'; END IF;
    WHEN 'askedService' THEN v_what := 'طلبك'; v_type := 'requestUpdate';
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
END $$;

-- report_restore: 0377's body, and the two blocks that name 0400 (Decision W at the top, the reporter at the end).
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

-- review_delete: 0377's body, and the one line that tells the account the review is about (D3).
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
    SELECT a.id, 'system', 'تم حذف تقييمك بعد المراجعة', 'حذفت الإدارة تقييمك بعد مراجعته.', 'worker', subj, true
      FROM accounts a WHERE a.id = rater AND a.deleted_at IS NULL AND subj IS NOT NULL;
    -- 0400 (NOTIFY-ALL D3): and the account the review is about, whose rating moved with it.
    PERFORM review_tells_subject(p_review, false);
  END IF;
END $function$;

-- request_review: 0392's body, and the block that tells the contractors waiting on a project turned down or put back (D4).
CREATE OR REPLACE FUNCTION request_review(p_id uuid, p_status request_status, p_note text DEFAULT NULL)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := app_account_id(); r requests%ROWTYPE; note_ text; excerpt text; body_ text;
  first_publication boolean; place text; announced int; rest int; first_trade text; fitted uuid[];
BEGIN
  IF NOT app_is_moderator() THEN
    -- Not «moderators only»: three sibling doors raise those exact words UNNAMED, and their
    -- tests match the words — a named raise with the same message would make those matchers
    -- a denylist over a name (the matcher gate). Different words, and a name.
    RAISE EXCEPTION 'a decision is a moderator''s, in an elevated session'
      USING ERRCODE = '42501', CONSTRAINT = 'moderator_elevated';
  END IF;
  -- EVERY PARAMETER IS NULLABLE (0243): `p_status NOT IN (...)` is NULL for a NULL status and
  -- the old guard let it through to a 23502 on the UPDATE. `pending` is not a decision.
  IF p_id IS NULL OR p_status IS NULL OR p_status NOT IN ('open', 'rejected') THEN
    RAISE EXCEPTION 'a review opens a project or refuses it'
      USING ERRCODE = '22023', CONSTRAINT = 'decision_required';
  END IF;
  -- The project first and locked (0223). `deleted_at IS NULL` is the queue's own predicate:
  -- a moderator may act only on what the queue would show them (0243's lesson) — a withdrawn
  -- project is not published and its customer is not told it was.
  SELECT * INTO r FROM requests
   WHERE id = p_id AND deleted_at IS NULL AND status IN ('pending', 'open', 'rejected')
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no project awaiting review here'
      USING ERRCODE = '23503', CONSTRAINT = 'request_reviewable';
  END IF;

  first_publication := p_status = 'open' AND r.published_at IS NULL;
  note_ := CASE WHEN p_status = 'rejected' THEN left(btrim(coalesce(p_note, '')), 500) ELSE '' END;
  UPDATE requests
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(), reviewed_by = me,
         -- `open` requires it (requests_check4), and it is the moment the project became
         -- visible rather than the moment it was written. Set once.
         published_at = CASE WHEN p_status = 'open' THEN coalesce(published_at, now()) ELSE published_at END
   WHERE id = p_id;

  excerpt := CASE WHEN length(r.details) > 40 THEN left(r.details, 40) || '…' ELSE r.details END;
  -- The customer, unless the moderator is deciding on their own project (0243).
  IF r.customer_id <> me THEN
    IF p_status = 'open' THEN
      body_ := 'مشروعك "' || excerpt || '" ظاهر الآن للمقاولين، وسيصلك عرض قريبًا';
    ELSIF note_ <> '' THEN
      excerpt := CASE WHEN length(r.details) > 30 THEN left(r.details, 30) || '…' ELSE r.details END;
      body_ := 'مشروعك "' || excerpt || '": '
               || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
    ELSE
      body_ := 'مشروعك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
    END IF;
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
    VALUES (r.customer_id, 'requestUpdate',
            CASE WHEN p_status = 'open' THEN 'تم نشر مشروعك' ELSE 'لم يتم نشر مشروعك' END,
            body_, 'request', p_id, me, true);
  END IF;

  -- 0400 (NOTIFY-ALL D4): a project turned out of view, or put back into it, tells the contractors whose quote is waiting on it:
  -- a PENDING quote only (an answered or a withdrawn one has been answered), on an account that is not deleted, never the
  -- moderator. Turned out, it opens nothing: row security hides a rejected project from them (0309), so a page named here
  -- would be one that is not there. Put back (it was published once, so this is no first publication and the announcement
  -- below does not run for it), it opens the project.
  IF (r.status = 'open' AND p_status = 'rejected')
     OR (r.status = 'rejected' AND p_status = 'open' AND r.published_at IS NOT NULL) THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT o.contractor_id, 'requestUpdate'::notification_type,
           CASE WHEN p_status = 'open' THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_status = 'open' THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_status = 'open' THEN 'request'::notification_target END,
           CASE WHEN p_status = 'open' THEN p_id END,
           true
      FROM applications o
      JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
     WHERE o.request_id = p_id AND o.status = 'pending' AND o.contractor_id <> me;
  END IF;

  IF NOT first_publication THEN RETURN 0; END IF;

  -- THE ANNOUNCEMENT. The place is the city's name, or the region's when the project names
  -- a region (the picker offers both; `cities` holds both, `is_region` telling them apart).
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
  WITH told AS (
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT m.account_id, 'matchingProject', 'مشروع جديد يناسب تخصصك',
         'تم نشر مشروع "' || CASE WHEN length(m.label) > 30 THEN left(m.label, 30) || '...' ELSE m.label END || '"'
           || CASE WHEN place IS NULL THEN '' ELSE ' في ' || place END
           || CASE WHEN coalesce(r.budget_max, 0) > 0
                   THEN ' بميزانية حتى ' || to_char(round(r.budget_max), 'FM999,999,999,999') || ' ريال'
                   ELSE '' END
           || '. قدّم عرضك الآن',
         'request', p_id, r.customer_id, true
    FROM (
      -- Each contractor once, credited to the FIRST of the project's trades that matched.
      SELECT DISTINCT ON (x.account_id) x.account_id, x.trade_ordinal, x.label, x.joined_at
        FROM (
          SELECT ct.account_id, rt.ordinal AS trade_ordinal, t.label, a.created_at AS joined_at,
                 -- The twelve NEWEST per trade, as `orderBy('date','desc').limit(12)`.
                 row_number() OVER (PARTITION BY rt.trade_id ORDER BY a.created_at DESC, a.id) AS nth
            FROM request_trades rt
            JOIN trades t ON t.id = rt.trade_id
            JOIN contractor_trades ct ON ct.trade_id = rt.trade_id
            JOIN accounts a ON a.id = ct.account_id
            JOIN contractor_profiles cp ON cp.account_id = a.id
            LEFT JOIN cities ac ON ac.id = a.city_id
            LEFT JOIN cities rc ON rc.id = r.city_id
           WHERE rt.request_id = p_id
             AND rt.trade_id IN (SELECT trade_id FROM request_trades
                                  WHERE request_id = p_id ORDER BY ordinal LIMIT 5)
             AND a.id <> r.customer_id
             AND cp.is_available
             AND account_is_live(a.id)
             -- Read directly, not through `blocked_between`: that helper answers only a
             -- caller who is one of the pair (it would be a probe otherwise), and the caller
             -- here is the moderator. A definer reads the table past the row policy.
             AND NOT EXISTS (SELECT 1 FROM blocks b
                              WHERE (b.blocker_id = a.id AND b.blocked_id = r.customer_id)
                                 OR (b.blocker_id = r.customer_id AND b.blocked_id = a.id))
             -- No place on the project: everyone. A city: that city. A region: its cities.
             AND (r.city_id IS NULL
                  OR a.city_id = r.city_id
                  OR (rc.is_region AND ac.region_id = rc.region_id))
        ) x
       WHERE x.nth <= 12
       ORDER BY x.account_id, x.trade_ordinal
    ) m
   ORDER BY m.trade_ordinal, m.joined_at DESC, m.account_id
   LIMIT 25
  RETURNING account_id)
  -- The first tier's recipients (at most 25), kept: the second tier leaves them out by this list, and
  -- the count is the caller's positive evidence that the announcement ran, since the app role
  -- cannot read anybody else's notifications to count them.
  SELECT coalesce(array_agg(account_id), ARRAY[]::uuid[]) INTO fitted FROM told;
  announced := cardinality(fitted);

  -- EVERY OTHER CONTRACTOR (owner, 10 Nov 2026, first-hand: "if any user published a job or a project
  -- you have to notify all the contractors about it too"). The fan-out above tells the best fits that
  -- the project suits their trade; this tells everyone else on the platform that a project is new,
  -- whatever their trade and wherever they are. Same type, `matchingProject`, so the one existing
  -- switch («مشاريع جديدة») still mutes both, in the app and on the site, and the push is the same
  -- push: the worker sends it and the inbox keeps it. Different words, because «يناسب تخصصك» would
  -- be untrue of a plumber told about a wall.
  --
  -- Who: a contractor profile that is available (their own «not taking work» switch is respected, as
  -- above), live, not the customer, no block either way with the customer — and not already told by
  -- the statement above, by the list it returned (`fitted`, at most 25 ids), so nobody hears of one
  -- project twice. It is a list and not a probe of `notifications`: a probe reads each contractor's
  -- inbox, and an approval would then get slower with every notification ever sent (measured, 10 Nov:
  -- the probe was the one part of this statement whose cost depended on the size of that table). No place filter and no page: that is what "all" means.
  -- `announced` is the total of both, the caller's positive evidence that the announcement ran.
  SELECT t.label INTO first_trade
    FROM request_trades rt JOIN trades t ON t.id = rt.trade_id
   WHERE rt.request_id = p_id ORDER BY rt.ordinal LIMIT 1;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT cp.account_id, 'matchingProject', 'مشروع جديد على منصة مقاولون',
         'تم نشر مشروع "'
           || CASE WHEN length(coalesce(first_trade, excerpt)) > 30
                   THEN left(coalesce(first_trade, excerpt), 30) || '...'
                   ELSE coalesce(first_trade, excerpt) END || '"'
           || CASE WHEN place IS NULL THEN '' ELSE ' في ' || place END
           || CASE WHEN coalesce(r.budget_max, 0) > 0
                   THEN ' بميزانية حتى ' || to_char(round(r.budget_max), 'FM999,999,999,999') || ' ريال'
                   ELSE '' END
           || '. اطّلع عليه وقدّم عرضك',
         'request', p_id, r.customer_id, true
    FROM contractor_profiles cp
    JOIN accounts a ON a.id = cp.account_id
   WHERE cp.is_available
     AND a.id <> r.customer_id
     AND account_is_live(a.id)
     AND NOT EXISTS (SELECT 1 FROM blocks b
                      WHERE (b.blocker_id = a.id AND b.blocked_id = r.customer_id)
                         OR (b.blocker_id = r.customer_id AND b.blocked_id = a.id))
     AND a.id <> ALL (fitted);
  GET DIAGNOSTICS rest = ROW_COUNT;
  RETURN announced + rest;
END $$;

COMMENT ON FUNCTION report_tells_owner(uuid, boolean) IS
  'NOTIFY-ALL C2/C3 (0377): a takedown, or its undoing, tells the content''s owner; called by report_resolve and report_restore only. '
  'D3 (0400): for a review it also asks review_tells_subject to tell the account the review is about.';
COMMENT ON FUNCTION request_review(uuid, request_status, text) IS
  'The moderator''s decision on a project (0264, 0392). Approval clears the note, stamps published_at once, '
  'tells the customer, and on FIRST publication announces the project in two tiers: (1) up to 25 best fits '
  '(0264: the project''s trades, at most 5, 12 newest per trade, once each, in the project''s city or every '
  'city of its region or anywhere) told it suits their trade; (2) EVERY OTHER available, live contractor '
  '(0392, owner 10 Nov 2026) told it is new, in any trade and any city. DECIDED (Elsaid, 2026-09-23): the '
  'exclusions — the customer, is_available=false, not live, a blocked pair — apply BEFORE the page of '
  'twelve is taken; they apply to the second tier too. The customer''s decision notice and '
  'first-publication-only are decisions too, not parity. Returns the number told, both tiers. '
  'D4 (0400): an open project turned down, or a rejected one that was published once put back, also tells the contractors '
  'with a PENDING quote on it (not counted in the number returned).';

-- THE GRANTS, restated, each as its previous migration left it. Bootstrap's event trigger (mokawlon_functions_not_public)
-- revokes every role's EXECUTE from a definer a CREATE OR REPLACE touches, so the three doors that were the app's (0377, 0392)
-- are the app's again, by name; report_tells_owner stays internal (0377), and the two new helpers are nobody's.
REVOKE ALL ON FUNCTION review_tells_subject(uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION report_restore_tells_reporter(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION report_tells_owner(uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION report_restore(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION report_restore(uuid, text) TO mokawlon_app;
REVOKE ALL ON FUNCTION review_delete(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_delete(uuid, text) TO mokawlon_app;
REVOKE ALL ON FUNCTION request_review(uuid, request_status, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_review(uuid, request_status, text) TO mokawlon_app;
