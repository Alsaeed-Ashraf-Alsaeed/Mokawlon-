-- منصة مقاولون — 0420 (M-SELF): a moderator who decides on their OWN project, property advertisement, goods listing or announcement is
-- told the decision too, in the same words as anybody else (the owner, 12 Nov 2026, first-hand to the server lane, asked «When a moderator
-- approves or rejects his own listing, should he get the notification too? Today he doesn't»: «send notifation»).
--
-- 0408's four doors left that person out: request_review wrapped the customer's notice in `IF r.customer_id <> me` (0243's exception),
-- and ad_review, listing_review and property_review returned 'decided' before the notice («already knows», as Firebase did). Those
-- exits go. One more change is needed, or the decision itself would fail: a notice never names its receiver as its actor
-- (notifications_check: actor_id IS NULL OR actor_id <> account_id), so the actor is `nullif(me, <the receiver>)`: the moderator
-- for anybody else's item, as before, and none for their own.
--
-- Nothing else moves: the decision, the stamps, the run, the other people told (the applicants of a project, the matching contractors
-- of a first publication) are as 0408 left them, and the moderator is still never among the applicants told (`o.contractor_id <> me`).
-- Each function is 0408's statement with the counted changes the test applies to 0408's text; the grants are restated as installed.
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

  excerpt := CASE WHEN length(r.details) > 40 THEN left(r.details, 40) || '…' ELSE r.details END;
  -- The customer, the moderator too when the project is their own (0420; the owner, 12 Nov 2026: «send notifation»): 0243 left
  -- them out. A notice never names its receiver as its actor (notifications_check): then none.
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
  VALUES (r.customer_id, 'moderation',
          CASE WHEN p_status = 'open' THEN 'تم نشر مشروعك' ELSE 'لم يتم نشر مشروعك' END,
          body_, 'request', p_id, nullif(me, r.customer_id), true);

  -- 0400 (NOTIFY-ALL D4): a project turned out of view, or put back into it, tells the contractors whose quote is waiting on it:
  -- a PENDING quote only (an answered or a withdrawn one has been answered), on an account that is not deleted, never the
  -- moderator. Turned out, it opens nothing: row security hides a rejected project from them (0309), so a page named here
  -- would be one that is not there. Put back (it was published once, so this is no first publication and the announcement
  -- below does not run for it), it opens the project.
  IF (r.status = 'open' AND p_status = 'rejected')
     OR (r.status = 'rejected' AND p_status = 'open' AND r.published_at IS NOT NULL) THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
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
END $function$;
REVOKE ALL ON FUNCTION request_review(uuid,request_status,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION request_review(uuid,request_status,text) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.ad_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 30)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ sponsored_ads%ROWTYPE; note_ text; excerpt text; body_ text;
        title_ text; ends_ timestamptz; active_ boolean; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE, and the schema audit refuses a guard that
  -- compares one without saying what NULL means.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT: `make_interval(days => NULL)` is NULL and
  -- `now() + NULL` is NULL, and a NULL `expires_at` means «never expires». 0100 recorded this
  -- and the check is kept verbatim.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;

  -- The SAME predicate the queue uses: a moderator may only act on what the queue would show
  -- them. Without it a withdrawn announcement could be approved and its publisher told it was
  -- published.
  SELECT * INTO row_ FROM sponsored_ads WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  -- No such announcement, or one its publisher has withdrawn. The route answers 404 rather
  -- than reporting a decision nobody made.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  UPDATE sponsored_ads
     SET status = p_status, review_note = note_,
         reviewed_at = now(), reviewed_by = me,
         -- 0253's COALESCE again (0349). No run held — a first approval, or a renewal (ad_renew) — gets a fresh one;
         -- a run still going is kept, so a moderator cannot extend what a publisher was sold; and a run that has
         -- ENDED is kept ended, because approving an edit never restarts it (owner, 30 Oct 2026). 0255 gave the ended
         -- one a fresh run, and the sweep had already switched it off.
         expires_at = CASE WHEN p_status = 'approved'
                           THEN coalesce(expires_at, now() + make_interval(days => p_run_days))
                           ELSE expires_at END
   WHERE id = p_id
   RETURNING expires_at, is_active INTO ends_, active_;

  -- A moderator deciding on their own announcement is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns an announcement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0255's invariant, by construction): the row is looked up in the
    -- view the strip reads, after the decision, so the notice and the board cannot disagree about what "showing"
    -- means. Otherwise the reason, from the view's conditions an approved, undeleted row can fail — the run's end
    -- first, since the sweep has paused every ended row.
    SELECT EXISTS (SELECT 1 FROM sponsored_ads_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر إعلانك المموّل';
      body_ := 'إعلانك "' || excerpt || '" ظاهر الآن أعلى الصفحة الرئيسية';
    ELSE
      title_ := 'تم اعتماد إعلانك المموّل';
      IF ends_ IS NOT NULL AND ends_ <= now() THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، لكن مدة عرضه انتهت. أعد نشره ليُعرض من جديد';
      ELSIF active_ IS NOT TRUE THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر أعلى الصفحة الرئيسية';
      ELSE
        body_ := 'إعلانك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := CASE WHEN length(row_.title) > 30 THEN left(row_.title, 30) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '": '
             || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
  ELSE
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.publisher_id, 'moderation', title_, body_, 'sponsoredAd', p_id, nullif(me, row_.publisher_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION ad_review(uuid,moderation_status,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ad_review(uuid,moderation_status,text,integer) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.listing_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 90)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ listings%ROWTYPE; note_ text; excerpt text; body_ text; title_ text;
        active_ boolean; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE (0243): `IF p_status = 'approved'` is NULL when the status is NULL.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A caller passing NULL explicitly is different from one omitting the argument, and the
  -- run window is what decides when the advert leaves the board.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'a run of at least one day' USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is 0244's, the SAME predicate the queue uses.
  SELECT * INTO row_ FROM listings WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  -- 0350: the SET list reads the row as it was, so `expires_at` on the right is the run being replaced. Its end is
  -- what the sweep switched off; the approval's new run switches it back on.
  UPDATE listings
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END,
         is_active = CASE WHEN p_status = 'approved' AND expires_at IS NOT NULL AND expires_at <= now()
                          THEN true ELSE is_active END
   WHERE id = p_id
   RETURNING is_active INTO active_;

  -- A moderator deciding on their own listing is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns a listing to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0350, as 0349): looked up in the view the board reads.
    SELECT EXISTS (SELECT 1 FROM listings_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر عرضك في السوق';
      body_ := 'عرضك "' || excerpt || '" ظاهر الآن في سوق المواد والمعدات';
    ELSE
      title_ := 'تم اعتماد عرضك';
      IF active_ IS NOT TRUE THEN
        body_ := 'عرضك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتاً. أعد تشغيله ليظهر في سوق المواد والمعدات';
      ELSE
        body_ := 'عرضك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر عرضك';
    excerpt := CASE WHEN length(row_.title) > 30 THEN left(row_.title, 30) || '…' ELSE row_.title END;
    body_ := 'عرضك "' || excerpt || '": '
             || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
  ELSE
    title_ := 'لم يتم نشر عرضك';
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'عرضك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.owner_id, 'moderation', title_, body_, 'listing', p_id, nullif(me, row_.owner_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION listing_review(uuid,moderation_status,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION listing_review(uuid,moderation_status,text,integer) TO mokawlon_app;

CREATE OR REPLACE FUNCTION public.property_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL::text, p_run_days integer DEFAULT 60)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := app_account_id(); row_ properties%ROWTYPE; note_ text; excerpt text; body_ text; title_ text;
        after_ properties%ROWTYPE; live_ boolean;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE (0249).
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT (0080, 0249): `now() + NULL` is NULL, and a NULL `expires_at`
  -- means «never expires». On this board it is also the licence window.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is the SAME predicate the queue uses (0249).
  SELECT * INTO row_ FROM properties WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  -- 0350: an advertisement retired for its licence is switched back on by the approval once the licence is complete
  -- and current — `trg_properties_publish`'s own question, so this never trips its refusal. The trigger then clears
  -- the retirement columns, as it does at any switch-on.
  -- 0361: and one whose RUN had ended (the OLD `expires_at` <= now(); the SET list reads the row as it was), as
  -- listing_review does: a pause left over from a run that has ended does not carry into the next one.
  UPDATE properties
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END,
         -- 0362: an ended run's pause whose switch-on the licence blocks is marked as the licence sweep marks a
         -- retirement, so the approval after the licence is fixed switches it on by 0350's path.
         licence_retired_at = CASE WHEN p_status = 'approved' AND NOT is_active AND licence_retired_at IS NULL
                                        AND expires_at IS NOT NULL AND expires_at <= now()
                                        AND offer_group <> 'wanted'
                                        AND NOT (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                           advertiser_role, fal_license_number)
                                                 AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date)
                                   THEN now() ELSE licence_retired_at END,
         licence_retired_expiry = CASE WHEN p_status = 'approved' AND NOT is_active AND licence_retired_at IS NULL
                                        AND expires_at IS NOT NULL AND expires_at <= now()
                                        AND offer_group <> 'wanted'
                                        AND NOT (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                           advertiser_role, fal_license_number)
                                                 AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date)
                                       THEN ad_license_expiry ELSE licence_retired_expiry END,
         is_active = CASE WHEN p_status = 'approved' AND NOT is_active
                               AND (licence_retired_at IS NOT NULL OR (expires_at IS NOT NULL AND expires_at <= now()))
                               AND (offer_group = 'wanted'
                                    OR (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                  advertiser_role, fal_license_number)
                                        AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
                          THEN true ELSE is_active END
   WHERE id = p_id
   RETURNING * INTO after_;

  -- A moderator deciding on their own advertisement is told too, as anybody is (0420; the owner, 12 Nov 2026: «send notifation»). This
  -- returned before the notice («already knows»). A notice never names its receiver as its actor (notifications_check): then none.
  -- And `pending` is not a decision — it is the state an edit returns an advertisement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0350, as 0349). Otherwise the licence first: an advertisement
    -- whose licence is incomplete or lapsed cannot be switched on, so it is also off, and the switch is not its remedy.
    SELECT EXISTS (SELECT 1 FROM properties_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر إعلانك العقاري';
      body_ := 'إعلانك "' || excerpt || '" ظاهر الآن في قسم العقارات';
    ELSE
      title_ := 'تم اعتماد إعلانك العقاري';
      IF after_.offer_group <> 'wanted'
         AND (NOT property_licence_complete(after_.ad_license_number, after_.ad_license_expiry,
                                            after_.advertiser_role, after_.fal_license_number)
              OR after_.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية. '
                 || 'حدّث رقم الترخيص وتاريخه في الإعلان ليعود للنشر';
      ELSIF after_.is_active IS NOT TRUE THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في قسم العقارات';
      ELSE
        body_ := 'إعلانك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر إعلانك العقاري';
    excerpt := CASE WHEN length(row_.title) > 30 THEN left(row_.title, 30) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '": '
             || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
  ELSE
    title_ := 'لم يتم نشر إعلانك العقاري';
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.owner_id, 'moderation', title_, body_, 'property', p_id, nullif(me, row_.owner_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION property_review(uuid,moderation_status,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION property_review(uuid,moderation_status,text,integer) TO mokawlon_app;
