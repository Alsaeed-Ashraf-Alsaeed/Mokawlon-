-- منصة مقاولون — a region's own entry is a city, wherever a write names a city.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The owner decided on 22 October 2026, asked by mokawlon-09 after the website's signup over the API
-- left an account in «الرياض» with no city: the thirteen rows of `cities` that are a region's own entry
-- (`is_region`) count as a city in every write. Both apps' pickers offer each one as the region's seat
-- city, on purpose (mobile-app/lib/data.dart, AllCities: «الرياض» names the province and the city in
-- it, one string for the pair, which is what the old data holds). The load files the old data's
-- «الرياض» under that row, so migrated accounts already hold it. And eight of the thirteen are where
-- their districts hang: 254 of the 612, «الرياض» alone 112. Every write refused them as "a region, not
-- a city", so on the new backend nobody could set or post anything in Riyadh, Makkah or Madinah.
-- Filters are unchanged: a region's entry is still filtered as its region.
--
-- This file changes the one such refusal in the database, portfolio_add's (0238). The others were
-- core's (the profile, listings, ads, properties and requests, in backend/core/src), changed in the same
-- commit. The function is 0238's, restated whole because CREATE OR REPLACE replaces the whole body, with
-- its city check and the comment above it changed and nothing else; its grants are restated after it,
-- as 0238 restated them, because a definer can come back from a replace without them (batch 5e).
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
  -- is allowed — a project is somewhere, and that need not be where they live — and it is
  -- any city of the catalogue, a region's own entry included: that entry is the region's
  -- seat city (the owner, 22 October 2026; 0238 refused it, as `updateMe` did).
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

REVOKE ALL ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION portfolio_add(uuid[], text, text, smallint, date, bigint) TO mokawlon_app;
