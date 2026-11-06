-- Up Migration

-- 0362 — an ended run's pause the licence blocks is owed at the next approval (rev11's FEATURE REVIEW 25 of
-- PAUSED-RENEW, F-1, measured in both arms).
--
-- 0361 switches on, at the approval that replaces an ended run, a property its owner paused, under the licence question
-- `trg_properties_publish` asks. When the licence had lapsed too, that approval cannot switch it on, and it starts a new
-- run all the same; the owner fixes the licence and resubmits, and the next approval read a run still going and no
-- retirement, so the property came back approved and paused («متوقف مؤقتًا»): the pause of the ended run carried into
-- the run after. The licence sweep would have marked it for 0350's path, but `retire_expired_properties` retires only
-- an advertisement that is switched ON.
--
-- THE CHANGE (rev11's option a): that same approval marks the property as the sweep marks a retired one
-- (`licence_retired_at` = now(), `licence_retired_expiry` = its licence's expiry), so the approval after the licence is
-- fixed switches it on by 0350's own path, and «عقاراتي» reads it as retired for its licence, which it is. Both
-- columns are outside the trigger's content comparison, so the mark sends nothing back to review. A property already
-- marked keeps its mark; a wanted one asks no licence. Everything else is 0361's, character for character; its grants
-- restated.
--
-- Every database today is built from empty, so the replacement meets no rows.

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

-- 0361's, restated: EXECUTE to the application only.
REVOKE ALL ON FUNCTION property_review(uuid, moderation_status, text, integer) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_review(uuid, moderation_status, text, integer) TO mokawlon_app;
