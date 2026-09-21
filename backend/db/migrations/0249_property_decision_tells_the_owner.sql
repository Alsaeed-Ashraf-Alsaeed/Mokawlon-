-- منصة مقاولون — a moderator decides on an advertisement, and its owner is told why.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- G14. `property_review` has existed since 0080 and NOTHING HAS EVER CALLED IT — batch 25 is
-- the route. It carries the same three defects the listings one carried, found there first
-- and fixed here in one go rather than in three batches:
--
--   1. IT SAID NOTHING TO THE OWNER. Firebase's `onPropertyDecided` sent a notice on every
--      decision and this sent none, so an owner whose advertisement was rejected would watch
--      it sit at `pending` for ever with the reason in a column no page shows them. Batch 24
--      made that worse rather than better: an EDIT now sends an approved advertisement back
--      for review, so silence is the normal case and not the rare one.
--   2. IT COULD NOT TELL A DECISION FROM A TYPO. `UPDATE … WHERE id = p_id` on an id that
--      does not exist updates nothing and returns void, so the route could not answer 404.
--   3. IT WOULD DECIDE ON A WITHDRAWN ADVERTISEMENT. The queue excludes `deleted_at`; the
--      door did not ask. On the listings side that was measured end to end: the seller
--      withdrew, the queue correctly showed nothing, and the moderator approving by id was
--      told «done» while the owner was sent «your advert is now published» about a row no
--      view returns (0244). A MODERATOR MAY ONLY ACT ON WHAT THE QUEUE WOULD SHOW THEM.
--
-- The notice is in Firebase's own words, ported with its rules intact, because a person who
-- used the old app should not be told this differently by the new one:
--
--     approved   «تم نشر إعلانك العقاري»     / «إعلانك "…" ظاهر الآن في قسم العقارات»
--     rejected   «لم يتم نشر إعلانك العقاري» / the moderator's note, or «… لم يُقبل. يمكنك تعديله وإعادة إرساله»
--
-- including its truncations — the title at 40 characters, or at 30 when a note follows it,
-- and the note itself at 80 — and its one exemption: A MODERATOR DECIDING ON THEIR OWN
-- ADVERTISEMENT IS NOT TOLD, because they already know.
--
-- IT IS «إعلانك» HERE AND «عرضك» ON THE MARKETPLACE, and the difference is Firebase's, not a
-- slip: a property is an advertisement and a marketplace row is an offer. Same for the tail —
-- «في قسم العقارات» against «في سوق المواد والمعدات». Ported rather than harmonised.
--
-- `by_system` is true, which is what `push_job` reads to skip the per-actor ceiling (0228):
-- this row is the product working, not somebody spraying an inbox. The insert alone queues
-- the push and the realtime event — `notifications_emit` (0160) does both.
--
-- The return type changes from void to an outcome, so the function is DROPPED and remade
-- rather than replaced (42P13), and the grants are restated with it (batch 5e).
--
-- `p_run_days` keeps its default of 60, which is the PROPERTY board's window and not the
-- marketplace's 90. Do not align them: a REGA advertisement's run is bounded by its licence.

-- Up Migration

DROP FUNCTION property_review(uuid, moderation_status, text, integer);

CREATE FUNCTION property_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
                                p_run_days int DEFAULT 60) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); row_ properties%ROWTYPE; note_ text; excerpt text; body_ text;
BEGIN
  IF NOT app_is_moderator() THEN
    RAISE EXCEPTION 'moderators only' USING ERRCODE = '42501';
  END IF;
  -- EVERY PARAMETER IN POSTGRESQL IS NULLABLE, and the schema audit refuses a guard that
  -- compares one without saying what NULL means. `IF p_status = 'approved'` is NULL when the
  -- status is NULL, so neither branch would be taken: the UPDATE would set a NOT NULL column
  -- to NULL and the caller would get a 23502 instead of being told what they left out.
  IF p_status IS NULL THEN
    RAISE EXCEPTION 'a decision is approved or rejected' USING ERRCODE = '22023';
  END IF;
  -- A NULL RUN-LENGTH MADE THE APPROVAL PERMANENT, which is the defect 0080's own comment
  -- records: `make_interval(days => NULL)` is NULL and `now() + NULL` is NULL, and a NULL
  -- `expires_at` means «never expires». On this board it is also the licence window, so the
  -- row would outlive the licence behind it. A caller passing NULL and a caller omitting the
  -- argument are different acts, and only the second gets the default.
  IF p_run_days IS NULL OR p_run_days < 1 THEN
    RAISE EXCEPTION 'an approval needs a run length, and it is at least one day'
      USING ERRCODE = '22023';
  END IF;

  -- `deleted_at IS NULL` is the SAME predicate the queue uses: a moderator may only act on
  -- what the queue would show them. Without it a withdrawn advertisement could be approved
  -- and its owner told it was published.
  SELECT * INTO row_ FROM properties WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  -- No such advertisement, or one its owner has withdrawn. The route answers 404 rather than
  -- reporting a decision nobody made. `unknown` rather than a new outcome, because to a
  -- moderator a withdrawn advertisement is indistinguishable from one that was never there —
  -- which is what it is from the queue's point of view.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;

  note_ := coalesce(left(p_note, 300), '');
  UPDATE properties
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END
   WHERE id = p_id;

  -- A moderator deciding on their own advertisement already knows (Firebase did this too).
  IF row_.owner_id = me THEN RETURN 'decided'; END IF;
  -- And `pending` is not a decision — it is the state an edit returns an advertisement to.
  IF p_status = 'pending' THEN RETURN 'decided'; END IF;

  note_ := btrim(note_);
  IF p_status = 'approved' THEN
    excerpt := CASE WHEN length(row_.title) > 40 THEN left(row_.title, 40) || '…' ELSE row_.title END;
    body_ := 'إعلانك "' || excerpt || '" ظاهر الآن في قسم العقارات';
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
  VALUES (row_.owner_id, 'propertyUpdate',
          CASE WHEN p_status = 'approved' THEN 'تم نشر إعلانك العقاري' ELSE 'لم يتم نشر إعلانك العقاري' END,
          body_, 'property', p_id, me, true);
  RETURN 'decided';
END $$;

-- Restated, because DROP took them with it (batch 5e).
REVOKE ALL ON FUNCTION property_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review(uuid, moderation_status, text, integer) TO mokawlon_app;
