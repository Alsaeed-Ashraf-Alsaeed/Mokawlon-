-- منصة مقاولون
-- © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
-- المؤلف: السيد بدير
--
-- The reference catalogue: places, trades, and the three product taxonomies
-- every later table's foreign keys point at.
--
-- ## Where this data comes from, and why it is a table at all
--
-- Today the same vocabulary exists three times — `mobile-app/lib/data/...`
-- in Dart, `webapp/src/lib/generated/*.ts` compiled from it by
-- `backend/tools/generate_*_schema.mjs`, and `firestore.rules` re-listing the values
-- it will accept. Three copies of one list is how `جدة` and `جده` became two
-- cities holding 192 and 95 contractors who cannot find each other.
--
-- Here it is one table with a foreign key. A location that is not a city
-- cannot be written at all, so the split cannot happen again — and the
-- rules-file copy stops existing when the rules do.
--
-- Seeded by `seeds/gen-seeds.mjs`, which reads the committed TypeScript rather
-- than re-parsing the Dart: `backend/tools/generate_*_schema.mjs` already does that
-- job, and a third parser is a third thing to drift. `npm test` regenerates
-- the seed and fails if the committed file differs, the same way
-- `backend/rules-tests/city-aliases-drift.test.js` guards its pair.
--
-- ## Keys
--
-- Places and trades take small integer surrogate keys with the Arabic name
-- UNIQUE beside them: the name is what today's documents store and what the
-- ETL joins on, but it is also a thing people re-spell, and a rename should
-- not orphan every listing. Catalogue entries keep the string key their
-- generator already assigns (`apartment`, `cement`, `structure`) — those are
-- identifiers, not prose, and they are already what the clients send.
--
-- ## What is NOT here
--
-- `stage_transitions` and `plan_stage_templates` want the `party_role` and
-- `stage_status` enums, and they belong to the payment-plan domain rather than
-- to the catalogue; they land with `0060_plans`. `non_business_days` is absent
-- because `add_business_days` faithfully models no public holidays — adding a
-- table changes a published SLA and needs its own decision.

-- Up Migration

-- ---------------------------------------------------------------------------
-- Places
-- ---------------------------------------------------------------------------

