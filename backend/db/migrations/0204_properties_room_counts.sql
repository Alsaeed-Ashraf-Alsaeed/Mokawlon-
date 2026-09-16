-- منصة مقاولون — a property's room counts become columns: typed, filterable, and
-- read one way.
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- ## Why
--
-- The website's property card prints «٣ غرف · ٢ دورات مياه · ١٨٠ م²», and its
-- board filters by rooms and bathrooms. Both read `specs`: free-form jsonb, written
-- verbatim from Firestore under a CHECK that asks only for an object of at most 40
-- keys. So a value under `rooms` may be the number 3, the text "3", "٣", or a
-- sentence — and `backend/core/src/properties.ts` refused to filter on it, because
-- `(specs->>'rooms')::int` raises on the first row that is not a numeral, and
-- guarding with `jsonb_typeof` silently drops the rest. It filed the honest fix as
-- a decision: typed columns for the handful worth filtering. This is that.
--
-- Four: `rooms`, `bedrooms`, `bathrooms`, `floors` — exactly the four the card's
-- scan line reads. Nothing else in `specs` is promoted.
--
-- ## THE READING, AGREED BEFORE IT WAS WRITTEN
--
-- A count is a POSITIVE WHOLE NUMBER. Digits may be Arabic-Indic or Persian
-- (`ar_digits`); spaces, tabs, newlines and no-break spaces around the text are
-- trimmed; anything else states no count, and the column is NULL. Zero is no
-- count too: the card never showed one. `test/spec-count-cases.json` is the
-- reading written out, case by case with the reason for each, and it is ONE table
-- for both boards — this function runs it, and the website's reading of Firestore
-- runs the same file (batch 5b-ii) — so the two cannot disagree on a value
-- neither side chose. (`mokawlon-e6`, who asked for one predicate in both places.)
--
-- Where that differs from the website's old reading, `asNum`, the difference is
-- declared rather than discovered (`mokawlon-3a`): "٣" now counts 3 where it read
-- none; the TEXT "0x10" and "1e2" now read none where they read 16 and 100; a
-- fraction such as 2.5, and `true`, now read none where they showed 2.5 and 1.
-- No production row has been counted for any of these — no session may read the
-- export — so the numbers arrive with `diff_boards`, which lists these classes as
-- expected differences and prints how many rows each one moved.
--
-- ## plpgsql, NOT sql — SO CORRECTNESS DOES NOT REST ON THE PLANNER'S ORDER
--
-- The natural body is a CASE over `jsonb_typeof` that casts the text to int only
-- once it is known to be digits. A `LANGUAGE sql` function can be inlined, and
-- Postgres documents that constant subexpressions may then be evaluated at plan
-- time regardless of the CASE around them, so a constant argument could raise
-- "invalid input syntax for type integer" from a branch that would never run.
-- MEASURED, and it is narrower than that: the sql form of this exact body, run
-- over all 43 cases written into the query as literals, raised nothing — the
-- regular expression sits before the cast in the same AND, and the planner
-- simplifies an AND's arguments in order and stops at the first constant false.
-- That order is an implementation detail, not a promise. plpgsql plans each
-- statement when it is reached, and here the text is never cast until a regular
-- expression has extracted digits from it — so no path meets a non-numeral,
-- whatever order anything is simplified in.
--
-- `public.ar_digits` is named with its schema because a plpgsql body resolves
-- names against the CALLER's search_path when it runs, and this runs inside every
-- write to `properties`.
--
-- ## A CHANGE TO THIS FUNCTION IS A NEW MIGRATION THAT REWRITES THE COLUMNS
--
-- Postgres does not recompute a STORED column when the function under it changes.
-- Measured by `mokawlon-2f` on this exact shape: after CREATE OR REPLACE on the
-- parser, untouched rows kept the old reading, updated and new rows took the new
-- one, and nothing signalled the mix — the board would be computed by two
-- functions, row by row. So never replace `spec_count` in place: a new migration
-- that changes it must rewrite all four columns in the same transaction, and
-- `schema-audit`'s generated-column test (with rows from `0204`'s test) is what
-- goes red when that is forgotten.
--
-- `ADD COLUMN … STORED` rewrites the whole table under ACCESS EXCLUSIVE (2f
-- measured the relfilenode change). No box exists yet, so today that costs a
-- from-empty build nothing; on a populated database it is a write outage for the
-- length of the rewrite, and that is the moment to read this sentence.
--
-- ## THE PUBLISH TRIGGER'S LIST, WHICH THESE COLUMNS MUST JOIN
--
-- `trg_properties_publish` decides "the owner edited the content" by comparing the
-- whole row, NEW against OLD, minus a list of columns that are not the owner's
-- doing. MEASURED on Postgres 18.6: inside a BEFORE UPDATE trigger, a STORED
-- generated column reads NULL in NEW while OLD holds its stored value — so an
-- update touching only an exempt column still compares as different. Without these
-- four on the list, every update to a property with a room count would send it back
-- to pending: pausing it, a moderator's approval included, so it could never be
-- approved at all. `search`, the table's other generated column, has been on the
-- list since 0080 for the same reason. The owner's edit is still seen — through
-- `specs`, which is not exempt.
--
-- ## GRANTED COLUMN BY COLUMN, TO THE TWO ROLES THAT READ THIS TABLE
--
-- `mokawlon_app` has no table-level SELECT on `properties`: it holds 42 of the 45
-- columns one by one (measured), and a column added later is granted to nobody. A
-- read through `properties_live`, a security_invoker view, then fails with
-- "permission denied for table" — or, worse, succeeds, if the view has lost
-- security_invoker (below). `mokawlon_ro` holds its own 42; a room count is not a
-- way to reach anyone, so analytics reads it too. `mokawlon_worker` reads nothing
-- on this table and gets nothing. (`mokawlon-2f` measured both traps before this
-- was written.)
--
-- ## THE VIEW IS REPLACED WITH ITS WITH CLAUSE, OR IT STOPS APPLYING ROW SECURITY
--
-- CREATE OR REPLACE VIEW without `WITH (security_invoker = true)` resets the option
-- — and the view then checks the OWNER's privileges, so an app read of an
-- ungranted column SUCCEEDS: the obvious test, "the app can read rooms through the
-- view", goes green BECAUSE the barrier fell. The option is restated here; the query
-- is 0080's, clause for clause (its explanatory comments stay in 0080, where the
-- reasons live — and the replaced trigger body likewise matched the database's,
-- md5 for md5, before these four names were added to its list); and the new
-- columns are appended at the end, the only place CREATE OR REPLACE VIEW may add
-- them. `0204`'s test reads the option back from the catalogue AFTER the replace.
--
-- ## NO INDEX
--
-- No index without a query: the board's rooms and bathrooms filters are written in
-- 5b-iii, and their plan is measured then, on a non-degenerate fixture.

