// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0010_reference.sql` and its generated seed.
//
// Three things are being held here, in order of how much they matter:
//
//   1. that `seeds/0010_reference.sql` is what the generator emits today, so
//      a catalogue change cannot land half-applied;
//   2. that what is in the database is what is in the source, row for row;
//   3. that the shapes which make this table set worth having — one city per
//      spelling, one region per city, spec fields scoped per owner — actually
//      hold, rather than being asserted in a comment.
//
//   DATABASE_URL=postgres://mokawlon_owner:dev@localhost:<your port>/mokawlon npm test

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { loadPropertyCatalogue } from '../seeds/property-catalogue.mjs';
import { loadListingCatalogue } from '../seeds/listing-catalogue.mjs';
import { PAIRS_BEFORE_B4 } from '../seeds/listing-pairs-before-b4.mjs';
import { loadProjectCatalogue, loadTrades } from '../seeds/project-catalogue.mjs';

const PKG = join(dirname(fileURLToPath(import.meta.url)), '..');
const SEED = join(PKG, 'seeds', '0010_reference.sql');
// The site's mirrors of the property and goods catalogues. Only the site lane writes under webapp/ (owner, 14 and 19 Nov
// 2026), so building the seed must leave them as they are: the seed's catalogues are generated into a temporary file
// instead. Read as their time and their bytes, so a write of the same bytes (a mirror already in step with the Dart) is
// seen too.
const SITE_MIRRORS = ['propertySchema.ts', 'listingSchema.ts']
  .map((f) => join(PKG, '..', '..', 'webapp', 'src', 'lib', 'generated', f));
const siteMirror = () => SITE_MIRRORS.map((f) => (existsSync(f)
  ? `${statSync(f).mtimeMs} ${createHash('sha256').update(readFileSync(f)).digest('hex')}`
  : null)).join('\n');

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

let db, app, src;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect();
  await app.connect();

  // The same modules the generator reads, through the same alias hook.
  const g = '../../../webapp/src/lib/';
  const [geo, places, alias, services, cities, prop, list, proj] = await Promise.all([
    import(g + 'generated/geo.ts'), import(g + 'generated/places.ts'),
    import(g + 'generated/cityAliases.ts'), import(g + 'generated/services.ts'),
    import(g + 'cities.ts'),
    // The property catalogue from the app's Dart, as gen-seeds reads it (seeds/property-catalogue.mjs), not the site's mirror.
    loadPropertyCatalogue(),
    // The goods catalogue (seeds/listing-catalogue.mjs, 25 Nov 2026) and the project catalogue
    // (seeds/project-catalogue.mjs, 20 Nov 2026) from the Dart too, not the site's mirrors.
    loadListingCatalogue(), loadProjectCatalogue(),
  ]);
  // The trades from the Dart (service_icons.dart), as gen-seeds reads them; the top-trade flags still from the mirror.
  src = { geo, places, alias, services: { ...services, TRADES: loadTrades() }, cities, prop, list, proj };
});
after(async () => { await db?.end(); await app?.end(); });

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0].v;
const count = (t, where = '') => one(`SELECT count(*)::int AS v FROM ${t} ${where}`);

// ---------------------------------------------------------------------------

describe('the committed seed is what the generator emits', () => {
  test('regenerating changes nothing', () => {
    // The chain is Dart -> backend/tools/generate_* -> this -> SQL for the property, project and goods catalogues
    // (seeds/{property,project,listing}-catalogue.mjs), the trades and the report reasons (seeds/report-reasons.mjs,
    // legal issue 20); only the places and the top-trade flags still
    // come from the site's generated TypeScript. An app change to a catalogue that is not followed by
    // `npm run seed:gen` fails here.
    // Regenerating one link and not the next is the failure this catches, and
    // it is the same failure `backend/rules-tests/city-aliases-drift.test.js` exists
    // for: two artefacts that must agree, kept honest by comparing them.
    const before = readFileSync(SEED, 'utf8');
    const mirrorBefore = siteMirror();
    execFileSync('node', ['--import', './seeds/ts-alias-hook.mjs', 'seeds/gen-seeds.mjs'],
                 { cwd: PKG, stdio: 'pipe' });
    const after = readFileSync(SEED, 'utf8');
    assert.equal(after, before,
      'seeds/0010_reference.sql is stale — run `npm run seed:gen` and commit the result');
    assert.equal(siteMirror(), mirrorBefore,
      'building the seed wrote a site mirror (webapp/src/lib/generated/propertySchema.ts or listingSchema.ts): only the site lane writes under webapp/');
  });

  test('it is marked generated, so nobody edits it by hand', () => {
    assert.match(readFileSync(SEED, 'utf8'), /GENERATED FILE — do not edit/);
  });
});

