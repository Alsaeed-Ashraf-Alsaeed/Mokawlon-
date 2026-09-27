-- منصة مقاولون — an edit keeps the photographs the migration carried over (H4i).
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- Batch H4i. Decided in the H4f audit round (rev's option (b), taken by the implementing session
-- and reported to the owner): the ETL mints no upload for a migrated photograph — every loader
-- writes (row, ordinal, url) with upload_id NULL — and each photo door rewrote a gallery from
-- uploads alone. So from the write flip on, EVERY pre-cutover listing, property, announcement and
-- project refused its first API edit until its seller re-picked every photograph, and a seller who
-- no longer had one on their phone could only drop it. On Firebase a seller edits without
-- re-picking; this is parity.
--
-- THE KEEP IS BY ADDRESS, AND ONLY FOR A PHOTOGRAPH WITH NO UPLOAD. The image tables have no row id
-- (their keys are the parent and the ordinal), and a row key would mean a new column on four
-- column-granted tables and doors that renumber in place. An address is a sufficient key for the
-- population it serves — the migrated photographs, which only shrink — because the door accepts a
-- kept address only when THIS row holds it with upload_id NULL: never another row's (the caller's
-- own included), never an uploaded photograph's, an uploaded photograph's address
-- is refused by its own name (`photo_has_upload`), and a form opened before somebody else's edit
-- dropped a photograph is told so (`photo_gone`) rather than resurrecting it.
--
-- ONE ORDERED LIST, not two parallel arrays: ordinal 1 is the cover every card shows, and a list of
-- uploads beside a list of addresses loses where the kept ones sit. So these doors take jsonb —
-- [{"upload": id} | {"keep": address}] — and the `*_photos_set` doors stay as they are, for creates
-- and for every edit that keeps nothing: core calls a `_put` door only when a keep is present.
--
-- The three board doors are generated from ONE body (like 0251's family) and pinned as a family by
-- this migration's test; the project door carries two KINDS, and a kept address must be of its own
-- kind — a site photograph cannot reappear in the inspiration gallery.

-- Up Migration

CREATE FUNCTION listing_photos_put(p_listing_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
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
  -- The uploads that are going: let their objects go. NOT EXISTS, never NOT IN: a kept row carries
  -- upload_id NULL, and NOT IN over a set holding a NULL is NULL for every row — nothing let go.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM listing_images i
                 WHERE i.listing_id = p_listing_id AND i.upload_id IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
                                    WHERE (e.v->>'upload')::uuid = i.upload_id))
     AND detached_at IS NULL;
  DELETE FROM listing_images WHERE listing_id = p_listing_id;
  INSERT INTO listing_images (listing_id, ordinal, url, upload_id)
  SELECT p_listing_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

CREATE FUNCTION property_photos_put(p_property_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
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
  -- The uploads that are going: let their objects go. NOT EXISTS, never NOT IN: a kept row carries
  -- upload_id NULL, and NOT IN over a set holding a NULL is NULL for every row — nothing let go.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM property_images i
                 WHERE i.property_id = p_property_id AND i.upload_id IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
                                    WHERE (e.v->>'upload')::uuid = i.upload_id))
     AND detached_at IS NULL;
  DELETE FROM property_images WHERE property_id = p_property_id;
  INSERT INTO property_images (property_id, ordinal, url, upload_id)
  SELECT p_property_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

CREATE FUNCTION ad_photos_put(p_ad_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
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
  -- The uploads that are going: let their objects go. NOT EXISTS, never NOT IN: a kept row carries
  -- upload_id NULL, and NOT IN over a set holding a NULL is NULL for every row — nothing let go.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM sponsored_ad_images i
                 WHERE i.ad_id = p_ad_id AND i.upload_id IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
                                    WHERE (e.v->>'upload')::uuid = i.upload_id))
     AND detached_at IS NULL;
  DELETE FROM sponsored_ad_images WHERE ad_id = p_ad_id;
  INSERT INTO sponsored_ad_images (ad_id, ordinal, url, upload_id)
  SELECT p_ad_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

CREATE FUNCTION request_photos_put(p_request_id uuid, p_site jsonb, p_inspiration jsonb,
                                   OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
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
  -- NOT EXISTS, never NOT IN, over BOTH lists (0254's "in EITHER gallery").
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM request_photos i
                 WHERE i.request_id = p_request_id AND i.upload_id IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_site || p_inspiration) AS e(v)
                                    WHERE (e.v->>'upload')::uuid = i.upload_id))
     AND detached_at IS NULL;
  DELETE FROM request_photos WHERE request_id = p_request_id;
  INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id)
  SELECT p_request_id, k.kind, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM (VALUES ('site'::request_photo_kind, p_site),
                 ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, list)
    CROSS JOIN LATERAL jsonb_array_elements(k.list) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

REVOKE ALL ON FUNCTION listing_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION listing_photos_put(uuid, jsonb) TO mokawlon_app;
REVOKE ALL ON FUNCTION property_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_photos_put(uuid, jsonb) TO mokawlon_app;
REVOKE ALL ON FUNCTION ad_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_photos_put(uuid, jsonb) TO mokawlon_app;
REVOKE ALL ON FUNCTION request_photos_put(uuid, jsonb, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_photos_put(uuid, jsonb, jsonb) TO mokawlon_app;
