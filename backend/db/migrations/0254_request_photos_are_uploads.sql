-- منصة مقاولون — the photographs on a project are pictures its customer uploaded.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- D3/D4. `request_photos.url` was free text; from here the pictures come from the caller's own
-- completed `public_image` uploads, `upload_id` records which, and THE SWEEP'S GUARD GAINS ITS
-- SIXTH MEMBER (`backend/db/README.md`).
--
-- ## THIS ONE IS NOT A COPY, and the measurement says so
--
-- The three existing photograph doors are one body: normalised for names, `listing_photos_set`
-- and `property_photos_set` differ by nothing and `ad_photos_set` by one literal (the ceiling)
-- and its ownership column. A fourth sibling was the moment to re-ask whether they should be
-- factored — and this one answers the question by not fitting.
--
-- `request_photos` is keyed `(request_id, KIND, ordinal)`. The other three are
-- `(parent_id, ordinal)`. A project carries TWO galleries — `site` (what the place looks like
-- now) and `inspiration` (what the customer wants) — with six each and ordinals that restart
-- per kind. So this door takes TWO lists, writes a discriminator column the others do not
-- have, and counts two ceilings instead of one.
--
-- That is not a literal and a name: it is a different shape. Factoring the three into one
-- parameterised body was already refused because PL/pgSQL cannot take a table name as a
-- parameter without `EXECUTE format('%I')` (measured in 0251: `(t regclass)` selecting
-- `FROM t` creates, then fails at call time with 42P01). Adding a fourth member that needs a
-- kind column and a second array would have made that abstraction worse, not better.
--
-- **So the family pin does NOT include this door**, and the reason is recorded rather than
-- left as an omission: a pin over four bodies where one has a different key would either fail
-- constantly or be loosened until it proved nothing. The three that ARE one body stay pinned
-- to each other; this one is pinned to its own behaviour by its tests.
--
-- ## WHAT IT KEEPS FROM THEM
--
-- Every rule that is about SAFETY rather than shape is identical, deliberately: the caller is
-- derived inside the door, the parent is locked FIRST and by owner (one lock order, 0223), a
-- row that is not the caller's answers `unknown` so the door cannot be asked whose a project
-- is, every picture is checked BEFORE anything is written, and pictures that fall out are
-- DETACHED so the worker removes their objects an hour later.

-- Up Migration

ALTER TABLE request_photos ADD COLUMN upload_id uuid REFERENCES uploads ON DELETE SET NULL;
-- The child side of a foreign key is never indexed automatically, and the sweep deletes by the
-- hundred; without this each delete scans the table.
CREATE INDEX request_photos_upload ON request_photos (upload_id);

-- THE GUARD IS A LIST (0238, and `backend/db/README.md`). Sixth member. The completeness test
-- in `0246_property_photos.test.mjs` walks every column referencing `uploads` and asks that
-- the guard name it in a CLAUSE, so this is not trusted to prose either.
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
     AND NOT EXISTS (SELECT 1 FROM request_photos i WHERE i.upload_id = u.id)
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- BOTH GALLERIES IN ONE CALL, because they are one save. An edit screen sends the project as
-- it now stands, and a door that took one kind at a time would let a save half-succeed: the
-- site pictures replaced and the inspiration ones refused, with no transaction spanning them.
CREATE FUNCTION request_photos_set(p_request_id uuid, p_site uuid[], p_inspiration uuid[],
                                   OUT outcome text, OUT photos int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); wanted uuid[];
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

  -- The ones that are going: let their objects go, unless the same picture is being kept —
  -- in EITHER gallery, which is why this compares against the combined list.
  UPDATE uploads SET detached_at = now()
   WHERE id IN (SELECT i.upload_id FROM request_photos i
                 WHERE i.request_id = p_request_id AND i.upload_id IS NOT NULL
                   AND NOT (i.upload_id = ANY (wanted)))
     AND detached_at IS NULL;
  DELETE FROM request_photos WHERE request_id = p_request_id;
  INSERT INTO request_photos (request_id, kind, ordinal, url, upload_id)
  SELECT p_request_id, k.kind, w.n::smallint, u.public_url, u.id
    FROM (VALUES ('site'::request_photo_kind, p_site),
                 ('inspiration'::request_photo_kind, p_inspiration)) AS k(kind, ids)
    CROSS JOIN LATERAL unnest(k.ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS photos = ROW_COUNT;
  outcome := 'set';
END $$;

REVOKE ALL ON FUNCTION request_photos_set(uuid, uuid[], uuid[]) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION request_photos_set(uuid, uuid[], uuid[]) TO mokawlon_app;
-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