describe('every row in the source reached the database', () => {
  test('places', async () => {
    const cities = src.geo.CITIES.filter((c) => c !== src.cities.ALL_CITIES_SENTINEL);
    assert.equal(await count('countries'), src.geo.COUNTRIES.length);
    assert.equal(await count('regions'), Object.keys(src.cities.REGIONS).length);
    assert.equal(await count('cities'), cities.length);
    assert.equal(await count('districts'), Object.values(src.places.DISTRICTS).flat().length);
  });

  test('trades', async () => {
    assert.equal(await count('trades'), src.services.TRADES.length);
    assert.equal(await count('trades', 'WHERE is_top'), src.services.TOP_TRADES.length);
  });

  test('the app offers exactly the trades the API knows: `jobs` in data.dart, trimmed, IS the trades table (rev, H4f A2\')', async () => {
    // WHY THIS CROSSES STACKS. The seed comes from the webapp's generated services (built from
    // service_icons.dart); the app's pickers offer `jobs` from mobile-app/lib/data.dart; and every
    // app write translates the label it picked into a `trades.id` by exact lookup (TradeNames.idOf),
    // refusing an unknown one before sending (`unknown_trade`). A label in `jobs` that the table
    // lacks is a trade nobody on an API build can pick without being refused — and nothing but
    // this test would say so. Both directions are asserted: set equality.
    const REPO = join(PKG, '..', '..');
    const dart = readFileSync(join(REPO, 'mobile-app', 'lib', 'data.dart'), 'utf8');
    const block = dart.match(/List<String> jobs = \[([\s\S]*?)\n\];/);
    assert.ok(block, 'the `jobs` list was not found in data.dart — the extractor is stale');
    // Line comments out first: the list carries its own rules in comments, and one of them QUOTES
    // an entry ("Keep 'أخرى' last"), which a literal scan reads as an eighty-first trade.
    const body = block[1].split('\n').map((line) => line.replace(/\/\/.*$/, '')).join('\n');
    const jobs = [...body.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1]);
    // A FLOOR ON THE EXTRACTOR, before any comparison: a regex that stops matching reads as
    // "zero mismatches" otherwise. Eighty today (rev counted both sides whole).
    assert.ok(jobs.length >= 80, `the extractor found ${jobs.length} entries in \`jobs\`; expected at least 80`);
    // TRIMMED, NEVER RAW — and do not remove the leading space in data.dart to make a raw
    // comparison pass: the Firebase build's filters compare stored strings with arrayContains
    // (users_firestore.dart), and which spelling legacy documents carry has not been measured.
    // The app trims before every lookup; that trim is pinned in its own tests.
    const trimmed = jobs.map((j) => j.trim());
    assert.equal(new Set(trimmed).size, trimmed.length, 'two `jobs` entries are the same trade once trimmed');
    // The table's OFFERED trades (0575): a retired one stays a row, for whoever holds it, and the app no longer lists it.
    const labels = (await db.query('SELECT label FROM trades WHERE NOT retired')).rows.map((r) => String(r.label));
    const onlyInApp = trimmed.filter((j) => !labels.includes(j)).sort();
    const onlyInTable = labels.filter((l) => !trimmed.includes(l)).sort();
    assert.deepEqual({ onlyInApp, onlyInTable }, { onlyInApp: [], onlyInTable: [] },
      'the app\'s trade list and the trades table disagree: a label only in the app is refused '
      + 'unknown_trade on every API write; one only in the table cannot be picked in the app');
  });

  test('what is retired is named here, not derived (0575, legal issue 19, the owner 11 Dec 2026: «delete it yes»)', async () => {
    // A trade or a type retired by accident, or one the seed stopped retiring, fails here: each is a decision of the owner's.
    const trades = (await db.query('SELECT label FROM trades WHERE retired ORDER BY label')).rows.map((r) => String(r.label));
    assert.deepEqual(trades, ['عامل']);
    const types = (await db.query('SELECT key FROM project_types WHERE retired ORDER BY key')).rows.map((r) => String(r.key));
    // «نظافة ومكافحة حشرات» was split in two on 20 Nov 2026; «توفير عمالة» left on 11 Dec.
    assert.deepEqual(types, ['cleaningPest', 'labourHire']);
  });

  test('property catalogue', async () => {
    assert.equal(await count('property_groups'), src.prop.PROPERTY_GROUPS.length);
    assert.equal(await count('property_offer_types'), src.prop.OFFER_TYPES.length);
    assert.equal(await count('property_types'), src.prop.PROPERTY_TYPES.length);
    assert.equal(await count('property_type_offers'),
      src.prop.PROPERTY_TYPES.reduce((n, t) => n + (t.offerTypes?.length ?? 0), 0));
  });

  test('listing catalogue', async () => {
    assert.equal(await count('listing_families'), Object.keys(src.list.LISTING_FAMILY_LABEL).length);
    assert.equal(await count('listing_groups'), src.list.LISTING_GROUPS.length);
    assert.equal(await count('listing_offer_types'), src.list.LISTING_OFFERS.length);
    assert.equal(await count('listing_units'), src.list.LISTING_UNITS.length);
    assert.equal(await count('listing_types'), src.list.LISTING_TYPES.length);
    // A type's pairs are the ones the app lists AND the ones it stopped offering (goods plan B4: `listing-pairs-before-b4.mjs`), so a phone built
    // before that batch still publishes, and a row written under an old pair keeps its foreign key. The union, counted here from the two sources
    // and not from the seed; `listing_pairs_kept.test.mjs` holds what each one is.
    const union = (t, kind, offered) => new Set([...(PAIRS_BEFORE_B4[t.key]?.[kind] ?? []), ...(offered ?? [])]).size;
    assert.equal(await count('listing_type_units'),
      src.list.LISTING_TYPES.reduce((n, t) => n + union(t, 'units', t.units), 0));
    assert.equal(await count('listing_type_offers'),
      src.list.LISTING_TYPES.reduce((n, t) => n + union(t, 'offers', t.offerTypes), 0));
  });

  test('project catalogue', async () => {
    const types = Object.values(src.proj.PROJECT_TYPES);
    assert.equal(await count('project_families'), src.proj.PROJECT_FAMILIES.length);
    assert.equal(await count('project_scopes'), src.proj.PROJECT_SCOPES.length);
    assert.equal(await count('project_types'), types.length);
    assert.equal(await count('project_type_trades'),
      types.reduce((n, t) => n + (t.trades?.length ?? 0), 0));
  });

  test('labels survived the round trip through Arabic and SQL quoting', async () => {
    for (const t of src.prop.PROPERTY_TYPES.slice(0, 8)) {
      assert.equal(await one('SELECT label AS v FROM property_types WHERE key = $1', [t.key]), t.label);
    }
    assert.equal(await one("SELECT label AS v FROM trades WHERE ordinal = 1"),
                 src.services.TRADES[0].label);
  });
});

