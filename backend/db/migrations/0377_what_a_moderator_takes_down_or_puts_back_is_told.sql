-- منصة مقاولون — NOTIFY-ALL, batch C: the owner of what a moderator took down, put back or deleted is told.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner, 6 Nov, first-hand: every action tells "everyone it affects" — the owner of an item a moderator acts on
-- among them. These three reached the owner in silence:
--   C2 report_resolve with a takedown that hid something → the reported owner (the door already checks the content
--      is theirs): «تم إخفاء محتوى لك بعد مراجعة بلاغ», «أُخفي {what} بعد مراجعة بلاغ عليه.»
--   C3 report_restore that put it back → the same owner: «أُعيد محتواك بعد المراجعة», «أُعيد {what} بعد المراجعة.»
--   C4 review_delete → the review's writer: «تم حذف تقييمك بعد المراجعة», «حذفت الإدارة تقييمك بعد مراجعته.»
-- Each is the platform's (by_system, no actor: the moderator is not named, and a block between the two does not
-- silence a moderation notice), never carries the moderator's note — free text about a person, not for a push
-- (0165's rule, as account_unsuspend's notice keeps it) — and never reaches the reporter.
--
-- WHERE THE TAP GOES. A hidden row's own page answers 404 — every owner read filters deleted_at — so a takedown
-- opens the owner's LIST for its kind, by six new places; content put back opens itself where it has a page:
--   kind          type               {what}                       taken down    put back
--   property      propertyUpdate     إعلانك العقاري               myProperties  the property
--   good          listingUpdate      إعلانك في سوق المواد         myListings    the listing
--   sponsoredAd   sponsoredAdUpdate  إعلانك الممول                myAds         the advert
--   askedService  requestUpdate      طلبك                         myRequests    the request
--   ideaPhoto     system             مشروعك في أعمالك السابقة     myPortfolio   the owner's contractor page
--   chatMessage   system             رسالتك                       myChats       myChats
--   review        system             تقييمك                       the reviewed contractor's page, both
--   comment       system             تعليقك                       account       account
-- (profile and offer are acted on through the account; report_resolve refuses them a takedown.)
--
-- NOT HERE, C1: a suspension is not told when it starts. A suspended account is not pushed to (push_job's
-- account_is_live), its sessions are revoked and sign-in refuses it until it ends — when «انتهى إيقاف حسابك»
-- (0211, 0212) arrives. A notice written at suspension would only be read after, beside that one.

-- Up Migration

-- Added, and used only inside function bodies below, which read them when they run — never in this transaction.
ALTER TYPE notification_place ADD VALUE 'myProperties';
ALTER TYPE notification_place ADD VALUE 'myListings';
ALTER TYPE notification_place ADD VALUE 'myAds';
ALTER TYPE notification_place ADD VALUE 'myRequests';
ALTER TYPE notification_place ADD VALUE 'myPortfolio';
ALTER TYPE notification_place ADD VALUE 'myChats';
COMMENT ON TYPE notification_place IS
  'What a tap on a notice opens when it is not one content row (0374): a moderator queue, the reader''s profile, a complaint case, or one of the reader''s own lists (0377).';

CREATE FUNCTION report_tells_owner(p_report uuid, p_restored boolean) RETURNS void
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
END $$;
COMMENT ON FUNCTION report_tells_owner(uuid, boolean) IS
  'NOTIFY-ALL C2/C3 (0377): a takedown, or its undoing, tells the content''s owner; called by report_resolve and report_restore only.';
REVOKE ALL ON FUNCTION report_tells_owner(uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION public.report_resolve(p_report uuid, p_status report_status, p_note text DEFAULT NULL::text, p_takedown boolean DEFAULT false)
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
  -- NOTIFY-ALL C2 (0377): a takedown that hid something tells its owner. A second report on content already hidden
  -- hides nothing (hidden = 0) and tells nobody again.
  IF hidden > 0 THEN PERFORM report_tells_owner(p_report, false); END IF;
END $function$;
REVOKE ALL ON FUNCTION report_resolve(uuid, report_status, text, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION report_resolve(uuid, report_status, text, boolean) TO mokawlon_app;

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
END $function$;
REVOKE ALL ON FUNCTION report_restore(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION report_restore(uuid, text) TO mokawlon_app;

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
  END IF;
END $function$;
REVOKE ALL ON FUNCTION review_delete(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION review_delete(uuid, text) TO mokawlon_app;
