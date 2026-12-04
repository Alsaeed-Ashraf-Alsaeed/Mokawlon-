-- Up Migration
-- منصة مقاولون — 0534 (offrw, MOD-CANCEL, MC-S2): a moderator's TAKEDOWN of a published project CANCELS it, its offers and its visits, and TELLS the customer and the contractors that a moderator cancelled it, at both doors that take a project down: a report's takedown and the review door's refusal.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 30 Nov 2026, first-hand: «a customer has a visit booked for tomorrow with contractor أحمد on her project. A moderator then takes her project down … tell both with a notification that the project is cancelled by a moderator … and the project
-- is cancelled with cancel status on the cards and the offer cancelled too». The plan: .git/mokawlon-2a/offrw-plan/modcancel/PLAN.md v2.4 (§2, §3, §5, §6, §17.1: this is its migration B, batch MC-S2). Migration A (MC-S1, now 0532) made the columns and every reader; THIS NEEDS IT
-- and deploys after it. The owner answered B-1 (the rating stays for both sides: nothing here touches can_review, review_write or trg_reviews_gate) and B-2 (the contractors keep the project's text: nothing here touches a `conversations` row).
-- The words (W1, W2, W3 and the hide-only sentence) are the owner's, approved word for word (§A, §15.3); they are copied, never reworded.
--
-- Every restated function below is RESTATED FROM ITS LIVE TEXT (`pg_get_functiondef` on a database built from every migration before this one: `request_review` 0466's, `report_tells_owner` 0461's, `report_restore` 0511's), only the planned lines changed, each diffed in the
-- hand-back. `CREATE OR REPLACE` keeps the owner and the config; the event trigger `mokawlon_functions_not_public` strips EXECUTE from a replaced definer, so every GRANT is restated. No COMMENT is restated (two tests pin `report_tells_owner`'s).
--
-- 1. THE CANCEL: `project_cancel_by_moderator(p_project, p_by)`, ONE internal definer (owner-only EXECUTE) both doors call. THE ORDER IS THE CONTRACT. In ETL mode it returns first (history keeps its state). Then, from ONE `now()`:
--      a. the PROJECT first: `closed` + `cancelled_at` + the mark `cancelled_by_moderator_at` + `deleted_at` (kept when the report door hid the project in this transaction), only where the project was published and is not cancelled and is not
--         deleted by anybody earlier; it RETURNS when no row was hit, so a completed project or one the customer cancelled is only hidden and its offers are never marked. The saver trigger (`requests_saved_tells`) reads the offers at the moment of
--         this UPDATE, so a saver who holds an offer is told by W2 and not by the saver's notice too, which is why the project comes before the offers;
--      b. every live visit of a pending or hired offer ends (`visit_status` none, the moment kept), as 0521's closings end them;
--      c. the pending offers are `rejected` + `decided_at` + the mark; the hired offer STAYS `approved` + the mark; W2 to each contractor so closed, once, whether or not the customer is still visible, never the moderator, never an account that is deleted;
--      d. the hire's engagement is cancelled with the project's own `cancelled_at`, `cancelled_by` the moderator: `advert_closure`, D2 and the chat's agreed pair compare the two stamps for equality;
--      e. W3 to each contractor INVITED who never sent an offer.
--    No `conversations` row is touched; no notice carries an `application_id` (nothing opens an offer from them: W1 opens «طلباتي», W2 «عروضي», W3 nothing). It answers (cancelled, visits_ended, hire_ended), which the door's W1 reads.
--
-- 2. `request_review` (the review door, the one a client reaches): a refusal of a project that was ever published (`published_at`, not the status: LOW-8) is a cancel; its own UPDATE writes the review fields ONLY and the cancel's one UPDATE moves the project; the
--    customer's W1 is written AFTER the cancel so it can say the visit, with the moderator's note; 0400's «لم يعد الطلب متاحًا» block for a project turned out is REMOVED (the cancel's W2 is the one notice), and only its put-back half stays. A cancel with an
--    empty or missing note is REFUSED before anything is written (`note_required`, 22023; the lead, 1 Dec). A first refusal of a never-published project and the legacy put-back are unchanged.
--
-- 3. `report_tells_owner` (the report door): a takedown of a published project calls the cancel and writes W1; a project the cancel does not take (a completed one, one the customer cancelled, one never published) is only HIDDEN: its live visits end and the contractors
--    hear today's words, with the visit sentence the owner approved where one ended; a put-back never reaches a project a moderator cancelled. `report_resolve` is NOT restated: it hides first (deleted_at = now()) and the cancel keeps that stamp.
--
-- 4. `report_restore` REFUSES a project a moderator cancelled (`restore_cancelled`, 23514), after the row lock, beside `restore_replaced` and BEFORE the dynamic UPDATE, so the project CHECK (a marked project stays hidden) is only a backstop; core maps it to 409.
--
-- THE ETL: nothing here is a trigger or an INSERT-time function, so no pinned count moves. No index: every statement is by the unique keys of `requests`, `applications (request_id, …)`, `engagements (request_id, …)` and `request_invitations`' primary key.
-- Migration number: TENTATIVE, decided at landing; the test finds this file by its NAME SUFFIX.

-- (1) The cancel. A NEW function (no live text to restate); owner-only EXECUTE, called by the two doors' definers below.
CREATE FUNCTION public.project_cancel_by_moderator(p_project uuid, p_by uuid, OUT cancelled boolean, OUT visits_ended integer, OUT hire_ended boolean)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- ONE CLOCK: the project's cancelled_at, the mark and deleted_at (the project CHECK says they are equal), the offers' marks and decided_at, and the engagement's cancelled_at are all this transaction's now(), written once here
  -- (never clock_timestamp(): `advert_closure`'s pair test, D2 and openThreadAsHired compare the engagement's stamp with the project's for equality).
  now_ timestamptz := now();
  ended_ uuid[] := '{}';
BEGIN
  cancelled := false; visits_ended := 0; hire_ended := false;
  -- History keeps its state: the loader cancels nothing and tells nobody (and a loaded takedown is no moderator's act now).
  IF app_is_etl() THEN RETURN; END IF;
  IF p_project IS NULL OR p_by IS NULL THEN
    RAISE EXCEPTION 'a cancel names the project and the moderator who made it' USING ERRCODE = '22023', CONSTRAINT = 'cancel_required';
  END IF;

  -- (a) THE PROJECT FIRST, and the function RETURNS when no row was hit: only a project that was published, is not cancelled yet and is not deleted by anybody earlier is cancelled here (a completed project and one the customer
  -- already cancelled are only HIDDEN by their door; a never-published one has no contractor). `deleted_at` is kept when this transaction's report hid it (the same now()), and set otherwise (the review door).
  UPDATE requests q
     SET status = 'closed', cancelled_at = now_, cancelled_by_moderator_at = now_, deleted_at = coalesce(q.deleted_at, now_)
   WHERE q.id = p_project AND q.published_at IS NOT NULL AND q.cancelled_at IS NULL
     AND q.status IN ('open', 'pending', 'closed', 'inProgress')
     AND (q.deleted_at IS NULL OR q.deleted_at = now_);
  IF NOT FOUND THEN RETURN; END IF;
  cancelled := true;

  -- (b) EVERY LIVE VISIT of a pending or a hired offer ends (`visit_status` none, `visit_at` and its proposer kept), as the customer's own closings end them (0521).
  WITH e AS (
    UPDATE applications o SET visit_status = 'none'
     WHERE o.request_id = p_project AND o.status IN ('pending', 'approved') AND o.visit_status IN ('proposed', 'confirmed')
    RETURNING o.id)
  SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
  visits_ended := cardinality(ended_);

  -- (c) THE OFFERS. A pending one is `rejected` with the mark; the hired one STAYS `approved` with the mark (its contractor's offer is the one cancelled); one already rejected, withdrawn, turned out by a hire or closed by a block is left as it is
  -- and is not told. W2 goes to each offer closed here, once, with NO actor and NO application_id, opening «عروضي»; the visit clause is singular and has no comma (it follows the verb); never the moderator, never an account that is deleted.
  WITH closed_ AS (
    UPDATE applications o SET status = 'rejected', decided_at = now_, cancelled_by_moderator_at = now_
     WHERE o.request_id = p_project AND o.status = 'pending'
    RETURNING o.id, o.contractor_id),
  hired_ AS (
    UPDATE applications o SET cancelled_by_moderator_at = now_
     WHERE o.request_id = p_project AND o.status = 'approved'
    RETURNING o.id, o.contractor_id),
  both_ AS (
    SELECT c.id, c.contractor_id FROM closed_ c
    UNION ALL
    SELECT h.id, h.contractor_id FROM hired_ h),
  told_ AS (
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT b.contractor_id, 'moderation'::notification_type, 'تم إلغاء المشروع',
           'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك' || CASE WHEN b.id = ANY (ended_) THEN ' وأُلغيت المعاينة' ELSE '' END || '.',
           'myOffers'::notification_place, true
      FROM both_ b
      JOIN accounts a ON a.id = b.contractor_id AND a.deleted_at IS NULL
     WHERE b.contractor_id <> p_by
    RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM hired_) INTO hire_ended;

  -- (d) THE HIRE'S ENGAGEMENT is cancelled with the project's own stamp, by the moderator (`a_cancellation_names_its_actor` asks who); the trigger that ends its open asks fires.
  UPDATE engagements e
     SET cancelled_at = now_, cancelled_by = p_by, cancel_reason = 'a moderator took the project down'
   WHERE e.request_id = p_project AND e.cancelled_at IS NULL AND e.completed_at IS NULL;

  -- (e) W3: a contractor who was INVITED and never sent an offer (any offer row, whatever its state, is a contractor who quoted). Opens nothing, like the other invitation notices.
  INSERT INTO notifications (account_id, type, title, body, by_system)
  SELECT i.contractor_id, 'moderation'::notification_type, 'تم إلغاء المشروع', 'تم إلغاء المشروع الذي دُعيت إليه بقرار من المشرف.', true
    FROM request_invitations i
    JOIN accounts a ON a.id = i.contractor_id AND a.deleted_at IS NULL
   WHERE i.request_id = p_project AND i.contractor_id <> p_by
     AND NOT EXISTS (SELECT 1 FROM applications o WHERE o.request_id = p_project AND o.contractor_id = i.contractor_id);
END $function$;
COMMENT ON FUNCTION project_cancel_by_moderator(uuid, uuid) IS
  '0534 (MOD-CANCEL, MC-S2): a moderator''s takedown of a PUBLISHED project, as ONE transaction and ONE now(): the project closed + cancelled_at + the mark + hidden (the project UPDATE first, and it returns when it hits no row), the live visits ended, the pending offers rejected + marked, the hired offer kept approved + marked, the engagement cancelled with the project''s own stamp, and W2 to each offer closed and W3 to each invitee who never quoted. Answers (cancelled, visits_ended, hire_ended) for the door''s notice to the customer. Owner-only; called by report_tells_owner and request_review; returns first in ETL mode.';
REVOKE ALL ON FUNCTION project_cancel_by_moderator(uuid, uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (2) `request_review`, from its live text (0466's), the planned lines changed and its grants restated.
CREATE OR REPLACE FUNCTION public.request_review(p_id uuid, p_status request_status, p_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := app_account_id(); r requests%ROWTYPE; note_ text; excerpt text; body_ text;
  first_publication boolean; place text; announced int; rest int; first_trade text; fitted uuid[];
  takedown_ boolean; v_cancelled boolean := false; v_visits integer := 0; v_hire boolean := false;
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
  -- MOD-CANCEL (MC-S2): A TAKEDOWN IS DECIDED BY `published_at`, NOT BY STATUS (LOW-8). A project that was ever published (open, or one sent back to pending, 0486) and is refused is CANCELLED: closed, cancelled_at, the mark and
  -- deleted_at, its offers and its visits ended, and everyone told, all by project_cancel_by_moderator below. A project never published is refused for the first time, as before (no contractor, no offer). The customer reads the reason,
  -- so a cancel without one is refused BEFORE anything is written (the lead, 1 Dec: the existing `note_required`; both clients already ask for three characters, only the raw API sent none). «Without one» is read with the HOUSE trim
  -- (app_trim: every Unicode white space: a note of tabs, new lines or no-break spaces says nothing either); `note_` itself keeps btrim, so a first refusal's stored note is as it was (the review, LOW-1).
  takedown_ := p_status = 'rejected' AND r.published_at IS NOT NULL AND r.status IN ('open', 'pending') AND r.cancelled_at IS NULL;
  IF takedown_ AND app_trim(note_) = '' THEN
    RAISE EXCEPTION 'cancelling a published project needs the reason the customer reads'
      USING ERRCODE = '22023', CONSTRAINT = 'note_required';
  END IF;
  IF takedown_ THEN
    -- The door's own UPDATE writes the review fields ONLY; the cancel's ONE UPDATE of the project writes status, cancelled_at, the mark and deleted_at (so the saver trigger tells once, on that one, and the chat trigger sees the final state).
    UPDATE requests SET review_note = note_, reviewed_at = now(), reviewed_by = me WHERE id = p_id;
    SELECT x.cancelled, x.visits_ended, x.hire_ended INTO v_cancelled, v_visits, v_hire FROM project_cancel_by_moderator(p_id, me) x;
  ELSE
  UPDATE requests
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(), reviewed_by = me,
         -- `open` requires it (requests_check4), and it is the moment the project became
         -- visible rather than the moment it was written. Set once.
         published_at = CASE WHEN p_status = 'open' THEN coalesce(published_at, now()) ELSE published_at END
   WHERE id = p_id;
  END IF;

  excerpt := notice_cut(r.details, 40);
  -- The customer, the moderator too when the project is their own (0420; the owner, 12 Nov 2026: «send notifation»): 0243 left
  -- them out. A notice never names its receiver as its actor (notifications_check): then none.
  IF p_status = 'open' THEN
    body_ := 'مشروعك "' || excerpt || '" ظاهر الآن للمقاولين، وسيصلك عرض قريبًا';
  ELSIF note_ <> '' THEN
    excerpt := notice_cut(r.details, 30);
    body_ := 'مشروعك "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    body_ := 'مشروعك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;
  -- Told once per decision (0466): a project decided again to the state it is already in (approved again, refused again
  -- with the same note) is no news, and «تم نشر مشروعك» used to reach the customer a second time. A refusal whose note
  -- changed is news.
  IF takedown_ THEN
    -- W1 (the owner approved the words, 30 Nov): written AFTER the cancel so it can say the visit; by the system, no moderator named; opens «طلباتي»; the moderator's own project too (no actor to name). The reason is always there (above);
    -- the last sentence only when she may edit and resend, which is when no contractor was hired. No application_id: nothing opens an offer from it. The COMPOSED note drops its trailing full stops (the notice never shows «..»,
    -- the review, NIT-2); the stored `review_note` and every owner word are as they were, and a note of full stops alone leaves no «: » at all. The note is trimmed with `app_trim` before the cut, as the refusal's test is (the review, NIT-5).
    IF v_cancelled THEN
      INSERT INTO notifications (account_id, type, title, body, opens, by_system)
      VALUES (r.customer_id, 'moderation', 'تم إلغاء مشروعك بقرار من المشرف',
              'تم إلغاء ' || CASE WHEN nullif(notice_cut(app_trim(r.details), 40), '') IS NULL THEN 'أحد مشاريعك' ELSE 'مشروع "' || notice_cut(app_trim(r.details), 40) || '"' END || ' بقرار من المشرف'
                || CASE WHEN v_visits > 0 THEN '، وأُلغيت المعاينات' ELSE '' END
                || coalesce(': ' || nullif(regexp_replace(notice_cut(app_trim(note_), 80), '[.]+$', ''), ''), '')
                || CASE WHEN v_hire THEN '' ELSE '. يمكنك تعديله وإعادة إرساله' END,
              'myRequests', true);
    END IF;
  ELSIF r.status IS DISTINCT FROM p_status OR (p_status = 'rejected' AND note_ IS DISTINCT FROM coalesce(r.review_note, '')) THEN
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (r.customer_id, 'moderation',
          CASE WHEN p_status = 'open' THEN 'تم نشر مشروعك' ELSE 'لم يتم نشر مشروعك' END,
          body_, 'request', p_id, nullif(me, r.customer_id), true);
  END IF;

  -- 0400 (NOTIFY-ALL D4), as MOD-CANCEL (MC-S2) leaves it: a project PUT BACK into view (a legacy refusal of a project published before this change, sent back to open; it was published once, so this is no first publication
  -- and the announcement below does not run for it) tells the contractors whose quote is waiting on it: a PENDING quote only (an answered or a withdrawn one has been answered), on an account that is not deleted, never the
  -- moderator; it opens the project. The other half, a project TURNED OUT of view, is gone: a published project refused is cancelled above, and the cancel's own definer tells each offer-holder once (W2, opens «عروضي»),
  -- so a second notice here would be a second sentence about the same event.
  IF r.status = 'rejected' AND p_status = 'open' AND r.published_at IS NOT NULL THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           'عاد الطلب متاحًا',
           'عاد الطلب الذي قدّمت عليه متاحًا.',
           'request'::notification_target,
           p_id,
           NULL::notification_place,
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
         'تم نشر مشروع "' || notice_cut(m.label, 30) || '"'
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
           || notice_cut(coalesce(first_trade, excerpt), 30) || '"'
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
END $function$;
REVOKE ALL ON FUNCTION request_review(uuid, request_status, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_review(uuid, request_status, text) TO mokawlon_app;

-- (3) `report_tells_owner`, from its live text (0461's); its COMMENT is NOT restated (two tests pin it); its grants are the owner's alone, as 0461 left them.
CREATE OR REPLACE FUNCTION public.report_tells_owner(p_report uuid, p_restored boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r reports%ROWTYPE; v_what text; v_type notification_type := 'moderation';
        v_place notification_place; v_target notification_target; v_target_id uuid;
        v_cancelled boolean := false; v_visits integer := 0; v_hire boolean := false; ended_ uuid[] := '{}';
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
    -- 0452: the chat the message is in (a takedown names a message, which report_resolve holds to be the owner's), when the owner
    -- is one of its two people; else the chats page, as before.
    WHEN 'chatMessage' THEN v_what := 'رسالتك';
      SELECT c.id INTO v_target_id FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.id = r.content_id AND r.reported_id IN (c.party_low, c.party_high);
      IF v_target_id IS NULL THEN v_place := 'myChats'; ELSE v_target := 'chat'; END IF;
    -- 0461: the rated person's contractor page only when they have one (a customer rated by a contractor, 0272, has none); else
    -- the reader's own account page, as review_tells_subject chooses for the rated person.
    WHEN 'review' THEN v_what := 'تقييمك'; v_target := 'worker';
      SELECT v.subject_id INTO v_target_id FROM reviews v JOIN contractor_profiles c ON c.account_id = v.subject_id
       WHERE v.id = r.content_id;
      IF v_target_id IS NULL THEN v_target := NULL; v_place := 'account'; END IF;
    WHEN 'comment' THEN v_what := 'تعليقك'; v_place := 'account';
    ELSE RETURN;
  END CASE;
  -- MOD-CANCEL (MC-S2): A REPORT'S TAKEDOWN OF A PROJECT THAT WAS PUBLISHED CANCELS IT (project_cancel_by_moderator: the project, its offers, its hire, its visits, and W2/W3 to the contractors and the invited), and the customer's one
  -- notice below is W1. A project the cancel does not take (a completed one, one the customer already cancelled, one never published) is only HIDDEN, as before: its live visits end here, and its words are today's.
  IF r.kind = 'askedService' AND NOT p_restored THEN
    SELECT x.cancelled, x.visits_ended, x.hire_ended INTO v_cancelled, v_visits, v_hire FROM project_cancel_by_moderator(r.content_id, app_account_id()) x;
    IF NOT v_cancelled THEN
      WITH e AS (
        UPDATE applications o SET visit_status = 'none'
         WHERE o.request_id = r.content_id AND o.status IN ('pending', 'approved') AND o.visit_status IN ('proposed', 'confirmed')
        RETURNING o.id)
      SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;
    END IF;
  END IF;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
  SELECT a.id, v_type,
         CASE WHEN p_restored THEN 'أُعيد محتواك بعد المراجعة' ELSE 'تم إخفاء محتوى لك بعد مراجعة بلاغ' END,
         CASE WHEN p_restored THEN 'أُعيد ' || v_what || ' بعد المراجعة.' ELSE 'أُخفي ' || v_what || ' بعد مراجعة بلاغ عليه.' END,
         v_target, v_target_id, v_place, true
    FROM accounts a WHERE a.id = r.reported_id AND a.deleted_at IS NULL AND NOT v_cancelled;
  -- W1 (the owner approved the words, 30 Nov): by the system, opens «طلباتي», no application_id; the visit part ALWAYS plural; the last sentence only when she may edit and resend (no contractor was hired). A report's takedown carries no note.
  IF v_cancelled THEN
    INSERT INTO notifications (account_id, type, title, body, opens, by_system)
    SELECT a.id, v_type, 'تم إلغاء مشروعك بقرار من المشرف',
           'تم إلغاء ' || CASE WHEN nullif(notice_cut(app_trim(q.details), 40), '') IS NULL THEN 'أحد مشاريعك' ELSE 'مشروع "' || notice_cut(app_trim(q.details), 40) || '"' END || ' بقرار من المشرف'
             || CASE WHEN v_visits > 0 THEN '، وأُلغيت المعاينات' ELSE '' END
             || CASE WHEN v_hire THEN '' ELSE '. يمكنك تعديله وإعادة إرساله' END,
           'myRequests', true
      FROM accounts a JOIN requests q ON q.id = r.content_id
     WHERE a.id = r.reported_id AND a.deleted_at IS NULL;
  END IF;
  -- 0400 (NOTIFY-ALL D3): a review is about somebody, and their rating moved with it: the reviewed account is told too.
  IF r.kind = 'review' THEN PERFORM review_tells_subject(r.content_id, p_restored); END IF;
  -- 0437 (NOTIFY-ALL item 12, G3): a PROJECT taken down or put back is the business of the contractors with a stake in it too, a
  -- pending quote or the hire (the set the customer's own closing and deletion tell; a rejected or a withdrawn quote has been answered).
  -- Each is told once, in D4's words and type (0400, 0408), by the system: taken down, the tap opens «عروضي», as the page is not there
  -- for them; put back, it opens the project. Only while the project is on the board apart from this report (the statuses and the
  -- customer's visibility `request_shown` asks for): one already out of their view was not taken from them here, and is not given back
  -- here. Not a contractor whose account is deleted. Never the moderator: Decision W has refused, at both doors, a moderator with a
  -- quote on any of the customer's projects (accounts_related).
  -- MOD-CANCEL (MC-S2, fix round 1, the lead's decision (c), 3 Dec): the set told below is today's (the project on the board: the statuses and the customer's visibility) PLUS every contractor whose live visit this takedown just ENDED,
  -- whatever the board says (a suspended customer, a legacy refused project): a visit does not end in silence, and the sentence is the owner's, approved first-hand on 30 Nov: «لم يعد الطلب الذي قدّمت عليه متاحًا وأُلغيت المعاينة.»
  IF r.kind = 'askedService' AND NOT v_cancelled THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           CASE WHEN p_restored THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_restored THEN 'عاد الطلب الذي قدّمت عليه متاحًا.'
                WHEN o.id = ANY (ended_) THEN 'لم يعد الطلب الذي قدّمت عليه متاحًا وأُلغيت المعاينة.'
                ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_restored THEN 'request'::notification_target END,
           CASE WHEN p_restored THEN q.id END,
           -- 0452: «عروضي» (myOffers, 0451), the contractor's own quotes, where this one is still listed; until 0452, nothing.
           CASE WHEN NOT p_restored THEN 'myOffers'::notification_place END,
           true
      FROM requests q
      JOIN applications o ON o.request_id = q.id AND o.status IN ('pending', 'approved')
      JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
     WHERE q.id = r.content_id
       AND ((q.status IN ('open', 'closed', 'inProgress', 'completed') AND q.owner_visible) OR o.id = ANY (ended_))
       AND (NOT p_restored OR q.cancelled_by_moderator_at IS NULL);
  END IF;
END $function$;
REVOKE ALL ON FUNCTION report_tells_owner(uuid, boolean) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- (4) `report_restore`, from its live text (0511's), `restore_cancelled` added beside `restore_replaced`.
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
    -- MOD-CANCEL (MC-S2): A PROJECT A MODERATOR CANCELLED IS NOT PUT BACK. Un-hiding alone would draw «ألغيت هذا المشروع بعد قبول العرض» over a project a moderator cancelled, read a re-send as quote_refused, and take away her
    -- edit-and-resend; no client has a restore door. Refused HERE, after the row lock and BEFORE the UPDATE below, so the project's own CHECK (a marked project stays hidden) is only a backstop and never what refuses.
    IF EXISTS (SELECT 1 FROM requests c WHERE c.id = r.content_id AND c.cancelled_by_moderator_at IS NOT NULL) THEN
      RAISE EXCEPTION 'this project was cancelled by a moderator and is not restored' USING ERRCODE = '23514', CONSTRAINT = 'restore_cancelled';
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
REVOKE ALL ON FUNCTION report_restore(uuid, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION report_restore(uuid, text) TO mokawlon_app;
