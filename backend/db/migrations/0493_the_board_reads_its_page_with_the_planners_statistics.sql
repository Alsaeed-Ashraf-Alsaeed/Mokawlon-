-- منصة مقاولون — G1, the property board, reads its page through a SECURITY DEFINER function, so the planner chooses its plan with the table's statistics, as 0480 did for the map.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- pfields batch 4b-2. 0492 took G1 off the moderators' history index. Two kinds of filter still cost the whole of a
-- type's slice under row security, and an index cannot fix either: their operators are not leakproof, so each runs
-- after the policy, never as an index condition, and every row of the slice pays `account_is_live` before it can be
-- dropped.
--
-- ## Measured, before and after
--
-- 50,000 live adverts, 30,000 of them villas for rent, warm. The statement is G1's, as `mokawlon_app` (row security),
-- and then as this function plans it (the owner, with the gate written in). pfields/b4b2/ holds the runs.
--
--     villas for rent, and                     G1 today                   through this function
--     dearest first, price <= 300,000         74,756 buffers  160 ms        293 buffers  0.2 ms  the bound is an index condition
--     a type's question nobody answers        93,964          160 ms      3,964           6 ms
--     a gas connection (1 in 20)              94,300          170 ms        308         0.5 ms
--     a street at least 30 m wide (1 in 2)    94,300          170 ms        324         0.3 ms
--     a pool (2 in 5)                         94,300          178 ms     40,204          75 ms  ┐ still the slice,
--     furnished (1 in 3)                      94,300          167 ms     34,204          71 ms  ┘ see below
--     price, area, rooms, floors, date, city  377-787           ~1 ms    281-691         0.3 ms
--
-- At 6,000 villas for rent the first four cost 17,575-20,581 buffers (pfields/b4b/pair-after.out): the cost was the
-- slice's, and it grew with it.
--
-- WHAT THIS DOES NOT FIX. A pool and furnished keep a plan that reads every match: their clauses (0490's `yes` and
-- `choice`) are two conjuncts the planner has no statistics for, so it multiplies two default selectivities and
-- expects ONE row of 30,000. It then reads the slice through a bitmap, checks `account_is_live` on each of the 12,000
-- matches and sorts them. Gas and street width are estimated by one default each and get the ordered read. That is
-- the next batch, and it is the map's too: the clauses are shared with `property_map_pins`.
--
-- ## Why a function, and why two
--
-- 0190's rule: every view runs as its caller, so a read as the owner is a definer function whose body is the gate
-- (0480's header has the argument). The caller passes VALUES, never SQL: each clause is text in this migration, and
-- each value is bound with USING.
--
-- `property_board_sql` writes the statement as text, from which filters are present, which order and which cursor. It
-- reads no table and nobody but the owner may call it: `property_board_page` calls it, and `api/test/
-- property-board-page.db.test.ts` calls it to plan the statement, which a call to the page function hides behind a
-- Function Scan. `property_board_page` binds the caller once and runs it.
--
-- ## The statement is G1's own, text for text
--
-- What core's `listProperties` sends today (the card's columns, the filters, the caller's blocks, the cursor's arms,
-- the four orders, the limit), with every value at a fixed parameter number. The filters keep 0480's numbers, so a
-- clause reads the same here as in `property_map_pins`: $1-$13, floors $19 and the type's questions $20. The cursor's
-- key is $14 and its id $15, the limit $18. The test renders `listProperties` for each filter, order and cursor and
-- finds the same statement here, the gate aside.
--
-- ## The gate: the two policies' arms, as written
--
-- `properties_live`'s predicate applies as written, since the owner reads the view with no policy added. Then the
-- arms of the two permissive policies on `properties` that a SELECT by the app role meets:
--   properties_board  (status = 'approved' AND account_is_live(owner_id)) OR owner_id = app_account_id() OR app_is_moderator()
--   properties_own    owner_id = app_account_id()
-- The second arm of the first is the whole of the second. The caller is evaluated once and bound: `app_account_id()`
-- is $16 and `app_is_moderator()` $17. Both read the login (`session_user`) and the transaction's settings, which a
-- definer does not change. So a guest, a signed-in owner whose account is suspended, an elevated moderator and a
-- caller who blocked an advertiser each get the page row security gives them today. The test walks each through
-- every order and every page against `listProperties`, and pins the two policies' text: a policy changed or added
-- reds there until this gate is replaced to match.
--
-- ## Who reads it
--
-- The API's G1 route (core `propertyBoardPage`). The website's board calls `listProperties` in-process and keeps it:
-- a site test pins that statement's text, and only the site lane edits the site. Its switch is the site lane's to make.
-- Until then `listProperties` is also the reference this function's test reads.

-- Up Migration

