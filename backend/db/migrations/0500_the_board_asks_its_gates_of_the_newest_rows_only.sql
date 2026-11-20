-- منصة مقاولون — The board asks its gates of the first adverts only: the filters' first twice-the-page adverts in the page's order are read first, the owner's and the type's checks are asked of them in order, and only a page they leave short reads on.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- pfields batch 4b-8: the board's half of what 0496 did for the map.
--
-- WHAT CHANGES. property_board_sql (G1's statement, which property_board_page runs as the owner, 0493) wrote one
-- statement: the filters and the gates together, in the page's order, LIMIT the page. The gates are the policy's
-- account_is_live(owner) (a definer the planner cannot see into, so it guesses a third), a type's declared bounds for
-- rooms, baths and floors (a sub-select per row) and a multiChoice's published options (a function per row). They pass
-- almost every advert. But the planner, guessing for each and reading a type's answers at the whole table's frequency,
-- expected few matches, so it read every match through a bitmap, asked the gates of each, and sorted: villas for rent
-- with central gas asked account_is_live and the options of 1,500 adverts for a page of 21.
--
-- Now it is one statement in three parts, as 0496 wrote the map's:
--   c, a MATERIALIZED CTE: the filters alone (the board's, the type's questions as containments, the caller's blocks,
--     the cursor), in the page's order, LIMIT 2 x the page. A CTE is filled only as far as it is read, so the walk
--     stops where the page is full;
--   the first arm: c's rows in order, the gates asked of each, until the page is full;
--   the second arm, reached only when the first is short: when c held 2 x the page (the gates refused more than half
--     of it), 0494's statement, text for text, over the adverts c did not hold. Every order ends in the id, so those
--     are the adverts after c's last row in all four orders, which `p.id <> ALL (c)` says without a keyset for the
--     price orders' unpriced tail. Its count reads c, already read; when c held fewer, there was nothing more to read
--     and its scan never starts.
-- No outer ORDER BY, on purpose: the first arm's rows all come before c's last row and the second arm's all after it,
-- so the two come out in order; an ORDER BY would start the second arm at once (a merge reads each arm's first row).
-- c asks no part of the gate: properties_live holds approved adverts only, so what the policy adds there is the owner's
-- account, the caller's own adverts and a moderator, and the first arm asks it whole.
--
-- MEASURED on 74,150 adverts (pfields/b4b8/: property_board_page as the API calls it, a page of 20 read as 21, warm,
-- the median of 25 to 60 calls, a guest unless said):
--   villas for rent with central gas (a multiChoice, 1 in 20): 5,933 buffers / 13.9 ms -> 419 / 1.7; oldest first
--   5,557 / 13.9 -> 3,633 / 2.6; cheapest first 5,560 / 14.1 -> 405 / 1.6; dearest first 5,557 / 13.8 -> 838 / 1.8;
--   gas and a pool 7,546 / 13.8 -> 849 / 3.2; gas, signed in as an owner 5,946 / 14.0 -> 443 / 1.7.
--   Rooms >= 12, which no villa has: 30,586 / 8.7 -> 2,334 / 6.4.
--   What it costs: the common pages (every advert, an offer, a type, a pool, furnished, a street 20-30 wide, rooms,
--   baths, floors, a price bound) read the same buffers and take 0.4-0.6 ms more at the median (rent 0.78 -> 1.30 ms):
--   the planning of c and of the second arm.
--   Every page the same as 0494's: 1,200 cases (25 filters x the four orders x a guest, a caller who blocked three
--   advertisers, an owner and an elevated moderator x pages of 20, 2 and 1, three pages each by the cursor core mints,
--   whole rows compared), with nothing planted and again with each of: answers the options gate refuses, half the
--   owners suspended and one in ten deleted (their adverts kept visible), the villa's declared bounds tightened, and
--   all three at once.
--
-- WHAT THIS DOES NOT FIX.
--   When the gates refuse more than half of c, the second arm reads as 0494's statement read, after re-reading c's
--   adverts (2 x the page at most) to pass them over.
--   A range nobody's answer falls in still reads the type's slice once: a computed number has no index (a street
--   200-300 wide: 30,586 buffers / 19.4 ms both ways; batch 4b-9).
--   The website's board (core listProperties under row security, in-process) is unchanged: a site test pins its text,
--   and moving it to property_board_page is the site lane's (.git/mokawlon-2a/site-phase2/CATCH-UP.md).
--
-- WHO READS IT: property_board_page (0493) runs it, for core's propertyBoardPage (the API's G1, the app's board).
-- Replaced in place with the same signature; it is no definer, so no grant is taken by the replace, and 0494's REVOKE
-- is written again below. Tested by db/test/0500_the_board_asks_its_gates_of_the_newest_rows_only.test.mjs; and
-- api/test/property-board-page.db.test.ts holds the second arm to listProperties text for text, c and the first arm to
-- the second arm's clauses, and the plans.

-- Up Migration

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
  w     text := '';   -- the filters: c reads with them
  g     text := '';   -- the gates: the first arm asks them of c's rows
  a     text := '';   -- every clause as listProperties writes it, in its order: the second arm's
  k     text;
  ord   text;
  cols  text;
  cur   text := '';   -- the cursor's arm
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
  a := w;
  -- Rooms, baths and floors: the plain bound is a filter; the same bound on the value the type declares (a sub-select
  -- of spec_fields per advert) is a gate. The second arm reads both, as listProperties writes them.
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
    a := a || $c$ AND greatest(p.rooms, p.bedrooms) >= $12$c$ || $c$ AND greatest((SELECT p.rooms FROM spec_fields f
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
    a := a || $c$ AND p.bathrooms >= $13 AND (SELECT p.bathrooms FROM spec_fields f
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
    a := a || $c$ AND p.floors >= $19 AND (SELECT p.floors FROM spec_fields f
            WHERE f.catalogue = 'property' AND f.owner_key = p.property_type
              AND f.key = 'floors'
              AND (f.min_value IS NULL OR p.floors >= f.min_value)
              AND (f.max_value IS NULL OR p.floors <= f.max_value)) >= $19$c$;
  END IF;

  -- The type's own questions (0490), as property_map_pins reads them: filter i of $20, at most twelve. A yes, a choice
  -- and a multiChoice are a containment of the answer (0494), which the statistics on specs estimate and its index
  -- can answer; the helpers are IMMUTABLE, so the planner turns them into the array while it plans. A multiChoice's
  -- published options (spec_choices_published) are a gate.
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
          a := a || format($c$ AND (p.specs @> ANY(spec_answer_is(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)))$c$, i);
        WHEN 'choices' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_holds(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)))$c$, i);
          g := g || format($c$ AND spec_choices_published(p.specs -> ($20 -> %1$s ->> 'key')::text, ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'options'))::text[])$c$, i);
          a := a || format($c$ AND (p.specs @> ANY(spec_answer_holds(($20 -> %1$s ->> 'key')::text, ($20 -> %1$s -> 'values')::jsonb)) AND spec_choices_published(p.specs -> ($20 -> %1$s ->> 'key')::text, ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> 'options'))::text[]))$c$, i);
        WHEN 'yes' THEN
          w := w || format($c$ AND (p.specs @> ANY(spec_answer_is(($20 -> %1$s ->> 'key')::text, '[true, "true"]'::jsonb)))$c$, i);
          a := a || format($c$ AND (p.specs @> ANY(spec_answer_is(($20 -> %1$s ->> 'key')::text, '[true, "true"]'::jsonb)))$c$, i);
        WHEN 'between' THEN
          w := w || format($c$ AND (spec_number(p.specs -> ($20 -> %1$s ->> 'key')::text) BETWEEN ($20 -> %1$s ->> 'lo')::numeric AND ($20 -> %1$s ->> 'hi')::numeric)$c$, i);
          a := a || format($c$ AND (spec_number(p.specs -> ($20 -> %1$s ->> 'key')::text) BETWEEN ($20 -> %1$s ->> 'lo')::numeric AND ($20 -> %1$s ->> 'hi')::numeric)$c$, i);
        ELSE
          RAISE EXCEPTION 'property_board_sql: no such spec filter: %', p_spec -> i ->> 'op' USING ERRCODE = '22023';
      END CASE;
    END LOOP;
  END IF;

  -- The caller's own blocks (W-8a), with the caller bound once ($16): NULL for a guest, so nothing is left out.
  w := w || $c$ AND NOT EXISTS (SELECT 1 FROM blocks bl
                           WHERE bl.blocker_id = $16 AND bl.blocked_id = p.owner_id)$c$;
  a := a || $c$ AND NOT EXISTS (SELECT 1 FROM blocks bl
                           WHERE bl.blocker_id = $16 AND bl.blocked_id = p.owner_id)$c$;

  -- The keyset (core's cursor arms). A date order's key is never NULL (posted_at is NOT NULL); a price order's NULL key
  -- is the unpriced tail. A filter, for c and the second arm alike.
  IF p_cursor_id IS NOT NULL THEN
    IF k = 'p.posted_at' THEN
      IF p_cursor_key IS NULL THEN
        RAISE EXCEPTION 'property_board_sql: a date order''s cursor has a key' USING ERRCODE = '22023';
      END IF;
      cur := CASE p_sort WHEN 'oldest' THEN $c$ AND (p.posted_at, p.id) > ($14::timestamptz, $15::uuid)$c$
                         ELSE $c$ AND (p.posted_at, p.id) < ($14::timestamptz, $15::uuid)$c$ END;
    ELSIF p_cursor_key IS NULL THEN
      cur := $c$ AND p.price IS NULL AND p.id < $15::uuid$c$;
    ELSE
      cur := CASE p_sort WHEN 'priceAsc' THEN $c$ AND (p.price > $14::numeric
                   OR (p.price = $14::numeric AND p.id < $15::uuid)
                   OR p.price IS NULL)$c$ ELSE $c$ AND (p.price < $14::numeric
                   OR (p.price = $14::numeric AND p.id < $15::uuid)
                   OR p.price IS NULL)$c$ END;
    END IF;
    w := w || cur;
    a := a || cur;
  ELSIF p_cursor_key IS NOT NULL THEN
    RAISE EXCEPTION 'property_board_sql: a cursor''s key needs its id' USING ERRCODE = '22023';
  END IF;

  -- CARD_COLUMNS (core/properties.ts) text for text, its comment left out, then the order's key as text.
  cols := $q$SELECT p.id, p.slug, p.title, p.description, p.property_type,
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
    || ', ' || k || '::text AS sort_key';

  -- 0500: c is the filters' first 2 x limit adverts in the page's order, filled only as far as it is read; the first
  -- arm asks the gates of them in order; the second, reached only when the first is short, is 0494's statement, the
  -- gate in front, over the adverts c did not hold, and only when c was full (the gates refused more than half). The
  -- adverts c did not hold are the ones after its last, since every order ends in the id. No outer ORDER BY: the
  -- first arm's rows all come before c's last row and the second's all after it, so the two come out in order; an
  -- ORDER BY would start the second arm at once (a merge reads each arm's first row).
  RETURN $q$WITH c AS MATERIALIZED (
         SELECT p.* FROM properties_live p
          WHERE true$q$ || w || $q$
          ORDER BY $q$ || ord || $q$ LIMIT 2 * $18)
       SELECT * FROM (
         ($q$ || cols || $q$
            FROM c p
           WHERE ((p.status = 'approved' AND account_is_live(p.owner_id)) OR p.owner_id = $16 OR $17)$q$ || g || $q$
           ORDER BY $q$ || ord || $q$)
         UNION ALL
         ($q$ || cols || $q$ FROM properties_live p
      WHERE ((p.status = 'approved' AND account_is_live(p.owner_id)) OR p.owner_id = $16 OR $17)$q$ || a || $q$
             AND (SELECT count(*) FROM c) = 2 * $18
             AND p.id <> ALL (SELECT q.id FROM c q)
           ORDER BY $q$ || ord || $q$)
       ) u
       LIMIT $18$q$;
END $fn$;

COMMENT ON FUNCTION property_board_sql(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid) IS
  'G1''s statement as text, for property_board_page to run and its test to plan (0493): G1''s own (core '
  'listProperties) at fixed parameter numbers, gated by the two policies'' arms with the caller bound; a yes, a choice '
  'and a multiChoice as a containment of the answer (0494); the gates asked of the filters'' first 2 x limit adverts '
  'only, the one statement over the rest when they refuse more than half (0500). Reads nothing; the owner''s only.';

-- As 0493 left it: nobody but the owner.
REVOKE ALL ON FUNCTION property_board_sql(text, text, text[], integer, integer, integer, numeric, numeric, numeric,
  numeric, timestamptz, integer, integer, integer, jsonb, text, text, uuid)
  FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;
