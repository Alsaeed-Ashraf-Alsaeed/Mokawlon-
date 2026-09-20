-- منصة مقاولون — the sweep's guard names every referencing table, and the cap can be reached twice.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- `mokawlon-a0`, batch 19d, four findings, all built through the doors rather than argued.
--
-- ## THE RULE THIS FILE EXISTS FOR, and the one a later batch must not miss
--
-- `uploads_detached` refuses to let the sweep delete an object that something still points
-- at. It does that by NAMING the tables that point at it — and a guard written as "nothing
-- else references this" is really a LIST of references. 0236 named `accounts.photo_upload_id`
-- and was a complete guarantee for exactly one batch: 19d added
-- `contractor_portfolio.upload_id`, and nobody extended the list.
--
-- What that cost, measured by a0 through the doors: upload a picture, make it your profile
-- photo, add it to a project, then change your photo. The upload is detached, nothing stops
-- the sweep, the object is deleted — and the PROJECT is still published, its `upload_id`
-- quietly set to NULL by the foreign key, its `image_url` still naming an address that now
-- 404s. A broken picture in the gallery for ever, and the contractor cannot see why.
--
-- **So: every new column that references `uploads` must be added to the guard below.** If you
-- are adding one and reading this, that is the work — not an optional tidy.

-- Up Migration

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
     -- EVERY REFERENCING COLUMN, and the header says why this is a list rather than a check.
     AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.photo_upload_id = u.id)
     AND NOT EXISTS (SELECT 1 FROM contractor_portfolio p WHERE p.upload_id = u.id)
   ORDER BY u.detached_at, u.id
   LIMIT app_batch(p_limit, 200);
END $$;

-- B4, again. Three fixes, and the first is the one a caller meets by doing what the feature
-- invites.
CREATE OR REPLACE FUNCTION portfolio_add(p_upload_ids uuid[], p_title text DEFAULT '', p_note text DEFAULT '',
                              p_city_id smallint DEFAULT NULL, p_completed_on date DEFAULT NULL,
                              p_project_value bigint DEFAULT NULL,
                              OUT outcome text, OUT added int)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := app_account_id(); have int; want int; trades smallint[]; city smallint;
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

  SELECT count(*) INTO have FROM contractor_portfolio WHERE account_id = me;
  IF have + want > 200 THEN outcome := 'too_many'; RETURN; END IF;

  -- The copies, taken from the account rather than from the caller. A city the caller names
  -- is allowed — a project is somewhere, and that need not be where they live — but it must
  -- be a real CITY: `cities` holds the thirteen regions too, and a region stored here is a
  -- project the gallery then filters as though it were a city (a0, 19d; `updateMe` has had
  -- this clause since batch 14).
  SELECT array_agg(trade_id ORDER BY ordinal) INTO trades
    FROM contractor_trades WHERE account_id = me;
  trades := coalesce(trades, '{}');
  IF cardinality(trades) > 5 THEN trades := trades[1:5]; END IF;
  IF p_city_id IS NOT NULL THEN
    PERFORM 1 FROM cities WHERE id = p_city_id AND NOT is_region;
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

  -- The same picture twice is `UNIQUE (account_id, image_url)` (0030), which was a 500 — the
  -- route's `uniqueItems` only covers one call, and the second call is the one people make.
  -- It is an outcome like the others now (a0, 19d).
  IF EXISTS (
    SELECT 1 FROM contractor_portfolio p
      JOIN uploads u ON u.id = ANY (p_upload_ids)
     WHERE p.account_id = me AND p.image_url = u.public_url)
  THEN outcome := 'already_used'; RETURN; END IF;

  -- THE ORDINAL IS ALLOCATED FROM THE FIRST FREE VALUE, not from the maximum. `ordinal` is
  -- CHECKed BETWEEN 1 AND 200 and `max(ordinal) + n` never comes back down, so at the cap
  -- "delete one to make room" asked for 201 and answered 500 — the feature's own invitation,
  -- measured by a0. A monotonic allocator and a bounded column agree only while nothing is
  -- ever deleted.
  INSERT INTO contractor_portfolio
    (account_id, ordinal, title, note, image_url, upload_id, trade_ids, city_id,
     completed_on, project_value)
  SELECT me, free.ordinal, coalesce(p_title, ''), coalesce(p_note, ''),
         u.public_url, u.id, trades, city, p_completed_on, p_project_value
    FROM (SELECT w.id, row_number() OVER (ORDER BY w.n) AS n
            FROM unnest(p_upload_ids) WITH ORDINALITY AS w(id, n)) AS w
    JOIN uploads u ON u.id = w.id
    JOIN LATERAL (
      -- The free numbers, in order: 1..200 minus the ones this account already holds.
      SELECT g.ordinal FROM (
        SELECT gs::smallint AS ordinal, row_number() OVER (ORDER BY gs) AS n
          FROM generate_series(1, 200) AS gs
         WHERE NOT EXISTS (SELECT 1 FROM contractor_portfolio p
                            WHERE p.account_id = me AND p.ordinal = gs)) AS g
       WHERE g.n = w.n) AS free ON true;
  GET DIAGNOSTICS added = ROW_COUNT;
  outcome := 'added';
END $$;

-- Restated: a definer can come back from a replace without its grants (batch 5e).
REVOKE ALL ON FUNCTION uploads_detached(int) FROM PUBLIC, mokawlon_app, mokawlon_ro;
GRANT EXECUTE ON FUNCTION uploads_detached(int) TO mokawlon_worker;
REVOKE ALL ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint) TO mokawlon_app;