// ---------------------------------------------------------------------------

describe('places hold their shape', () => {
  test('the الكل sentinel gets no row — there is nothing to point at', async () => {
    // 451 accounts and 189 listings store it today. It is not a place; it is
    // the absence of an answer, so the ETL sends those rows to quarantine
    // rather than inventing a city for them.
    assert.equal(await count('cities', "WHERE name_ar = 'الكل'"), 0);
  });

  test('every city belongs to a region, and every region is also a city', async () => {
    assert.equal(await count('cities', 'WHERE region_id IS NULL'), 0);
    assert.equal(await count('cities', 'WHERE is_region'), Object.keys(src.cities.REGIONS).length);
    assert.equal(await one(`SELECT count(*)::int AS v FROM regions r
      WHERE NOT EXISTS (SELECT 1 FROM cities c WHERE c.name_ar = r.name_ar AND c.is_region)`), 0);
  });

  test('a district cannot belong to a city that is not there', async () => {
    // The FK does this; the test is that the FK is the one that is on.
    await assert.rejects(
      () => db.query("INSERT INTO districts (city_id, name_ar, ordinal) VALUES (32767, 'حي وهمي', 999)"),
      (e) => e.code === '23503');
  });

  test('map centres landed inside the Kingdom', async () => {
    assert.equal(await count('cities', 'WHERE lat IS NOT NULL'), Object.keys(src.places.CENTRES).length);
    assert.equal(await count('cities', 'WHERE (lat IS NULL) <> (lng IS NULL)'), 0);
  });
});

