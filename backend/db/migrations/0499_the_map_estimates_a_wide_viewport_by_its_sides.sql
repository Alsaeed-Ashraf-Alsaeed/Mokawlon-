-- منصة مقاولون — The map estimates a wide viewport by its two sides: the box's longitudes and latitudes, each with its own statistics, so a filter with its own index is read through it when the box holds few of the filter's matches.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHAT CHANGES. property_map_pins (G3: the public map's live pins with the board's filters, at most 501) writes a
-- viewport that holds many pins as `p.location <@@ box(...)` (0495): the box as a filter, estimated by neqsel as
-- keeping 99.5% of the rows, so the statement is planned as the map without a viewport. Since 0496 the filters' newest
-- 2 x limit rows (c) are read first, and with the box estimated as almost everything, c walks a filter's slice newest
-- first: for a sale from 900,000 in Jeddah's box, it walked most of the Kingdom's sale adverts to find the 583 of the
-- filter's 3,600 matches that the box holds, where the price index reads the 3,600.
--
-- Now:
--   the corners are put in order first, least and greatest, as box() puts them (NaN the greatest). Every read of the
--     box was already through box(), which orders them itself, so nothing that read them changes;
--   a wide box is written with its two sides as well: `AND p.location[0] BETWEEN $14 AND $16 AND p.location[1]
--     BETWEEN $15 AND $17`. Every point inside the box is within both, for every box and every point (on_pb compares
--     exactly, and a NaN corner holds nothing), so the rows are the same rows and only the estimate moves;
--   properties_map_lng and properties_map_lat are statistics on location[0] and location[1], so the planner reads each
--     side from a histogram of the pins and sees how much of the Kingdom the box holds;
--   ANALYZE, so they exist from this migration on, as 0208's did.
-- A narrow box is read through properties_geo as before; nothing else in the statement changes.
--
-- MEASURED on 74,150 adverts (pfields/b4b7/, the function as the API calls it, against 0496's):
--   at the app's limit (501), 30 filters x 7 viewports: a sale from 900,000 in Jeddah's box 25,174 buffers -> 4,692,
--   in Riyadh's 13,700 -> 4,918; villas for rent in Jeddah's box with floors >= 3 23,174 -> 7,733, furnished 21,673 ->
--   6,530, a pool 17,816 -> 5,848; the worst of the 30 in Jeddah's box 25,174 -> 10,573, in Riyadh's 13,700 -> 9,461.
--   No viewport, the Kingdom's, Abha's, a district's and a block's read what they read (not wide, or the whole Kingdom).
--   No case at 501 reads more.
--   840 cases (those, and at limits 50, 2 and 1): the same pins in the same order as 0496's map, and again with 860 of
--   the 1,500 gas answers planted to be refused; 1,843,716 buffers -> 1,476,444 over the 840.
--
-- WHAT THIS DOES NOT FIX.
--   The planner takes a box's two sides as independent, and a city whose longitudes and latitudes hold no other city
--   is estimated at its share of each, multiplied: Abha's box (2,080 pins) at 41. Where such a box is wide, at the
--   smaller limits a client may ask for (the app asks 500), the planner reads the filter's own index, or the whole
--   table, where 0496 walked the newest: of the 630 cases at 50, 2 and 1, 33 read more, at most 4,569 buffers where
--   0496 read 2,730 (every pin in Abha's box at 50, the table read in order); 28 read less, the most 31,823 -> 1,305
--   (villas for rent with gas in Abha's box at 50). No client sends a viewport today.
--   A range nobody's answer falls in still reads the type's slice once without a viewport (0496's note).
--
-- WHO READS IT: core/src/property-pins.ts (G3), for the API's /api/v1/properties/pins and the site's map in-process.
-- Tested by db/test/0499_the_map_estimates_a_wide_viewport_by_its_sides.test.mjs; db/test/0495's pin of the two
-- viewport reads holds the new text.

-- Up Migration

-- The two sides of a wide viewport, as property_map_pins writes them (0499). Nothing else filters on a coordinate.
CREATE STATISTICS properties_map_lng ON (location[0]) FROM properties;
CREATE STATISTICS properties_map_lat ON (location[1]) FROM properties;

COMMENT ON STATISTICS properties_map_lng IS
  'property_map_pins'' wide viewport (0499): the longitudes, so p.location[0] BETWEEN west AND east is estimated from '
  'the pins.';
COMMENT ON STATISTICS properties_map_lat IS
  'property_map_pins'' wide viewport (0499): the latitudes, so p.location[1] BETWEEN south AND north is estimated from '
  'the pins.';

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
  -- 0496: the gates, asked only of the newest rows the filters (w) give.
  g text := '';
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
    -- 0499: the corners in order, as box() puts them (NaN the greatest), so the two sides below are the box's own.
    SELECT least(p_west, p_east), least(p_south, p_north), greatest(p_west, p_east), greatest(p_south, p_north)
      INTO p_west, p_south, p_east, p_north;
    -- 0495: a box that holds few pins is read through properties_geo; one that holds many, newest first with the box
    -- as a filter. `<@@` is `<@` (the same function, on_pb) estimated as removing almost nothing, which no index
    -- answers, so the statement is planned as the map without a viewport. The pins are the same either way.
    -- 0499: with its two sides, which every point in the box is within, each estimated from its own statistics
    -- (properties_map_lng, properties_map_lat), so the planner sees how much of the Kingdom the box holds.
    IF property_map_viewport_is_wide(p_west, p_south, p_east, p_north, p_limit) THEN
      w := w || $c$ AND p.location OPERATOR(public.<@@) box(point($14, $15), point($16, $17))
                     AND p.location[0] BETWEEN $14 AND $16 AND p.location[1] BETWEEN $15 AND $17$c$;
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
    w := w || $c$ AND greatest(p.rooms, p.bedrooms) >= $12$c$;
    g := g || $c$ AND greatest((SELECT p.rooms FROM spec_fields f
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
    w := w || $c$ AND p.bathrooms >= $13$c$;
    g := g || $c$ AND (SELECT p.bathrooms FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'bathrooms'
              AND (f.min_value IS NULL OR p.bathrooms >= f.min_value)
              AND (f.max_value IS NULL OR p.bathrooms <= f.max_value)) >= $13$c$;
  END IF;
  IF p_floors IS NOT NULL THEN
    w := w || $c$ AND p.floors >= $19$c$;
    g := g || $c$ AND (SELECT p.floors FROM spec_fields f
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
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_holds(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)))$c$, i);
          g := g || format($c$ AND spec_choices_published(p.specs -> ($20 -> %1$s ->> 'key')::text, ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'options'))::text[])$c$, i);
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
  -- 0496: c is the filters' newest 2 x limit rows, filled only as far as it is read; the first arm asks the gates of
  -- them in order; the second, reached only when the first is short, reads on after c's last row when c was full
  -- (the gates refused more than half). No outer ORDER BY: the arms come out in order, and a sort or a merge would
  -- start the second arm at once.
  RETURN QUERY EXECUTE
    $q$WITH c AS MATERIALIZED (
         SELECT p.* FROM properties_live p
          WHERE p.location IS NOT NULL$q$ || w || $q$
          ORDER BY p.posted_at DESC, p.id DESC LIMIT 2 * $18)
       SELECT * FROM (
         (SELECT p.id, p.slug, p.location[0], p.location[1], p.title, p.price, p.price_negotiable,
              p.property_type, p.offer_type, p.offer_group, p.city_id, p.district_id, p.district_raw,
              (SELECT i.url FROM property_images i WHERE i.property_id = p.id ORDER BY i.ordinal LIMIT 1)
            FROM c p
           WHERE account_is_live(p.owner_id)$q$ || g || $q$
          ORDER BY p.posted_at DESC, p.id DESC)
         UNION ALL
         (SELECT p.id, p.slug, p.location[0], p.location[1], p.title, p.price, p.price_negotiable,
              p.property_type, p.offer_type, p.offer_group, p.city_id, p.district_id, p.district_raw,
              (SELECT i.url FROM property_images i WHERE i.property_id = p.id ORDER BY i.ordinal LIMIT 1)
            FROM properties_live p
           WHERE p.location IS NOT NULL AND account_is_live(p.owner_id)$q$ || w || g || $q$
             AND (SELECT count(*) FROM c) = 2 * $18
             AND (p.posted_at, p.id) < (SELECT q.posted_at, q.id FROM c q ORDER BY q.posted_at, q.id LIMIT 1)
           ORDER BY p.posted_at DESC, p.id DESC)
       ) u
       LIMIT $18$q$
  USING p_offer_group, p_type, p_types, p_city, p_region, p_district, p_price_min, p_price_max,
        p_area_min, p_area_max, p_posted_after, p_rooms, p_baths, p_west, p_south, p_east, p_north, p_limit,
        p_floors, p_spec;
END $fn$;

COMMENT ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb) IS
  'G3 only (core/property-pins.ts): the public map''s live pins with the board''s filters, read as the owner so the '
  'planner has the statistics (0480; the type''s own questions and floors from 0490, a yes, a choice and a '
  'multiChoice as a containment of the answer from 0494, a viewport that holds many pins read newest first from '
  '0495, the gates asked of the filters'' newest rows only from 0496, a wide viewport with its two sides from 0499). '
  'Gate = properties_live AND account_is_live AND a coordinate.';

-- REPLACING A DEFINER REVOKES ITS GRANTS: bootstrap.sql's event trigger (mokawlon_functions_not_public) takes EXECUTE
-- from the app and the worker on every CREATE FUNCTION of a definer, OR REPLACE included. So 0494's grants, again.
REVOKE ALL ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer, integer, jsonb) TO mokawlon_app;

-- So the statistics exist from this migration on, rather than from whenever autovacuum next reaches the table (0208).
ANALYZE properties;
