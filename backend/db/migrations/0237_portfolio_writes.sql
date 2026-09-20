-- منصة مقاولون — a contractor publishes past work, from pictures they uploaded.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- B4 and B5 (plan §5). `contractor_portfolio` has existed since 0030 and the ETL fills it;
-- this is the first thing that lets a person add a row themselves, and the gallery at
-- `/ideas` is built from these rows, so what goes in here is PUBLISHED the moment it lands.
--
-- Four rules, and the reason none of them is left to the handler:
--
--   1. THE PICTURE. Same rule as the profile photo (0235): an upload the caller made, of kind
--      `public_image`, that U2 confirmed against its signature. Never a URL from a client.
--   2. THE DENORMALISED COLUMNS. `trade_ids` and `city_id` are on the row so the gallery can
--      be indexed by them (0030's comment says so). They are a COPY of facts about the
--      account, and a copy a client could choose is a contractor filing their work under a
--      trade they do not have and a city they do not work in — the whole gallery's filters
--      would be advertising space. They are taken from the account here.
--   3. THE CAP. 200 rows, which is what the column's CHECK has always said; this is where
--      the 201st is refused by name rather than by a constraint violation.
--   4. THE ORDINAL, assigned by the database. Two photos added at once from two devices
--      would otherwise collide on `UNIQUE (account_id, ordinal)`.
--
-- So the app role loses INSERT, UPDATE and DELETE on the table and `app_write_surface` is
-- amended to say so. Its RLS policy stays: it governs what the app can READ, and it is the
-- backstop if a grant ever returns.
--
-- AND REMOVING ONE LETS ITS PICTURE GO, exactly as replacing a profile photo does (0235):
-- `portfolio_remove` detaches the upload, and the worker deletes the object an hour later.
-- Without that, deleting a project from your profile would leave its photographs served at
-- their public addresses for ever — the same "finished, and now nobody's" shape.

-- Up Migration

-- Which upload each row came from, so removing the row can let the object go. Rows the ETL
-- carried over from Firebase have none, and never will: their objects are in the old bucket
-- and are migrated by `rclone`, not by this table.
ALTER TABLE contractor_portfolio ADD COLUMN upload_id uuid REFERENCES uploads ON DELETE SET NULL;
-- The child side of a foreign key is never indexed automatically, and the uploads sweep
-- deletes by the hundred; without this each delete scans the portfolio.
CREATE INDEX contractor_portfolio_upload ON contractor_portfolio (upload_id);

-- The app writes none of it. Reading is untouched: the gallery and the contractor page are
-- built from these rows.
REVOKE INSERT, UPDATE, DELETE ON contractor_portfolio FROM mokawlon_app;
UPDATE app_write_surface
   SET ins = false, upd = false, del = false,
       why = 'written by portfolio_add and portfolio_remove: the picture must be a checked upload, and trade_ids and city_id are copies of the account a client choosing them would turn into advertising space'
 WHERE table_name = 'contractor_portfolio';

-- B4. One call, one project, up to ten photographs — one row each, sharing the title and the
-- note, which is the shape `/ideas` reads and the shape the Firebase document had.
CREATE FUNCTION portfolio_add(p_upload_ids uuid[], p_title text DEFAULT '', p_note text DEFAULT '',
                              p_city_id smallint DEFAULT NULL, p_completed_on date DEFAULT NULL,
                              p_project_value bigint DEFAULT NULL,
                              OUT outcome text, OUT added int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); have int; want int; next_ordinal int;
        trades smallint[]; city smallint;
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

  SELECT count(*), coalesce(max(ordinal), 0) INTO have, next_ordinal
    FROM contractor_portfolio WHERE account_id = me;
  IF have + want > 200 THEN outcome := 'too_many'; RETURN; END IF;

  -- The copies, taken from the account rather than from the caller. A city the caller names
  -- is allowed — a project is somewhere, and that need not be where they live — but it must
  -- be a real city, which the foreign key would say anyway and this says by name.
  SELECT array_agg(trade_id ORDER BY ordinal) INTO trades
    FROM contractor_trades WHERE account_id = me;
  trades := coalesce(trades, '{}');
  -- The column holds at most five (0030), and a contractor may have more.
  IF cardinality(trades) > 5 THEN trades := trades[1:5]; END IF;
  IF p_city_id IS NOT NULL THEN
    PERFORM 1 FROM cities WHERE id = p_city_id;
    IF NOT FOUND THEN outcome := 'unknown_city'; RETURN; END IF;
    city := p_city_id;
  ELSE
    SELECT city_id INTO city FROM accounts WHERE id = me;
  END IF;

  -- Every picture checked BEFORE anything is written: a call that would publish nine of ten
  -- photographs and refuse the tenth publishes a project that is not the one somebody sent.
  IF EXISTS (
    SELECT 1 FROM unnest(p_upload_ids) AS want_id(id)
     WHERE NOT EXISTS (
       SELECT 1 FROM uploads u
        WHERE u.id = want_id.id AND u.account_id = me AND u.kind = 'public_image'
          AND u.completed_at IS NOT NULL AND u.public_url IS NOT NULL AND u.detached_at IS NULL))
  THEN outcome := 'unknown_photo'; RETURN; END IF;

  INSERT INTO contractor_portfolio
    (account_id, ordinal, title, note, image_url, upload_id, trade_ids, city_id,
     completed_on, project_value)
  SELECT me, (next_ordinal + w.n)::smallint, coalesce(p_title, ''), coalesce(p_note, ''),
         u.public_url, u.id, trades, city, p_completed_on, p_project_value
    FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)
    JOIN uploads u ON u.id = w.id;
  GET DIAGNOSTICS added = ROW_COUNT;
  outcome := 'added';
END $$;

-- B5. The row goes and its picture is let go; the worker removes the object an hour later.
CREATE FUNCTION portfolio_remove(p_id uuid) RETURNS text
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
    UPDATE uploads SET detached_at = now() WHERE id = was AND detached_at IS NULL;
  END IF;
  RETURN 'removed';
END $$;

REVOKE ALL ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint) TO mokawlon_app;
REVOKE ALL ON FUNCTION portfolio_remove(uuid) FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_remove(uuid) TO mokawlon_app;
