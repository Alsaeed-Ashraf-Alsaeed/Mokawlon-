-- Up Migration
-- منصة مقاولون — 0538 (offrw S1, NOTICE-MONEY): the last two notices that round money say an amount as it is stored, as every other notice that says a price has since 0512.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 4 Dec 2026, first-hand («1-a 2-yes 3-a 4-yes approved»): money is never guessed; an amount keeps its halalas. 0512 made `notice_money(numeric)` the one helper every notice that says a price uses: a whole amount reads «1,000 ريال» exactly as
-- `to_char(round())` printed it, and 1000.50 reads «1,000.50 ريال», never «1,001 ريال». Two live writers still rounded by hand (a survey of every function body that says «ريال», from `pg_proc` on a database built from every migration before this one, found no third):
--   1. `request_review` (last defined in 0533), the new-project announcement, BOTH tiers (the first, «مشروع جديد يناسب تخصصك», and the second, «مشروع جديد على منصة مقاولون»): `' بميزانية حتى ' || to_char(round(r.budget_max), …) || ' ريال'`;
--   2. `quote_filed_tells_customer` (last defined in 0530), the new offer's notice to the customer: `my_name || ' قدّم عرضًا بـ ' || to_char(round(a.price), …) || ' ريال على طلبك'`.
-- A budget or a price with halalas reaches them (the column is numeric(12,2); the API takes any number; an offer's price can carry halalas after a price talk), and the app draws both amounts exactly (offrw B4, A2), so the push said one amount and the card another.
--
-- WHAT. Each function is RESTATED FROM ITS LIVE TEXT (`pg_get_functiondef` on that database), and ONLY the amount expression changes: `notice_money(r.budget_max)` (twice: the helper already says «ريال») and `notice_money(a.price) || ' على طلبك'`. One comment
-- INSIDE `quote_filed_tells_customer` said the price is «rounded and grouped as the phone printed it»; it now says what is true (it is a comment in the function's text, so it is restated with it). Every other byte is the live text's; the test applies the three counted
-- changes to the last definition and compares the result with this file and with the installed function. `CREATE OR REPLACE` keeps the owner and the config; the event trigger `mokawlon_functions_not_public` strips EXECUTE from a replaced definer, so both grants are restated
-- as 0533 and 0530 had them (the app role only; the worker, the read-only role and PUBLIC none).
--
-- R10, in the same file: two COMMENT ON FUNCTION statements, nothing else restated.
--   * `request_review`'s comment (last written at 0400) said an open project turned down tells the contractors with a pending quote (D4); since 0533 a refusal of a project that was ever published is a CANCEL, and the cancel's own definer tells them. It now says so, and says
--     that the announcement says the budget through `notice_money`.
--   * `report_tells_owner`'s comment (last written at 0437) said G3 tells the contractors «while the project is on the board apart from the report»; for a published project that is false since 0533 (the cancel tells its offer-holders W2 and its invitees W3), and
--     the contractors whose live visit the takedown just ended are told whatever the board says. The sentence 0437's test pins (`G3 (0437): for a project it also tells the contractors`) is kept word for word, and the correction follows it.
--
-- Migration number: TENTATIVE (the lead settles it at landing, in this body and the test together); the test finds this file by its NAME SUFFIX.

-- (1) `request_review`, from its live text (0533's), the two amount expressions changed.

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
                   THEN ' بميزانية حتى ' || notice_money(r.budget_max)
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
                   THEN ' بميزانية حتى ' || notice_money(r.budget_max)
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

-- (2) `quote_filed_tells_customer`, from its live text (0530's), the price expression and the one comment that stated the rounding changed.
CREATE OR REPLACE FUNCTION public.quote_filed_tells_customer(p_application uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE a applications%ROWTYPE; me uuid := app_account_id(); my_name text; told int;
BEGIN
  IF p_application IS NULL THEN
    RAISE EXCEPTION 'telling needs a quote'
      USING ERRCODE = '22023', CONSTRAINT = 'quote_id_required';
  END IF;
  -- Locked: the answer is written back to this row, and one lock order everywhere (0223) — the
  -- quote, then what it points at.
  SELECT * INTO a FROM applications WHERE id = p_application FOR UPDATE;
  -- ONE ANSWER for not-yours and not-there (0257).
  IF NOT FOUND OR (NOT app_is_etl() AND a.contractor_id IS DISTINCT FROM me) THEN
    RAISE EXCEPTION 'no such quote' USING ERRCODE = '23503', CONSTRAINT = 'quote_is_yours';
  END IF;
  IF app_is_etl() THEN RETURN 0; END IF;
  -- Only a quote that stands is announced as filed. Unreachable from core, which calls this right
  -- after the insert; refused by name so a future caller cannot announce a quote that was taken
  -- back or decided.
  IF a.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'only an undecided quote is announced as filed'
      USING ERRCODE = '23514', CONSTRAINT = 'quote_undecided';
  END IF;
  -- ONCE PER QUOTE, FOR EVER (0308): the quote says whether its customer was told. Another door's
  -- notice of the same type about the same pair is not this quote's announcement.
  IF a.customer_told_at IS NOT NULL THEN RETURN 0; END IF;
  SELECT coalesce(nullif(btrim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;
  -- `NotificationEvents.applicationFiled`, to the project's customer: the price when there is one,
  -- as it is stored, halalas kept, through notice_money (0512; 0538: «420,000 ريال», «1,000.50 ريال»), else the invitation to look.
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)
  SELECT r.customer_id, 'serviceRequested', 'عرض جديد على طلبك',
         CASE WHEN a.price > 0
              THEN my_name || ' قدّم عرضًا بـ ' || notice_money(a.price) || ' على طلبك'
              ELSE my_name || ' قدّم عرضًا على طلبك، اطّلع عليه الآن' END,
         'request', a.request_id, me, false, a.id
    FROM requests r
   WHERE r.id = a.request_id AND r.deleted_at IS NULL AND r.customer_id <> me;
  -- How many were told: the caller's positive evidence, since the app role cannot read anybody
  -- else's notifications to count them. And the answer, kept where the next call reads it.
  GET DIAGNOSTICS told = ROW_COUNT;
  IF told > 0 THEN
    UPDATE applications SET customer_told_at = now() WHERE id = p_application;
  END IF;
  RETURN told;
END $function$;
REVOKE ALL ON FUNCTION quote_filed_tells_customer(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION quote_filed_tells_customer(uuid) TO mokawlon_app;

-- (3) R10: the two stale comments.
COMMENT ON FUNCTION request_review(uuid, request_status, text) IS
  'The moderator''s decision on a project (0264, 0392). Approval clears the note, stamps published_at once, tells the customer, and on FIRST publication announces the project in two tiers: '
  '(1) up to 25 best fits (0264: the project''s trades, at most 5, 12 newest per trade, once each, in the project''s city or every city of its region or anywhere) told it suits their trade; '
  '(2) EVERY OTHER available, live contractor (0392, owner 10 Nov 2026) told it is new, in any trade and any city. '
  'DECIDED (Elsaid, 2026-09-23): the exclusions — the customer, is_available=false, not live, a blocked pair — apply BEFORE the page of twelve is taken; they apply to the second tier too. '
  'The customer''s decision notice and first-publication-only are decisions too, not parity. Returns the number told, both tiers. '
  'D4 (0400), as 0533 leaves it: a rejected project that was published once, put back, also tells the contractors with a PENDING quote on it (not counted in the number returned); its other half, an open project turned down, is gone. '
  '0533 (MOD-CANCEL): a refusal of a project that was EVER published (published_at, not the status) is a CANCEL, not a refusal: project_cancel_by_moderator closes the project and ends its visits and its offers, '
  'the customer hears W1 (a cancel with no reason is refused, note_required), each offer-holder W2 and each invited contractor who never quoted W3; a project never published is refused for the first time as before. '
  '0538 (S1): the announcement says the budget through notice_money, as stored: a whole amount reads as it always did (300,000 ريال), halalas are kept (1,000.50 ريال), no budget leaves the clause out.';

COMMENT ON FUNCTION report_tells_owner(uuid, boolean) IS
  'NOTIFY-ALL C2/C3 (0377): a takedown, or its undoing, tells the content''s owner; called by report_resolve and report_restore only. '
  'D3 (0400): for a review it also asks review_tells_subject to tell the account the review is about. '
  'G3 (0437): for a project it also tells the contractors with a pending quote or the hire, while the project is on the board apart from the report, and, since 0533, each contractor whose live visit the takedown just ended, whatever the board says. '
  '0533 (MOD-CANCEL): G3 holds for a project the cancel does not take (a completed one, one the customer already cancelled, one never published) and for a put-back; the takedown of a PUBLISHED project is a CANCEL (project_cancel_by_moderator): '
  'its offers and visits end, the customer hears W1, and each offer-holder W2 and each invited contractor who never quoted W3 from the cancel itself, so G3 tells none of them a second time.';
