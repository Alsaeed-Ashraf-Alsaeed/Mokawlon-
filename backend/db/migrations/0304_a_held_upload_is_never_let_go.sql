-- منصة مقاولون — a held upload is never let go (H4i-3).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- rev's finding in the H4i-1 audit, built on the live catalogue: every door that lets an upload go —
-- the photo doors, the withdrawals, the profile picture, the portfolio, a milestone's evidence, the
-- verification papers — let go of each upload dropped from ITS row without asking whether another row
-- still held it, though 0296 maintains exactly that count (`held_by`). One upload on two listings, one
-- listing edited: the upload was let go, the other listing could not be saved unchanged
-- (`unknown_photo`), and the upload sat among the sweep's candidates every round.
--
-- THE COUNTER DECIDES, AND ONE DOOR ASKS IT. `uploads_release(ids)` lets go of the given uploads that
-- nothing holds — `held_by = 0` — and of nothing else. Every site now records what its row held,
-- changes its rows, and THEN offers those uploads to the door. The order is the whole design: until a
-- site's rows change, `held_by` still counts that site's own claim, so a release before the change
-- releases nothing — silently, because 0296's `uploads_let_go` picks the upload up a day later — and
-- detach-then-change is what every site did until now (measured by rev on the live catalogue).
--
-- THE INVARIANT IS ON THE DATA, not only in the doors. A trigger on `uploads` refuses to let go of an
-- upload that is still held: `detached_at` going from NULL to a time while `held_by > 0` raises,
-- whichever function writes it, present or future, however the write is spelled. It turns a
-- mis-ordered site into a loud failure in that site's own test rather than a day's delay, and it lands
-- WITH the reorder, because in the old order every door would trip it. The sweep (`held_by = 0` only)
-- never trips it, and neither does 0296's take-back in `uploads_hold`, which moves `detached_at` the
-- other way.
--
-- `uploads_release` IS THE OWNER'S. The sites are definers and call it in the owner's context, so it
-- needs no grant: no route reaches it, and no caller's list of ids is a door to letting go of somebody
-- else's upload.
--
-- AND THE DATA ALREADY WRITTEN. An upload the old order let go while another row held it is taken back
-- here — its object was never deleted, because `uploads_detached` keeps any object a row references —
-- so no row begins against the invariant.
--
-- rev's option (2) from the H4i-1 round, with rev's four conditions: the order, the trigger, the
-- catalogue pin's allowed set (0304's test), and an owner-only door. Option (1), one upload one row,
-- would have had to hold at all twelve attach sites; this holds at the release, whoever else holds the
-- upload — so one upload on two rows is harmless rather than refused.

-- Up Migration

