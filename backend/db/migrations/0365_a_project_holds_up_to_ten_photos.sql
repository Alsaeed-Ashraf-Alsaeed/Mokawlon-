-- Up Migration

-- 0365 — PORTFOLIO-GALLERY (owner, 6 Nov 2026: "one project, many photos"; on the demo: "when I added alot of images
-- they are added like separet projects, the user should see a card with the project only").
--
-- B4 took up to ten pictures and made one project PER PICTURE, each carrying the same name and details: ten cards for
-- one job. A project now holds its pictures, in the order they were sent:
--
--   * `contractor_portfolio` stays one row per project, with its FIRST picture as `image_url`/`upload_id`, the cover.
--     Every reader of it (the profile's strip and its count, the C4 page, the ideas gallery, ideabooks, reports, the
--     ETL) is unchanged and counts projects; a project that holds one picture is exactly the row it was.
--   * `contractor_portfolio_photos` holds the second to the tenth, by ordinal 2..10. The row is readable exactly when
--     its project is: the policy asks the parent, under the reader's own policies on it (its owner's, or NOT is_hidden).
--   * `portfolio_add` makes ONE project: the cap counts projects (200), a picture already in any of the caller's
--     projects is `already_used`, and `added` is 1.
--   * `portfolio_remove` removes the project with all its pictures and lets every one go through the release door
--     (0304). The pictures are read BEFORE the delete: the cascade takes the rows, and a cascade is not a door (0296).
--   * THE SWEEP'S GUARD GAINS ITS TENTH MEMBER: `uploads_hold` counts a picture (0296), and `uploads_detached` names the
--     table in a clause.
--
-- Nothing is migrated: Firebase's projects were one picture each, and stay so (the owner: "existing one-photo projects
-- stay as they are").

CREATE TABLE contractor_portfolio_photos (
  portfolio_id uuid     NOT NULL REFERENCES contractor_portfolio ON DELETE CASCADE,
  -- The cover is the project row's own, ordinal 1; these are the rest, in the order they were sent.
  ordinal      smallint NOT NULL CHECK (ordinal BETWEEN 2 AND 10),
  image_url    text     NOT NULL CHECK (length(image_url) BETWEEN 1 AND 800),
  -- One picture, one place: the unique index is also the foreign key's referencing-side index.
  -- CASCADE, where the other picture tables SET NULL: this column is the row's whole point, and only a hard delete of an
  -- upload reaches it — a held one is never let go (0304), so the sweep never forgets one a project shows.
  upload_id    uuid     NOT NULL UNIQUE REFERENCES uploads ON DELETE CASCADE,
  PRIMARY KEY (portfolio_id, ordinal)
);
COMMENT ON TABLE contractor_portfolio_photos IS
  'A past project''s pictures after its first (0365): the project row (contractor_portfolio) holds the cover, ordinal 1, '
  'and these the second to the tenth in the order the contractor sent them. Written by portfolio_add, removed with the '
  'project by portfolio_remove; readable exactly when the project is.';

ALTER TABLE contractor_portfolio_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON contractor_portfolio_photos FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
GRANT SELECT ON contractor_portfolio_photos TO mokawlon_app, mokawlon_ro;
-- The parent's own policies decide: the subquery runs under them, so a hidden project's pictures are its owner's.
CREATE POLICY contractor_portfolio_photos_read ON contractor_portfolio_photos
  FOR SELECT USING (EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.id = portfolio_id));

CREATE TRIGGER uploads_hold AFTER INSERT OR DELETE OR UPDATE OF upload_id ON contractor_portfolio_photos
  FOR EACH ROW EXECUTE FUNCTION uploads_hold('upload_id');

