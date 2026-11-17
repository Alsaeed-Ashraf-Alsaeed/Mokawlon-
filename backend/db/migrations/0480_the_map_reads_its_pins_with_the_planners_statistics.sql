-- منصة مقاولون — G3, the map's pins, is read by a SECURITY DEFINER function, so the planner chooses its plan with the
-- table's statistics (owner, 17 Nov 2026: «fix it, performance and speed and smoothness are very important»).
--
-- ## Why the read was slow, measured
--
-- 40,000 live adverts (a vacuumed, analysed copy, `updated_at` spread), LIMIT 501, the whole statement — the cover
-- photo's lookup included (2,004 of the new figures are that: four pages for each of 501 pins):
--
--     sale, and                     G3 as mokawlon_app (RLS)          this function
--     no other filter               73,010 buffers   158 ms           3,030   21 ms   properties_strip
--     district                      52,526            52 ms           2,640   22 ms   properties_board_dist
--     a small viewport (bbox)       70,186           122 ms           1,503   10 ms   properties_geo
--     the last two days             46,542            29 ms           2,551   18 ms
--     area >= 800                   72,526           122 ms           2,893   18 ms
--
-- (Every old plan: a full walk of `properties_history_published` and a top-N sort.)
--
-- Under row security Postgres reads a column's statistics only through a LEAKPROOF operator (the relation carries
-- security quals, so `acl_ok` is false). `enum_eq`/`enum_ne` are not leakproof, so every `status`/`deal_status`
-- conjunct is costed at the default selectivity, and `properties_history_published` — the moderators' history index,
-- whose predicate is three such conjuncts — is estimated at ONE row for 28,000. A full walk of it then looks free, and
-- the pins read top-N sorts the whole offer group off it instead of reading the newest 501 off `properties_board`.
-- G1 escapes only because its LIMIT is at most 50. And `point <@ box` (`on_pb`) is not leakproof either, so the
-- viewport never reached `properties_geo` (property-pins.ts's header, measured twice).
--
-- ## Why a function, and not an owner-rights view
--
-- 0190's rule is that every view runs as its caller, with no exceptions, and `0190_rls.test.mjs` holds it: an
-- owner-rights view would need `security_barrier` to keep a caller's predicate above its own — and a barrier is
-- exactly the security qual that loses the statistics again. 0190 met the same choice over `moderation_bars` and took
-- a definer function, «the gate is a statement in the body, so there is nothing for a caller's predicate to be
-- pushed underneath». This is that shape: the caller passes VALUES, never SQL; the gate and every clause are text in
-- this body; the values are bound with USING, never interpolated.
--
-- ## The gate: exactly what an anonymous reader sees through properties_live
--
-- `properties_live`'s own predicate (read here as the owner, so its conjuncts apply as written and no policy is added)
-- AND the public arm of `properties_board` — `status = 'approved' AND account_is_live(owner_id)`; `status` is already
-- in the view — AND a coordinate. The policy's two other arms are dropped on purpose: the map is public, so a
-- signed-in owner whose account is suspended does not see their own pin there, and a moderator sees what the public
-- sees. `api/test/property-pins.db.test.ts` holds the set equal to the app role's anonymous read, one row per hidden state.
--
-- ## The filters are G1's, clause for clause
--
-- `boardFilterWhere` (core/properties.ts) writes the board's filters for G1; each clause below is its output, text
-- for text, with the parameter numbers this function binds. `api/test/property-pins.db.test.ts` renders `boardFilterWhere` and finds
-- every clause in this body, so a filter that changes meaning in G1 reds until this function is replaced to match.
-- `types` given and empty is `false`, as there: a group with no type keys matches nothing.
--
-- ## The columns: a pin's, and no more
--
-- id, slug, the coordinate, title, price, price_negotiable, the three type columns, city, district, the district as
-- typed, the cover photo — the fields PIN_COLLECTION_SCHEMA names. Never contact_phone, owner_id, national_address or
-- any licence number.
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
  p_limit        integer     DEFAULT 501)
RETURNS TABLE (
  id uuid, slug text, lng float8, lat float8, title text, price numeric, price_negotiable boolean,
  property_type text, offer_type text, offer_group text, city_id smallint, district_id integer,
  district_raw text, cover_image text)
-- `jit = off`: a plan costed past jit_above_cost (a rare filter walking the offer group) spent more compiling than
-- running — rooms >= 6 and price <= 900k with nothing matching, 36–144 ms with JIT, 20 ms without, at 40,000.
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
        p_area_min, p_area_max, p_posted_after, p_rooms, p_baths, p_west, p_south, p_east, p_north, p_limit;
END $fn$;

COMMENT ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer) IS
  'G3 only (core/property-pins.ts): the public map''s live pins with the board''s filters, read as the owner so the '
  'planner has the statistics (0480). Gate = properties_live AND account_is_live AND a coordinate.';

REVOKE ALL ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer)
  FROM PUBLIC, mokawlon_worker, mokawlon_ro;
GRANT EXECUTE ON FUNCTION property_map_pins(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, float8, float8, float8, float8, integer) TO mokawlon_app;
