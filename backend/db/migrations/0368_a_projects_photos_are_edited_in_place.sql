-- Up Migration

-- 0368 — GALLERY-EDIT (owner, 6 Nov, first-hand: "Yes, edit photos"): a contractor changes a published project's
-- pictures in place — drops one, adds more up to ten, reorders them, picks the cover — where 0365 left a project's
-- pictures fixed once published, and the one way to drop a wrong picture was B5 and all ten uploaded again
-- (REVIEW-GAL F1: before 0365 each picture was a project of its own and could be removed alone).
--
-- `portfolio_photos_put(project, photos)` is 0302's `*_photos_put` door for a project: ONE ordered list, entry 1
-- the cover, each entry `{"upload": id}` or `{"keep": address}`. The keep is 0302's rule, by address and only for a
-- picture THIS project holds with no upload behind it — the migration's, which carried each Firestore photo over as
-- a cover with `upload_id` NULL. So a migrated project can take new pictures, and its old one can move off the cover;
-- that is why the photos table's `upload_id` is now nullable (a kept address at ordinal 2..10 has no upload). The
-- refusals, each by name, before anything is written:
--
--   * `unknown`         not the caller's project, or no such project: one answer (B5's);
--   * `too_many_photos` more than ten; none is a 22023 — a project is at least its cover, and B5 removes one;
--   * `duplicate_photo` one upload or one kept address twice;
--   * `unknown_photo`   an upload not the caller's, not finished, or let go (0237's check);
--   * `already_used`    an upload or an address in ANOTHER of the caller's projects (0238's rule, 0365's two halves);
--   * `photo_has_upload` an uploaded picture's address sent as a keep — accepted, it would be written with no upload,
--                       held by nothing, let go and swept while still shown (0302, rev's H4i note 1);
--   * `photo_gone`      a keep this project does not hold that way: a form opened before another edit dropped it.
--
-- THE LET-GO COMES LAST (0304): the uploads the project held before, read first; the rows rewritten; then the ones
-- the new list does not name go through `uploads_release`, the one release door, in the same call. A project's
-- moderation stays as it was: `is_hidden` is not touched (B4 publishes without review, and so does this).
-- Lock order (0223): the contractor's profile, then the project.
--
-- AN IDEABOOK'S COPY OF A DROPPED PICTURE IS NO LONGER "PUBLISHED" (REVIEW-GE F1). A customer's ideabook keeps a
-- picture's ADDRESS and its project (`ideabook_items.portfolio_id`), and `ideabook_contents.still_published` (0150)
-- asks only whether the project is live. Until now the one way to lose a picture was B5, whose delete sets that
-- link NULL. An edit now unlinks the copies of each picture it drops the same way, matched on the exact address, so
-- the flag says what B5 would have made it say. A saved address that does not match exactly (a migrated save) is left
-- as it was.
--
-- B5 TAKES THE SAME LOCKS FIRST (REVIEW-GE F4): its read of the project's other pictures came before any lock, so a
-- B6 save committed between that read and its delete added pictures the cascade took and the release never saw. 0365's
-- body otherwise; its grants restated.

ALTER TABLE contractor_portfolio_photos ALTER COLUMN upload_id DROP NOT NULL;

CREATE FUNCTION portfolio_photos_put(p_id uuid, p_photos jsonb, OUT outcome text, OUT photos integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); want int; was uuid[]; gone uuid[];
        cover_upload uuid; cover_url text; was_urls text[]; now_urls text[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_photos IS NULL OR jsonb_typeof(p_photos) <> 'array' THEN
    RAISE EXCEPTION 'a project id and a list of photographs are required' USING ERRCODE = '22023';
  END IF;
  -- Each entry is exactly one of {"upload": id} or {"keep": address} (0302's words, and its check).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE jsonb_typeof(e.v) <> 'object' OR ((e.v ? 'upload') = (e.v ? 'keep'))
                 OR (e.v ? 'upload' AND coalesce(e.v->>'upload', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$')
                 OR (e.v ? 'keep' AND coalesce(e.v->>'keep', '') = '')) THEN
    RAISE EXCEPTION 'each photograph is an upload or a kept address' USING ERRCODE = '22023';
  END IF;
  photos := 0;
  want := jsonb_array_length(p_photos);
  IF want = 0 THEN
    RAISE EXCEPTION 'a project keeps at least its cover' USING ERRCODE = '22023';
  END IF;
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  PERFORM 1 FROM contractor_profiles WHERE account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  SELECT p.upload_id, p.image_url INTO cover_upload, cover_url
    FROM contractor_portfolio p WHERE p.id = p_id AND p.account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'unknown'; RETURN; END IF;
  -- The same picture twice, uploads compared as uuids (0302).
  IF want <> (SELECT count(DISTINCT CASE WHEN e.v ? 'upload' THEN 'upload:' || ((e.v->>'upload')::uuid)::text
                                         ELSE 'keep:' || (e.v->>'keep') END)
                FROM jsonb_array_elements(p_photos) AS e(v)) THEN
    outcome := 'duplicate_photo'; RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'upload' AND NOT EXISTS (
                SELECT 1 FROM uploads u
                 WHERE u.id = (e.v->>'upload')::uuid AND u.account_id = me AND u.kind = 'public_image'
                   AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;
  -- In another of the caller's projects: as a cover (by upload, or by address, 0238) or as one of its photos.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
               JOIN uploads u ON e.v ? 'upload' AND u.id = (e.v->>'upload')::uuid
              WHERE EXISTS (SELECT 1 FROM contractor_portfolio p
                             WHERE p.account_id = me AND p.id <> p_id AND (p.upload_id = u.id OR p.image_url = u.public_url))
                 OR EXISTS (SELECT 1 FROM contractor_portfolio_photos x
                             WHERE x.upload_id = u.id AND x.portfolio_id <> p_id))
  THEN outcome := 'already_used'; RETURN; END IF;
  -- An uploaded picture of this project sent as an address: refused by its own name, the load-bearing one (0302).
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND (
                (cover_upload IS NOT NULL AND cover_url = e.v->>'keep')
                OR EXISTS (SELECT 1 FROM contractor_portfolio_photos x
                            WHERE x.portfolio_id = p_id AND x.upload_id IS NOT NULL AND x.image_url = e.v->>'keep')))
  THEN outcome := 'photo_has_upload'; RETURN; END IF;
  -- Every kept address is one this project holds with no upload behind it.
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
              WHERE e.v ? 'keep' AND NOT (
                (cover_upload IS NULL AND cover_url = e.v->>'keep')
                OR EXISTS (SELECT 1 FROM contractor_portfolio_photos x
                            WHERE x.portfolio_id = p_id AND x.upload_id IS NULL AND x.image_url = e.v->>'keep')))
  THEN outcome := 'photo_gone'; RETURN; END IF;

  -- What the project held, read BEFORE the rows change.
  was := ARRAY(SELECT cover_upload WHERE cover_upload IS NOT NULL
               UNION ALL SELECT x.upload_id FROM contractor_portfolio_photos x
                          WHERE x.portfolio_id = p_id AND x.upload_id IS NOT NULL);
  was_urls := ARRAY(SELECT cover_url UNION ALL SELECT x.image_url FROM contractor_portfolio_photos x WHERE x.portfolio_id = p_id);
  DELETE FROM contractor_portfolio_photos WHERE portfolio_id = p_id;
  UPDATE contractor_portfolio p
     SET image_url = coalesce(u.public_url, w.v->>'keep'), upload_id = u.id
    FROM (SELECT p_photos->0 AS v) w
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid
   WHERE p.id = p_id;
  INSERT INTO contractor_portfolio_photos (portfolio_id, ordinal, image_url, upload_id)
  SELECT p_id, w.n::smallint, coalesce(u.public_url, w.v->>'keep'), u.id
    FROM jsonb_array_elements(p_photos) WITH ORDINALITY AS w(v, n)
    LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid
   WHERE w.n >= 2;
  photos := want;
  -- The ideabooks' copies of what was dropped: unlinked, as B5's delete unlinks every copy of a project (0150).
  now_urls := ARRAY(SELECT coalesce(u.public_url, w.v->>'keep') FROM jsonb_array_elements(p_photos) AS w(v)
                      LEFT JOIN uploads u ON u.id = (w.v->>'upload')::uuid);
  UPDATE ideabook_items SET portfolio_id = NULL
   WHERE portfolio_id = p_id AND image_url = ANY (was_urls) AND image_url <> ALL (now_urls);
  -- Then the ones the new list does not name, through the one release door (0304), in this call.
  -- NOT EXISTS, never NOT IN: a kept entry has no upload, and NOT IN over a NULL lets nothing go (0302).
  gone := ARRAY(SELECT o FROM unnest(was) AS o
                 WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_photos) AS e(v)
                                    WHERE e.v ? 'upload' AND (e.v->>'upload')::uuid = o));
  IF cardinality(gone) > 0 THEN PERFORM uploads_release(gone); END IF;
  outcome := 'set';
