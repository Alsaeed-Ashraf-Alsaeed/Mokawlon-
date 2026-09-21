-- منصة مقاولون — the pictures on a sponsored announcement are ones its publisher uploaded.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- I3/I4, and the THIRD sibling of a door written twice already (0239 listings, 0246
-- properties). `sponsored_ad_images.url` was free text; from here the pictures come from the
-- caller's own completed `public_image` uploads, `upload_id` records which, and THE SWEEP'S
-- GUARD GAINS ITS FIFTH MEMBER (`backend/db/README.md`).
--
-- ## WHY THIS IS A THIRD COPY AND NOT A FACTORED DOOR — measured, because a third sibling is
-- ## where "pin the copies" stops being obviously right (`mokawlon-a0`, closing batch 25)
--
-- The question a0 set is not "are three copies too many". It is: what would a shared body be
-- parameterised over, and is that parameter list shorter than the bodies? So both halves were
-- measured before this file was written.
--
-- THE DIVERGENCE. Normalising the names that differ between siblings — parent table, child
-- table, parent-id column, owner column — and stripping comments:
--
--     listing_photos_set vs property_photos_set   33 / 34 code lines, DIFFERING: 0
--                                                 (3 diff lines, all one wrapped signature)
--     this one vs either                          DIFFERING: 1  — `IF want > 10` becomes
--                                                 `IF want > 4`, the child table's own
--                                                 `ordinal BETWEEN 1 AND 4`
--
-- So the bodies are identical but for four names and one number, which is exactly the
-- condition under which factoring is supposed to win.
--
-- IT LOSES ANYWAY, AND THE REASON IS THE MECHANISM RATHER THAN THE COUNT. PL/pgSQL cannot
-- take a table name as a parameter. Measured rather than recalled: a function declared
-- `(t regclass)` and selecting `FROM t` CREATES without complaint — plpgsql does not resolve
-- identifiers until execution — and then fails at CALL time with 42P01 «relation "t" does not
-- exist». The only way to parameterise the table is `EXECUTE format('… %I …')`, which puts
-- DYNAMIC SQL INSIDE A SECURITY DEFINER FUNCTION: an injection surface in the one kind of
-- function that runs as the owner, and the loss of the compile-time column checking that
-- would otherwise catch a renamed column at migration time.
--
-- Trading one duplicated literal for that is a bad trade. Three pinned copies it is, and each
-- is held identical to its siblings by a test that normalises the names and diffs the bodies —
-- so a fix to one that forgets the others fails immediately and names them.
--
-- THE NUMBER IS RECORDED so a fourth sibling finds a measurement instead of a preference: if
-- the divergence ever grows past a short list of literals, the copies have earned their
-- independence and the pins should be relaxed rather than defended.

-- Up Migration

ALTER TABLE sponsored_ad_images ADD COLUMN upload_id uuid REFERENCES uploads ON DELETE SET NULL;
-- The child side of a foreign key is never indexed automatically, and the sweep deletes by the
-- hundred; without this each delete scans the table.
CREATE INDEX sponsored_ad_images_upload ON sponsored_ad_images (upload_id);

-- THE GUARD IS A LIST (0238, and `backend/db/README.md`). Fifth member. The test in
-- `0246_property_photos.test.mjs` walks every column referencing `uploads` and asks that the
-- guard name it in a CLAUSE — comments stripped, `= u.id` required — so this one is not
-- trusted to prose either.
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
     AND NOT EXISTS (SELECT 1 FROM sponsored_ad_images i WHERE i.upload_id = u.id)
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- The pictures on one announcement, set in one call: the caller's own, checked the way 0235,
-- 0237, 0239 and 0246 check them, in the order they were sent.
--
-- REPLACES rather than appends, because that is what an edit screen sends — the list as it now
-- stands. Pictures that fall out are DETACHED, so the worker removes their objects an hour
-- later; pictures that stay keep their rows and their ordinals close up.
CREATE FUNCTION ad_photos_set(p_ad_id uuid, p_upload_ids uuid[], OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int;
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

  -- The ones that are going: let their objects go, unless the same picture is being kept.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM sponsored_ad_images i
                 WHERE i.ad_id = p_ad_id AND i.upload_id IS NOT NULL
                   AND NOT (i.upload_id = ANY (p_upload_ids)))
     AND detached_at IS NULL;
  DELETE FROM sponsored_ad_images WHERE ad_id = p_ad_id;
  INSERT INTO sponsored_ad_images (ad_id, ordinal, url, upload_id)
  SELECT p_ad_id, w.n::smallint, u.public_url, u.id
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

REVOKE ALL ON FUNCTION ad_photos_set(uuid, uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION ad_photos_set(uuid, uuid[]) TO mokawlon_app;
-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
