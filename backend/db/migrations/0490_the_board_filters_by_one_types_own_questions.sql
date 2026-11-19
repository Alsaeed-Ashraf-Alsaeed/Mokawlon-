-- Up Migration
-- منصة مقاولون — 0490: the board and the map filter by the questions of the ONE type picked (pfields batch 4; the
-- owner, 19 Nov 2026, first-hand: «this will affect the filters in all the properties so that now the user will pick a
-- room in the filters so the filters should show the filters that are linked to that type only»).
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## What a filter may match: exactly what the advert's page publishes
--
-- G5 publishes a `specs` answer only through `filterValues` (core/spec-filter.ts): a declared key, a value of the
-- declared kind, a number inside the declared range, a choice among the declared options. A filter that matched the
-- STORED value instead would answer questions about what the page hides — and the range is the case that matters: a
-- phone typed into «عدد دورات المياه» is a ten-digit number the page drops for being out of range, and a «≥ N» filter
-- without the range would let anyone bisect it out digit by digit. So each reader below is the SQL twin of one arm of
-- `filterValues`, written out case by case in a table both sides run:
--
--   spec_number            the integer/decimal arm: a JSON number, or a numeric string after JavaScript's trim().
--                          Magnitude is the declared range's job: every filter binds the range (the API refuses a
--                          number question whose range is open, and measured on 19 Nov none is).
--                          Cases: backend/db/test/spec-number-cases.json.
--   spec_other_answer      `otherAnswer`: a written «أخرى: …», 1–100 UTF-16 units after the trim, no control,
--                          bidi or invisible character.
--   spec_choices_published the multiChoice arm: a non-empty array, every element a declared option or a written
--                          «أخرى», at most one of those. Cases: backend/db/test/spec-choices-cases.json.
--
-- A `choice` needs no reader: the filter's values are declared options, and a stored string equal to one is
-- published. A `boolean` publishes JSON true and the string "true", which is what the clause tests. The four counts
-- (rooms, bedrooms, bathrooms, floors) are not read here at all: they have their own columns (0204, 0209) and their
-- own filters, and `floors` joins `rooms` and `baths` below.
--
-- ## The map takes the same filters, clause for clause
--
-- `property_map_pins` (0480) is replaced, not overloaded: two functions under one name would make every positional
-- call ambiguous, and `api/test/property-pins.db.test.ts` holds that there is ONE. The gate, the columns and every
-- clause 0480 wrote are unchanged; two arguments are added at the END, so every existing parameter keeps its number:
-- `p_floors` ($19), and `p_spec` ($20), the type's filters as the API checked them against the catalogue —
-- `[{"key","op","values"|"options"|"lo"|"hi"}]`. The caller passes VALUES: each clause below is text in this body,
-- the item's position is spliced as an integer, and the key and its values are read from $20 inside the statement.
-- `boardFilterWhere`'s spec clauses (core/properties.ts) are these templates rendered for G1, and the parity test
-- renders them and finds each one here.
--
-- What the function does NOT re-check is what the API already holds: that the key is declared by the type and is not
-- text, that the values are its options, that lo/hi lie inside its range. `mokawlon_app` reads `specs` through
-- `properties_live` already, so nothing a caller passes here reaches more than that role can read.
--
-- ## Measured, 19 Nov 2026: 50,000 live adverts, 6,000 of them villas for rent, warm, as mokawlon_app
--
-- No index is added: a spec filter is a Filter on the type's own slice of `properties_board_type`, so it costs what
-- that slice costs, and a GIN index over `specs` would serve containment, which none of these clauses is.
--
--     villas for rent, and            G3, this function (501 pins)       G1 (16 cards), under row security
--     no other filter                  4,018 buffers   13 ms              404 buffers    1.5 ms  properties_board_type
--     furnished (1 in 3)              10,252           58 ms           23,310            96 ms  ┐
--     pool (2 in 5)                   11,452           54 ms           23,710           133 ms  │ properties_history_
--     streetWidth >= 30 (1 in 2)      13,252           56 ms           21,311           104 ms  │ published, every
--     utilities has gas (1 in 20)      4,348           19 ms           21,311            92 ms  │ approved row walked
--     a value nobody has               2,248            4 ms           20,974           117 ms  ┘ and sorted
--
-- THE G1 COLUMN IS NOT THIS MIGRATION'S, and it is the same trap 0480 took the map out of. Every G1 filter that
-- narrows the type's slice flips the board to the moderators' history index under row security, the filters that
-- were already there included, on the same fixture and role: price <= 300,000 21,311 buffers / 66 ms, area >= 500
-- 21,311 / 95 ms, rooms >= 3 51,311 / 118 ms, rooms >= 3 with no type 145,511 / 203 ms. The same statements as
-- the owner, with the statistics: 269–365 buffers, ~0.2 ms, on the board's own indexes. Recorded in
-- .git/mokawlon-2a/pfields/b4explain/; G1's fix is its own change (a read with the statistics, as 0480 did here).