describe('the spelling split that started this', () => {
  test('جده and جدة are one city', async () => {
    // 192 contractors on one spelling and 95 on the other, unable to find each
    // other. An alias row plus a folded key makes that unrepresentable.
    const viaAlias = await one("SELECT city_id AS v FROM place_aliases WHERE alias_folded = ar_fold('جده')");
    const canonical = await one("SELECT id AS v FROM cities WHERE name_ar = 'جدة'");
    assert.equal(viaAlias, canonical);
  });

  test('folding merged the spellings that differed only by harakat', async () => {
    // 17 spellings, 12 keys. `المدينه المنوره` and `المدينه المنورة` needed
    // separate rows only because nothing folded them; here they do not.
    const spellings = Object.keys(src.alias.CITY_ALIASES).length
                    + Object.keys(src.alias.CITY_ALIASES_UNLISTED).length;
    const stored = await count('place_aliases');
    assert.ok(stored < spellings, 'folding should have merged at least one pair');
    assert.equal(await one(`SELECT count(DISTINCT ar_fold(a)) ::int AS v FROM unnest($1::text[]) a`,
                           [[...Object.keys(src.alias.CITY_ALIASES),
                             ...Object.keys(src.alias.CITY_ALIASES_UNLISTED)]]), stored);
  });

  test('no folded spelling names two different cities', async () => {
    assert.equal(await one(`SELECT count(*)::int AS v FROM (
      SELECT alias_folded FROM place_aliases GROUP BY 1 HAVING count(DISTINCT city_id) > 1) x`), 0);
  });

  test('no alias shadows a canonical city name', async () => {
    assert.equal(await one(`SELECT count(*)::int AS v FROM place_aliases a
      JOIN cities c ON c.name_folded = a.alias_folded WHERE c.id <> a.city_id`), 0);
  });

  test('السعوديه is deliberately absent — it is a country, not a city', async () => {
    assert.equal(await count('place_aliases', "WHERE alias_folded = ar_fold('السعوديه')"), 0);
    assert.equal(await count('cities', "WHERE name_folded = ar_fold('السعوديه')"), 0);
  });

  test('two trades cannot fold onto one name', async () => {
    assert.equal(await one('SELECT (count(DISTINCT label_folded) = count(*)) AS v FROM trades'), true);
  });
});

// ---------------------------------------------------------------------------