END $$;
REVOKE ALL ON FUNCTION portfolio_photos_put(uuid, jsonb) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_photos_put(uuid, jsonb) TO mokawlon_app;

-- B5, 0365's body with the two locks first (REVIEW-GE F4); grants restated (a replace of a definer drops them).
CREATE OR REPLACE FUNCTION portfolio_remove(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); was uuid; rest uuid[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a portfolio id is required' USING ERRCODE = '22023';
  END IF;
  -- 0368: the profile, then the project, locked first (0223's order, B6's): a save cannot land between this read and
  -- the delete.
  PERFORM 1 FROM contractor_profiles WHERE account_id = me FOR UPDATE;
  PERFORM 1 FROM contractor_portfolio WHERE id = p_id AND account_id = me FOR UPDATE;
  -- 0365: the project's other pictures, read BEFORE the delete: the cascade takes these rows and lets nothing go (0296).
  rest := ARRAY(SELECT x.upload_id FROM contractor_portfolio_photos x JOIN contractor_portfolio p ON p.id = x.portfolio_id WHERE x.portfolio_id = p_id AND p.account_id = me);
  DELETE FROM contractor_portfolio WHERE id = p_id AND account_id = me
  RETURNING upload_id INTO was;
  -- Somebody else's, or gone already: one answer, so this cannot be asked whose a row is.
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF was IS NOT NULL THEN
    PERFORM uploads_release(ARRAY[was]);  -- H4i-3: through the one release door (0304)
  END IF;
  -- 0365: and the rest of its pictures through the same door.
  IF cardinality(rest) > 0 THEN PERFORM uploads_release(rest); END IF;
  RETURN 'removed';
END $$;
REVOKE ALL ON FUNCTION portfolio_remove(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_remove(uuid) TO mokawlon_app;
