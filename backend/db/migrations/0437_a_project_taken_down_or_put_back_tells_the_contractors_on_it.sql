-- منصة مقاولون — 0437 (NOTIFY-ALL item 12, G3): a project that a report takes down, or puts back, tells the contractors with a stake in it:
-- a pending quote, or the hire.
--
-- WHY. A report on a project can end in a takedown (report_resolve: the project's `deleted_at` is set, and the board, the project page
-- and «عروضي» stop showing it to anybody but its customer), and a takedown can be undone (report_restore). The customer is told both ways
-- (0377; `moderation` since 0407). The contractors whose quote was waiting on the project, and the contractor hired on it, were told
-- neither: the project left their screens in silence and came back in silence. When a MODERATOR turns an open project down
-- (request_review), the same people are told (0400 D4, «لم يعد الطلب متاحًا» / «عاد الطلب متاحًا»); a report's takedown takes the same
-- page from them and said nothing. That is against the owner's rule (10 Nov 2026, first-hand: «every single action should send a
-- notification»; 12 Nov: «every actions should push a notification and update the relevant page», AGENTS.md). NOTIFY-ALL item 12 (the
-- list of actions that tell nobody, 12 Nov) has it as row 5.
--
-- WHAT IT DOES, in `report_tells_owner`, which both doors call exactly when they flip the project: report_resolve when its takedown hid
-- something, report_restore when its restore put something back. After the owner's notice and 0400's line for a review, a report on a
-- PROJECT tells each contractor with a stake in it, once:
--   taken down: «لم يعد الطلب متاحًا» / «لم يعد الطلب الذي قدّمت عليه متاحًا.», and the tap opens nothing (the page is not there for them);
--   put back:   «عاد الطلب متاحًا» / «عاد الطلب الذي قدّمت عليه متاحًا.», and the tap opens the project.
-- D4's words to the byte and D4's type, `moderation` (since 0408: what a moderator decides always shows), by the system, with no actor.
--
-- WHO IS TOLD. A contractor with a PENDING quote on the project, or the HIRE (its `approved` quote): the set the customer's own closing
-- and deletion of a project tell (request_set_open, request_withdraw_tells_applicants), because a report, unlike request_review, reaches
-- a project in progress or done. Not told: a rejected or a withdrawn quote (it has been answered); a contractor whose account is deleted;
-- the customer (told already as the owner, and never a quoter: trg_applications_gate refuses a quote on one's own project, the loader's
-- included); anything in ETL mode (report_tells_owner returns first). The moderator is never among them, with no guard written for it:
-- Decision W refuses, at both doors, a moderator with a quote on any of the customer's projects (accounts_related's applications arm;
-- report_resolve, and report_restore since 0400 D1), so D4's `o.contractor_id <> me` (request_review asks no Decision W) would here be
-- a condition that can never be false. The test holds both refusals.
--
-- ONLY WHEN IT CHANGES WHAT THEY SEE. The project must be on the board apart from this report: a status the board shows (open, closed,
-- in progress, completed: `request_shown`'s list) and a customer whose account is visible (`owner_visible`). A project already out of
-- their view, because it is under review, was turned down (D4 told them), or its customer is suspended (0414 told the pending quotes of
-- an open one) or deleted, is not taken from them by the takedown, and the restore does not give it back: told then, «عاد الطلب متاحًا»
-- would send them to a page that is not there. 0414's notice at a suspension's end reads only projects that are not taken down
-- (`deleted_at IS NULL`), so the two never both say a project is back.
--
-- ONCE. Each door calls this only on a flip it made: a second report's takedown of a project already down hides nothing and tells
-- nobody, and a restore that finds the takedown's timestamp overwritten puts nothing back and tells nobody. A contractor has one quote
-- per project (`applications_request_id_contractor_id_key`), so one notice per flip.
--
-- LOCKS. None new. The door holds the report's row and has written the project's row (FOR NO KEY UPDATE) before this runs, so a quote
-- filed in the same moment (trg_applications_gate reads the project FOR SHARE) waits for the takedown and is then refused as not open.
-- The INSERT takes each contractor's account row FOR KEY SHARE, which none of the account paths' locks conflicts with (0412).
--
-- COST. One INSERT per flip, over the project's quotes in the two states (`applications_for_request`: request_id, status).
--
-- A LOST FLAG IS REFUSED. `report_tells_owner` read a NULL `p_restored` as «hidden» (a CASE on NULL takes its ELSE) and wrote the
-- takedown's words to the owner; with this block it would write them to the contractors on a project too. Its two callers pass true or
-- false, but the one-NULL probe holds every definer to «a NULL in a required position changes nothing», and this test is the first to
-- call the helper itself, so the probe reached it and saw four rows written. It now refuses a NULL flag first (22023,
-- `restored_required`), as review_tells_subject does (0400), before the ETL return.
--
-- THE APP. Nothing to change: the pages these notices change already read again when a push arrives while they are on screen, and when
-- shown again (`ReadsAgainWhenShown`: the project page, «عروضي», the home board).
--
-- `report_tells_owner` is 0407's statement with TWO counted insertions (the refusal at the top, the block at the end), which the test
-- applies to 0407's text (0301's method). Its grant is
-- restated as installed, the owner's alone (only the two doors call it), and its comment names the new duty.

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
  -- 0437: a caller that lost the flag must not write the takedown's words by default. A NULL reads as «hidden» (a CASE on NULL takes
  -- its ELSE) and would tell the owner, and now the contractors on a project, that something left which did not (the one-NULL probe:
  -- a definer handed NULL in a required position changes nothing; review_tells_subject refuses it the same way, 0400).
  IF p_restored IS NULL THEN
    RAISE EXCEPTION 'a report notice says whether the content was hidden or put back' USING ERRCODE = '22023', CONSTRAINT = 'restored_required';
  END IF;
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
  -- 0437 (NOTIFY-ALL item 12, G3): a PROJECT taken down or put back is the business of the contractors with a stake in it too, a
  -- pending quote or the hire (the set the customer's own closing and deletion tell; a rejected or a withdrawn quote has been answered).
  -- Each is told once, in D4's words and type (0400, 0408), by the system: taken down, the tap opens nothing, as the page is not there
  -- for them; put back, it opens the project. Only while the project is on the board apart from this report (the statuses and the
  -- customer's visibility `request_shown` asks for): one already out of their view was not taken from them here, and is not given back
  -- here. Not a contractor whose account is deleted. Never the moderator: Decision W has refused, at both doors, a moderator with a
  -- quote on any of the customer's projects (accounts_related).
  IF r.kind = 'askedService' THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           CASE WHEN p_restored THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_restored THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_restored THEN 'request'::notification_target END,
           CASE WHEN p_restored THEN q.id END,
           true
      FROM requests q
      JOIN applications o ON o.request_id = q.id AND o.status IN ('pending', 'approved')
      JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
     WHERE q.id = r.content_id AND q.status IN ('open', 'closed', 'inProgress', 'completed') AND q.owner_visible;
  END IF;
END $function$;

REVOKE ALL ON FUNCTION report_tells_owner(uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
COMMENT ON FUNCTION report_tells_owner(uuid, boolean) IS
  'NOTIFY-ALL C2/C3 (0377): a takedown, or its undoing, tells the content''s owner; called by report_resolve and report_restore only. '
  'D3 (0400): for a review it also asks review_tells_subject to tell the account the review is about. '
  'G3 (0437): for a project it also tells the contractors with a pending quote or the hire, while the project is on the board apart from the report.';
