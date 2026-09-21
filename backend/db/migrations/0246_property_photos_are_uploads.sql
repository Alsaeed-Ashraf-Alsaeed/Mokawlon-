-- منصة مقاولون — the photographs on an advertisement are pictures its owner uploaded.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- G7/G8. `property_images.url` was free text, as `listing_images.url` was before 0239: a
-- client could name any address at all and the board would serve it. From here the pictures
-- come from the caller's own completed `public_image` uploads, `upload_id` records which, and
-- — the rule `backend/db/README.md` states — THE SWEEP'S GUARD GAINS ITS FOURTH MEMBER.
--
-- The guard is a LIST, not a rule that generalises, and that is deliberate (0238). Each new
-- table that can hold an upload has to be named in `uploads_detached` or the sweep will delete
-- an object a live row still points at. Members so far: `accounts.photo_upload_id` (0236),
-- `contractor_portfolio.upload_id` (0238), `listing_images.upload_id` (0239), and this.
--
-- THE FLOOR IS THREE, NOT ONE, and it is why this door cannot be the listings one renamed.
-- `property_photo_floor` (0080) is a DEFERRED constraint trigger: «an advertisement needs at
-- least three photos» unless `offer_group = 'wanted'`, checked at COMMIT. So a save that takes
-- the fourth photograph off an advertisement is refused at the end of the transaction, not
-- here — and the caller has to be inside a transaction that can be rolled back. That is the
-- same shape `createListing` already uses, for the same reason.
--
-- The write policies this door leans on are 0240's: `property_images_own` asks that the parent
-- advertisement belong to the caller, on USING and on WITH CHECK both. This function is
-- SECURITY DEFINER and so is not subject to them, which is exactly why it re-derives the owner
-- itself, in its own first statement, with `FOR UPDATE`.

-- Up Migration

ALTER TABLE property_images ADD COLUMN upload_id uuid REFERENCES uploads ON DELETE SET NULL;
-- The child side of a foreign key is never indexed automatically, and the sweep deletes by the
-- hundred; without this each delete scans the table.
CREATE INDEX property_images_upload ON property_images (upload_id);

-- THE GUARD IS A LIST (0238, and `backend/db/README.md`). Fourth member.
CREATE OR REPLACE FUNCTION uploads_detached(p_limit int DEFAULT 200)
RETURNS TABLE (id uuid, object_key text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Deliberately shadowless, as in 0233/0235: the grant already refuses everyone but the
  -- worker, and this refuses a login nobody has invented yet. Do not delete it as dead code.
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT u.id, u.object_key FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.upload_id = u.id)
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- The photographs on one advertisement, set in one call: the caller's own pictures, checked
-- the way 0235, 0237 and 0239 check them, in the order they were sent.
--
-- REPLACES rather than appends, because that is what an edit screen sends — the list as it now
-- stands. Pictures that fall out are DETACHED, so the worker removes their objects an hour
-- later; pictures that stay keep their rows and their ordinals close up.
CREATE FUNCTION property_photos_set(p_property_id uuid, p_upload_ids uuid[],
                                    OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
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

  -- The ones that are going: let their objects go, unless the same picture is being kept.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM property_images i
                 WHERE i.property_id = p_property_id AND i.upload_id IS NOT NULL
                   AND NOT (i.upload_id = ANY (p_upload_ids)))
     AND detached_at IS NULL;
  DELETE FROM property_images WHERE property_id = p_property_id;
  INSERT INTO property_images (property_id, ordinal, url, upload_id)
  SELECT p_property_id, w.n::smallint, u.public_url, u.id
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

REVOKE ALL ON FUNCTION property_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_photos_set(uuid, uuid[]) TO mokawlon_app;
-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