CREATE FUNCTION property_board_sql(
  p_offer_group  text        DEFAULT NULL,
  p_type         text        DEFAULT NULL,
  p_types        text[]      DEFAULT NULL,
  p_city         integer     DEFAULT NULL,
  p_region       integer     DEFAULT NULL,
  p_district     integer     DEFAULT NULL,
  p_price_min    numeric     DEFAULT NULL,
  p_price_max    numeric     DEFAULT NULL,
  p_area_min     numeric     DEFAULT NULL,
  p_area_max     numeric     DEFAULT NULL,
  p_posted_after timestamptz DEFAULT NULL,
  p_rooms        integer     DEFAULT NULL,
  p_baths        integer     DEFAULT NULL,
  p_floors       integer     DEFAULT NULL,
  p_spec         jsonb       DEFAULT NULL,
  p_sort         text        DEFAULT 'newest',
  p_cursor_key   text        DEFAULT NULL,
  p_cursor_id    uuid        DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql STABLE SET search_path = public AS $fn$
DECLARE
  w     text := '';
  k     text;
  ord   text;
BEGIN
  -- The four orders (core's SORTS), each written out. «الأقدم أولًا» is «الأحدث» reversed whole, the id with it.
  CASE p_sort
    WHEN 'newest'    THEN k := 'p.posted_at'; ord := 'p.posted_at DESC, p.id DESC';
    WHEN 'oldest'    THEN k := 'p.posted_at'; ord := 'p.posted_at ASC, p.id ASC';
    WHEN 'priceAsc'  THEN k := 'p.price';     ord := 'p.price ASC NULLS LAST, p.id DESC';
    WHEN 'priceDesc' THEN k := 'p.price';     ord := 'p.price DESC NULLS LAST, p.id DESC';
    ELSE RAISE EXCEPTION 'property_board_sql: no such order: %', p_sort USING ERRCODE = '22023';
  END CASE;

  -- G1's filters: boardFilterWhere's clauses (core/properties.ts), text for text, at property_map_pins' numbers.
  IF p_offer_group IS NOT NULL THEN w := w || $c$ AND p.offer_group = $1$c$; END IF;
  IF p_type IS NOT NULL THEN w := w || $c$ AND p.property_type = $2$c$; END IF;
  IF p_types IS NOT NULL THEN
    IF cardinality(p_types) = 0 THEN w := w || $c$ AND false$c$;
    ELSE w := w || $c$ AND p.property_type = ANY($3::text[])$c$;
    END IF;
  END IF;
  IF p_city IS NOT NULL THEN w := w || $c$ AND p.city_id = $4$c$; END IF;
  IF p_region IS NOT NULL THEN w := w || $c$ AND p.region_id = $5$c$; END IF;
  IF p_district IS NOT NULL THEN w := w || $c$ AND p.district_id = $6$c$; END IF;
  IF p_price_min IS NOT NULL THEN w := w || $c$ AND p.price >= $7$c$; END IF;
  IF p_price_max IS NOT NULL THEN w := w || $c$ AND p.price <= $8$c$; END IF;
  IF p_area_min IS NOT NULL THEN w := w || $c$ AND nullif(p.area, 0) >= $9$c$; END IF;
  IF p_area_max IS NOT NULL THEN w := w || $c$ AND nullif(p.area, 0) <= $10$c$; END IF;
  IF p_posted_after IS NOT NULL THEN w := w || $c$ AND p.posted_at > $11$c$; END IF;
  IF p_rooms IS NOT NULL THEN
    w := w || $c$ AND greatest(p.rooms, p.bedrooms) >= $12 AND greatest((SELECT p.rooms FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = CASE p.property_type WHEN 'hotel' THEN 'roomsCount' ELSE 'rooms' END
              AND (f.min_value IS NULL OR p.rooms >= f.min_value)
              AND (f.max_value IS NULL OR p.rooms <= f.max_value)), (SELECT p.bedrooms FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'bedrooms'
              AND (f.min_value IS NULL OR p.bedrooms >= f.min_value)
              AND (f.max_value IS NULL OR p.bedrooms <= f.max_value))) >= $12$c$;
  END IF;
  IF p_baths IS NOT NULL THEN
    w := w || $c$ AND p.bathrooms >= $13 AND (SELECT p.bathrooms FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'bathrooms'
              AND (f.min_value IS NULL OR p.bathrooms >= f.min_value)
              AND (f.max_value IS NULL OR p.bathrooms <= f.max_value)) >= $13$c$;
  END IF;
  IF p_floors IS NOT NULL THEN
    w := w || $c$ AND p.floors >= $19 AND (SELECT p.floors FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'floors'
              AND (f.min_value IS NULL OR p.floors >= f.min_value)
              AND (f.max_value IS NULL OR p.floors <= f.max_value)) >= $19$c$;
  END IF;

  -- The type's own questions (0490), as property_map_pins reads them: filter i of $20, at most twelve.
  IF p_spec IS NOT NULL THEN
    IF jsonb_typeof(p_spec) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'property_board_sql: spec must be an array of filters' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(p_spec) NOT BETWEEN 1 AND 12 THEN
      RAISE EXCEPTION 'property_board_sql: spec takes 1..12 filters, not %', jsonb_array_length(p_spec)
        USING ERRCODE = '22023';
    END IF;
    FOR i IN 0 .. jsonb_array_length(p_spec) - 1 LOOP
      IF jsonb_typeof(p_spec -> i -> 'key') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'property_board_sql: spec filter % names no key', i USING ERRCODE = '22023';
      END IF;
      CASE p_spec -> i ->> 'op'
        WHEN 'choice' THEN
          w := w || format($c$ AND (jsonb_typeof(p.specs -> ($20 -> %1$s ->> 'key')::text) = 'string' AND (p.specs ->> ($20 -> %1$s ->> 'key')::text) = ANY(ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'values'))::text[]))$c$, i);
        WHEN 'choices' THEN
          w := w || format($c$ AND ((p.specs -> ($20 -> %1$s ->> 'key')::text) ?| ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'values'))::text[] AND spec_choices_published(p.specs -> ($20 -> %1$s ->> 'key')::text, ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'options'))::text[]))$c$, i);
        WHEN 'yes' THEN
          w := w || format($c$ AND (jsonb_typeof(p.specs -> ($20 -> %1$s ->> 'key')::text) IN ('boolean', 'string') AND (p.specs ->> ($20 -> %1$s ->> 'key')::text) = 'true')$c$, i);
        WHEN 'between' THEN
          w := w || format($c$ AND (spec_number(p.specs -> ($20 -> %1$s ->> 'key')::text) BETWEEN ($20 -> %1$s ->> 'lo')::numeric AND ($20 -> %1$s ->> 'hi')::numeric)$c$, i);
        ELSE
          RAISE EXCEPTION 'property_board_sql: no such spec filter: %', p_spec -> i ->> 'op' USING ERRCODE = '22023';
      END CASE;
    END LOOP;
  END IF;

  -- The caller's own blocks (W-8a), with the caller bound once ($16): NULL for a guest, so nothing is left out.
  w := w || $c$ AND NOT EXISTS (SELECT 1 FROM blocks bl
                           WHERE bl.blocker_id = $16 AND bl.blocked_id = p.owner_id)$c$;

  -- The keyset (core's cursor arms). A date order's key is never NULL (posted_at is NOT NULL); a price order's NULL key
  -- is the unpriced tail.
  IF p_cursor_id IS NOT NULL THEN
    IF k = 'p.posted_at' THEN
      IF p_cursor_key IS NULL THEN
        RAISE EXCEPTION 'property_board_sql: a date order''s cursor has a key' USING ERRCODE = '22023';
      END IF;
      w := w || CASE p_sort WHEN 'oldest' THEN $c$ AND (p.posted_at, p.id) > ($14::timestamptz, $15::uuid)$c$
                            ELSE $c$ AND (p.posted_at, p.id) < ($14::timestamptz, $15::uuid)$c$ END;
    ELSIF p_cursor_key IS NULL THEN
      w := w || $c$ AND p.price IS NULL AND p.id < $15::uuid$c$;
    ELSE
      w := w || CASE p_sort WHEN 'priceAsc' THEN $c$ AND (p.price > $14::numeric
                   OR (p.price = $14::numeric AND p.id < $15::uuid)
                   OR p.price IS NULL)$c$ ELSE $c$ AND (p.price < $14::numeric
                   OR (p.price = $14::numeric AND p.id < $15::uuid)
                   OR p.price IS NULL)$c$ END;
    END IF;
  ELSIF p_cursor_key IS NOT NULL THEN
    RAISE EXCEPTION 'property_board_sql: a cursor''s key needs its id' USING ERRCODE = '22023';
  END IF;

  -- CARD_COLUMNS (core/properties.ts) text for text, its comment left out, then the order's key as text.
  RETURN $q$SELECT p.id, p.slug, p.title, p.description, p.property_type,
            p.offer_type, p.offer_group, p.advertiser_role, p.city_id, p.region_id,
            p.district_id, p.district_raw, p.area, p.price, p.price_negotiable,
            p.deal_status, p.ad_license_number, p.ad_license_expiry::text AS ad_license_expiry, p.posted_at,
            (SELECT p.rooms FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = CASE p.property_type WHEN 'hotel' THEN 'roomsCount' ELSE 'rooms' END
              AND (f.min_value IS NULL OR p.rooms >= f.min_value)
              AND (f.max_value IS NULL OR p.rooms <= f.max_value)) AS rooms,
            (SELECT p.bedrooms FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'bedrooms'
              AND (f.min_value IS NULL OR p.bedrooms >= f.min_value)
              AND (f.max_value IS NULL OR p.bedrooms <= f.max_value)) AS bedrooms,
            (SELECT p.bathrooms FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'bathrooms'
              AND (f.min_value IS NULL OR p.bathrooms >= f.min_value)
              AND (f.max_value IS NULL OR p.bathrooms <= f.max_value)) AS bathrooms,
            (SELECT p.floors FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'floors'
              AND (f.min_value IS NULL OR p.floors >= f.min_value)
              AND (f.max_value IS NULL OR p.floors <= f.max_value)) AS floors,
            (SELECT i.url FROM property_images i
              WHERE i.property_id = p.id ORDER BY i.ordinal LIMIT 1) AS cover_image$q$
    || ', ' || k || '::text AS sort_key'
    || $q$ FROM properties_live p
      WHERE ((p.status = 'approved' AND account_is_live(p.owner_id)) OR p.owner_id = $16 OR $17)$q$
    || w
    || ' ORDER BY ' || ord || ' LIMIT $18';
END $fn$;

COMMENT ON FUNCTION property_board_sql(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid) IS
  'G1''s statement as text, for property_board_page to run and its test to plan (0493): G1''s own (core '
  'listProperties) at fixed parameter numbers, gated by the two policies'' arms with the caller bound. Reads nothing; '
  'the owner''s only.';

REVOKE ALL ON FUNCTION property_board_sql(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid)
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE FUNCTION property_board_page(
  p_offer_group  text        DEFAULT NULL,
  p_type         text        DEFAULT NULL,
  p_types        text[]      DEFAULT NULL,
  p_city         integer     DEFAULT NULL,
  p_region       integer     DEFAULT NULL,
  p_district     integer     DEFAULT NULL,
  p_price_min    numeric     DEFAULT NULL,
  p_price_max    numeric     DEFAULT NULL,
  p_area_min     numeric     DEFAULT NULL,
  p_area_max     numeric     DEFAULT NULL,
  p_posted_after timestamptz DEFAULT NULL,
  p_rooms        integer     DEFAULT NULL,
  p_baths        integer     DEFAULT NULL,
  p_floors       integer     DEFAULT NULL,
  p_spec         jsonb       DEFAULT NULL,
  p_sort         text        DEFAULT 'newest',
  p_cursor_key   text        DEFAULT NULL,
  p_cursor_id    uuid        DEFAULT NULL,
  p_limit        integer     DEFAULT 16)
RETURNS TABLE (
  id uuid, slug text, title text, description text, property_type text, offer_type text, offer_group text,
  advertiser_role advertiser_role, city_id smallint, region_id smallint, district_id integer, district_raw text,
  area numeric, price numeric, price_negotiable boolean, deal_status property_deal_status, ad_license_number text,
  ad_license_expiry text, posted_at timestamptz, rooms smallint, bedrooms smallint, bathrooms smallint,
  floors smallint, cover_image text, sort_key text)
-- `jit = off`, as 0480 measured it.
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET jit = off ROWS 51 AS $fn$
BEGIN
  -- G1's cap (MAX_LIMIT 50, read +1 to know whether a next page exists); a caller cannot widen it.
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 51 THEN
    RAISE EXCEPTION 'property_board_page: limit must be 1..51, not %', p_limit USING ERRCODE = '22023';
  END IF;
  -- Planned on every call with these values (EXECUTE), as the owner, so the statistics are read. The caller is read
  -- once, here, and bound: $16 the account, $17 whether it is an elevated moderator.
  RETURN QUERY EXECUTE property_board_sql(p_offer_group, p_type, p_types, p_city, p_region, p_district, p_price_min,
      p_price_max, p_area_min, p_area_max, p_posted_after, p_rooms, p_baths, p_floors, p_spec, p_sort, p_cursor_key,
      p_cursor_id)
  USING p_offer_group, p_type, p_types, p_city, p_region, p_district, p_price_min, p_price_max,
        p_area_min, p_area_max, p_posted_after, p_rooms, p_baths, p_cursor_key, p_cursor_id,
        app_account_id(), app_is_moderator(), p_limit, p_floors, p_spec;
END $fn$;

COMMENT ON FUNCTION property_board_page(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid, integer) IS
  'G1 only (core propertyBoardPage): the property board''s page as row security gives it to the caller, read as the '
  'owner so the planner has the statistics (0493). Statement = property_board_sql.';

REVOKE ALL ON FUNCTION property_board_page(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid, integer)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_board_page(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid, integer) TO mokawlon_app;
