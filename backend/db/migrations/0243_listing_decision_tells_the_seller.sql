-- منصة مقاولون — a moderator decides, and the seller is told why, in the same transaction.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- H11. `listing_review` has existed since 0090 and NOTHING HAS EVER CALLED IT — batch 23 is
-- the route. Two things it did not do, both of which matter the moment it is reachable:
--
--   1. IT SAID NOTHING TO THE SELLER. Firebase's `onListingDecided` (index.js:2226) sent a
--      notice on every decision, and this sent none: a seller whose advert was rejected would
--      watch it sit at `pending` for ever with the reason recorded in a column no page shows
--      them. Batch 22 made that worse, not better — an EDIT now sends an approved listing
--      back for review, so silence is the normal case rather than the rare one.
--   2. IT COULD NOT TELL A DECISION FROM A TYPO. `UPDATE … WHERE id = p_id` on an id that
--      does not exist updates nothing and returns void, so the route could not answer 404.
--
-- The notice is in Firebase's own words, ported with its rules intact, because a person who
-- used the old app should not be told this differently by the new one:
--
--     approved   «تم نشر عرضك في السوق»  / «عرضك "…" ظاهر الآن في سوق المواد والمعدات»
--     rejected   «لم يتم نشر عرضك»       / the moderator's note, or «… لم يُقبل. يمكنك تعديله وإعادة إرساله»
--
-- including its truncations — the title at 40 characters, or at 30 when a note follows it,
-- and the note itself at 80 — and its one exemption: A MODERATOR DECIDING ON THEIR OWN
-- LISTING IS NOT TOLD, because they already know.
--
-- `by_system` is true, which is what `push_job` reads to skip the per-actor ceiling (0228):
-- this row is the product working, not somebody spraying an inbox. The insert alone queues
-- the push and the realtime event — `notifications_emit` (0160) does both — so this function
-- writes one row and nothing else has to be wired.
--
-- The return type changes from void to an outcome, so the function is DROPPED and remade
-- rather than replaced (42P13), and the grants are restated with it.

-- Up Migration

DROP FUNCTION listing_review(uuid, moderation_status, text, integer);

CREATE FUNCTION listing_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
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

  SELECT * INTO row_ FROM listings WHERE id = p_id FOR UPDATE;
  -- No such listing. The route answers 404 rather than reporting a decision nobody made.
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

-- Restated, because DROP took them with it (batch 5e).
REVOKE ALL ON FUNCTION listing_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review(uuid, moderation_status, text, integer) TO mokawlon_app;
