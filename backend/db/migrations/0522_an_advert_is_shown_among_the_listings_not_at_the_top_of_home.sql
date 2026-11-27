-- Up Migration
-- منصة مقاولون — 0522: an approved advert's notice says where it now shows: among the properties, the projects and the goods.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE OWNER, 27 Nov 2026, first-hand: «add should not be on the top of the home page, ads should be with every listing page
-- (projects, properties, goods) with every 5 listings you have to show an ad»; and, shown the sentences that promised the top of
-- the home page, «2-appproved» for their replacements. The app leaves the home strip and places one advert after every five
-- listings on those boards, so two of ad_review's notices stopped being true:
--   approved and live        «إعلانك "…" ظاهر الآن أعلى الصفحة الرئيسية»
--                         → «إعلانك "…" ظاهر الآن بين العقارات والمشاريع والمنتجات»
--   approved but paused      «… اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر أعلى الصفحة الرئيسية»
--                         → «… اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر بين العقارات والمشاريع والمنتجات»
-- Nothing else moves: the statement is 0454's, byte for byte, but for those two string literals (the test diffs the two bodies).
-- Notices already in an inbox keep their words: they were true when they were sent.
--
-- WHERE «ظاهر الآن» IS STILL DECIDED: by `sponsored_ads_live`, the view I1 reads (0255's invariant), which is the set every
-- board's adverts come from. The boards read I1 as the strip did; only where the client draws them moved.

-- ad_review: 0454's statement, two sentences reworded (above)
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
    excerpt := notice_cut(row_.title, 40);
    -- «ظاهر الآن» ONLY WHEN THE BOARD RETURNS IT (0255's invariant, by construction): the row is looked up in the
    -- view the strip reads, after the decision, so the notice and the board cannot disagree about what "showing"
    -- means. Otherwise the reason, from the view's conditions an approved, undeleted row can fail — the run's end
    -- first, since the sweep has paused every ended row.
    SELECT EXISTS (SELECT 1 FROM sponsored_ads_live l WHERE l.id = p_id) INTO live_;
    IF live_ THEN
      title_ := 'تم نشر إعلانك المموّل';
      body_ := 'إعلانك "' || excerpt || '" ظاهر الآن بين العقارات والمشاريع والمنتجات';
    ELSE
      title_ := 'تم اعتماد إعلانك المموّل';
      IF ends_ IS NOT NULL AND ends_ <= now() THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، لكن مدة عرضه انتهت. أعد نشره ليُعرض من جديد';
      ELSIF active_ IS NOT TRUE THEN
        body_ := 'إعلانك "' || excerpt || '" اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر بين العقارات والمشاريع والمنتجات';
      ELSE
        body_ := 'إعلانك "' || excerpt || '" اعتُمد';
      END IF;
    END IF;
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := notice_cut(row_.title, 30);
    body_ := 'إعلانك "' || excerpt || '": '
             || notice_cut(note_, 80);
  ELSE
    title_ := 'لم يتم نشر إعلانك المموّل';
    excerpt := notice_cut(row_.title, 40);
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.publisher_id, 'moderation', title_, body_, 'sponsoredAd', p_id, nullif(me, row_.publisher_id), true);
  RETURN 'decided';
END $function$;
REVOKE ALL ON FUNCTION ad_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_review(uuid, moderation_status, text, integer) TO mokawlon_app;

