-- منصة مقاولون — a moderator cannot decide on something the queue would never show them.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 23, MEDIUM, built through the doors:
--
--     the seller posts            → the queue shows 1 pending
--     the seller withdraws        → 204, and the queue shows 0, correctly
--     the moderator approves it   → 200, `status=approved` WITH `deleted_at` set,
--                                   and the seller is sent «تم نشر عرضك في السوق»
--
-- So a person who took their advert down is told it has been published, about a row no view
-- returns. Nothing is disclosed — `listings_live` filters `deleted_at` — but the message is
-- false, it reaches a real person, and the row is left in a state the product has no name
-- for: approved and withdrawn at once.
--
-- The two sides drifted because each was written against its own question. The queue asks
-- "what wants a decision" and excludes withdrawn rows; the door asked "does this id exist and
-- may I act" and did not. One predicate makes them agree, and the property worth having is
-- exactly that agreement: A MODERATOR MAY ONLY ACT ON WHAT THE QUEUE WOULD SHOW THEM.
--
-- `unknown` rather than a new outcome, so the route answers 404 with no change: to a
-- moderator, a withdrawn listing is indistinguishable from one that was never there, which is
-- what it is from the queue's point of view.

-- Up Migration

CREATE OR REPLACE FUNCTION listing_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
                               p_run_days int DEFAULT 90) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); row_ listings%ROWTYPE; note_ text; excerpt text; body_ text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE, and the schema audit refuses a guard that
  -- compares one without saying what NULL means — it caught this function doing exactly
  -- that. `IF p_status = 'approved'` is NULL when the status is NULL, so neither branch
  -- would be taken: the UPDATE would set a NOT NULL column to NULL and the caller would get
  -- a 23502 instead of being told what they left out.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A caller passing NULL explicitly is different from one omitting the argument, and the
  -- run window is what decides when the advert leaves the board.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'a run of at least one day' USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is 0244, and it is the SAME predicate the queue uses: a moderator
  -- may only act on what the queue would show them. Without it a withdrawn advert could be
  -- approved and its seller told it was published.
  SELECT * INTO row_ FROM listings WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  -- No such listing, or one its seller has withdrawn. The route answers 404 rather than
  -- reporting a decision nobody made.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  UPDATE listings
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END
   WHERE id = p_id;

  -- A moderator deciding on their own listing already knows (Firebase did this too).
  IF row_.owner_id = me THEN RETURN 'decided'; END IF;
  -- And `pending` is not a decision — it is the state an edit returns a listing to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'عرضك "' || excerpt || '" ظاهر الآن في سوق المواد والمعدات';
  ELSIF note_ <> '' THEN
    -- With a note the title gives way to it: thirty characters, then the reason at eighty.
    excerpt := CASE WHEN length(row_.title) > 30 THEN left(row_.title, 30) || '…' ELSE row_.title END;
    body_ := 'عرضك "' || excerpt || '": '
             || CASE WHEN length(note_) > 80 THEN left(note_, 80) || '…' ELSE note_ END;
  ELSE
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'عرضك "' || excerpt || '" لم يُقبل. يمكنك تعديله وإعادة إرساله';
  END IF;

  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  VALUES (row_.owner_id, 'listingUpdate',
          CASE WHEN p_status = 'approved' THEN 'تم نشر عرضك في السوق' ELSE 'لم يتم نشر عرضك' END,
          body_, 'listing', p_id, me, true);
  RETURN 'decided';
END $$;

-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION listing_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review(uuid, moderation_status, text, integer) TO mokawlon_app;
