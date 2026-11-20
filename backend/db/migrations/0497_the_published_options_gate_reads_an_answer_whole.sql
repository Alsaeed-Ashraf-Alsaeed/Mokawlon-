-- منصة مقاولون — The published-options gate reads an answer whole: spec_choices_published asks no sub-select, so the map and the board pay under a third of what they paid for it on every advert they ask it of, and every answer is the same.
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- WHAT CHANGES. spec_choices_published(v, options) (0490) is the gate a multiChoice filter asks of each advert it
-- finds: the answer is published (G5) when it is a non-empty list of text, each one of the field's options or a
-- written «أخرى» (spec_other_answer), and at most one is not an option. 0490 wrote it as two sub-selects over the
-- list's elements (a NOT EXISTS and a count), so every call ran two small queries: 7-8 µs an advert, which the map
-- (G3) and the board (G1) pay on every advert a multiChoice filter finds.
--
-- Now it reads the list whole. `v - options` (jsonb's `-` with a text[]) is the answer without the elements that are
-- one of the options; the answer is published when that is empty, or when it is one element, a written «أخرى».
-- No sub-select: 2.2 µs an advert where the options are a sub-select of the caller (the map's and the board's own
-- statements), and where they are a value the planner holds (core's listProperties, `$n::text[]`, which the site's
-- board calls in-process) the planner writes the gate into the statement itself.
--
-- THE SAME ANSWER FOR EVERY INPUT. Two kinds of options this form cannot take whole: a list of more than one dimension
-- (jsonb's `-` refuses it) and a list holding a NULL (0490's `= ANY` lets every text answer through then). No caller
-- builds either (the map and the board build the list from a JSON list's text; core from the catalogue's options),
-- and both are handed to 0490's reading, kept word for word as spec_choices_published_each. `options @> options` is
-- false exactly when the list holds a NULL, whatever its shape. Everything else is the form above: shown the same as
-- 0490's over 148,485 pairs (every answer the fixture holds under any key, and written edge cases, against every option
-- list the catalogue declares, each with one option dropped, and the odd lists): no pair differs.
--
-- MEASURED on 74,150 adverts (pfields/b4b6/), warm, as the API and the site call them:
--   the map, villas for rent with gas (a multiChoice option 1 in 20 villas hold), limit 501: 9.8 -> 7.2 ms; at 50:
--   1.7 -> 1.5 ms; the board through property_board_page, its first page of the same: 21.4 -> 14.5 ms; the site's
--   in-process board (listProperties): 2.1-2.5 -> 1.5-2.1 ms. The same pins in the same order over 840 map cases
--   (30 filters x 7 viewports x limits 501, 50, 2, 1), and again with 860 of the 1,500 gas answers planted to be
--   refused (an unpublished option, two written «أخرى», one of 101 letters, a number); the same three board pages
--   for four filters and orders, through both doors.
--
-- WHO READS IT: property_map_pins (0496) and property_board_sql (0494) write it into their statements; core's
-- listProperties (backend/core/src/properties.ts) writes it into G1's. None of their text changes.
-- Tested by db/test/0497_the_published_options_gate_reads_an_answer_whole.test.mjs, and still by 0490's
-- spec-choices-cases.json.

-- Up Migration

-- 0490's reading, word for word, for the two kinds of options the new form cannot take whole.
CREATE FUNCTION spec_choices_published_each(v jsonb, options text[]) RETURNS boolean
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

COMMENT ON FUNCTION spec_choices_published_each(jsonb, text[]) IS
  'spec_choices_published as 0490 wrote it, element by element. spec_choices_published hands it the options it cannot '
  'read whole (more than one dimension, or a NULL among them), which no caller builds (0497).';

CREATE OR REPLACE FUNCTION spec_choices_published(v jsonb, options text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN options IS NULL OR jsonb_typeof(v) IS DISTINCT FROM 'array' THEN false
    WHEN jsonb_array_length(v) = 0 THEN false
    WHEN array_ndims(options) > 1 OR NOT options @> options THEN public.spec_choices_published_each(v, options)
    -- The one element left must be a written «أخرى»; a number, a list or an object left there is refused by the same
    -- test, as no JSON text of one begins «أخرى: ».
    ELSE CASE jsonb_array_length(v - options)
      WHEN 0 THEN true
      WHEN 1 THEN public.spec_other_answer((v - options) ->> 0)
      ELSE false
    END
  END
$$;

COMMENT ON FUNCTION spec_choices_published(jsonb, text[]) IS
  'Whether a multiChoice answer is published by G5 (filterValues with «أخرى» allowed): a non-empty array, every element '
  'one of options or a written «أخرى», at most one of those. Cases: backend/db/test/spec-choices-cases.json (0490). '
  'Read whole, with no sub-select (0497): the answer less its options is empty, or one written «أخرى».';
