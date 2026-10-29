-- منصة مقاولون — a changed gallery goes back for review, as a changed word does (W-13c).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The site lane's reviewer, in W-13's round, measured on real rows: an APPROVED listing whose seller removed one
-- photograph, or swapped one for an upload no moderator had seen, stayed approved and on the board, the new picture
-- shown to every guest. `trg_listings_publish` decides what an edit is by comparing the ROW, and the photographs are
-- not in it: they are `listing_images`, written by `listing_photos_set` and `listing_photos_put`, which never touched
-- `status`. The property advertisement (`property_images`, G8) and the sponsored announcement (`sponsored_ad_images`,
-- I4) have the same shape, and so do the announcement's trades (`sponsored_ad_trades`, which core wrote directly). On
-- Firebase each of them is a field of the document, and an author may write it only with `status` back at pending
-- (firestore.rules, the three boards; webapp/spec/sponsored.md J8: "an approved ad whose text can be rewritten in
-- place is an unreviewed ad on the home screen").
--
-- WHAT COUNTS AS A CHANGE: the list as stored — for a gallery, every row as (address, upload) in its order, a
-- photograph kept by its address as much as an upload — read before the rows are deleted and again after they are
-- written. Not `was`, which holds upload ids alone and in no order: against it, a migrated photograph removed or
-- moved, or one kept address put in another's place, went unseen (the reviewer, before this was written). The
-- ordinals themselves are not compared, so a migrated gallery numbered with gaps saves unchanged. A new order IS a
-- change: the first photograph is the card's. An unchanged save — the same rows written again — moves nothing, so a
-- seller who saves without touching anything keeps the approval, as the row's own comparison already let them.
--
-- WHAT A CHANGE DOES is what `trg_*_publish` does to a changed row, its four assignments and no more: `status`
-- pending, the note cleared, the review's time and reviewer cleared. By an UPDATE of the row, so the moderators'
-- doorbell (0298, `*_tell_moderators_again`) rings as it does for a changed word, and the row's own triggers see
-- nothing else move; written only when it moves something, so a create, born pending, writes nothing more.
-- `expires_at` stays, as a changed row's does. A rejected row whose gallery changes goes back to pending too — a
-- resubmission, as a changed word makes it.
--
-- THE TRADES GET A DOOR. core wrote `sponsored_ad_trades` directly, "RLS is the whole guard and a definer would add
-- nothing" (ad-write.ts). The app role cannot write `status`, and must not, so the comparison and the reset live
-- where the galleries' do: `ad_trades_set` takes the trades in order and does what the photo doors do. core still
-- refuses a repeated, unknown or fourth trade by name first; the door says it again, because it is the door.
--
-- NOT HERE. A project (`request_photos`): a project is not sent back for review by an edit at all (request-write.ts
-- says why). The ETL: it writes these tables itself, never through a door. The app role's direct write grants on the
-- four tables (0180): no code path uses them — core reaches each list through its door — and narrowing them is a
-- change of its own.
--
-- core reads the status AFTER the lists are written (listing-write.ts, property-write.ts, ad-write.ts): it was read
-- from the row's own UPDATE, before the photographs, and would have told a seller "approved" for a listing this
-- sends back.

-- Up Migration

-- THE SIX GALLERY DOORS, each its latest definition (0304) with three insertions — the declaration, the gallery
-- as it stood, the comparison and the reset — and nothing else changed (0347's test takes them out again and
-- compares the code with 0304's). Each replace is followed by its grants: a replaced definer comes back without
-- them (batch 5e).

-- listing_photos_set: first seen in 0239_listing_writes.sql; 0304's body with the three W-13c insertions and nothing else
CREATE OR REPLACE FUNCTION listing_photos_set(p_listing_id uuid, p_upload_ids uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
  shown jsonb;  -- W-13c: the gallery as it stood, (address, upload) in order, to tell a change from a save
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_listing_id IS NULL OR p_upload_ids IS NULL THEN
    RAISE EXCEPTION 'a listing id and a list of uploads are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := cardinality(p_upload_ids);
  -- Ten is the table's own rule: `ordinal BETWEEN 1 AND 10` (0090).
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The listing first and locked: one lock order everywhere (0223), and two devices saving
  -- the same listing queue instead of interleaving their pictures.
  PERFORM 1 FROM listings WHERE id = p_listing_id AND owner_id = me FOR UPDATE;
  -- Not the caller's, or no such listing: one answer, so this cannot be asked whose a
  -- listing is.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;

  -- Every picture checked BEFORE anything is written, as in 0237: a save that takes nine of
  -- ten photographs shows a listing nobody sent.
  IF EXISTS (
    SELECT 1 FROM unnest(p_upload_ids) AS want_id(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want_id.id AND u.account_id = me AND u.kind = 'public_image'
          AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- W-13c: THE GALLERY AS IT STOOD, every row in its order — a photograph kept by its address as much as an
  -- upload — to compare with the gallery as written (0347).
  shown := (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM listing_images i WHERE i.listing_id = p_listing_id);
  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM listing_images i WHERE i.listing_id = p_listing_id AND i.upload_id IS NOT NULL);
  DELETE FROM listing_images WHERE listing_id = p_listing_id;
  INSERT INTO listing_images (listing_id, ordinal, url, upload_id)
  SELECT p_listing_id, w.n::smallint, u.public_url, u.id
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  -- W-13c: A CHANGED GALLERY GOES BACK FOR REVIEW, as trg_listings_publish sends back a changed row: its four
  -- assignments, by an UPDATE of the row so the moderators' doorbell rings (0298), and only when they move
  -- something — an unchanged save, the same rows written again, moves nothing (0347).
  IF (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM listing_images i WHERE i.listing_id = p_listing_id)
     IS DISTINCT FROM shown THEN
    UPDATE listings SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL
     WHERE id = p_listing_id
       AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL);
  END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION listing_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_photos_set(uuid, uuid[]) TO mokawlon_app;

-- property_photos_set: first seen in 0246_property_photos_are_uploads.sql; 0304's body with the three W-13c insertions and nothing else
CREATE OR REPLACE FUNCTION property_photos_set(p_property_id uuid, p_upload_ids uuid[],
                                    OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
  shown jsonb;  -- W-13c: the gallery as it stood, (address, upload) in order, to tell a change from a save
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_property_id IS NULL OR p_upload_ids IS NULL THEN
    RAISE EXCEPTION 'a property id and a list of uploads are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := cardinality(p_upload_ids);
  -- Ten is the table's own rule: `ordinal BETWEEN 1 AND 10` (0080). The FLOOR of three is not
  -- checked here on purpose — `property_photo_floor` is deferred and knows about `wanted`,
  -- and a second copy of that rule in this function would be the one that goes stale.
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The advertisement first and locked: one lock order everywhere (0223), and two devices
  -- saving the same advertisement queue instead of interleaving their pictures.
  PERFORM 1 FROM properties WHERE id = p_property_id AND owner_id = me FOR UPDATE;
  -- Not the caller's, or no such advertisement: one answer, so this cannot be asked whose an
  -- advertisement is.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;

  -- Every picture checked BEFORE anything is written, as in 0237: a save that takes nine of
  -- ten photographs shows an advertisement nobody sent.
  IF EXISTS (
    SELECT 1 FROM unnest(p_upload_ids) AS want_id(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want_id.id AND u.account_id = me AND u.kind = 'public_image'
          AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- W-13c: THE GALLERY AS IT STOOD, every row in its order — a photograph kept by its address as much as an
  -- upload — to compare with the gallery as written (0347).
  shown := (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM property_images i WHERE i.property_id = p_property_id);
  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM property_images i WHERE i.property_id = p_property_id AND i.upload_id IS NOT NULL);
  DELETE FROM property_images WHERE property_id = p_property_id;
  INSERT INTO property_images (property_id, ordinal, url, upload_id)
  SELECT p_property_id, w.n::smallint, u.public_url, u.id
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  -- W-13c: A CHANGED GALLERY GOES BACK FOR REVIEW, as trg_properties_publish sends back a changed row: its four
  -- assignments, by an UPDATE of the row so the moderators' doorbell rings (0298), and only when they move
  -- something — an unchanged save, the same rows written again, moves nothing (0347).
  IF (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM property_images i WHERE i.property_id = p_property_id)
     IS DISTINCT FROM shown THEN
    UPDATE properties SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL
     WHERE id = p_property_id
       AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL);
  END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION property_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_photos_set(uuid, uuid[]) TO mokawlon_app;

-- ad_photos_set: first seen in 0251_ad_photos_are_uploads.sql; 0304's body with the three W-13c insertions and nothing else
CREATE OR REPLACE FUNCTION ad_photos_set(p_ad_id uuid, p_upload_ids uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
  shown jsonb;  -- W-13c: the gallery as it stood, (address, upload) in order, to tell a change from a save
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_ad_id IS NULL OR p_upload_ids IS NULL THEN
    RAISE EXCEPTION 'an ad id and a list of uploads are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := cardinality(p_upload_ids);
  -- FOUR, and it is the child table's own rule: `ordinal BETWEEN 1 AND 4` (0100). This is the
  -- ONE line that differs from the listings and properties doors, where it is ten. There is no
  -- floor to match it — `sponsored_ads` carries no photo-floor trigger, so an announcement
  -- with no pictures at all is allowed.
  IF want > 4 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The announcement first and locked: one lock order everywhere (0223), and two devices
  -- saving the same announcement queue instead of interleaving their pictures.
  PERFORM 1 FROM sponsored_ads WHERE id = p_ad_id AND publisher_id = me FOR UPDATE;
  -- Not the caller's, or no such announcement: one answer, so this cannot be asked whose an
  -- announcement is.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;

  -- Every picture checked BEFORE anything is written, as in 0237: a save that takes three of
  -- four photographs shows an announcement nobody sent.
  IF EXISTS (
    SELECT 1 FROM unnest(p_upload_ids) AS want_id(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want_id.id AND u.account_id = me AND u.kind = 'public_image'
          AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- W-13c: THE GALLERY AS IT STOOD, every row in its order — a photograph kept by its address as much as an
  -- upload — to compare with the gallery as written (0347).
  shown := (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM sponsored_ad_images i WHERE i.ad_id = p_ad_id);
  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM sponsored_ad_images i WHERE i.ad_id = p_ad_id AND i.upload_id IS NOT NULL);
  DELETE FROM sponsored_ad_images WHERE ad_id = p_ad_id;
  INSERT INTO sponsored_ad_images (ad_id, ordinal, url, upload_id)
  SELECT p_ad_id, w.n::smallint, u.public_url, u.id
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  -- W-13c: A CHANGED GALLERY GOES BACK FOR REVIEW, as trg_sponsored_ads_publish sends back a changed row: its four
  -- assignments, by an UPDATE of the row so the moderators' doorbell rings (0298), and only when they move
  -- something — an unchanged save, the same rows written again, moves nothing (0347).
  IF (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM sponsored_ad_images i WHERE i.ad_id = p_ad_id)
     IS DISTINCT FROM shown THEN
    UPDATE sponsored_ads SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL
     WHERE id = p_ad_id
       AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL);
  END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION ad_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_photos_set(uuid, uuid[]) TO mokawlon_app;

-- listing_photos_put: first seen in 0302_an_edit_keeps_the_migrated_photographs.sql; 0304's body with the three W-13c insertions and nothing else
CREATE OR REPLACE FUNCTION listing_photos_put(p_listing_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
  shown jsonb;  -- W-13c: the gallery as it stood, (address, upload) in order, to tell a change from a save
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_listing_id IS NULL OR p_photos IS NULL OR jsonb_typeof(p_photos) <> 'array' THEN
    RAISE EXCEPTION 'a listing id and a list of photographs are required' USING ERRCODE = '22023';
  END IF;
  -- Each entry is exactly one of {"upload": id} or {"keep": address}. The route's schema says so
  -- first; the door says it again, because it is the door.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object' OR ((e.v ? 'upload') = (e.v ? 'keep'))
                 OR (e.v ? 'upload' AND coalesce(e.v->>'upload', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
                 OR (e.v ? 'keep' AND coalesce(e.v->>'keep', '') = '')) THEN
    RAISE EXCEPTION 'each photograph is an upload or a kept address' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := jsonb_array_length(p_photos);
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The listing first and locked: one lock order everywhere (0223).
  PERFORM 1 FROM listings WHERE id = p_listing_id AND owner_id = me FOR UPDATE;
  -- Not the caller's, or no such listing: one answer.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- The same photograph twice — one upload, or one kept address — is one picture shown twice.
  -- Uploads compared as uuids, so a spelling in capitals is still the same upload.
  IF want <> (SELECT count(DISTINCT CASE WHEN e.v ? 'upload' THEN 'upload:' || ((e.v->>'upload')::uuid)::text
                                         ELSE 'keep:' || (e.v->>'keep') END)
                FROM jsonb_array_elements(p_photos) AS e(v)) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  -- Every upload checked BEFORE anything is written (0237).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'upload' AND NOT EXISTS (
                SELECT 1 FROM uploads u
                 WHERE u.id = (e.v->>'upload')::uuid AND u.account_id = me AND u.kind = 'public_image'
                   AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;
  -- EVERY KEPT ADDRESS IS ONE THIS listing HOLDS WITH NO UPLOAD BEHIND IT: the photographs the
  -- migration carried over as addresses, and only those. Never another row's — the caller's own
  -- included — and never an uploaded photograph's address, or the upload's lifecycle and that
  -- photograph's moderation would be bypassed.
  -- AN UPLOADED PHOTOGRAPH SENT AS AN ADDRESS IS REFUSED BY ITS OWN NAME, and this is the
  -- load-bearing refusal of the two (rev, H4i note 1). Accepted, it would re-insert the row with
  -- upload_id NULL: the upload's held_by would drop to nothing, uploads_let_go would let it go and
  -- uploads_detached would delete the object — a photograph still on the card, a 404 on every one.
  -- A form reopened from the owner detail sends its upload id instead.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND EXISTS (
                SELECT 1 FROM listing_images i
                 WHERE i.listing_id = p_listing_id AND i.upload_id IS NOT NULL AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_has_upload'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND NOT EXISTS (
                SELECT 1 FROM listing_images i
                 WHERE i.listing_id = p_listing_id AND i.upload_id IS NULL AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_gone'; RETURN; END IF;
  -- W-13c: THE GALLERY AS IT STOOD, every row in its order — a photograph kept by its address as much as an
  -- upload — to compare with the gallery as written (0347).
  shown := (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM listing_images i WHERE i.listing_id = p_listing_id);
  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM listing_images i WHERE i.listing_id = p_listing_id AND i.upload_id IS NOT NULL);
  DELETE FROM listing_images WHERE listing_id = p_listing_id;
  INSERT INTO listing_images (listing_id, ordinal, url, upload_id)
  SELECT p_listing_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  -- W-13c: A CHANGED GALLERY GOES BACK FOR REVIEW, as trg_listings_publish sends back a changed row: its four
  -- assignments, by an UPDATE of the row so the moderators' doorbell rings (0298), and only when they move
  -- something — an unchanged save, the same rows written again, moves nothing (0347).
  IF (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM listing_images i WHERE i.listing_id = p_listing_id)
     IS DISTINCT FROM shown THEN
    UPDATE listings SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL
     WHERE id = p_listing_id
       AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL);
  END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION listing_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_photos_put(uuid, jsonb) TO mokawlon_app;

-- property_photos_put: first seen in 0302_an_edit_keeps_the_migrated_photographs.sql; 0304's body with the three W-13c insertions and nothing else
CREATE OR REPLACE FUNCTION property_photos_put(p_property_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
  shown jsonb;  -- W-13c: the gallery as it stood, (address, upload) in order, to tell a change from a save
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_property_id IS NULL OR p_photos IS NULL OR jsonb_typeof(p_photos) <> 'array' THEN
    RAISE EXCEPTION 'a property id and a list of photographs are required' USING ERRCODE = '22023';
  END IF;
  -- Each entry is exactly one of {"upload": id} or {"keep": address}. The route's schema says so
  -- first; the door says it again, because it is the door.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object' OR ((e.v ? 'upload') = (e.v ? 'keep'))
                 OR (e.v ? 'upload' AND coalesce(e.v->>'upload', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
                 OR (e.v ? 'keep' AND coalesce(e.v->>'keep', '') = '')) THEN
    RAISE EXCEPTION 'each photograph is an upload or a kept address' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := jsonb_array_length(p_photos);
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The property first and locked: one lock order everywhere (0223).
  PERFORM 1 FROM properties WHERE id = p_property_id AND owner_id = me FOR UPDATE;
  -- Not the caller's, or no such property: one answer.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- The same photograph twice — one upload, or one kept address — is one picture shown twice.
  -- Uploads compared as uuids, so a spelling in capitals is still the same upload.
  IF want <> (SELECT count(DISTINCT CASE WHEN e.v ? 'upload' THEN 'upload:' || ((e.v->>'upload')::uuid)::text
                                         ELSE 'keep:' || (e.v->>'keep') END)
                FROM jsonb_array_elements(p_photos) AS e(v)) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  -- Every upload checked BEFORE anything is written (0237).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'upload' AND NOT EXISTS (
                SELECT 1 FROM uploads u
                 WHERE u.id = (e.v->>'upload')::uuid AND u.account_id = me AND u.kind = 'public_image'
                   AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;
  -- EVERY KEPT ADDRESS IS ONE THIS property HOLDS WITH NO UPLOAD BEHIND IT: the photographs the
  -- migration carried over as addresses, and only those. Never another row's — the caller's own
  -- included — and never an uploaded photograph's address, or the upload's lifecycle and that
  -- photograph's moderation would be bypassed.
  -- AN UPLOADED PHOTOGRAPH SENT AS AN ADDRESS IS REFUSED BY ITS OWN NAME, and this is the
  -- load-bearing refusal of the two (rev, H4i note 1). Accepted, it would re-insert the row with
  -- upload_id NULL: the upload's held_by would drop to nothing, uploads_let_go would let it go and
  -- uploads_detached would delete the object — a photograph still on the card, a 404 on every one.
  -- A form reopened from the owner detail sends its upload id instead.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND EXISTS (
                SELECT 1 FROM property_images i
                 WHERE i.property_id = p_property_id AND i.upload_id IS NOT NULL AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_has_upload'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND NOT EXISTS (
                SELECT 1 FROM property_images i
                 WHERE i.property_id = p_property_id AND i.upload_id IS NULL AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_gone'; RETURN; END IF;
  -- W-13c: THE GALLERY AS IT STOOD, every row in its order — a photograph kept by its address as much as an
  -- upload — to compare with the gallery as written (0347).
  shown := (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM property_images i WHERE i.property_id = p_property_id);
  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM property_images i WHERE i.property_id = p_property_id AND i.upload_id IS NOT NULL);
  DELETE FROM property_images WHERE property_id = p_property_id;
  INSERT INTO property_images (property_id, ordinal, url, upload_id)
  SELECT p_property_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  -- W-13c: A CHANGED GALLERY GOES BACK FOR REVIEW, as trg_properties_publish sends back a changed row: its four
  -- assignments, by an UPDATE of the row so the moderators' doorbell rings (0298), and only when they move
  -- something — an unchanged save, the same rows written again, moves nothing (0347).
  IF (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM property_images i WHERE i.property_id = p_property_id)
     IS DISTINCT FROM shown THEN
    UPDATE properties SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL
     WHERE id = p_property_id
       AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL);
  END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION property_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_photos_put(uuid, jsonb) TO mokawlon_app;

-- ad_photos_put: first seen in 0302_an_edit_keeps_the_migrated_photographs.sql; 0304's body with the three W-13c insertions and nothing else
CREATE OR REPLACE FUNCTION ad_photos_put(p_ad_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
  shown jsonb;  -- W-13c: the gallery as it stood, (address, upload) in order, to tell a change from a save
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_ad_id IS NULL OR p_photos IS NULL OR jsonb_typeof(p_photos) <> 'array' THEN
    RAISE EXCEPTION 'a ad id and a list of photographs are required' USING ERRCODE = '22023';
  END IF;
  -- Each entry is exactly one of {"upload": id} or {"keep": address}. The route's schema says so
  -- first; the door says it again, because it is the door.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object' OR ((e.v ? 'upload') = (e.v ? 'keep'))
                 OR (e.v ? 'upload' AND coalesce(e.v->>'upload', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
                 OR (e.v ? 'keep' AND coalesce(e.v->>'keep', '') = '')) THEN
    RAISE EXCEPTION 'each photograph is an upload or a kept address' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := jsonb_array_length(p_photos);
  IF want > 4 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The ad first and locked: one lock order everywhere (0223).
  PERFORM 1 FROM sponsored_ads WHERE id = p_ad_id AND publisher_id = me FOR UPDATE;
  -- Not the caller's, or no such ad: one answer.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- The same photograph twice — one upload, or one kept address — is one picture shown twice.
  -- Uploads compared as uuids, so a spelling in capitals is still the same upload.
  IF want <> (SELECT count(DISTINCT CASE WHEN e.v ? 'upload' THEN 'upload:' || ((e.v->>'upload')::uuid)::text
                                         ELSE 'keep:' || (e.v->>'keep') END)
                FROM jsonb_array_elements(p_photos) AS e(v)) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  -- Every upload checked BEFORE anything is written (0237).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'upload' AND NOT EXISTS (
                SELECT 1 FROM uploads u
                 WHERE u.id = (e.v->>'upload')::uuid AND u.account_id = me AND u.kind = 'public_image'
                   AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;
  -- EVERY KEPT ADDRESS IS ONE THIS ad HOLDS WITH NO UPLOAD BEHIND IT: the photographs the
  -- migration carried over as addresses, and only those. Never another row's — the caller's own
  -- included — and never an uploaded photograph's address, or the upload's lifecycle and that
  -- photograph's moderation would be bypassed.
  -- AN UPLOADED PHOTOGRAPH SENT AS AN ADDRESS IS REFUSED BY ITS OWN NAME, and this is the
  -- load-bearing refusal of the two (rev, H4i note 1). Accepted, it would re-insert the row with
  -- upload_id NULL: the upload's held_by would drop to nothing, uploads_let_go would let it go and
  -- uploads_detached would delete the object — a photograph still on the card, a 404 on every one.
  -- A form reopened from the owner detail sends its upload id instead.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND EXISTS (
                SELECT 1 FROM sponsored_ad_images i
                 WHERE i.ad_id = p_ad_id AND i.upload_id IS NOT NULL AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_has_upload'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND NOT EXISTS (
                SELECT 1 FROM sponsored_ad_images i
                 WHERE i.ad_id = p_ad_id AND i.upload_id IS NULL AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_gone'; RETURN; END IF;
  -- W-13c: THE GALLERY AS IT STOOD, every row in its order — a photograph kept by its address as much as an
  -- upload — to compare with the gallery as written (0347).
  shown := (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM sponsored_ad_images i WHERE i.ad_id = p_ad_id);
  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM sponsored_ad_images i WHERE i.ad_id = p_ad_id AND i.upload_id IS NOT NULL);
  DELETE FROM sponsored_ad_images WHERE ad_id = p_ad_id;
  INSERT INTO sponsored_ad_images (ad_id, ordinal, url, upload_id)
  SELECT p_ad_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  -- W-13c: A CHANGED GALLERY GOES BACK FOR REVIEW, as trg_sponsored_ads_publish sends back a changed row: its four
  -- assignments, by an UPDATE of the row so the moderators' doorbell rings (0298), and only when they move
  -- something — an unchanged save, the same rows written again, moves nothing (0347).
  IF (SELECT jsonb_agg(jsonb_build_array(i.url, i.upload_id) ORDER BY i.ordinal) FROM sponsored_ad_images i WHERE i.ad_id = p_ad_id)
     IS DISTINCT FROM shown THEN
    UPDATE sponsored_ads SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL
     WHERE id = p_ad_id
       AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL);
  END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION ad_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_photos_put(uuid, jsonb) TO mokawlon_app;

-- ad_trades_set: new. The announcement's trades, replaced in one call, as the photo doors replace its pictures.
CREATE FUNCTION ad_trades_set(p_ad_id uuid, p_trade_ids smallint[], OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id();
  shown smallint[];  -- the trades as they stood, in order, to tell a change from a save
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_ad_id IS NULL OR p_trade_ids IS NULL OR array_position(p_trade_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'an announcement id and a list of trades are required' USING ERRCODE = '22023';
  END IF;
  -- core's three refusals, in core's order and by core's names (ad-write.ts, check): the door says them again.
  IF cardinality(p_trade_ids) <> (SELECT count(DISTINCT t) FROM unnest(p_trade_ids) AS t) THEN
    outcome := 'duplicate_trade'; RETURN;
  END IF;
  -- Three is the table's own rule: `ordinal BETWEEN 1 AND 3` (0100).
  IF cardinality(p_trade_ids) > 3 THEN outcome := 'too_many_trades'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_trade_ids) AS w(id) WHERE NOT EXISTS (SELECT 1 FROM trades t WHERE t.id = w.id)) THEN
    outcome := 'unknown_trade'; RETURN;
  END IF;
  -- The announcement first and locked, as the photo doors lock it (0223). Not the caller's, or no such
  -- announcement: one answer.
  PERFORM 1 FROM sponsored_ads WHERE id = p_ad_id AND publisher_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  shown := ARRAY(SELECT t.trade_id FROM sponsored_ad_trades t WHERE t.ad_id = p_ad_id ORDER BY t.ordinal);
  DELETE FROM sponsored_ad_trades WHERE ad_id = p_ad_id;
  INSERT INTO sponsored_ad_trades (ad_id, trade_id, ordinal)
  SELECT p_ad_id, w.id, w.n::smallint FROM unnest(p_trade_ids) WITH ORDINALITY AS w(id, n);
  -- A changed list goes back for review, as a changed gallery does (above); an unchanged one moves nothing.
  IF ARRAY(SELECT t.trade_id FROM sponsored_ad_trades t WHERE t.ad_id = p_ad_id ORDER BY t.ordinal) IS DISTINCT FROM shown THEN
    UPDATE sponsored_ads SET status = 'pending', review_note = '', reviewed_at = NULL, reviewed_by = NULL
     WHERE id = p_ad_id
       AND (status <> 'pending' OR review_note IS DISTINCT FROM '' OR reviewed_at IS NOT NULL OR reviewed_by IS NOT NULL);
  END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION ad_trades_set(uuid, smallint[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_trades_set(uuid, smallint[]) TO mokawlon_app;
