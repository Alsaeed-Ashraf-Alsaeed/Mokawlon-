-- Up Migration

-- 0367 — REVIEW-GAL (main2's own review of PORTFOLIO-GALLERY, bff69ca3; the code half read by a reviewer agent), F2:
-- B4 refuses the same upload twice by name, `duplicate_photo`, as 0302's photo doors do.
--
-- 0365 made a project ONE row and its other pictures children. The cover rows' UNIQUE (account_id, image_url) had
-- refused [a, a] while each picture was its own project; now [a, a] passed both checks and stored `a` as the cover
-- and again as the second picture, and [a, b, b] broke on the children's unique upload and answered a raw 23505.
-- The route's `uniqueItems` stood in front of it, and only that. 0365's body otherwise, character for character; the
-- grants restated (a replace of a definer drops them, batch 5e).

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
  -- 0367: the same picture twice is one picture shown twice (0302's rule, `duplicate_photo`). Before 0365 the cover
  -- rows' UNIQUE (account_id, image_url) refused it; a project's other pictures have no such pair.
  IF want <> (SELECT count(DISTINCT x) FROM unnest(p_upload_ids) AS x) THEN outcome := 'duplicate_photo'; RETURN; END IF;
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