-- Up Migration

CREATE FUNCTION spec_count(v jsonb) RETURNS smallint
LANGUAGE plpgsql IMMUTABLE PARALLEL SAFE AS $$
DECLARE
  n numeric;
  digits text;
BEGIN
  IF jsonb_typeof(v) = 'number' THEN
    n := v::numeric;
    IF n = trunc(n) AND n BETWEEN 1 AND 32767 THEN
      RETURN n::smallint;
    END IF;
  ELSIF jsonb_typeof(v) = 'string' THEN
    digits := substring(btrim(public.ar_digits(v #>> '{}'), E' \t\r\n' || U&'\00A0')
                        FROM '^[0-9]{1,5}$');
    IF digits IS NOT NULL AND digits::integer BETWEEN 1 AND 32767 THEN
      RETURN digits::integer::smallint;
    END IF;
  END IF;
  RETURN NULL;
END $$;

COMMENT ON FUNCTION spec_count(jsonb) IS
  'A room count read from a specs value: a positive whole number, Arabic-Indic or Persian '
  'digits folded, surrounding spaces trimmed; NULL for anything else. Written out case by '
  'case in backend/db/test/spec-count-cases.json. Never replace in place — see 0204.';

ALTER TABLE properties
  ADD COLUMN rooms     smallint GENERATED ALWAYS AS (spec_count(specs -> 'rooms')) STORED,
  ADD COLUMN bedrooms  smallint GENERATED ALWAYS AS (spec_count(specs -> 'bedrooms')) STORED,
  ADD COLUMN bathrooms smallint GENERATED ALWAYS AS (spec_count(specs -> 'bathrooms')) STORED,
  ADD COLUMN floors    smallint GENERATED ALWAYS AS (spec_count(specs -> 'floors')) STORED;

GRANT SELECT (rooms, bedrooms, bathrooms, floors) ON properties TO mokawlon_app, mokawlon_ro;

CREATE OR REPLACE VIEW properties_live WITH (security_invoker = true) AS
  SELECT p.id, p.owner_id, p.slug, p.title, p.description, p.contact_phone,
         p.advertiser_role, p.property_type, p.offer_type, p.offer_group,
         p.city_id, p.region_id, p.district_id, p.district_raw, p.location,
         p.location_url, p.national_address, p.area, p.price, p.price_negotiable,
         p.specs, p.ad_license_number, p.ad_license_expiry, p.fal_license_number,
         p.extra_license_number, p.has_disputes, p.rights_notes, p.status,
         p.deal_status, p.is_active,
         p.posted_at, p.legacy_date_text, p.expires_at, p.updated_at, p.deleted_at,
         p.licence_retired_at, p.licence_retired_expiry,
         p.rooms, p.bedrooms, p.bathrooms, p.floors
    FROM properties p
   WHERE p.status = 'approved'
     AND p.is_active
     AND p.deal_status <> 'closed'
     AND p.deleted_at IS NULL
     AND (p.expires_at IS NULL OR p.expires_at > now())
     AND (p.offer_group = 'wanted'
          OR (p.ad_license_expiry IS NOT NULL
              AND p.ad_license_expiry > (now() AT TIME ZONE 'Asia/Riyadh')::date))
     AND p.owner_visible;

CREATE OR REPLACE FUNCTION trg_properties_publish() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF app_is_etl() THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'an advertisement is published for review, not approved'
        USING ERRCODE = '23514';
    END IF;
  ELSE
    -- Switching a lapsed advertisement back on.
    IF NEW.is_active AND NOT OLD.is_active AND NEW.offer_group <> 'wanted'
       AND (NEW.ad_license_expiry IS NULL
            OR NEW.ad_license_expiry <= (now() AT TIME ZONE 'Asia/Riyadh')::date) THEN
      RAISE EXCEPTION 'the advertisement licence has lapsed; renew it before reactivating'
        USING ERRCODE = '23514';
    END IF;
    -- Any edit to the CONTENT goes back for review. Three groups do not
    -- count as content and each is here for its own reason: the owner's own
    -- switches (pausing, marking it reserved), the counters and derived
    -- columns, and — the one that is easy to miss — the moderation fields
    -- themselves. Leaving those in the comparison means the act of approving an
    -- advertisement reads as an edit and resets it to pending, so nothing can
    -- ever be approved at all.
    --
    -- The GENERATED columns are on the list because a BEFORE trigger sees them
    -- as NULL in NEW (measured, 0204): left in, they differ from OLD on every
    -- update. An owner's edit to the counts is still seen, through `specs`.
    IF (to_jsonb(NEW) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors')
       IS DISTINCT FROM
       (to_jsonb(OLD) - 'is_active' - 'deal_status' - 'updated_at' - 'search'
                      - 'status' - 'review_note' - 'reviewed_at' - 'reviewed_by'
                      - 'expires_at' - 'licence_retired_at' - 'licence_retired_expiry'
                      - 'deleted_at' - 'owner_visible'
                      - 'rooms' - 'bedrooms' - 'bathrooms' - 'floors') THEN
      NEW.status := 'pending';
      NEW.review_note := '';
      NEW.reviewed_at := NULL;
      NEW.reviewed_by := NULL;
    END IF;
  END IF;
  RETURN NEW;
END $$;