CREATE FUNCTION spec_number(v jsonb) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE jsonb_typeof(v)
    WHEN 'number' THEN v::numeric
    -- JavaScript's trim() strips exactly these: TAB LF VT FF CR, the space, U+00A0, U+1680, U+2000–U+200A, U+2028,
    -- U+2029, U+202F, U+205F, U+3000 and U+FEFF. Not U+200B (zero-width space) and not U+0085.
    WHEN 'string' THEN CASE
      WHEN (v #>> '{}') ~ (E'^[\t\n\u000b\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*'
                        || E'-?[0-9]+([.][0-9]+)?'
                        || E'[\t\n\u000b\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$')
      THEN btrim(v #>> '{}', E'\t\n\u000b\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff')::numeric
    END
  END
$$;

COMMENT ON FUNCTION spec_number(jsonb) IS
  'A number read from a specs value as G5 publishes it (filterValues): a JSON number, or an ASCII numeric string after '
  'JavaScript''s trim(); NULL for anything else. The declared range is the caller''s to apply. Cases: '
  'backend/db/test/spec-number-cases.json (0490).';

CREATE FUNCTION spec_other_answer(a text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN a IS NULL OR left(a, 6) <> 'أخرى: ' THEN false
    ELSE (SELECT char_length(t) + char_length(regexp_replace(t, E'[\u0001-\uffff]', '', 'g')) BETWEEN 1 AND 100
                 AND t !~ E'[\u0001-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]'
            FROM btrim(substr(a, 7), E'\t\n\u000b\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff') AS t)
  END
$$;

COMMENT ON FUNCTION spec_other_answer(text) IS
  'Whether a value is a written «أخرى: …» answer as otherAnswer (core/spec-filter.ts) accepts it: the exact prefix, '
  '1 to 100 UTF-16 units after the trim, no control, bidi or invisible character (0490).';

CREATE FUNCTION spec_choices_published(v jsonb, options text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN options IS NULL OR jsonb_typeof(v) IS DISTINCT FROM 'array' THEN false
    WHEN jsonb_array_length(v) = 0 THEN false
    ELSE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) AS x
                      WHERE jsonb_typeof(x) <> 'string'
                         OR NOT ((x #>> '{}') = ANY(options) OR public.spec_other_answer(x #>> '{}')))
     AND (SELECT count(*) FROM jsonb_array_elements_text(v) AS x WHERE NOT x = ANY(options)) <= 1
  END
$$;

COMMENT ON FUNCTION spec_choices_published(jsonb, text[]) IS
  'Whether a multiChoice answer is published by G5 (filterValues with «أخرى» allowed): a non-empty array, every element '
  'one of options or a written «أخرى», at most one of those. Cases: backend/db/test/spec-choices-cases.json (0490).';

DROP FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric, numeric,
  timestamptz, integer, integer, float8, float8, float8, float8, integer);

CREATE FUNCTION property_map_pins(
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
  -- else is a caller's bug.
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
  'planner has the statistics (0480; the type''s own questions and floors from 0490). Gate = properties_live AND '
  'account_is_live AND a coordinate.';

REVOKE ALL ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb) TO mokawlon_app;