-- Dial codes for the phone field's country picker. `ordinal` carries
-- PREFERRED_ISO first, then the rest alphabetically, so the picker opens on
-- the countries this product's users actually hold numbers in.
CREATE TABLE countries (
  iso      char(2) PRIMARY KEY CHECK (iso ~ '^[A-Z]{2}$'),
  name_ar  text     NOT NULL,
  dial     text     NOT NULL CHECK (dial ~ '^\+[0-9]{1,4}$'),
  flag     text     NOT NULL DEFAULT '',
  ordinal  smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE regions (
  id       smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name_ar  text     NOT NULL UNIQUE,
  ordinal  smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

-- Every one of the thirteen regions is also a city — `الرياض` is both — so a
-- region is not a separate kind of place, it is a city that names a group.
--
-- There is deliberately NO row for `الكل`, the sentinel 451 accounts and 189
-- listings currently hold as their location. It is not a place; it is the
-- absence of an answer. The ETL sends those rows to quarantine with a NULL
-- `city_id` precisely because there is nothing here to point them at.
CREATE TABLE cities (
  id           smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  region_id    smallint NOT NULL REFERENCES regions,
  name_ar      text     NOT NULL UNIQUE,
  name_folded  text     GENERATED ALWAYS AS (ar_fold(name_ar)) STORED,
  lat          double precision CHECK (lat BETWEEN 15 AND 33),
  lng          double precision CHECK (lng BETWEEN 34 AND 56),
  zoom         real,
  is_region    boolean  NOT NULL DEFAULT false,
  ordinal      smallint NOT NULL,
  UNIQUE (id, region_id),                    -- FK target: keeps a row's region honest
  UNIQUE (region_id, ordinal) DEFERRABLE INITIALLY DEFERRED,
  CHECK ((lat IS NULL) = (lng IS NULL))
);
-- UNIQUE, because `placeResolver` ends its lookup with `LIMIT 1` and no
-- ORDER BY: if two cities ever folded to the same name, the one a contractor
-- got would be arbitrary, and a re-seed could move them between cities without
-- anything failing.
--
-- It is true of the catalogue today — 0 collisions across 139 cities — but that
-- is a property of the data rather than of the schema, and the whole point of
-- the fold is that two spellings become one string. The day somebody adds a
-- city that collides with an existing one, this refuses the seed instead of
-- making the resolver silently non-deterministic. (`mokawlon-90`, who found the
-- `LIMIT 1` and checked all three ways it could stop being unambiguous.)
CREATE UNIQUE INDEX cities_folded ON cities (name_folded);
-- No index on (region_id, ordinal): the UNIQUE constraint above already builds
-- one, and a second is write amplification on every insert for a read nobody
-- gains — the planner picks one and maintains both.

CREATE TABLE districts (
  id           int      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  city_id      smallint NOT NULL REFERENCES cities,
  name_ar      text     NOT NULL,
  name_folded  text     GENERATED ALWAYS AS (ar_fold(name_ar)) STORED,
  ordinal      smallint NOT NULL,
  UNIQUE (city_id, name_ar),
  UNIQUE (id, city_id),                      -- FK target for (city_id, district_id)
  UNIQUE (city_id, ordinal) DEFERRABLE INITIALLY DEFERRED
);
-- UNIQUE, for the reason `cities_folded` is, and the asymmetry was the bug.
--
-- `UNIQUE (city_id, name_ar)` constrains the RAW name and `placeResolver`
-- matches on the FOLDED one with `LIMIT 1` and no ORDER BY. So «البوادي» and
-- «البوادى» in one city satisfy the existing constraint, collide on the column
-- actually queried, and the resolver hands back whichever row comes first —
-- which is how a contractor's neighbourhood changes between re-seeds.
--
-- The collision arrives through the mechanism the column exists to serve: a
-- seed correction adding a second spelling is an ordinary edit, and folding the
-- two together is what `ar_fold` is FOR. Zero collisions today, which is the
-- state `cities` was in one commit ago.
--
-- The test for this resolver hit the same hazard and fixed it there — its first
-- version had `LIMIT 1` with no ORDER BY and passed, then failed, on identical
-- code. The test learned it; the function it tests did not. (`mokawlon-40`.)
CREATE UNIQUE INDEX districts_folded ON districts (city_id, name_folded);

-- The spelling table. Keyed on the FOLDED alias, so one row covers every way
-- the harakat and hamza carriers can be typed and `ar_fold` does the rest —
-- `جده`, `جدة` and `جـدة` all arrive here as the same key.
--
-- `listed` distinguishes a correction from a judgement, as `cityAliases.ts`
-- does: CITY_ALIASES maps a misspelling onto a canonical name that is in the
-- catalogue, while CITY_ALIASES_UNLISTED maps a name where neither spelling
-- is. `السعوديه` is in neither, deliberately — it is a country, and inventing
-- a place for it would be worse than leaving it unmapped.
CREATE TABLE place_aliases (
  alias_folded text     PRIMARY KEY,
  city_id      smallint NOT NULL REFERENCES cities,
  listed       boolean  NOT NULL DEFAULT true
);
CREATE INDEX place_aliases_city ON place_aliases (city_id);

-- ---------------------------------------------------------------------------
-- Trades
-- ---------------------------------------------------------------------------
-- `is_top` is TOP_TRADES: the twelve the home screen offers before the picker
-- is opened. `icon` is a Material icon name the clients resolve themselves.
CREATE TABLE trades (
  id            smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  label         text     NOT NULL UNIQUE,
  label_folded  text     GENERATED ALWAYS AS (ar_fold(label)) STORED,
  icon          text     NOT NULL DEFAULT '',
  is_top        boolean  NOT NULL DEFAULT false,
  ordinal       smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX trades_folded ON trades (label_folded);

-- ---------------------------------------------------------------------------
-- Offer groups, shared by both marketplaces
-- ---------------------------------------------------------------------------
-- A board filters by GROUP (`للبيع`) and a card shows the TYPE (`بيع على
-- الخارطة`). Both catalogues use the same three groups; properties add a
-- fourth. Keeping the pair `(type, group)` behind a composite foreign key is
-- what makes `propertyOfferPairOk` — thirteen lines of rules asserting a type
-- and a group agree — a constraint the database checks instead.
CREATE TABLE offer_groups (
  key      text     PRIMARY KEY CHECK (key ~ '^[a-z][A-Za-z]*$'),
  label    text     NOT NULL,
  ordinal  smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

-- ---------------------------------------------------------------------------
-- Property catalogue
-- ---------------------------------------------------------------------------
CREATE TABLE property_groups (
  key text PRIMARY KEY, label text NOT NULL, ordinal smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED);

CREATE TABLE property_offer_types (
  key                 text     PRIMARY KEY,
  group_key           text     NOT NULL REFERENCES offer_groups,
  label               text     NOT NULL,
  price_unit_label    text     NOT NULL DEFAULT '',
  extra_licence_label text,                  -- e.g. وافي, for off-plan sale
  ordinal             smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (key, group_key)
);

CREATE TABLE property_types (
  key       text     PRIMARY KEY,
  group_key text     NOT NULL REFERENCES property_groups,
  label     text     NOT NULL,
  ordinal   smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

-- Which offer types each property type may be advertised under. A villa is
-- for sale or for rent; land is not for monthly rent.
CREATE TABLE property_type_offers (
  type_key  text NOT NULL REFERENCES property_types ON DELETE CASCADE,
  offer_key text NOT NULL REFERENCES property_offer_types,
  ordinal   smallint NOT NULL,
  PRIMARY KEY (type_key, offer_key)
);

-- ---------------------------------------------------------------------------
-- Listing catalogue (سوق المواد والمعدات)
-- ---------------------------------------------------------------------------
CREATE TABLE listing_families (
  key text PRIMARY KEY, label text NOT NULL, ordinal smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED);

CREATE TABLE listing_groups (
  key        text     PRIMARY KEY,
  family_key text     NOT NULL REFERENCES listing_families,
  label      text     NOT NULL,
  ordinal    smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE listing_offer_types (
  key              text     PRIMARY KEY,
  group_key        text     NOT NULL REFERENCES offer_groups,
  label            text     NOT NULL,
  price_unit_label text     NOT NULL DEFAULT '',
  ordinal          smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (key, group_key)
);

-- The sale units a price can be quoted in — كيس, طن, متر مكعب. Free text today,
-- which is why `unit` on a listing is a 24-character string nobody can filter
-- on; a foreign key here makes "per tonne" a thing a board can group by.
CREATE TABLE listing_units (
  key text PRIMARY KEY, ordinal smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED);

CREATE TABLE listing_types (
  key       text     PRIMARY KEY,
  group_key text     NOT NULL REFERENCES listing_groups,
  label     text     NOT NULL,
  ordinal   smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE listing_type_units (
  type_key text NOT NULL REFERENCES listing_types ON DELETE CASCADE,
  unit_key text NOT NULL REFERENCES listing_units,
  ordinal  smallint NOT NULL,
  PRIMARY KEY (type_key, unit_key)
);

CREATE TABLE listing_type_offers (
  type_key  text NOT NULL REFERENCES listing_types ON DELETE CASCADE,
  offer_key text NOT NULL REFERENCES listing_offer_types,
  ordinal   smallint NOT NULL,
  PRIMARY KEY (type_key, offer_key)
);

-- ---------------------------------------------------------------------------
-- Project catalogue (what a customer is asking to have built)
-- ---------------------------------------------------------------------------
CREATE TABLE project_families (
  key text PRIMARY KEY, label text NOT NULL, ordinal smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED);

-- `group_key` decides which block of questions the form asks next —
-- an execution scope wants the site and timeline questions, a supply scope
-- wants neither. See `spec_fields.owner_key`.
CREATE TABLE project_scopes (
  key       text     PRIMARY KEY,
  label     text     NOT NULL,
  hint      text     NOT NULL DEFAULT '',
  group_key text     NOT NULL CHECK (group_key IN ('execution', 'supply', 'professional')),
  ordinal   smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE project_types (
  key        text     PRIMARY KEY,
  family_key text     NOT NULL REFERENCES project_families,
  label      text     NOT NULL,
  ordinal    smallint NOT NULL,
  UNIQUE (ordinal) DEFERRABLE INITIALLY DEFERRED
);

-- The trades a project of this type is broadcast to. This is the join that
-- replaces `onAskedServiceCreated`'s five separate `array-contains` queries —
-- one per trade, then deduplicated in memory, up to sixty reads to publish one
-- project — with a single indexed join.
CREATE TABLE project_type_trades (
  type_key text     NOT NULL REFERENCES project_types ON DELETE CASCADE,
  trade_id smallint NOT NULL REFERENCES trades,
  ordinal  smallint NOT NULL,
  PRIMARY KEY (type_key, trade_id)
);

CREATE TABLE project_type_scopes (
  type_key  text NOT NULL REFERENCES project_types ON DELETE CASCADE,
  scope_key text NOT NULL REFERENCES project_scopes,
  ordinal   smallint NOT NULL,
  PRIMARY KEY (type_key, scope_key)
);

-- ---------------------------------------------------------------------------
-- Spec fields — the per-type question sets
-- ---------------------------------------------------------------------------
-- The one genuinely document-shaped thing in this product: 45 property types,
-- 146 listing types and 15 project types, each with its own questions, whose
-- answers live in a `specs` JSONB column. This table is the schema for that
-- column — what may be asked, of what kind, within what bounds.
--
-- The primary key is `(catalogue, owner_key, key)` and it has to be. The same
-- field key means different things on different types — ten such collisions in
-- the listing catalogue alone, where `capacity` is tonnes on one type and
-- litres on another. A global field registry would silently merge them and
-- validate a crane against a water tank's bounds.
--
-- `owner_key` is either a type key, or the name of a shared block the form
-- appends conditionally: `COMMON` on every form, `RENT` when the offer is a
-- rental, `SITE`/`TIMELINE`/`EXECUTION`/`SUPPLY_SCOPE`/`PROFESSIONAL` per the
-- project scope's group, `UNIT`/`MACHINE`/`SUPPLY`/`WANTED` per listing shape.
-- Shared blocks are upper-case so they cannot collide with a generated key.
CREATE TABLE spec_fields (
  catalogue  text     NOT NULL CHECK (catalogue IN ('property', 'listing', 'project')),
  owner_key  text     NOT NULL,
  key        text     NOT NULL,
  label      text     NOT NULL,
  kind       text     NOT NULL CHECK (kind IN ('text', 'integer', 'decimal', 'boolean',
                                               'choice', 'multiChoice')),
  options    text[],                          -- choice / multiChoice only
  unit       text,                            -- م², سنة, … shown beside the input
  min_value  numeric,
  max_value  numeric,
  required   boolean  NOT NULL DEFAULT false,
  ordinal    smallint NOT NULL,
  PRIMARY KEY (catalogue, owner_key, key),
  UNIQUE (catalogue, owner_key, ordinal) DEFERRABLE INITIALLY DEFERRED,
  CHECK ((kind IN ('choice', 'multiChoice')) = (options IS NOT NULL)),
  CHECK (cardinality(options) IS NULL OR cardinality(options) > 0),
  CHECK (min_value IS NULL OR max_value IS NULL OR min_value <= max_value)
);
-- Likewise: UNIQUE (catalogue, owner_key, ordinal) is the index this needed.

-- The moderator's canned refusals, so a rejection reads the same whoever
-- writes it and a publisher is told something they can act on.
CREATE TABLE reject_reasons (
  catalogue text     NOT NULL CHECK (catalogue IN ('property', 'listing', 'project')),
  ordinal   smallint NOT NULL,
  text_ar   text     NOT NULL,
  PRIMARY KEY (catalogue, ordinal)
);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
-- Reference data is read by everyone and written by no one at run time. It
-- changes when the Dart catalogue changes, which means a regenerated seed and
-- a deploy — not an UPDATE from a request handler.
--
-- No row-level security: there is nothing here to hide, every row is public on
-- the boards already, and a policy on a table joined by nearly every query is
-- a cost with no benefit.
REVOKE INSERT, UPDATE, DELETE ON
  countries, regions, cities, districts, place_aliases, trades, offer_groups,
  property_groups, property_offer_types, property_types, property_type_offers,
  listing_families, listing_groups, listing_offer_types, listing_units,
  listing_types, listing_type_units, listing_type_offers,
  project_families, project_scopes, project_types, project_type_trades,
  project_type_scopes, spec_fields, reject_reasons
FROM mokawlon_app;