-- B4. 0334's body, but ONE project: the first picture is the row's, the rest are its photos.
CREATE OR REPLACE FUNCTION portfolio_add(p_upload_ids uuid[], p_title text DEFAULT '', p_note text DEFAULT '',
                              p_city_id smallint DEFAULT NULL, p_completed_on date DEFAULT NULL,
                              p_project_value bigint DEFAULT NULL,
                              OUT outcome text, OUT added int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); have int; want int; trades smallint[]; city smallint; project uuid;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_upload_ids IS NULL OR cardinality(p_upload_ids) = 0 THEN
    RAISE EXCEPTION 'at least one upload id is required' USING ERRCODE = '22023';
  END IF;
  added := 0;
  want := cardinality(p_upload_ids);
  IF want > 10 THEN outcome := 'too_many_photos'; RETURN; END IF;
  -- The profile row first, and locked: two devices adding at once queue here rather than
  -- racing for the same ordinal. One lock order everywhere (0223).
  PERFORM 1 FROM contractor_profiles WHERE account_id = me FOR UPDATE;
  IF NOT FOUND THEN outcome := 'not_a_contractor'; RETURN; END IF;

  -- Projects, not pictures: one more is what this call makes.
  SELECT count(*) INTO have FROM contractor_portfolio WHERE account_id = me;
  IF have + 1 > 200 THEN outcome := 'too_many'; RETURN; END IF;

  -- The copies, taken from the account rather than from the caller. A city the caller names
  -- is allowed — a project is somewhere, and that need not be where they live — and it is
  -- any city of the catalogue, a region's own entry included (0334).
  SELECT array_agg(trade_id ORDER BY ordinal) INTO trades
    FROM contractor_trades WHERE account_id = me;
  trades := coalesce(trades, '{}');
  IF cardinality(trades) > 5 THEN trades := trades[1:5]; END IF;
  IF p_city_id IS NOT NULL THEN
    PERFORM 1 FROM cities WHERE id = p_city_id;
    IF NOT FOUND THEN outcome := 'unknown_city'; RETURN; END IF;
    city := p_city_id;
  ELSE
    SELECT city_id INTO city FROM accounts WHERE id = me;
  END IF;

  -- Every picture checked BEFORE anything is written: a project is the one somebody sent, or none.
  IF EXISTS (
    SELECT 1 FROM unnest(p_upload_ids) AS want_id(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want_id.id AND u.account_id = me AND u.kind = 'public_image'
          AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  -- A picture already in any of the caller's projects, as its cover (by address, 0238's rule) or as one of its photos.
  IF EXISTS (
    SELECT 1 FROM contractor_portfolio p
      JOIN uploads u ON u.id = ANY (p_upload_ids)
     WHERE p.account_id = me AND p.image_url = u.public_url)
     OR EXISTS (SELECT 1 FROM contractor_portfolio_photos x WHERE x.upload_id = ANY (p_upload_ids))
  THEN outcome := 'already_used'; RETURN; END IF;

  -- THE ORDINAL IS THE FIRST FREE VALUE, not the maximum plus one (0238: at the cap, "delete one to make room" asked
  -- for 201).
  INSERT INTO contractor_portfolio
    (account_id, ordinal, title, note, image_url, upload_id, trade_ids, city_id,
     completed_on, project_value)
  SELECT me, (SELECT min(gs)::smallint FROM generate_series(1, 200) AS gs
               WHERE NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.account_id = me AND p.ordinal = gs)),
         coalesce(p_title, ''), coalesce(p_note, ''), u.public_url, u.id, trades, city, p_completed_on, p_project_value
    FROM uploads u WHERE u.id = p_upload_ids[1]
  RETURNING id INTO project;

  INSERT INTO contractor_portfolio_photos (portfolio_id, ordinal, image_url, upload_id)
  SELECT project, w.n::smallint, u.public_url, u.id
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id
   WHERE w.n >= 2;

  added := 1;
  outcome := 'added';
END $$;
-- A replace of a definer drops the app's EXECUTE (mokawlon_no_public_functions, batch 5e): restated.
REVOKE ALL ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint) TO mokawlon_app;

-- B5. 0304's body, and three additions (0304's test declares them): the other pictures read first, then let go after
-- the cover through the same door.
CREATE OR REPLACE FUNCTION portfolio_remove(p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); was uuid; rest uuid[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'a portfolio id is required' USING ERRCODE = '22023';
  END IF;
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

-- THE GUARD IS A LIST (0238, README): tenth member. 0364's body otherwise, grants restated (a drop takes them).
DROP FUNCTION uploads_detached(integer);
CREATE FUNCTION uploads_detached(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, rungs boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT app_is_system() THEN
    RAISE EXCEPTION 'the sweep answers to the worker, not to a caller' USING ERRCODE = '42501';
  END IF;
  -- `rungs`: the row also owns its two smaller sizes' keys, beside the key it names (0295).
  RETURN QUERY
  SELECT u.id, u.object_key, u.medium_bytes IS NOT NULL FROM uploads u
   WHERE u.detached_at IS NOT NULL AND u.detached_at < now() - interval '1 hour'
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio_photos x WHERE x.upload_id = u.id)   -- 0365
     AND NOT EXISTS (SELECT 1 FROM listing_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM property_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM sponsored_ad_images i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM request_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM plan_stage_photos i WHERE i.upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM verification_documents d WHERE d.upload_id = u.id)   -- 0280
     AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.upload_id = u.id)                 -- 0364
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;
REVOKE ALL ON FUNCTION uploads_detached(integer) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(integer) TO mokawlon_worker;
