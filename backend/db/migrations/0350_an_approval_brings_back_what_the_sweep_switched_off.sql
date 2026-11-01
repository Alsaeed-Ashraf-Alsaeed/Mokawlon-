-- منصة مقاولون — an approval brings back what the worker's sweep switched off, and the owner is told it is showing
-- only when the board shows it (PS-1).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- THE DEFECT (rev11, PILL-SIBLINGS POST-PUSH, MEDIUM, measured through core's doors and the real sweep). The notice an
-- ended goods listing carries says «انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله وأعد إرساله ليُعرض من
-- جديد.» (the owner's words, 1 Nov), and the licence sweep's own notice tells a property's owner to update the licence
-- in the advertisement «ليعود للنشر». Both remedies are an edit, which goes back for review, and an approval. But the
-- run's end and the licence's lapse are SWEPT: `retire_expired_listings` (0090) and `retire_expired_properties`
-- (0080) set `is_active` false, and `listing_review` (0244) and `property_review` (0249) wrote the status and the new
-- run, never `is_active`. So the swept advertisement came back approved, inside its new run, and on no board, while
-- its owner was told «ظاهر الآن» and the site and the app called it the owner's own pause («متوقف مؤقتاً»). Without the
-- sweep (the control) the same steps put both on the board; one press of the owner's switch did too. On this backend
-- every ended listing is swept within one interval, so every owner who followed the notice was in the swept case.
--
-- THE RULE (the site lane's small decision, 1 Nov, from two of the owner's answers): the approval that starts a new run
-- switches back on what the end of the last one switched off. The owner chose the notice's words, and they promise
-- that resubmitting brings the advertisement back; and a pause left over from a run that has ended does not carry
-- into the next one (the owner's 30 Oct answer for sponsored announcements, as Firebase's `_renew` and 0349's
-- `ad_renew` do it). A pause in the middle of a run stays a pause.
--   listing_review   an approval switches the listing on when the run it replaces had ENDED (the OLD `expires_at`
--                    <= now()). A run still going, or none yet (a first approval, a migrated row that never
--                    expires), keeps the owner's switch as it is.
--   property_review  an approval switches the advertisement on when it was RETIRED for its licence
--                    (`licence_retired_at`, written by the sweep and by 0322's loader) and the licence is now
--                    complete and current: the same question `trg_properties_publish` asks of any switch-on, so the
--                    approval can never trip its refusal. A licence still incomplete or lapsed leaves it off, and
--                    the notice says why.
--   trg_properties_publish  switching an advertisement on, by any door but the loader's, clears both retirement
--                    columns. Before, the owner's own switch left `licence_retired_at` set on an advertisement back on
--                    the board (rev11's NIT). Nothing read it then; `property_review` reads it now, and a stale one
--                    would let an approval override a pause the owner made after the advertisement came back.
--
-- WHAT THIS RESTS ON, for whoever adds a writer (rev11's note). Each rule tells the sweep's switch from the owner's by a
-- mark the sweep's reason leaves: a listing's ended run (`expires_at`, which the edit trigger keeps), a property's
-- `licence_retired_at`. Today the only writers of `is_active = false` are those two sweeps (`retire_expired_listings`,
-- 0090; `retire_expired_properties`, 0080, run by `property_licence_sweep`, which writes the mark), the withdrawals
-- (deleted rows, which no approval reaches) and the owner's own switch. A NEW writer that switches an advertisement
-- off for any other reason — a property's run, a moderator's hold — leaves no such mark, and the approval would read
-- it as the owner's pause: this defect again. It owes a mark of its own, read here.
--
-- THE OWNER'S NOTICE IS CHOSEN FROM THE BOARD, as 0349 does for sponsored announcements: after the decision the row is
-- looked up in the view the board reads, and «ظاهر الآن» is sent only when it is there. Otherwise the notice says why,
-- from the view's conditions an approved, undeleted row can still fail once the rule above has run:
--   property, licence incomplete or lapsed → «… اعتُمد، لكن ترخيص الإعلان ناقص أو منتهي الصلاحية. حدّث رقم الترخيص
--                                            وتاريخه في الإعلان ليعود للنشر» (the sweep's own remedy, 0226)
--   paused in mid-run                      → «… اعتُمد، وهو متوقف مؤقتاً. أعد تشغيله ليظهر في سوق المواد والمعدات» /
--                                            «… اعتُمد، وهو متوقف مؤقتًا. أعد تشغيله ليظهر في قسم العقارات» (the app's
--                                            switch is «إعادة التشغيل» on both, and its cards spell the pause so)
--   sold or closed, or its owner hidden    → «… اعتُمد» (nothing the switch can do from here)
-- The title is «تم اعتماد عرضك» / «تم اعتماد إعلانك العقاري» for all of these; Firebase's «تم نشر عرضك في السوق» /
-- «تم نشر إعلانك العقاري» stays, with its body, for the one that is showing. The run's end cannot be among the reasons:
-- every approval starts a run.
--
-- Every database today is built from empty. The one row change below, for a database that is not, clears the
-- retirement columns on advertisements already switched back on, which is what the trigger now does at the switch.

CREATE OR REPLACE FUNCTION listing_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
                               p_run_days int DEFAULT 90) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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

  -- A moderator deciding on their own listing already knows (Firebase did this too).
  IF row_.owner_id = me THEN RETURN 'decided'; END IF;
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
  VALUES (row_.owner_id, 'listingUpdate', title_, body_, 'listing', p_id, me, true);
  RETURN 'decided';
END $$;

-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION listing_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_review(uuid, moderation_status, text, integer) TO mokawlon_app;

CREATE OR REPLACE FUNCTION property_review(p_id uuid, p_status moderation_status, p_note text DEFAULT NULL,
                                p_run_days int DEFAULT 60) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
  UPDATE properties
     SET status = p_status,
         review_note = note_,
         reviewed_at = now(),
         reviewed_by = me,
         expires_at = CASE WHEN p_status = 'approved'
                           THEN now() + make_interval(days => p_run_days)
                           ELSE expires_at END,
         is_active = CASE WHEN p_status = 'approved' AND NOT is_active AND licence_retired_at IS NOT NULL
                               AND (offer_group = 'wanted'
                                    OR (property_licence_complete(ad_license_number, ad_license_expiry,
                                                                  advertiser_role, fal_license_number)
                                        AND ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
                          THEN true ELSE is_active END
   WHERE id = p_id
   RETURNING * INTO after_;

  -- A moderator deciding on their own advertisement already knows (Firebase did this too).
  IF row_.owner_id = me THEN RETURN 'decided'; END IF;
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
  VALUES (row_.owner_id, 'propertyUpdate', title_, body_, 'property', p_id, me, true);
  RETURN 'decided';
END $$;

-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION property_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review(uuid, moderation_status, text, integer) TO mokawlon_app;

-- 0322's trigger, with one arm added (0350): a switch-on ends the retirement.
CREATE OR REPLACE FUNCTION trg_properties_publish() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'an advertisement is published for review, not approved'
        USING ERRCODE = '23514';
    END IF;
    -- 0247. The same question the reactivation arm below asks, on the path that CREATES an
    -- advertisement rather than the one that switches it back on.
    -- 0322: and a COMPLETE one — the number, and FAL for a broker or an agent — now that the
    -- check refuses only what is shown.
    IF NEW.is_active AND NEW.offer_group <> 'wanted'
       AND (NOT property_licence_complete(NEW.ad_license_number, NEW.ad_license_expiry,
                                          NEW.advertiser_role, NEW.fal_license_number)
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence is incomplete or has lapsed; complete it before advertising'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_licence_current';
    END IF;
  ELSE
    -- Switching back on an advertisement whose licence has lapsed — or, since 0322, was never
    -- complete: one the loader moved over switched off, for its owner to complete.
    IF NEW.is_active AND NOT OLD.is_active AND NEW.offer_group <> 'wanted'
       AND (NOT property_licence_complete(NEW.ad_license_number, NEW.ad_license_expiry,
                                          NEW.advertiser_role, NEW.fal_license_number)
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence is incomplete or has lapsed; complete it before reactivating'
        USING ERRCODE = '23514', CONSTRAINT = 'properties_licence_current';
    END IF;
    -- 0350: and a switch-on that passed ends the retirement — the owner's switch or an approval alike. The columns
    -- say why an advertisement is OFF; on one that is on again they would be a reason that no longer holds, and
    -- `property_review` reads them to decide whether an approval switches the advertisement back on.
    IF NEW.is_active AND NOT OLD.is_active THEN
      NEW.licence_retired_at := NULL;
      NEW.licence_retired_expiry := NULL;
    END IF;
    -- Any edit to the CONTENT goes back for review. Three groups do not
    -- count as content and each is here for its own reason: the owner's own
    -- switches (pausing, marking it reserved), the counters and derived
    -- columns, and — the one that is easy to miss — the moderation fields
    -- themselves. Leaving those in the comparison means the act of approving an
    -- advertisement reads as an edit and resets it to pending, so nothing can
    -- ever be approved at all.
    --
    -- The GENERATED columns are on the list because a BEFORE trigger sees them
    -- as NULL in NEW (measured, 0204): left in, they differ from OLD on every
    -- update. An owner's edit to the counts is still seen, through `specs`.
    IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors') THEN
      NEW.status := 'pending';
      NEW.review_note := '';
      NEW.reviewed_at := NULL;
      NEW.reviewed_by := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
-- Restated, as 0250 and 0322 did: a function can come back from a replace without its grants.
GRANT EXECUTE ON FUNCTION trg_properties_publish() TO mokawlon_app, mokawlon_worker;

-- For a database that is not built from empty: an advertisement already switched back on by its owner keeps no
-- retirement, which is what the trigger now does at the switch.
UPDATE properties SET licence_retired_at = NULL, licence_retired_expiry = NULL
 WHERE is_active AND licence_retired_at IS NOT NULL;

-- 0323's notes, restated now that a third writer clears the columns and the approval reads them. Comments only.
COMMENT ON COLUMN properties.licence_retired_at IS
  'When the advertisement was switched off for its licence; NULL if it never was, or once it is switched on again. '
  'Written by the hourly sweep (0226) when a shown advertisement''s licence lapsed, and by the migration''s loader '
  '(0322) for one it moved over switched off because its licence was incomplete (flagged licence_incomplete in the '
  'load''s report). Cleared by trg_properties_publish at any switch-on (0350). Completing or renewing the licence is '
  'an edit, which goes back for review, and its approval switches the advertisement back on once the licence is '
  'complete and current (property_review, 0350).';
COMMENT ON COLUMN properties.licence_retired_expiry IS
  'The licence expiry the advertisement held when it was switched off; NULL once it is switched on again (0350). From '
  'the sweep (0226), the date that lapsed. From the loader (0322), whatever the advertisement held, which is NULL or a '
  'date still to come when the missing term was the number or a broker''s FAL number, and is then not why it is off: '
  'property_licence_complete() is.';
