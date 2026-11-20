-- منصة مقاولون — The board and the map find a yes, a choice and a multiChoice answer by containment, which the statistics on specs estimate and the index on specs can answer.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- pfields batch 4b-3. 0493 gave G1 the planner's statistics, and three of the type's-question clauses (0490's) could
-- not use them. `yes` and `choice` were two conjuncts over a value taken out of specs (`jsonb_typeof(...)` and `->>`)
-- that no statistics describe: the planner multiplied two default selectivities, expected ONE row of 30,000, and read
-- every match of the type's slice, checking `account_is_live` on each, to sort them. `choices` (multiChoice) had one
-- default (27 rows) and got the ordered read: right when many adverts hold the option, the whole slice when none does.
--
-- ## What changes
--
-- Each of the three asks whether specs contains the answer, `p.specs @> ANY(<answers>)`, each answer the one-key
-- object it is in specs:
--
--     yes       {"k": true} or {"k": "true"}                 spec_answer_is(k, '[true, "true"]')
--     choice    {"k": "o"} for each option o asked            spec_answer_is(k, <the options>)
--     choices   {"k": ["o"]} for each option o asked, AND     spec_answer_holds(k, <the options>)
--               spec_choices_published as before
--
-- `@>` on specs is estimated from the column's own statistics (its most common values and histogram, each tested with
-- the operator), and `properties_specs` (gin, jsonb_path_ops, made with the table in 0080, read by no query until now)
-- answers it: one index search per answer, into a bitmap.
--
-- The answers must be a CONSTANT when the statement is planned, or the estimate is a default again. A sub-select is
-- not one: 0490's `ARRAY(SELECT jsonb_array_elements_text($20 -> i -> 'values'))` is planned as an init plan, so not
-- even the definer, with $20 bound, could see the options. The two helpers are IMMUTABLE functions of the key and the
-- options, both bound (the definers bind with EXECUTE … USING, the driver binds core's statement), so the planner
-- calls them once while it plans and plans with the array they return. The test reads that array in the plan.
--
-- ## The same adverts, arm for arm
--
-- yes      {"k": true} is contained exactly when the answer is the boolean true, {"k": "true"} exactly when it is the
--          string "true"; 0490 asked for a boolean or a string whose text is 'true': the same two. Neither reads
--          inside a list or an object at the key, nor finds the key below the top level.
-- choice   {"k": "o"} is contained exactly when the answer is the string "o"; 0490 asked for a string whose text is
--          one of the options. Both compare the bytes.
-- choices  {"k": ["o"]} is contained exactly when the answer is a list holding the string "o". 0490's `?|` also took
--          a bare string "o" and an object with the key "o"; spec_choices_published refused both (a published answer
--          is a non-empty list of text), and still stands beside the containment.
-- An option that is not text would now be matched as itself (5 as the number 5) where 0490 matched its text (the
-- string "5"). Core never sends one (parseSpecFilter takes the declared options, which are text), so both functions
-- refuse it, 22023, rather than answer it differently. Every case: api/test/properties-spec-filter.db.test.ts.
--
-- ## Measured (pfields/b4b3/, warm)
--
-- 30,150 live villas for rent (150 of them answering a garden and a bare shell), newest first unless said, the
-- statement each function runs, planned as it plans it. Every page and every set of pins was the same both ways.
--
--     G1 through property_board_page, a guest                   0493                    0494
--     a pool (2 in 5)                                         40,394 buffers  72 ms       308 buffers  0.2 ms
--     furnished, one option (1 in 3) / two (2 in 3)           34,364 / 64,514            644 / 475
--     a pool, dearest first / oldest first / page 2           40,394 / 40,394 / 40,344   319 / 812 / 307
--     a pool and furnished                                    16,274          35 ms     1,153          0.5 ms
--     a garden / a bare shell (1 in 200)                       4,664           8 ms      ~705            1 ms
--     a lift / a facing nobody has                             3,974           6 ms       3-6        0.02 ms
--     a fibre connection nobody has (multiChoice)             30,434          25 ms         3          0.2 ms
--     central gas (multiChoice, 1 in 20)                         308           1 ms     5,239           35 ms  below
--     signed in, with the caller's blocks: the same; a pool 64,515 -> 311.
--
--     G3, property_map_pins' statement                        the whole area / a district
--     a pool                                                  42,596 / 9,283   ->   40,503 / 8,445
--     a garden (1 in 200)                                      5,462 / 1,555   ->    1,700 / 122
--     a lift nobody has                                        4,412 / 1,555   ->      640 / 122
--
--     G1 under row security (the website's board: core listProperties as mokawlon_app), a guest
--     a pool / furnished                                      94,760           ->      404 / 1,742
--     a garden (1 in 200)                                     94,760           ->   13,792
--     a lift nobody has                                       94,424           ->  120,884   (the same ~165 ms)
--
-- ## What this does not fix
--
-- * A multiChoice option about 1 in 20 of the type holds: 308 -> 5,239 buffers. The statistics are the whole table's
--   and each type has its own questions, so an answer common among villas is rarer in the table; with
--   spec_choices_published and account_is_live each estimated at a third, the planner expects 68 of 1,500 and reads
--   the index on specs. The cost is now bounded by the adverts that match; 0490's was bounded by the slice.
-- * The map's viewport: `location <@ box(...)` is estimated at a fixed 0.1% of the table, whatever the box, so a wide
--   box reads every pin inside it. That is the map's own batch.
-- * A range (`between`) nobody's answer falls in still reads the slice (30,434 buffers): a computed number has no
--   statistics and no index.
-- * Under row security the operator is not leakproof: it runs after the policy and has no statistics. Its default
--   (1 in 100 per answer) gives the common answers an ordered read, and a question nobody answers an ordered read of
--   the whole slice (above). The website's board reads that way until the site lane moves it to property_board_page
--   (.git/mokawlon-2a/site-phase2/CATCH-UP.md).
--
-- ## Who reads it
--
-- Core's `specFilterClause` (core/properties.ts) writes the same three arms with the key and the options bound, for
-- G1 under row security. `property_board_sql` (0493) and `property_map_pins` (0490) are replaced in place, with the
-- same signatures. Replacing a definer revokes its grants (bootstrap.sql's event trigger), so the map's grant to the
-- app is written again below, as 0490 wrote it. api/test/property-board-page.db.test.ts holds the board's statement
-- to core's text for text, and api/test/property-pins.db.test.ts holds each spec clause to a template in the map's body.

-- Up Migration

-- Each answer as the one-key object it would be in specs: {"k": a} for each a of answers.
CREATE FUNCTION spec_answer_is(k text, answers jsonb) RETURNS jsonb[]
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT ARRAY(SELECT jsonb_set('{}'::jsonb, ARRAY[k], a) FROM jsonb_array_elements(answers) AS e(a))
$$;

COMMENT ON FUNCTION spec_answer_is(text, jsonb) IS
  'The containments a yes or a choice filter asks of specs (0494): {"k": a} for each a of answers, in order. '
  'IMMUTABLE, so the planner evaluates it over bound values and estimates specs @> ANY(...) from the statistics.';

-- Each answer as an element of the key's list: {"k": [a]} for each a of answers.
CREATE FUNCTION spec_answer_holds(k text, answers jsonb) RETURNS jsonb[]
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT ARRAY(SELECT jsonb_set('{}'::jsonb, ARRAY[k], '[]'::jsonb || a) FROM jsonb_array_elements(answers) AS e(a))
$$;

COMMENT ON FUNCTION spec_answer_holds(text, jsonb) IS
  'The containments a multiChoice filter asks of specs (0494): {"k": [a]} for each a of answers, in order. '
  'IMMUTABLE, so the planner evaluates it over bound values and estimates specs @> ANY(...) from the statistics.';

CREATE OR REPLACE FUNCTION property_board_sql(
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

  -- The type's own questions (0490), as property_map_pins reads them: filter i of $20, at most twelve. A yes, a choice
  -- and a multiChoice are a containment of the answer (0494), which the statistics on specs estimate and its index
  -- can answer; the helpers are IMMUTABLE, so the planner turns them into the array while it plans.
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
      -- A choice's options are text: core sends the declared ones. One that is not would be matched as itself (5 as
      -- the number 5) where 0490's clause matched its text (the string "5"), so it is refused, never answered otherwise.
      IF p_spec -> i ->> 'op' IN ('choice', 'choices') THEN
        IF jsonb_typeof(p_spec -> i -> 'values') IS DISTINCT FROM 'array' THEN
          RAISE EXCEPTION 'property_board_sql: spec filter % lists no options', i
            USING ERRCODE = '22023', CONSTRAINT = 'spec_options_not_a_list';
        END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_spec -> i -> 'values') AS x WHERE jsonb_typeof(x) <> 'string') THEN
          RAISE EXCEPTION 'property_board_sql: spec filter % lists an option that is not text', i
            USING ERRCODE = '22023', CONSTRAINT = 'spec_option_not_text';
        END IF;
      END IF;
      CASE p_spec -> i ->> 'op'
        WHEN 'choice' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_is(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)))$c$, i);
        WHEN 'choices' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_holds(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)) AND spec_choices_published(p.specs -> ($20 -> %1$s ->> 'key')::text, ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'options'))::text[]))$c$, i);
        WHEN 'yes' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_is(($20 -> %1$s ->> 'key')::text, '[true, "true"]'::jsonb)))$c$, i);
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
  'listProperties) at fixed parameter numbers, gated by the two policies'' arms with the caller bound; a yes, a choice '
  'and a multiChoice as a containment of the answer (0494). Reads nothing; the owner''s only.';

