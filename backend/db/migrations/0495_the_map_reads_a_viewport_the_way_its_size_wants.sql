-- منصة مقاولون — The map reads a viewport the way its size wants: through the box's index when the box holds few pins, newest first with the box as a filter when it holds many.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- pfields batch 4b-4. G3 (core/property-pins.ts) reads through property_map_pins (0480, 0490, 0494), planned as the
-- owner. Its viewport, `p.location <@ box(...)`, is estimated by contsel at a fixed 0.1% of the table whatever the box,
-- so every viewport was read through the GiST properties_geo: every live pin inside it, each owner checked, then sorted
-- for the newest 501. A box over a city or the Kingdom read all of them: 228,807 buffers / 381 ms for every pin over
-- the Kingdom at 74,150 adverts, where the map without a viewport reads 4,013 / 4 ms. No client sends a viewport today
-- (the app and the site read the newest 500 with no bbox), so this bounds what one request to the public endpoint can
-- be made to cost, and is ready for a map that loads by viewport.
--
-- ## What changes
--
-- * `property_map_viewport_is_wide(w, s, e, n, limit)` (new, the owner's only) counts the box's live pins through
--   properties_geo alone, an index-only read of at most `cap` entries, and says whether the box holds `cap` or more.
-- * `property_map_viewport_cap(limit, pins)` (new, the owner's only) is that cap, where the two reads cost the same:
--   through the GiST a box costs about its pins, read in order with the box as a filter about limit x (every pin) /
--   (the box's pins), and the two are equal at sqrt(limit x every pin), never less than the limit. Every pin is the
--   GiST's own row count (pg_class.reltuples): 6,096 at 74,150 adverts and a limit of 501; at today's tens of adverts
--   the cap is the limit, so every box is read as it was.
-- * `<@@` (new) is `<@` for a point and a box: the same function, on_pb, with another estimate (neqsel's 0.995) and
--   no operator class, so no index answers it. Written for a box that holds many pins, it plans the statement as the
--   map without a viewport (newest first, through the board's indexes) with the box as a filter.
-- * `property_map_pins` writes `<@` under the cap and `<@@` at it. Nothing else in it changes.
--
-- The pins are the same either way: `<@` and `<@@` call one function on the same arguments, so the two statements ask
-- one question and differ only in their plans. 99 viewports x filters at a limit of 501, and 198 more at 50 and 2 as
-- the app, gave the same pins in the same order through 0494's function and this one (pfields/b4b4/compare-*.out).
--
-- ## Measured (pfields/b4b4/, warm, the function as the API calls it)
--
-- 74,150 live adverts moved into ten city clusters, each type in its own mix of them (fixture-cities.sql); limit 501.
--
--     viewport (its pins), filter                 0494                         0495
--     the Kingdom (74,150), every pin             228,859 buffers  366 ms      4,123 buffers  5 ms
--     Riyadh (29,129), every pin                   93,386          145 ms      4,839          4 ms
--     Jeddah (12,535), every pin                   43,101           66 ms      6,440          4 ms
--     the Kingdom, villas for rent                 96,859          204 ms      4,114          8 ms
--     Riyadh, villas for rent                      51,095           82 ms      4,588          4 ms
--     the Kingdom / Riyadh, a pool                 40,316 / 21,352  64 / 33    4,623 / 6,120  4 / 4
--     Jeddah, a pool / furnished                    6,298 / 5,791    8 / 7    17,127 / 20,763 8 / 9   the two that read more
--     Abha (2,080), a district (1,099), a block (16), an empty box (2): read through the GiST as before, plus the
--     count's 4-21 buffers.
--     the worst of the 99: 228,859 buffers / 366 ms -> 20,763 / 9 ms (furnished over Jeddah). At limits 50 and 2, as the
--     app: 227,055 / 368 ms -> 9,323 / 3 ms.
--
-- ## What this does not fix
--
-- * A box crowded with other adverts, where the filter's own are few: it holds more than the cap, so it is read in
--   order, and the order walks the whole filtered slice to find the few. Measured with 7,000 apartments for sale packed
--   into a 4 km box that holds 41 villas for rent (adversarial.mjs, rolled back): villas for rent 961 buffers / 2 ms ->
--   34,186 / 10 ms, every advert for rent 1,570 / 2 ms -> 54,874 / 20 ms (apartments for sale 23,285 / 44 ms -> 7,443 /
--   4 ms). The cost is bounded by the filtered slice read once, as the map without a viewport is for a filter nothing
--   matches; 0494's was bounded by the box.
-- * The map without a viewport, the path the app takes: at a limit of 501 some filters are estimated far below what
--   matches (account_is_live at a third, a type's answer at the whole table's frequency) and read every match to sort
--   them: a street width range 29,000 buffers / 65 ms, floors >= 3 64,418 / 70 ms, a sale price from 900,000 13,653 /
--   20 ms; furnished 5,037 / 4 ms or 34,275 / 54 ms, by which sample the statistics drew. The next batch.
-- * The count reads the visibility map: a page that is not all-visible costs a heap visit, so up to `cap` of them.
--
-- ## Who reads it
--
-- Only property_map_pins calls property_map_viewport_is_wide, which alone calls property_map_viewport_cap; all three run
-- as the owner. Replacing the definer revokes its grants (bootstrap.sql's event trigger), so the app's is written again
-- below, as 0494 wrote it. db/test/0495_the_map_reads_a_viewport_the_way_its_size_wants.test.mjs holds the operator,
-- the cap, the count, the two viewport templates in the map's body and the pins; api/test/property-pins.db.test.ts
-- still holds the map's filters to G1's text.

-- Up Migration

-- `<@` for a point and a box (on_pb, the function `<@` calls), estimated as removing almost nothing and answered by no
-- index: what the map writes for a viewport that holds many pins, so its statement is planned as the map without one.
CREATE OPERATOR public.<@@ (FUNCTION = on_pb, LEFTARG = point, RIGHTARG = box, RESTRICT = neqsel);

COMMENT ON OPERATOR public.<@@ (point, box) IS
  'point <@ box with the same function (on_pb) for property_map_pins'' wide viewport (0495): estimated by neqsel at '
  '0.995 and in no operator class, so the statement is planned as the map without a viewport, the box a filter.';

-- From how many of a box's live pins the map reads it in order (0495). Through the GiST a box costs about its pins;
-- read in order with the box as a filter, about p_limit x (every pin) / (the box's pins). The two are equal at
-- sqrt(p_limit x every pin): the cap, never less than the limit.
CREATE FUNCTION property_map_viewport_cap(p_limit integer, p_pins float8) RETURNS bigint
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT greatest(p_limit, ceil(sqrt(p_limit::float8 * greatest(p_pins, 0))))::bigint
$$;

COMMENT ON FUNCTION property_map_viewport_cap(integer, float8) IS
  'property_map_pins'' viewport (0495): greatest(limit, ceil(sqrt(limit x pins))), where reading a box through its '
  'index and reading in order with the box as a filter cost the same; pins is every live pin (properties_geo''s rows).';

REVOKE ALL ON FUNCTION property_map_viewport_cap(integer, float8) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;

-- Whether a viewport holds so many live pins that reading it in order is the cheaper read (0495).
CREATE FUNCTION property_map_viewport_is_wide(p_west float8, p_south float8, p_east float8, p_north float8,
                                              p_limit integer)
RETURNS boolean
LANGUAGE plpgsql STABLE STRICT SET search_path = public AS $fn$
DECLARE
  -- Every pin is properties_geo's own row count, as VACUUM and ANALYZE last left it.
  cap bigint := property_map_viewport_cap(p_limit, (SELECT c.reltuples FROM pg_class c
                  WHERE c.oid = 'properties_geo'::regclass));
  n bigint;
BEGIN
  -- The box's pins through properties_geo alone: its predicate word for word, so the index answers it and an
  -- index-only read counts them, at most cap of them.
  SELECT count(*) INTO n
    FROM (SELECT 1 FROM properties p
           WHERE p.status = 'approved' AND p.is_active AND p.owner_visible AND p.deleted_at IS NULL
             AND p.location <@ box(point(p_west, p_south), point(p_east, p_north))
           LIMIT cap) s;
  RETURN n >= cap;
END $fn$;

COMMENT ON FUNCTION property_map_viewport_is_wide(float8, float8, float8, float8, integer) IS
  'property_map_pins'' viewport (0495): true when the box holds at least property_map_viewport_cap(limit, '
  'properties_geo''s reltuples) live pins, counted through properties_geo; the map then reads it newest first.';

REVOKE ALL ON FUNCTION property_map_viewport_is_wide(float8, float8, float8, float8, integer)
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
    -- 0495: a box that holds few pins is read through properties_geo; one that holds many, newest first with the box
    -- as a filter. `<@@` is `<@` (the same function, on_pb) estimated as removing almost nothing, which no index
    -- answers, so the statement is planned as the map without a viewport. The pins are the same either way.
    IF property_map_viewport_is_wide(p_west, p_south, p_east, p_north, p_limit) THEN
      w := w || $c$ AND p.location OPERATOR(public.<@@) box(point($14, $15), point($16, $17))$c$;
    ELSE
      w := w || $c$ AND p.location <@ box(point($14, $15), point($16, $17))$c$;
    END IF;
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
  'multiChoice as a containment of the answer from 0494, a viewport that holds many pins read newest first from '
  '0495). Gate = properties_live AND account_is_live AND a coordinate.';

-- REPLACING A DEFINER REVOKES ITS GRANTS: bootstrap.sql's event trigger (mokawlon_functions_not_public) takes EXECUTE
-- from the app and the worker on every CREATE FUNCTION of a definer, OR REPLACE included. So 0494's grants, again.
REVOKE ALL ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb) TO mokawlon_app;
