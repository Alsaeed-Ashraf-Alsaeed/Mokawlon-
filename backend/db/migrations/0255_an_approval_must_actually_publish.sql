-- منصة مقاولون — an approval that publishes nothing, and a publisher told otherwise.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 27, MEDIUM. 0253 kept an existing run window rather than overwriting
-- it, so a moderator could not silently extend what a publisher had been sold. The predicate
-- was `coalesce(expires_at, …)`, which asks whether a window EXISTS. `sponsored_ads_live`
-- asks whether it is STILL RUNNING:
--
--     ad_review           coalesce(expires_at, now() + make_interval(days => p_run_days))
--     sponsored_ads_live  … AND (expires_at IS NULL OR expires_at > now()) …
--
-- A spent window is non-NULL, so it was kept — and the row then failed the view. The
-- advertisement is `approved`, on no board, and its publisher has been told
-- «إعلانك … ظاهر الآن أعلى الصفحة الرئيسية».
--
-- ## IT NEEDS NO ETL, WHICH IS WHY IT IS NOT AN EDGE CASE
--
-- I had guessed a past `expires_at` could only arrive from a legacy load, and said so as a
-- weak point. a0 measured the ordinary lifecycle instead, and I reproduced it end to end
-- against my own container with nothing loaded:
--
--     post, moderator approves        window = 30 days
--     the 30 days run out
--     the publisher EDITS it          -> status pending, the dead window kept
--     the moderator approves again    -> status approved, window STILL SPENT,
--                                        sponsored_ads_live: 0 rows
--
-- The middle step is this batch's own design working correctly: `expires_at` is on the
-- re-review trigger's exempt list, so an edit must not disturb it. Renewing a lapsed
-- advertisement by editing it is not an unusual act — it is the obvious one.
--
-- ## THE SAME SHAPE AS BATCH 23, A THIRD TIME
--
-- A queue and a door disagreed about what EXISTS (0244); a decision door and a board view now
-- disagree about what a WINDOW MEANS. Both times the row being wrong was not the whole harm —
-- the notice to a real person was. The test added with this migration asserts the INVARIANT
-- rather than either path: **the publisher is told the advertisement is showing only when the
-- row can actually be selected from `sponsored_ads_live`.** That fails for the edit path and
-- the ETL path without knowing about either.
--
-- ## WHAT IS KEPT
--
-- The arm 0253 built this for is untouched: approving DURING a live window leaves it exactly
-- as it was, so a moderator still cannot extend what a publisher was sold. Only a window that
-- has already ended is replaced, because a spent window is not one the publisher is holding.
--
-- The two sibling doors do not share the defect — `listing_review` and `property_review`
-- overwrite unconditionally, so they always set a fresh window. Checked, not assumed.
--
-- **Open for Elsaid, and deliberately NOT decided here:** whether re-approving a spent
-- advertisement should give a fresh 30 days (what this does) or be refused so the publisher
-- reposts. a0 and I both read the fresh window as right because it is what the notice already
-- claims, but that is product rather than measurement.

-- Up Migration

CREATE OR REPLACE FUNCTION ad_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
                          p_run_days int DEFAULT 30) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); row_ sponsored_ads%ROWTYPE; note_ text; excerpt text; body_ text;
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
         -- COALESCE, not an overwrite: 0100's rule, and the one arm that is not a copy of the
         -- sibling doors. An announcement may already carry a run window, and approving it
         -- must not silently extend what the publisher was sold.
         expires_at = CASE WHEN p_status = 'approved'
                           -- STILL RUNNING, not merely PRESENT. `coalesce` asked only whether
                           -- a window existed; a spent one is non-NULL, so it was kept, and
                           -- `sponsored_ads_live` then refused the row for being past it.
                           THEN CASE WHEN expires_at > now() THEN expires_at
                                     ELSE now() + make_interval(days => p_run_days) END
                           ELSE expires_at END
   WHERE id = p_id;

  -- A moderator deciding on their own announcement already knows.
  IF row_.publisher_id = me THEN RETURN 'decided'; END IF;
  -- And `pending` is not a decision — it is the state an edit returns an announcement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '" ظاهر الآن أعلى الصفحة الرئيسية';
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    excerpt := CASE WHEN length(row_.title) > 30 THEN left(row_.title, 30) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '": '
             || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
  ELSE
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.publisher_id, 'sponsoredAdUpdate',
          CASE WHEN p_status = 'approved' THEN 'تم نشر إعلانك المموّل' ELSE 'لم يتم نشر إعلانك المموّل' END,
          body_, 'sponsoredAd', p_id, me, true);
  RETURN 'decided';
END $$;

-- Restated: a function can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION ad_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_review(uuid, moderation_status, text, integer) TO mokawlon_app;
