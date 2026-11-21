-- منصة مقاولون — A number range is read through its own index: the board and the map find «a street at least 40 m wide» from an index on the answer, when few adverts hold such an answer, instead of reading the type's whole slice to find none.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHAT CHANGES. The owner's «fix both» (20 Nov), the second of the two: a number filter (`between`, a type's own
-- integer or decimal question inside its declared range, 0490) is `spec_number(p.specs -> key) BETWEEN lo AND hi`, an
-- expression no index held, so a range few adverts reach read the type's slice in the page's order to the end: villas
-- for rent with a street no answer reaches, every one of the 30,150. Now:
--   one B-tree on (property_type, spec_number(specs -> key)) for each number the app's drawer filters by (kTypeFilters,
--     mobile-app/lib/data/properties/type_filters.dart: the «at least» and «at most» chips, the four counts aside, which
--     have columns and filters of their own): nine. The statement text does not change. The board (property_board_sql,
--     0500), the map (property_map_pins, 0499) and core's listProperties write the clause as before, the planner folds
--     the bound key into the expression, and the index is the same expression;
--   EVERY ROW, NOT A PARTIAL INDEX: the planner never reads a partial index's statistics («partial indexes probably
--     don't reflect whole-relation statistics», selfuncs.c), and the statistics ANALYZE keeps on an index's expression are
--     what tell it whether a range holds a few adverts (read them from here, then sort) or many (walk the page's order and
--     stop when it is full). Measured with the indexes partial: every range read from the index, villas for rent with
--     any street 11,346 buffers where the walk reads 25. A statistics object on the expression instead costs every plan
--     that reads properties 0.012 ms, each (it is rebuilt, the function inlined, at every plan);
--   spec_number returns NULL where numeric cannot hold the string, instead of raising: more than 131,072 digits before
--     the point (leading zeros aside) or 16,383 after it. Every index below reads spec_number on every save, so a raise
--     would refuse the save. The API writes a number answer as a JSON number inside its range (filterValues), so such a
--     string is only ever an old one kept as it was loaded; the board's filter raised on it until now. Every other value
--     reads as it read;
--   ANALYZE, so the statistics exist from this migration on.
--
-- MEASURED on 74,150 adverts (.git/mokawlon-2a/pfields/b4b9/, mk-pg-pfields4b; 30,150 villas for rent, each with a street
-- 10 to 49 m wide; the prototype as these nine; warm, the median of 25 calls, a guest):
--   the board (property_board_page as the API calls it, a page of 20 read as 21), villas for rent with a street of
--     50 m or more, which none has: 30,592 buffers / 25.9 ms -> 17 / 1.6; oldest first 30,592 -> 17; cheapest first
--     26,089 -> 97; dearest first 25,996 -> 21;
--   a street of 48 m or more (1 villa in 20), 45 (1 in 8), 40 (1 in 4), 20 to 30, 10 or more (every villa): the walk as
--     before, the same buffers (3,890; 2,984; 2,130; 437; 417);
--   the map (property_map_pins, 500 pins read as 501), a street of 50 m or more: the Kingdom 2,332 buffers / 16.3 ms ->
--     15 / 1.2, Riyadh's box 2,640 / 12.3 -> 323 / 1.7; 45 or more 5,839 / 23.5 -> 4,522 / 9.1; 10 or more 5,839 / 35.5 ->
--     4,030 / 6.1 (the planner now knows every villa matches).
--
-- WHAT IT COSTS. Each plan of a statement that reads properties: 0.013 to 0.035 ms (the median of 300 plans, three
-- rounds interleaved with the nine and without them: an advert by id 0.134 -> 0.163 ms, the villas for rent page 0.145
-- -> 0.179, an owner's adverts 0.026 -> 0.039). A whole board call with no number filter about 0.05 ms more (rent 1.43
-- -> 1.52 ms), with a range every villa is in about 0.2 (1.83 -> 2.00: the index's path is costed too); the map with no
-- filter 5.01 -> 5.31 ms. An advert's save: 3 to 7 microseconds (an update of 2,000 villas at once, 59.9 -> 63.1 us
-- each; changing the street width 69.0 -> 76.3). Disk: 2.5 MB an index at 74,150 adverts, an entry for every row.
--
-- WHAT THIS DOES NOT FIX.
--   The site's in-process board (core listProperties as mokawlon_app, under row security). There the planner may not read
--     a numeric statistic, numeric comparisons not being leakproof, and with one present it estimates a BETWEEN at one row
--     (each side as half the answered rows, so the two together as none): villas for rent with any street range now
--     read every villa, 550 -> 93,232 buffers. It is the same misreading the site has today for a price range (villas for
--     rent priced 1,000 to 5,000,000: one row estimated, 93,232 buffers, with or without this migration), and the same
--     fix: the site reads the board through core's propertyBoardPage, as the API does (site-phase2/CATCH-UP.md).
--   A number question the drawer does not offer: the API takes any declared number, and those walk as before.
--
-- WHO READS IT: the board (core propertyBoardPage -> property_board_page -> property_board_sql) and the map (core
-- propertyPins -> property_map_pins), for the API and the site's map. Tested by
-- db/test/0502_a_number_range_is_read_through_its_own_index.test.mjs; schema-audit pins spec_number as a function an
-- index keeps, so a new body must REINDEX these nine.