-- As 0493 left it: nobody but the owner.
REVOKE ALL ON FUNCTION property_board_sql(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid)
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

CREATE OR REPLACE FUNCTION property_map_pins(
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
  p_west         float8      DEFAULT NULL,
  p_south        float8      DEFAULT NULL,
  p_east         float8      DEFAULT NULL,
  p_north        float8      DEFAULT NULL,
  p_limit        integer     DEFAULT 501,
  p_floors       integer     DEFAULT NULL,
  p_spec         jsonb       DEFAULT NULL)
RETURNS TABLE (
  id uuid, slug text, lng float8, lat float8, title text, price numeric, price_negotiable boolean,
  property_type text, offer_type text, offer_group text, city_id smallint, district_id integer,
  district_raw text, cover_image text)
-- `jit = off`, as 0480 measured it.
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET jit = off ROWS 501 AS $fn$
DECLARE
  w text := '';
BEGIN
  -- The cap is G3's (PIN_LIMIT 500, read +1 to know `truncated`); a caller cannot widen it.
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 501 THEN
    RAISE EXCEPTION 'property_map_pins: limit must be 1..501, not %', p_limit USING ERRCODE = '22023';
  END IF;
  -- A viewport is all four corners or none (parseBbox has already refused an inverted or foreign box).
  IF num_nulls(p_west, p_south, p_east, p_north) NOT IN (0, 4) THEN
    RAISE EXCEPTION 'property_map_pins: a viewport needs all four corners' USING ERRCODE = '22023';
  END IF;
  IF p_west IS NOT NULL THEN
    w := w || $c$ AND p.location <@ box(point($14, $15), point($16, $17))$c$;
  END IF;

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

  -- The type's own questions (0490). At most twelve (core's SPEC_FILTER_MAX), each an object the API built; anything
  -- else is a caller's bug. A yes, a choice and a multiChoice are a containment of the answer (0494), as G1's are.
  IF p_spec IS NOT NULL THEN
    IF jsonb_typeof(p_spec) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'property_map_pins: spec must be an array of filters' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(p_spec) NOT BETWEEN 1 AND 12 THEN
      RAISE EXCEPTION 'property_map_pins: spec takes 1..12 filters, not %', jsonb_array_length(p_spec)
        USING ERRCODE = '22023';
    END IF;
    FOR i IN 0 .. jsonb_array_length(p_spec) - 1 LOOP
      IF jsonb_typeof(p_spec -> i -> 'key') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'property_map_pins: spec filter % names no key', i USING ERRCODE = '22023';
      END IF;
      -- A choice's options are text: core sends the declared ones. One that is not would be matched as itself (5 as
      -- the number 5) where 0490's clause matched its text (the string "5"), so it is refused, never answered otherwise.
      IF p_spec -> i ->> 'op' IN ('choice', 'choices') THEN
        IF jsonb_typeof(p_spec -> i -> 'values') IS DISTINCT FROM 'array' THEN
          RAISE EXCEPTION 'property_map_pins: spec filter % lists no options', i
            USING ERRCODE = '22023', CONSTRAINT = 'spec_options_not_a_list';
        END IF;
        IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_spec -> i -> 'values') AS x WHERE jsonb_typeof(x) <> 'string') THEN
          RAISE EXCEPTION 'property_map_pins: spec filter % lists an option that is not text', i
            USING ERRCODE = '22023', CONSTRAINT = 'spec_option_not_text';
        END IF;
      END IF;
      CASE p_spec -> i ->> 'op'
        WHEN 'choice' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_is(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)))$c$, i);
        WHEN 'choices' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_holds(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)) AND spec_choices_published(p.specs -> ($20 -> %1$s ->> 'key')::text, ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'options'))::text[]))$c$, i);
        WHEN 'yes' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_is(($20 -> %1$s ->> 'key')::text, '[true, "true"]'::jsonb)))$c$, i);
        WHEN 'between' THEN
          w := w || format($c$ AND (spec_number(p.specs -> ($20 -> %1$s ->> 'key')::text) BETWEEN ($20 -> %1$s ->> 'lo')::numeric AND ($20 -> %1$s ->> 'hi')::numeric)$c$, i);
        ELSE
          RAISE EXCEPTION 'property_map_pins: no such spec filter: %', p_spec -> i ->> 'op' USING ERRCODE = '22023';
      END CASE;
    END LOOP;
  END IF;

  -- Planned on every call with these values (EXECUTE), as the owner, so the statistics are read.
  RETURN QUERY EXECUTE
    $q$SELECT p.id, p.slug, p.location[0], p.location[1], p.title, p.price, p.price_negotiable,
              p.property_type, p.offer_type, p.offer_group, p.city_id, p.district_id, p.district_raw,
              (SELECT i.url FROM property_images i WHERE i.property_id = p.id ORDER BY i.ordinal LIMIT 1)
         FROM properties_live p
        WHERE p.location IS NOT NULL AND account_is_live(p.owner_id)$q$
    || w ||
    $q$ ORDER BY p.posted_at DESC, p.id DESC LIMIT $18$q$
  USING p_offer_group, p_type, p_types, p_city, p_region, p_district, p_price_min, p_price_max,
        p_area_min, p_area_max, p_posted_after, p_rooms, p_baths, p_west, p_south, p_east, p_north, p_limit,
        p_floors, p_spec;
END $fn$;

COMMENT ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb) IS
  'G3 only (core/property-pins.ts): the public map''s live pins with the board''s filters, read as the owner so the '
  'planner has the statistics (0480; the type''s own questions and floors from 0490, a yes, a choice and a '
  'multiChoice as a containment of the answer from 0494). Gate = properties_live AND account_is_live AND a coordinate.';

-- REPLACING A DEFINER REVOKES ITS GRANTS: bootstrap.sql's event trigger (mokawlon_functions_not_public) takes EXECUTE
-- from the app and the worker on every CREATE FUNCTION of a definer, OR REPLACE included. So 0490's grants, again.
REVOKE ALL ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb) TO mokawlon_app;