describe('spec fields are scoped per owner, and have to be', () => {
  test('one key means different things on different types', async () => {
    // `application` on ceramicPorcelain is a list of surfaces; on
    // pipesFittings it is a list of fluids. A global field registry would
    // validate a pipe against a tile's option list.
    const tiles = await one(`SELECT options AS v FROM spec_fields
      WHERE catalogue='listing' AND owner_key='ceramicPorcelain' AND key='application'`);
    const pipes = await one(`SELECT options AS v FROM spec_fields
      WHERE catalogue='listing' AND owner_key='pipesFittings' AND key='application'`);
    assert.ok(tiles && pipes, 'both owners should carry an `application` field');
    assert.notDeepEqual(tiles, pipes);
    assert.ok(tiles.includes('واجهات'), 'the tile field should offer facades');
    assert.ok(pipes.includes('صرف صحي'), 'the pipe field should offer drainage');
  });

  test('choice fields carry options and nothing else does', async () => {
    assert.equal(await count('spec_fields',
      "WHERE (kind IN ('choice','multiChoice')) <> (options IS NOT NULL)"), 0);
  });

  test('bounds are the right way round', async () => {
    assert.equal(await count('spec_fields', 'WHERE min_value > max_value'), 0);
  });

  test('every shared block the forms append is present, and the property catalogue\'s is the rent block alone', async () => {
    const shared = {
      // Owner, 19 Nov 2026: «the details we ask should be precisely details that are only related to this type». No
      // property question fits every type, or every built one: «حالة العقار», «عمر العقار» and «الخدمات الواصلة» moved
      // into the lists of the types they fit, and the BUILT and COMMON blocks are empty.
      property: ['RENT'],
      listing: ['COMMON', 'UNIT', 'MACHINE', 'SUPPLY', 'RENT', 'WANTED'],
      project: ['COMMON', 'SITE', 'TIMELINE', 'EXECUTION', 'SUPPLY_SCOPE', 'PROFESSIONAL'],
    };
    for (const [catalogue, owners] of Object.entries(shared)) {
      for (const owner of owners) {
        assert.ok(await count('spec_fields',
          `WHERE catalogue = '${catalogue}' AND owner_key = '${owner}'`) > 0,
          `${catalogue}/${owner} has no fields`);
      }
    }
    for (const owner of ['BUILT', 'COMMON']) {
      assert.equal(await count('spec_fields', `WHERE catalogue = 'property' AND owner_key = '${owner}'`), 0,
        `property/${owner} is asked of every type again`);
    }
  });

  test('re-seeding takes off the property questions the catalogue dropped, and only those', async () => {
    // The seed's rows are upserts, so a database seeded before 19 Nov still holds what the catalogue no longer asks:
    // BUILT's «حالة العقار», COMMON's «عمر العقار», «عدد أدوار المبنى» on a flat. Left there, the server would publish
    // a stored answer to them and drop it on an edit instead of keeping it (core keptSpecs). Rows as an older seed left
    // them, then the seed as the deploy applies it to a database that has one (backend/staging/deploy-staging.sh).
    const stale = [['property', 'BUILT', 'condition'], ['property', 'COMMON', 'ageYears'],
                   ['property', 'apartment', 'buildingFloors'], ['listing', 'cement', 'pfieldsRetired']];
    const held = async () => (await db.query(
      `SELECT catalogue || '/' || owner_key || '/' || key AS k FROM spec_fields
        WHERE (catalogue, owner_key, key) IN (SELECT * FROM unnest($1::text[], $2::text[], $3::text[]))
        ORDER BY 1`, [stale.map((r) => r[0]), stale.map((r) => r[1]), stale.map((r) => r[2])])).rows.map((r) => r.k);
    try {
      for (const [i, [catalogue, owner, key]] of stale.entries()) {
        await db.query(`INSERT INTO spec_fields (catalogue, owner_key, key, label, kind, required, ordinal)
                        VALUES ($1, $2, $3, 'سؤال من بذرة أقدم', 'text', false, $4)`, [catalogue, owner, key, 901 + i]);
      }
      assert.deepEqual(await held(), stale.map((r) => r.join('/')).sort(), 'CONTROL: the old rows are there');
      await db.query(readFileSync(SEED, 'utf8'));
      // Another catalogue's leftover is another lane's to retire.
      assert.deepEqual(await held(), ['listing/cement/pfieldsRetired']);
      const declared = src.prop.RENT_FIELDS.length + src.prop.BUILT_FIELDS.length + src.prop.COMMON_FIELDS.length +
        src.prop.PROPERTY_TYPES.reduce((n, t) => n + t.fields.length, 0);
      assert.equal(await count('spec_fields', "WHERE catalogue = 'property'"), declared,
        'the property rows are the catalogue\'s, no more and no fewer');
    } finally {
      await db.query(`DELETE FROM spec_fields WHERE catalogue = 'listing' AND owner_key = 'cement' AND key = 'pfieldsRetired'`);
    }
  });

  test('re-seeding keeps the listing and project questions the catalogue dropped, past the ones it asks', async () => {
    // The site's regeneration of 19 Nov dropped listing SUPPLY «vatIncluded» and «hasInvoice» and project EXECUTION
    // «invoiceRequired». A database an older seed reached keeps them, each at the ordinal it had: SUPPLY's two were
    // its last questions, and EXECUTION's sat just before «contractorRequirements», which the seed has since moved up
    // onto that ordinal. The block's UNIQUE (catalogue, owner_key, ordinal) is deferred, so the clash surfaced at
    // COMMIT and rolled the whole seed back: the deploy of 18c8665d1 to the shared server, 19 Nov. Rows as that older
    // seed left them, then the seed as the deploy applies it.
    const seed = readFileSync(SEED, 'utf8');
    const planted = [['listing', 'SUPPLY', 'vatIncluded', 7], ['listing', 'SUPPLY', 'hasInvoice', 8],
                     ['project', 'EXECUTION', 'invoiceRequired', 7]];
    const keys = [planted.map((r) => r[0]), planted.map((r) => r[1]), planted.map((r) => r[2])];
    const kept = async () => (await db.query(
      `SELECT catalogue || '/' || owner_key || '/' || key || ' ' || ordinal AS k, xmin::text AS x FROM spec_fields
        WHERE (catalogue, owner_key, key) IN (SELECT * FROM unnest($1::text[], $2::text[], $3::text[]))
        ORDER BY 1`, keys)).rows;
    const asked = async () => (await db.query(
      `SELECT catalogue || '/' || owner_key || '/' || key || ' ' || ordinal AS k FROM spec_fields
        WHERE catalogue IN ('listing', 'project')
          AND (catalogue, owner_key, key) NOT IN (SELECT * FROM unnest($1::text[], $2::text[], $3::text[]))
        ORDER BY 1`, keys)).rows.map((r) => r.k);
    // The blocks whose asked questions are not numbered 1, 2, … n: the ordinals are unique within a block, so a block
    // is numbered without a gap when its first is 1 and its last is its count.
    const gapped = async () => (await db.query(
      `SELECT catalogue || '/' || owner_key AS k FROM spec_fields
        WHERE catalogue IN ('listing', 'project')
          AND (catalogue, owner_key, key) NOT IN (SELECT * FROM unnest($1::text[], $2::text[], $3::text[]))
        GROUP BY catalogue, owner_key HAVING min(ordinal) <> 1 OR max(ordinal) <> count(*)
        ORDER BY 1`, keys)).rows.map((r) => r.k);
    await db.query(seed);
    assert.deepEqual(await gapped(), [], 'the seed numbers the questions of every block 1, 2, … with no gap');
    const seeded = await asked();
    try {
      assert.deepEqual(await kept(), [], 'CONTROL: the seed declares none of the three');
      await db.query('BEGIN');
      try {
        for (const [catalogue, owner, key, ordinal] of planted) {
          await db.query(`UPDATE spec_fields SET ordinal = ordinal + 1
                           WHERE catalogue = $1 AND owner_key = $2 AND ordinal >= $3`, [catalogue, owner, ordinal]);
          await db.query(`INSERT INTO spec_fields (catalogue, owner_key, key, label, kind, required, ordinal)
                          VALUES ($1, $2, $3, 'سؤال من بذرة أقدم', 'boolean', false, $4)`, [catalogue, owner, key, ordinal]);
        }
        await db.query('COMMIT');
      } catch (e) { await db.query('ROLLBACK'); throw e; }
      assert.equal(await one(`SELECT (SELECT key FROM spec_fields
                                       WHERE catalogue = 'project' AND owner_key = 'EXECUTION' AND ordinal = 8) AS v`),
        'contractorRequirements', 'CONTROL: the questions after the dropped one sit one further down');
      // CONTROL: without the statement that moves them, this is the deploy's failure, word for word.
      const move = /^UPDATE spec_fields s SET ordinal = [^;]*;\n/m.exec(seed);
      assert.ok(move, 'CONTROL: the seed has a statement that moves the kept questions');
      await assert.rejects(db.query(seed.replace(move[0], '')),
        (e) => e.code === '23505' && e.constraint === 'spec_fields_catalogue_owner_key_ordinal_key',
        'CONTROL: the seed without the move fails at COMMIT on the block\'s ordinals');
      await db.query(seed);
      const first = await kept();
      assert.deepEqual(first.map((r) => r.k), ['listing/SUPPLY/hasInvoice 10002', 'listing/SUPPLY/vatIncluded 10001',
                                               'project/EXECUTION/invoiceRequired 10001']);
      assert.deepEqual(await asked(), seeded, 'every question the seed asks is back at the ordinal the seed gives it');
      assert.deepEqual(await gapped(), [], 'and every block is numbered 1, 2, … again');
      await db.query(seed);
      assert.deepEqual(await kept(), first, 'a second run leaves the kept questions where they are, unwritten');
    } finally {
      await db.query(`DELETE FROM spec_fields WHERE (catalogue, owner_key, key) IN
                        (SELECT * FROM unnest($1::text[], $2::text[], $3::text[]))`, keys);
      await db.query(seed);
    }
  });

  test('the seed deletes nothing but the property questions it no longer declares and the type-trade pairs it no longer lists: no advert\'s answer is touched', () => {
    const sql = readFileSync(SEED, 'utf8');
    // Every statement that takes or changes rows, but the upserts' own «ON CONFLICT … DO UPDATE».
    const writes = [...sql.matchAll(/\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|(?<!DO\s+)UPDATE)\s+\w+[^;]*/gi)];
    assert.deepEqual(writes.map((m) => m[0].split('\n')[0]),
      ['DELETE FROM project_type_trades p USING trades t',
       "DELETE FROM spec_fields WHERE catalogue = 'property'", 'UPDATE spec_fields s SET ordinal = 10000 + x.n']);
    // The pairs (0575): only those of project_type_trades the catalogue no longer lists, a table nothing references.
    assert.match(writes[0][0], /^DELETE FROM project_type_trades p USING trades t\n WHERE t\.id = p\.trade_id AND \(p\.type_key, t\.label\) NOT IN \(VALUES\n/);
    // The one update moves the listing and project questions the seed no longer declares, and sets nothing but
    // where they sort: its SET list ends where its FROM begins.
    assert.match(writes[2][0], /^UPDATE spec_fields s SET ordinal = 10000 \+ x\.n\n {2}FROM \(SELECT /);
    assert.match(writes[2][0], /\n {9}WHERE catalogue IN \('listing', 'project'\)\n/);
    assert.doesNotMatch(sql, /\bproperties\b\s*(SET|WHERE)/i);
  });

  test('every per-type owner names a type that exists', async () => {
    // Shared blocks are UPPER_CASE precisely so they cannot collide with a
    // generated key, which is always lowerCamel.
    for (const [catalogue, table] of [['property', 'property_types'],
                                      ['listing', 'listing_types'],
                                      ['project', 'project_types']]) {
      assert.equal(await one(`SELECT count(*)::int AS v FROM spec_fields s
        WHERE s.catalogue = $1 AND s.owner_key <> upper(s.owner_key)
          AND NOT EXISTS (SELECT 1 FROM ${table} t WHERE t.key = s.owner_key)`, [catalogue]),
        0, `${catalogue} has spec fields for a type that does not exist`);
    }
  });
});

describe('the pairs that used to be validated in the rules file', () => {
  test('an offer type and its group cannot disagree', async () => {
    // `propertyOfferPairOk` was thirteen lines asserting this; it is a
    // composite unique key here, and the properties table will reference it.
    assert.equal(await one(`SELECT count(*)::int AS v FROM property_offer_types o
      WHERE NOT EXISTS (SELECT 1 FROM offer_groups g WHERE g.key = o.group_key)`), 0);
    assert.equal(await one(`SELECT count(*)::int AS v FROM listing_offer_types o
      WHERE NOT EXISTS (SELECT 1 FROM offer_groups g WHERE g.key = o.group_key)`), 0);
  });

  test('a villa may be sold or let, and the catalogue says which', async () => {
    const offers = await one(`SELECT array_agg(offer_key ORDER BY ordinal) AS v
      FROM property_type_offers WHERE type_key = 'villa'`);
    assert.deepEqual(offers, src.prop.PROPERTY_TYPES.find((t) => t.key === 'villa').offerTypes);
  });

  test('cement is priced by the units cement is sold in', async () => {
    const units = await one(`SELECT array_agg(unit_key ORDER BY ordinal) AS v
      FROM listing_type_units WHERE type_key = 'cement'`);
    // What the app offers (a bag, a pallet, a ton), and «وحدة», which it stopped offering and the pair of which stays for the rows that carry it.
    const cement = src.list.LISTING_TYPES.find((t) => t.key === 'cement');
    assert.deepEqual(cement.units, ['كيس', 'طبلية', 'طن']);
    assert.deepEqual(units, ['كيس', 'طبلية', 'طن', 'وحدة']);
  });

  test('a project type broadcasts to trades that exist', async () => {
    // This join replaces onAskedServiceCreated's five array-contains queries,
    // deduplicated in memory, up to sixty reads to publish one project.
    assert.ok(await count('project_type_trades', "WHERE type_key = 'structure'") > 0);
    assert.equal(await one(`SELECT count(*)::int AS v FROM project_type_trades p
      WHERE NOT EXISTS (SELECT 1 FROM trades t WHERE t.id = p.trade_id)`), 0);
  });
});

// ---------------------------------------------------------------------------

describe('the catalogue is read by everyone and written by no one', () => {
  test('the app role may read it', async () => {
    const r = await app.query('SELECT count(*) FROM cities');
    assert.ok(Number(r.rows[0].count) > 0);
  });

  for (const [verb, sql] of [
    ['INSERT', "INSERT INTO cities (region_id, name_ar, ordinal) VALUES (1, 'مدينة وهمية', 999)"],
    ['UPDATE', "UPDATE cities SET name_ar = 'x' WHERE id = 1"],
    ['DELETE', 'DELETE FROM cities WHERE id = 1'],
    ['INSERT', "INSERT INTO trades (label, ordinal) VALUES ('حرفة وهمية', 999)"],
    ['UPDATE', "UPDATE spec_fields SET required = true WHERE catalogue = 'listing'"],
  ]) {
    test(`the app role may not ${verb} ${/INTO (\w+)|UPDATE (\w+)|FROM (\w+)/.exec(sql).slice(1).find(Boolean)}`,
      async () => {
        await assert.rejects(() => app.query(sql), (e) => e.code === '42501');
      });
  }
});

describe('the seed is safe to re-run', () => {
  test('a second application changes no counts', async () => {
    // Only the tables the seed writes, named by the seed itself. Comparing
    // every table with rows in it made this fail on a re-run for a reason that
    // has nothing to do with the seed: the other suites leave accounts behind,
    // and a count that moves because something else moved it is noise.
    const seeded = [...readFileSync(SEED, 'utf8').matchAll(/^-- (\w+): \d+ (?:row|spelling)/gm)]
      .map((m) => m[1]);
    assert.ok(seeded.length >= 20, 'could not read the table list out of the seed');
    const counts = async () => one(
      `SELECT jsonb_object_agg(c.relname, (SELECT count(*) FROM pg_class x WHERE x.oid = c.oid)) AS v
         FROM pg_class c WHERE c.relname = ANY($1)`, [seeded]);
    const tally = async () => {
      const out = {};
      for (const t of seeded) out[t] = await one(`SELECT count(*)::int AS v FROM ${t}`);
      return out;
    };
    const before = await tally();
    // Through the connection rather than psql, so this runs anywhere the rest
    // of the suite does — CI has a Postgres service, not a docker CLI.
    await db.query(readFileSync(SEED, 'utf8'));
    assert.deepEqual(await tally(), before);
  });
});
