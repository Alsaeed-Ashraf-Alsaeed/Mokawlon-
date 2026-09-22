-- منصة مقاولون — a moderator decides on an announcement, and its publisher is told.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- I11. `ad_review` has existed since 0100 and NOTHING HAS EVER CALLED IT — batch 27 is the
-- route. It carries the same three defects its two siblings carried:
--
--   1. IT SAID NOTHING TO THE PUBLISHER.
--   2. IT COULD NOT TELL A DECISION FROM A TYPO — `UPDATE … WHERE id = p_id` on an id that
--      does not exist updates nothing and returns void, so the route could not answer 404.
--   3. IT WOULD DECIDE ON A WITHDRAWN ANNOUNCEMENT. The queue excludes `deleted_at`; the door
--      did not ask. Measured end to end on the listings side in batch 23, and the answer is
--      the same here: A MODERATOR MAY ONLY ACT ON WHAT THE QUEUE WOULD SHOW THEM.
--
-- ## THE WORDING IS NOT PORTED, BECAUSE THERE IS NOTHING TO PORT — and this is the one
-- ## sentence in the batch that is an OWNER DECISION rather than a measurement
--
-- `listing_review` and `property_review` say what Firebase said, character for character,
-- because `onListingDecided` and `onPropertyDecided` existed. **There is no `onAdDecided`.**
-- Firebase never told a publisher anything about a sponsored announcement, approved or
-- rejected. Checked by name across `backend/functions/`.
--
-- Building the notice anyway is not an invention on my part, and the evidence is in the
-- schema: `notification_type` has had `sponsoredAdUpdate` and `notification_target` has had
-- `sponsoredAd` since 0160 — the slots exist and nothing ever filled them. Silence is also
-- worse here than it was there, because an EDIT now returns an approved announcement to
-- `pending` (0251/I4), so a publisher who corrects a typo would watch their advertisement
-- vanish from the strip with no explanation anywhere.
--
-- THE WORDS ARE DERIVED FROM THE PRODUCT'S OWN COPY rather than composed fresh. «إعلان ممول»
-- is what both front ends call this thing, and `sponsored_ad_form_page.dart` tells a publisher
-- «إعلانك يظهر أعلى الصفحة الرئيسية» — so the approval says the advertisement is now where the
-- form promised it would be. The structure, the truncations (40, or 30 with a note, and the
-- note at 80) and the self-decision exemption are the siblings', so the three read as one
-- product.
--
--     approved   «تم نشر إعلانك المموّل»     / «إعلانك "…" ظاهر الآن أعلى الصفحة الرئيسية»
--     rejected   «لم يتم نشر إعلانك المموّل» / the moderator's note, or «… لم يُقبل. يمكنك تعديله وإعادة إرساله»
--
-- **Elsaid: this is the wording to overrule if you want different words.** It is the only
-- copy in this backend that no Firebase original stands behind, and it is flagged rather than
-- buried because it is the kind of thing that is expensive to notice later.
--
-- ## AND ONE ARM THAT IS NOT A COPY
--
-- `expires_at` is `coalesce(expires_at, now() + …)` here and a plain overwrite on both
-- siblings. That is 0100's own rule and it is kept: an announcement may already carry a run
-- window from the ETL, and a moderator approving it must not silently extend what the
-- publisher was sold. Do not align this with the other two.
--
-- `p_run_days` KEEPS ITS DEFAULT OF 30, which is 0100's and not a number chosen here — read
-- off the original signature before the DROP. The three boards differ on purpose: 90 on the
-- marketplace, 60 on the property board because a licence bounds it, 30 for a paid placement.
-- A surviving mutant in batch 25 proved a default nothing calls is a value nothing pins, so
-- this one has a test that calls the function with two arguments.
--
-- The return type changes from void to an outcome, so the function is DROPPED and remade
-- rather than replaced (42P13), and the grants are restated with it (batch 5e).

-- Up Migration

DROP FUNCTION ad_review(uuid, moderation_status, text, integer);

CREATE FUNCTION ad_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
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
                           THEN coalesce(expires_at, now() + make_interval(days => p_run_days))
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

-- Restated, because DROP took them with it (batch 5e).
REVOKE ALL ON FUNCTION ad_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_review(uuid, moderation_status, text, integer) TO mokawlon_app;
