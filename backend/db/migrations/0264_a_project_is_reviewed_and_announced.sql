-- Up Migration

-- 0264 — batch 36: the moderator's decision on a project tells the customer and announces
-- it to the contractors it fits (D21), and the customer opens or closes their own (D5).
--
-- D21. `request_review` (0040) moved the status and nothing else: three raises, none named,
-- no word to the customer, and no announcement — while Firebase's `onAskedServiceCreated`
-- fan-out was the ONLY way a contractor ever heard of a new project, and listing, property
-- and advertisement decisions (0243, 0249, 0253) each tell their owner. Now:
--
--   * every refusal is named, and "not there" is one answer for a moderator too;
--   * approving CLEARS the note (both front ends send '' with an approval: a rejection reason
--     left beside a published project is a note about a version that no longer exists) and
--     stamps `published_at` once; rejecting records the note, 500 characters;
--   * the customer is told — «تم نشر مشروعك» / «لم يتم نشر مشروعك» with the note — in the
--     shape the three sibling doors use. Firebase never told the customer; they learned from
--     «طلباتي». A push is additive, and it carries the reason a rejection came with;
--   * THE ANNOUNCEMENT, on FIRST publication only: `onAskedServiceCreated` ported to one
--     statement. Firebase fired on every transition into `open`, the owner's re-open after a
--     close included; here a re-open is D5's, told to the applicants, and «مشروع جديد» is sent
--     once — a project is new once.
--
-- The fan-out, exactly as the function read: the project's first FIVE trades in order
-- (`MAX_TRADES_PER_PROJECT`); per trade the TWELVE newest contractors holding it
-- (`PER_TRADE_LIMIT`, `orderBy('date','desc')`), narrowed to the project's place — a city, or
-- every city in a region (`withCityFilter`), no filter when the project names none; not the
-- customer; not `isAvailable == false`; each contractor once, credited to the first trade
-- that matched them (`matched.has(phone)`); TWENTY-FIVE in all (`MAX_ANNOUNCE_RECIPIENTS`).
-- Two exclusions Firebase did not have and this schema does: an account that is not live
-- (deleted or suspended, `account_is_live`), and a blocked pair (0260 refuses the hire, so
-- an invitation to quote would be an invitation to a refusal). The body is `announceBody`
-- verbatim: «تم نشر مشروع "سباكة" في الرياض بميزانية حتى 60,000 ريال. قدّم عرضك الآن», with
-- the trade at thirty characters (`_excerpt(trade, max: 30)`), the place the city's name,
-- and the budget only when there is one. `bySystem: true`, actor the customer.
--
-- D5. `requests.status` is not app-writable (0040); the customer's own open/close was a
-- direct write in Firebase (`setAskedServiceOpen`). `request_set_open` is that door: open
-- ↔ closed and nothing else — `inProgress` is the decision's (0259), `completed` is D6's,
-- `pending`/`rejected` are the moderator's — and the applicants with a stake (pending or
-- hired) are told in `requestOpenChanged`'s words. The same state again is a no-op that
-- tells nobody. "Not yours" and "not there" are ONE answer, as `request_complete` says.

-- The return type changes (void → the number of contractors announced to), which a replace
-- cannot do; the grants are restated below.
DROP FUNCTION request_review(uuid, request_status, text);
CREATE FUNCTION request_review(p_id uuid, p_status request_status, p_note text DEFAULT NULL)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := app_account_id(); r requests%ROWTYPE; note_ text; excerpt text; body_ text;
  first_publication boolean; place text; announced int;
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

  IF NOT first_publication THEN RETURN 0; END IF;

  -- THE ANNOUNCEMENT. The place is the city's name, or the region's when the project names
  -- a region (the picker offers both; `cities` holds both, `is_region` telling them apart).
  SELECT c.name_ar INTO place FROM cities c WHERE c.id = r.city_id;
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
   LIMIT 25;
  -- How many were told: the caller's positive evidence that the announcement ran, since the
  -- app role cannot read anybody else's notifications to count them.
  GET DIAGNOSTICS announced = ROW_COUNT;
  RETURN announced;
END $$;

CREATE OR REPLACE FUNCTION request_set_open(p_id uuid, p_open boolean)
RETURNS request_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r requests%ROWTYPE; me uuid := app_account_id(); next_ request_status; my_name text;
BEGIN
  IF p_id IS NULL OR p_open IS NULL THEN
    RAISE EXCEPTION 'a project is opened or closed' USING ERRCODE = '22023', CONSTRAINT = 'open_required';
  END IF;
  SELECT * INTO r FROM requests WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  -- ONE ANSWER for not-yours and not-there (0256, request_complete).
  IF NOT app_is_etl() AND r.customer_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'no such project' USING ERRCODE = '23503', CONSTRAINT = 'request_is_yours';
  END IF;
  IF r.status NOT IN ('open', 'closed') THEN
    RAISE EXCEPTION 'a project is closed or reopened only while it is open or closed; this one is %', r.status
      USING ERRCODE = '23514', CONSTRAINT = 'request_toggleable';
  END IF;
  next_ := CASE WHEN p_open THEN 'open'::request_status ELSE 'closed'::request_status END;
  -- The same state again: nothing to do and nobody to tell.
  IF r.status = next_ THEN RETURN next_; END IF;
  UPDATE requests SET status = next_ WHERE id = p_id;

  IF app_is_etl() THEN RETURN next_; END IF;
  -- `NotificationEvents.requestOpenChanged`, to every contractor with a stake: a pending
  -- quote, or the hire. A withdrawn or rejected quote has none.
  SELECT coalesce(nullif(btrim(name), ''), 'أحد العملاء') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate',
         CASE WHEN p_open THEN 'تم إعادة فتح الطلب' ELSE 'تم إغلاق الطلب' END,
         CASE WHEN p_open THEN 'أعاد ' || my_name || ' فتح الطلب الذي قدّمت عليه'
                          ELSE 'أغلق ' || my_name || ' الطلب الذي قدّمت عليه' END,
         'request', p_id, me, false
    FROM applications o
   WHERE o.request_id = p_id AND o.status IN ('pending', 'approved') AND o.contractor_id <> me;
  RETURN next_;
END $$;

REVOKE ALL ON FUNCTION request_review(uuid, request_status, text) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
REVOKE ALL ON FUNCTION request_set_open(uuid, boolean) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_review(uuid, request_status, text) TO mokawlon_app;
GRANT EXECUTE ON FUNCTION request_set_open(uuid, boolean) TO mokawlon_app;