-- Up Migration

CREATE OR REPLACE FUNCTION spec_number(v jsonb) RETURNS numeric
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE jsonb_typeof(v)
    WHEN 'number' THEN v::numeric
    -- JavaScript's trim() strips exactly these: TAB LF VT FF CR, the space, U+00A0, U+1680, U+2000–U+200A, U+2028,
    -- U+2029, U+202F, U+205F, U+3000 and U+FEFF. Not U+200B (zero-width space) and not U+0085.
    WHEN 'string' THEN CASE
      WHEN (v #>> '{}') ~ (E'^[\t\n\u000b\f\r                  　﻿]*'
                        || E'-?[0-9]+([.][0-9]+)?'
                        || E'[\t\n\u000b\f\r                  　﻿]*$')
       -- 0502: and numeric holds it: at most 131,072 digits before the point once its leading zeros are gone, and 16,383
       -- after it. A string past either reads as no number, where the cast would raise. The shape above makes the first
       -- run of digits the part before the point, and the run after a point the part after it.
       AND length(ltrim(substring(v #>> '{}' FROM '[0-9]+'), '0')) <= 131072
       AND coalesce(length(substring(v #>> '{}' FROM '[.]([0-9]+)')), 0) <= 16383
      THEN btrim(v #>> '{}', E'\t\n\u000b\f\r                  　﻿')::numeric
    END
  END
$$;

COMMENT ON FUNCTION spec_number(jsonb) IS
  'A number read from a specs value as G5 publishes it (filterValues): a JSON number, or an ASCII numeric string after '
  'JavaScript''s trim(); NULL for anything else, and for a string numeric cannot hold (0502). The declared range is the '
  'caller''s to apply. Cases: backend/db/test/spec-number-cases.json (0490). The properties_number_* indexes keep what it '
  'reads (0502): a new body must REINDEX them.';

-- The board's and the map's number filter, `spec_number(p.specs -> key) BETWEEN lo AND hi` beside `p.property_type = t`
-- (core's specFilterClause for G1, property_board_sql and property_map_pins), one index for each number the app's drawer
-- offers as chips, and the types that offer it.
-- A residential building: «عدد الشقق» at least 4, 8, 12, 20.
CREATE INDEX properties_number_apartments_count ON properties (property_type, (spec_number(specs -> 'apartmentsCount')));
-- A bed space: beds in the room at most 2, 3, 4.
CREATE INDEX properties_number_beds_in_room ON properties (property_type, (spec_number(specs -> 'bedsInRoom')));
-- A rest house, a chalet, worker housing, a camp, a wedding hall: at least so many people.
CREATE INDEX properties_number_capacity ON properties (property_type, (spec_number(specs -> 'capacity')));
-- A parking: at least so many cars.
CREATE INDEX properties_number_cars_count ON properties (property_type, (spec_number(specs -> 'carsCount')));
-- A warehouse, a factory: a ceiling at least 6, 8, 10, 12 m high.
CREATE INDEX properties_number_ceiling_height ON properties (property_type, (spec_number(specs -> 'ceilingHeight')));
-- An apartment, a floor: on the ground floor, or at most the 1st, 2nd, 3rd, 5th.
CREATE INDEX properties_number_floor_number ON properties (property_type, (spec_number(specs -> 'floorNumber')));
-- A villa, a palace, a duplex, a townhouse, a traditional house, a residential or commercial building, a tower, the
-- lands: a street at least 10, 15, 20, 30, 40 m wide.
CREATE INDEX properties_number_street_width ON properties (property_type, (spec_number(specs -> 'streetWidth')));
-- A villa, a palace, a duplex, a townhouse, the lands: on at least 2, 3, 4 streets.
CREATE INDEX properties_number_streets_count ON properties (property_type, (spec_number(specs -> 'streetsCount')));
-- A camp: at least 2, 4, 6, 10 tents.
CREATE INDEX properties_number_tents_count ON properties (property_type, (spec_number(specs -> 'tentsCount')));

COMMENT ON INDEX properties_number_apartments_count IS 'The board''s and the map''s apartmentsCount range (0502).';
COMMENT ON INDEX properties_number_beds_in_room IS 'The board''s and the map''s bedsInRoom range (0502).';
COMMENT ON INDEX properties_number_capacity IS 'The board''s and the map''s capacity range (0502).';
COMMENT ON INDEX properties_number_cars_count IS 'The board''s and the map''s carsCount range (0502).';
COMMENT ON INDEX properties_number_ceiling_height IS 'The board''s and the map''s ceilingHeight range (0502).';
COMMENT ON INDEX properties_number_floor_number IS 'The board''s and the map''s floorNumber range (0502).';
COMMENT ON INDEX properties_number_street_width IS 'The board''s and the map''s streetWidth range (0502).';
COMMENT ON INDEX properties_number_streets_count IS 'The board''s and the map''s streetsCount range (0502).';
COMMENT ON INDEX properties_number_tents_count IS 'The board''s and the map''s tentsCount range (0502).';

-- So the planner has each index's statistics from this migration on, rather than from whenever autovacuum next reaches
-- the table (0208, 0499).
ANALYZE properties;
