-- 0466: two of request_review's notices (the owner's 16 Nov end-to-end check of notifications;
-- .git/mokawlon-2a/e2e-notify/server-actions.md 3c-2 and app-redirects.md D5).
--   * TOLD ONCE PER DECISION: the door admits a project already open or refused (0243), and wrote the customer's
--     «تم نشر مشروعك» / «لم يتم نشر مشروعك» on every call, so a moderator deciding a project again to the state it is in
--     told the customer again. Now only a change of state, or a refusal whose note changed.
--   * «لم يعد الطلب متاحًا» OPENS «عروضي»: a project turned out of view told its pending applicants with no target and no
--     place, so the tap opened nothing, while the same words after a report's takedown open «عروضي» (0452).
-- Nothing else changes: 0454's statement with the two edits, and its grants restated (a replace drops EXECUTE here).

CREATE OR REPLACE FUNCTION public.request_review(p_id uuid, p_status request_status, p_note text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  IF r.status IS DISTINCT FROM p_status OR (p_status = 'rejected' AND note_ IS DISTINCT FROM coalesce(r.review_note, '')) THEN
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (r.customer_id, 'moderation',
          CASE WHEN p_status = 'open' THEN 'تم نشر مشروعك' ELSE 'لم يتم نشر مشروعك' END,
          body_, 'request', p_id, nullif(me, r.customer_id), true);
  END IF;

  -- 0400 (NOTIFY-ALL D4): a project turned out of view, or put back into it, tells the contractors whose quote is waiting on it:
  -- a PENDING quote only (an answered or a withdrawn one has been answered), on an account that is not deleted, never the
  -- moderator. Turned out, it opens nothing: row security hides a rejected project from them (0309), so a page named here
  -- would be one that is not there. Put back (it was published once, so this is no first publication and the announcement
  -- below does not run for it), it opens the project.
  IF (r.status = 'open' AND p_status = 'rejected')
     OR (r.status = 'rejected' AND p_status = 'open' AND r.published_at IS NOT NULL) THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, opens, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           CASE WHEN p_status = 'open' THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_status = 'open' THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_status = 'open' THEN 'request'::notification_target END,
           CASE WHEN p_status = 'open' THEN p_id END,
           -- Turned out, it opens «عروضي», where their quote on it now shows, as the same words after a report's takedown
           -- open it (report_tells_owner, 0452); it opened nothing (0466).
           CASE WHEN p_status <> 'open' THEN 'myOffers'::notification_place END,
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