CREATE FUNCTION uploads_release(p_ids uuid[], OUT released integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  released := 0;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 THEN RETURN; END IF;
  -- Only what nothing holds. `held_by` is kept by `uploads_hold` on every table with an upload key,
  -- row by row as each statement runs, so a caller that has already changed its rows sees a count
  -- with its own claim gone from it.
  UPDATE uploads SET detached_at = now()
   WHERE id = ANY (p_ids) AND held_by = 0 AND detached_at IS NULL;
  GET DIAGNOSTICS released = ROW_COUNT;
END $$;
REVOKE ALL ON FUNCTION uploads_release(uuid[]) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION trg_uploads_held_stays() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.detached_at IS NULL AND NEW.detached_at IS NOT NULL AND NEW.held_by > 0 THEN
    RAISE EXCEPTION 'a held upload is not let go' USING ERRCODE = '23514', CONSTRAINT = 'upload_still_held';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER uploads_held_stays BEFORE UPDATE OF detached_at ON uploads
  FOR EACH ROW EXECUTE FUNCTION trg_uploads_held_stays();

-- The take-back: what the old order let go while another row still held it.
UPDATE uploads SET detached_at = NULL WHERE detached_at IS NOT NULL AND held_by > 0;

-- THE SEVENTEEN SITES, each its latest definition with the let-go moved after the rows change and sent
-- through `uploads_release`, and nothing else changed (0304's test undoes each transform and compares
-- the code with the migration it came from). Each replace is followed by its grants: a replaced
-- definer comes back without them (batch 5e).

-- listing_photos_set: first seen in 0239_listing_writes.sql
CREATE OR REPLACE FUNCTION listing_photos_set(p_listing_id uuid, p_upload_ids uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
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
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION listing_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_photos_set(uuid, uuid[]) TO mokawlon_app;

-- property_photos_set: first seen in 0246_property_photos_are_uploads.sql
CREATE OR REPLACE FUNCTION property_photos_set(p_property_id uuid, p_upload_ids uuid[],
                                    OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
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
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION property_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_photos_set(uuid, uuid[]) TO mokawlon_app;

-- ad_photos_set: first seen in 0251_ad_photos_are_uploads.sql
CREATE OR REPLACE FUNCTION ad_photos_set(p_ad_id uuid, p_upload_ids uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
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
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION ad_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_photos_set(uuid, uuid[]) TO mokawlon_app;

-- request_photos_set: first seen in 0254_request_photos_are_uploads.sql
CREATE OR REPLACE FUNCTION request_photos_set(p_request_id uuid, p_site uuid[], p_inspiration uuid[],
                                   OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); wanted uuid[];
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_site IS NULL OR p_inspiration IS NULL THEN
    RAISE EXCEPTION 'a request id and both picture lists are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  -- SIX PER KIND, not six in total: `ordinal BETWEEN 1 AND 6` with the ordinals restarting
  -- per kind, because the primary key is `(request_id, kind, ordinal)`.
  IF cardinality(p_site) > 6 OR cardinality(p_inspiration) > 6 THEN
    outcome := 'too_many_photos'; RETURN;
  END IF;
  -- The project first and locked: one lock order everywhere (0223).
  PERFORM 1 FROM requests WHERE id = p_request_id AND customer_id = me FOR UPDATE;
  -- Not the caller's, or no such project: one answer, so this cannot be asked whose a project
  -- is.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;

  wanted := p_site || p_inspiration;
  -- A picture may not appear in BOTH galleries, and not twice in one. The primary key would
  -- refuse the second case with a 23505 — a 500 where an answer belongs — and the first would
  -- silently attach one upload to two rows, which the sweep's guard would then hold alive
  -- after only one was removed.
  IF cardinality(wanted) <> cardinality(ARRAY(SELECT DISTINCT unnest(wanted))) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;

  -- Every picture checked BEFORE anything is written, across BOTH lists: a save that takes the
  -- site gallery and refuses the inspiration one shows a project nobody sent.
  IF EXISTS (
    SELECT 1 FROM unnest(wanted) AS want_id(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want_id.id AND u.account_id = me AND u.kind = 'public_image'
          AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM request_photos i WHERE i.request_id = p_request_id AND i.upload_id IS NOT NULL);
  DELETE FROM request_photos WHERE request_id = p_request_id;
  INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id)
  SELECT p_request_id, k.kind, w.n::smallint, u.public_url, u.id
    FROM (VALUES ('site'::request_photo_kind, p_site),
                 ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, ids)
    CROSS JOIN LATERAL unnest(k.ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION request_photos_set(uuid, uuid[], uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_photos_set(uuid, uuid[], uuid[]) TO mokawlon_app;

-- listing_photos_put: first seen in 0302_an_edit_keeps_the_migrated_photographs.sql
CREATE OR REPLACE FUNCTION listing_photos_put(p_listing_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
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
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION listing_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_photos_put(uuid, jsonb) TO mokawlon_app;

-- property_photos_put: first seen in 0302_an_edit_keeps_the_migrated_photographs.sql
CREATE OR REPLACE FUNCTION property_photos_put(p_property_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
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
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION property_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_photos_put(uuid, jsonb) TO mokawlon_app;

-- ad_photos_put: first seen in 0302_an_edit_keeps_the_migrated_photographs.sql
CREATE OR REPLACE FUNCTION ad_photos_put(p_ad_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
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
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION ad_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_photos_put(uuid, jsonb) TO mokawlon_app;

-- request_photos_put: first seen in 0302_an_edit_keeps_the_migrated_photographs.sql
CREATE OR REPLACE FUNCTION request_photos_put(p_request_id uuid, p_site jsonb, p_inspiration jsonb,
                                   OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_request_id IS NULL OR p_site IS NULL OR p_inspiration IS NULL
     OR jsonb_typeof(p_site) <> 'array' OR jsonb_typeof(p_inspiration) <> 'array' THEN
    RAISE EXCEPTION 'a request id and both picture lists are required' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_site || p_inspiration) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object' OR ((e.v ? 'upload') = (e.v ? 'keep'))
                 OR (e.v ? 'upload' AND coalesce(e.v->>'upload', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
                 OR (e.v ? 'keep' AND coalesce(e.v->>'keep', '') = '')) THEN
    RAISE EXCEPTION 'each photograph is an upload or a kept address' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  -- SIX PER KIND, the ordinals restarting per kind (0254).
  IF jsonb_array_length(p_site) > 6 OR jsonb_array_length(p_inspiration) > 6 THEN
    outcome := 'too_many_photos'; RETURN;
  END IF;
  -- The project first and locked: one lock order everywhere (0223).
  PERFORM 1 FROM requests WHERE id = p_request_id AND customer_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- A picture in BOTH galleries, or twice in one: refused, across the two lists together.
  want := jsonb_array_length(p_site) + jsonb_array_length(p_inspiration);
  IF want <> (SELECT count(DISTINCT CASE WHEN e.v ? 'upload' THEN 'upload:' || ((e.v->>'upload')::uuid)::text
                                         ELSE 'keep:' || (e.v->>'keep') END)
                FROM jsonb_array_elements(p_site || p_inspiration) AS e(v)) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_site || p_inspiration) AS e(v)
              WHERE e.v ? 'upload' AND NOT EXISTS (
                SELECT 1 FROM uploads u
                 WHERE u.id = (e.v->>'upload')::uuid AND u.account_id = me AND u.kind = 'public_image'
                   AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;
  -- A KEPT ADDRESS IS ONE THIS PROJECT HOLDS, WITH NO UPLOAD, IN THE SAME GALLERY: a site
  -- photograph stays a site photograph; moving it into the inspiration gallery is a door the form
  -- never offered.
  -- An uploaded photograph sent as an address: refused by its own name, for the board doors' reason.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_site || p_inspiration) AS e(v)
              WHERE e.v ? 'keep' AND EXISTS (
                SELECT 1 FROM request_photos i
                 WHERE i.request_id = p_request_id AND i.upload_id IS NOT NULL AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_has_upload'; RETURN; END IF;
  IF EXISTS (SELECT 1 FROM (VALUES ('site'::request_photo_kind, p_site),
                                   ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, list)
                   CROSS JOIN LATERAL jsonb_array_elements(k.list) AS e(v)
              WHERE e.v ? 'keep' AND NOT EXISTS (
                SELECT 1 FROM request_photos i
                 WHERE i.request_id = p_request_id AND i.kind = k.kind AND i.upload_id IS NULL
                   AND i.url = e.v->>'keep'))
  THEN outcome := 'photo_gone'; RETURN; END IF;
  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM request_photos i WHERE i.request_id = p_request_id AND i.upload_id IS NOT NULL);
  DELETE FROM request_photos WHERE request_id = p_request_id;
  INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id)
  SELECT p_request_id, k.kind, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM (VALUES ('site'::request_photo_kind, p_site),
                 ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, list)
    CROSS JOIN LATERAL jsonb_array_elements(k.list) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION request_photos_put(uuid, jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_photos_put(uuid, jsonb, jsonb) TO mokawlon_app;

-- plan_stage_photos_set: first seen in 0268_stage_evidence_is_checked_uploads.sql
CREATE OR REPLACE FUNCTION plan_stage_photos_set(p_stage uuid, p_uploads uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); s plan_stages%ROWTYPE; role_ party_role;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_stage IS NULL OR p_uploads IS NULL THEN
    RAISE EXCEPTION 'a milestone and a list of pictures are required' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  IF cardinality(p_uploads) > 6 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The milestone, and the caller's role on its plan. Not a party, or no such milestone: ONE
  -- answer, so this cannot be asked whose a milestone is.
  SELECT * INTO s FROM plan_stages WHERE id = p_stage FOR UPDATE;
  IF FOUND THEN role_ := plan_role_of(s.plan_id); END IF;
  IF role_ IS NULL THEN outcome := 'unknown'; RETURN; END IF;
  -- Evidence is the contractor's claim (0060, `attachStagePhotos`): a customer who could write
  -- it could manufacture proof of work they then approved.
  IF role_ <> 'contractor' THEN outcome := 'not_the_contractor'; RETURN; END IF;
  -- A finished project's schedule is a record (0060, owner decision U).
  IF (SELECT r.status FROM requests r WHERE r.id = s.plan_id) = 'completed' THEN
    outcome := 'finished'; RETURN;
  END IF;
  IF cardinality(p_uploads) <> cardinality(ARRAY(SELECT DISTINCT unnest(p_uploads))) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  -- Every picture checked BEFORE anything is written: mine, evidence, completed, not let go.
  IF EXISTS (
    SELECT 1 FROM unnest(p_uploads) AS want(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want.id AND u.account_id = me AND u.kind = 'stage_evidence'
          AND u.completed_at IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload the save kept, or another row still
  -- holds, is held and stays; only one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM plan_stage_photos i WHERE i.stage_id = p_stage AND i.upload_id IS NOT NULL);
  DELETE FROM plan_stage_photos WHERE stage_id = p_stage;
  -- `url` carries the object KEY: a private object has no address until the API signs one.
  INSERT INTO plan_stage_photos (stage_id, ordinal, url, upload_id, added_by)
  SELECT p_stage, w.n::smallint, u.object_key, u.id, me
    FROM unnest(p_uploads) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  PERFORM uploads_release(was);
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION plan_stage_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION plan_stage_photos_set(uuid, uuid[]) TO mokawlon_app;

-- listing_withdraw: first seen in 0241_listing_withdraw.sql
CREATE OR REPLACE FUNCTION listing_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a listing id is required' USING ERRCODE = '22023';
  END IF;
  -- The listing first and locked: one lock order everywhere (0223).
  --
  -- NOT A VARIABLE CALLED `found`. The first version declared one, which SHADOWS PL/pgSQL's
  -- built-in `FOUND` — and `SELECT … INTO` leaves a shadowing variable NULL when no row
  -- matches, so `IF NOT FOUND` evaluated `NOT NULL`, which is NULL, which is not true. The
  -- guard never fired and a stranger withdrew another seller's listing. Measured: caller and
  -- owner different, `owner_id = app_account_id()` matching zero rows, and the function still
  -- answering `withdrawn`. Same family as 0170's `held <> NULL`, which stopped refusing for
  -- the same reason — a three-valued comparison where a boolean was meant.
  SELECT owner_id INTO mine FROM listings
   WHERE id = p_id AND owner_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer, so this cannot be asked
  -- whose a listing is. `IS NULL` on the value, rather than on a boolean that may be NULL.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload another row still holds stays; only
  -- one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM listing_images i WHERE i.listing_id = p_id AND i.upload_id IS NOT NULL);
  -- The rows lose their claim — the soft delete keeps the record, but nothing shows these
  -- photographs again — and then each upload nothing else holds is let go (0304).
  UPDATE listing_images SET upload_id = NULL WHERE listing_id = p_id;
  PERFORM uploads_release(was);

  UPDATE listings SET deleted_at = now(), is_active = false WHERE id = p_id;
  RETURN 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION listing_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_withdraw(uuid) TO mokawlon_app;

-- property_withdraw: first seen in 0248_property_withdraw.sql
CREATE OR REPLACE FUNCTION property_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a property id is required' USING ERRCODE = '22023';
  END IF;
  -- The advertisement first and locked: one lock order everywhere (0223).
  SELECT owner_id INTO mine FROM properties
   WHERE id = p_id AND owner_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer, so this cannot be asked
  -- whose an advertisement is. `IS NULL` on the value, rather than on a boolean that may be
  -- NULL.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload another row still holds stays; only
  -- one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM property_images i WHERE i.property_id = p_id AND i.upload_id IS NOT NULL);
  -- The rows lose their claim — the soft delete keeps the record, but nothing shows these
  -- photographs again — and then each upload nothing else holds is let go (0304).
  UPDATE property_images SET upload_id = NULL WHERE property_id = p_id;
  PERFORM uploads_release(was);

  UPDATE properties SET deleted_at = now(), is_active = false WHERE id = p_id;
  RETURN 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION property_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_withdraw(uuid) TO mokawlon_app;

-- ad_withdraw: first seen in 0252_ad_withdraw.sql
CREATE OR REPLACE FUNCTION ad_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'an ad id is required' USING ERRCODE = '22023';
  END IF;
  -- The announcement first and locked: one lock order everywhere (0223).
  SELECT publisher_id INTO mine FROM sponsored_ads
   WHERE id = p_id AND publisher_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer, so this cannot be asked
  -- whose an announcement is. `IS NULL` on the value, rather than on a boolean that may be
  -- NULL.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload another row still holds stays; only
  -- one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM sponsored_ad_images i WHERE i.ad_id = p_id AND i.upload_id IS NOT NULL);
  -- The rows lose their claim — the soft delete keeps the record, but nothing shows these
  -- photographs again — and then each upload nothing else holds is let go (0304).
  UPDATE sponsored_ad_images SET upload_id = NULL WHERE ad_id = p_id;
  PERFORM uploads_release(was);

  UPDATE sponsored_ads SET deleted_at = now(), is_active = false WHERE id = p_id;
  RETURN 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION ad_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_withdraw(uuid) TO mokawlon_app;

-- request_withdraw: first seen in 0256_finishing_a_project_answers_one_thing.sql
CREATE OR REPLACE FUNCTION request_withdraw(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); mine uuid;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a request id is required' USING ERRCODE = '22023';
  END IF;
  -- The project first and locked: one lock order everywhere (0223).
  SELECT customer_id INTO mine FROM requests
   WHERE id = p_id AND customer_id = me AND deleted_at IS NULL FOR UPDATE;
  -- Not the caller's, never there, or already withdrawn: one answer.
  IF mine IS NULL THEN RETURN 'unknown'; END IF;

  -- H4i-3: WHAT THIS ROW HELD, recorded before the rows change and offered to `uploads_release`
  -- after them. The counter decides, not this door: an upload another row still holds stays; only
  -- one nothing holds is let go (0304).
  was := ARRAY(SELECT i.upload_id FROM request_photos i WHERE i.request_id = p_id AND i.upload_id IS NOT NULL);
  -- The rows lose their claim — the soft delete keeps the record, but nothing shows these
  -- photographs again — and then each upload nothing else holds is let go (0304).
  UPDATE request_photos SET upload_id = NULL WHERE request_id = p_id;
  PERFORM uploads_release(was);

  UPDATE requests SET deleted_at = now() WHERE id = p_id;
  RETURN 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION request_withdraw(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_withdraw(uuid) TO mokawlon_app;

-- account_photo_set: first seen in 0235_profile_photo.sql
CREATE OR REPLACE FUNCTION account_photo_set(p_upload_id uuid, OUT outcome text, OUT url text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); pic uploads%ROWTYPE; was uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_upload_id IS NULL THEN
    RAISE EXCEPTION 'an upload id is required' USING ERRCODE = '22023';
  END IF;
  -- The account first, then the upload: one order everywhere, so two calls racing each other
  -- queue instead of deadlocking (0223 paid for that lesson).
  SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;

  SELECT * INTO pic FROM uploads u
   WHERE u.id = p_upload_id AND u.account_id = me AND u.detached_at IS NULL
   FOR UPDATE;
  -- Not the caller's, or never signed, or already spent: one answer, so this cannot be asked
  -- whether somebody else's id exists.
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  IF pic.kind <> 'public_image' THEN outcome := 'unknown'; RETURN; END IF;
  -- Theirs, but the store has not confirmed it yet. A different answer from `unknown`,
  -- because it is about their own upload and it tells them to finish U2 first.
  IF pic.completed_at IS NULL OR pic.public_url IS NULL THEN outcome := 'not_ready'; RETURN; END IF;

  -- Setting the picture you already have changes nothing and detaches nothing.
  IF was IS NOT DISTINCT FROM pic.id THEN
    outcome := 'done'; url := pic.public_url; RETURN;
  END IF;
  UPDATE accounts SET image_url = pic.public_url, photo_upload_id = pic.id WHERE id = me;
  -- H4i-3: the picture it replaced, AFTER the column moved — released only if nothing else holds it.
  IF was IS NOT NULL THEN PERFORM uploads_release(ARRAY[was]); END IF;
  outcome := 'done'; url := pic.public_url;
END $$;
REVOKE ALL ON FUNCTION account_photo_set(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_photo_set(uuid) TO mokawlon_app;

-- account_photo_clear: first seen in 0235_profile_photo.sql
CREATE OR REPLACE FUNCTION account_photo_clear() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); was uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- '' and not NULL: the column has been NOT NULL DEFAULT '' since 0020, and every reader
  -- already treats the empty string as "no picture".
  UPDATE accounts SET image_url = '', photo_upload_id = NULL WHERE id = me;
  -- H4i-3: the picture, AFTER the column let go of it — released only if nothing else holds it.
  IF was IS NOT NULL THEN PERFORM uploads_release(ARRAY[was]); END IF;
  RETURN 'done';
END $$;
REVOKE ALL ON FUNCTION account_photo_clear() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION account_photo_clear() TO mokawlon_app;

-- portfolio_remove: first seen in 0237_portfolio_writes.sql
CREATE OR REPLACE FUNCTION portfolio_remove(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); was uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a portfolio id is required' USING ERRCODE = '22023';
  END IF;
  DELETE FROM contractor_portfolio WHERE id = p_id AND account_id = me
  RETURNING upload_id INTO was;
  -- Somebody else's, or gone already: one answer, so this cannot be asked whose a row is.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF was IS NOT NULL THEN
    PERFORM uploads_release(ARRAY[was]);  -- H4i-3: through the one release door (0304)
  END IF;
  RETURN 'removed';
END $$;
REVOKE ALL ON FUNCTION portfolio_remove(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_remove(uuid) TO mokawlon_app;

-- verification_withdraw: last replaced in 0284_the_verdict_refuses_by_name_and_a_look_is_recorded.sql
CREATE OR REPLACE FUNCTION verification_withdraw(OUT outcome text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); s verification_status;
  was uuid[];  -- H4i-3: the uploads this row held, offered for release once the rows have changed
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'a withdrawal is a signed-in contractor''s' USING ERRCODE = '42501', CONSTRAINT = 'signed_in';
  END IF;
  SELECT r.status INTO s FROM verification_requests r WHERE r.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'none'; RETURN; END IF;
  IF s <> 'pending' THEN outcome := 'decided'; RETURN; END IF;
  DELETE FROM verification_requests WHERE account_id = me;
  -- H4i-3: the documents' uploads, recorded before the documents go and released after them.
  was := ARRAY(SELECT d.upload_id FROM verification_documents d WHERE d.account_id = me AND d.upload_id IS NOT NULL);
  DELETE FROM verification_documents WHERE account_id = me;
  PERFORM uploads_release(was);
  outcome := 'withdrawn';
END $$;
REVOKE ALL ON FUNCTION verification_withdraw() FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION verification_withdraw() TO mokawlon_app;
