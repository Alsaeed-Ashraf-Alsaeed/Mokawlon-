// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Compiles `seeds/0010_reference.sql`: the reference catalogue every later foreign key points at.
//
//   npm run seed:gen        # rewrite the SQL
//   npm test                # fail if the committed SQL is not what this emits
//
// ## Where each part comes from
//
// `mobile-app/lib/**` (the Dart) is the source of truth, and what the app owns is read from it directly:
//
//   * the property, goods and project catalogues: `property-catalogue.mjs` (19 Nov 2026), `project-catalogue.mjs`
//     (20 Nov) and `listing-catalogue.mjs` (25 Nov) each run `backend/tools/generate_*_schema.mjs` with `--out` into
//     a temporary file and import it;
//   * the trades: `loadTrades`, from `service_icons.dart` (`project-catalogue.mjs`);
//   * the reasons a report may give: `loadReportReasons`, from `content_report_model.dart` (`report-reasons.mjs`, legal issue
//     20, 11 Dec 2026).
//
// So for those the chain is Dart -> generator -> this -> SQL, with no file of the site in it: the site's mirrors
// (`webapp/src/lib/generated/*Schema.ts`) are the site lane's to regenerate, and the server's catalogue must not wait
// for a lane that is paused. `backend/etl/test/seed-tooling.test.mjs` holds this file to it: it imports no such mirror.
// A change to the app's catalogue therefore needs `npm run seed:gen` in the same push; the drift test in
// `test/0010_reference.test.mjs` says so when it is missing.
//
// What is still read from the site's generated TypeScript, through `seeds/ts-alias-hook.mjs` (the `@/` imports): the
// places (`generated/geo`, `places`, `cityAliases`, `@/lib/cities`) and the top-trade flags (`generated/services`).
// Nothing has moved those to the Dart yet.
//
// ## Why the output is committed
//
// So a deploy runs `psql -f` and not a build step, so the diff of a catalogue
// change is reviewable as data, and so CI can assert the file matches its
// source without a database.
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { CITIES, COUNTRIES, PREFERRED_ISO } from '@/lib/generated/geo';
import { CENTRES, DISTRICTS } from '@/lib/generated/places';
import { CITY_ALIASES, CITY_ALIASES_UNLISTED } from '@/lib/generated/cityAliases';
// The trades come from the app's Dart (project-catalogue.mjs); the top-trade flags still from the mirror, which
// nobody moved.
import { TOP_TRADES } from '@/lib/generated/services';
import { REGIONS, ALL_CITIES_SENTINEL } from '@/lib/cities';
// The property catalogue from the app's Dart itself, not from the site's mirror: see property-catalogue.mjs.
import { loadPropertyCatalogue } from './property-catalogue.mjs';
// The goods catalogue from the app's Dart itself too: see listing-catalogue.mjs.
import { loadListingCatalogue } from './listing-catalogue.mjs';
// Every offer and unit pair a type had before the form learned the four modes: kept, and added to. See that file.
import { PAIRS_BEFORE_B4 } from './listing-pairs-before-b4.mjs';
// The count words and decimals of every goods unit, from the app's listing_words.dart (goods partial plan §4; 0553).
import { loadListingCountWords } from './listing-count-words.mjs';
// The project catalogue and the trades from the app's Dart itself, not from the site's mirrors: see project-catalogue.mjs.
import { loadJobs, loadProjectCatalogue, loadTrades } from './project-catalogue.mjs';
// The reasons a report may give, from the app's Dart (legal issue 20): see report-reasons.mjs.
import { loadReportReasons } from './report-reasons.mjs';

const prop = await loadPropertyCatalogue();
const list = await loadListingCatalogue();
const proj = await loadProjectCatalogue();
const TRADES = loadTrades();
const JOBS = new Set(loadJobs());

const OUT = join(dirname(fileURLToPath(import.meta.url)), '0010_reference.sql');

// --- SQL literals ----------------------------------------------------------
const lit = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const num = (v) => (v === null || v === undefined ? 'NULL' : String(v));
const bool = (v) => (v ? 'true' : 'false');
const arr = (v) => (v === null || v === undefined ? 'NULL'
  : `ARRAY[${v.map(lit).join(', ')}]::text[]`);
/**
 * A place's name as the database stores it: without the tatweel (U+0640). The site's generated mirrors still spell
 * «مكـة المكرمة» and «الجـوف» with one, as the Firestore data did; the app and the server name them bare (0569, F-sweep
 * F03). Stripped here, at every place name this file writes, and nowhere else: the mirrors' own keys (`CENTRES`, `REGIONS`,
 * `DISTRICTS`) are still looked up in their spelling.
 */
const bare = (name) => String(name).replace(/\u0640/g, '');
const place = (name) => lit(bare(name));
/** A city's surrogate id, looked up by the name the catalogue calls it. */
const cityId = (name) => `(SELECT id FROM cities WHERE name_ar = ${place(name)})`;
const regionId = (name) => `(SELECT id FROM regions WHERE name_ar = ${place(name)})`;
const tradeId = (label) => `(SELECT id FROM trades WHERE label = ${lit(label)})`;

const chunks = [];
function table(name, cols, rows, conflict) {
  if (!rows.length) throw new Error(`${name}: refusing to emit an empty seed`);
  const updates = cols
    .filter((c) => !conflict.includes(c))
    .map((c) => `${c} = EXCLUDED.${c}`).join(', ');
  chunks.push(
    `-- ${name}: ${rows.length} row${rows.length === 1 ? '' : 's'}\n` +
    `INSERT INTO ${name} (${cols.join(', ')}) VALUES\n` +
    rows.map((r) => `  (${r.join(', ')})`).join(',\n') + '\n' +
    `ON CONFLICT (${conflict.join(', ')}) DO UPDATE SET ${updates};\n`);
}

// --- Places ----------------------------------------------------------------
// PREFERRED_ISO first, in its own order — the picker opens on the countries
// this product's users actually hold numbers in — then the rest as listed.
const isoRank = new Map(PREFERRED_ISO.map((iso, i) => [iso, i]));
const countries = [...COUNTRIES].sort((a, b) =>
  (isoRank.get(a.iso) ?? 1e6) - (isoRank.get(b.iso) ?? 1e6));
table('countries', ['iso', 'name_ar', 'dial', 'flag', 'ordinal'],
  countries.map((c, i) => [lit(c.iso), lit(c.nameAr), lit(c.dialCode), lit(c.flag ?? ''), num(i + 1)]),
  ['iso']);

const regionNames = Object.keys(REGIONS);
table('regions', ['name_ar', 'ordinal'],
  regionNames.map((r, i) => [place(r), num(i + 1)]), ['name_ar']);

// Every city belongs to exactly one region: a region key is its own region,
// and every member city maps to the group that lists it. Verified — no city in
// CITIES falls outside REGIONS, which is why `cities.region_id` is NOT NULL.
const regionOf = new Map();
for (const [region, members] of Object.entries(REGIONS)) {
  regionOf.set(region, region);
  for (const city of members) regionOf.set(city, region);
}
// The sentinel is not a place, it is the absence of an answer. It gets no row,
// so a stored `الكل` has nothing to point at and lands in quarantine instead.
const cities = CITIES.filter((c) => c !== ALL_CITIES_SENTINEL);
const missing = cities.filter((c) => !regionOf.has(c));
if (missing.length) throw new Error(`cities outside every region: ${missing.join(', ')}`);

table('cities', ['region_id', 'name_ar', 'lat', 'lng', 'zoom', 'is_region', 'ordinal'],
  cities.map((c, i) => {
    const centre = CENTRES[c];
    return [regionId(regionOf.get(c)), place(c),
            num(centre?.[0]), num(centre?.[1]), num(centre?.[2]),
            bool(Object.hasOwn(REGIONS, c)), num(i + 1)];
  }), ['name_ar']);

table('districts', ['city_id', 'name_ar', 'ordinal'],
  Object.entries(DISTRICTS).flatMap(([city, names]) =>
    names.map((d, i) => [cityId(city), place(d), num(i + 1)])),
  ['city_id', 'name_ar']);

// Keyed on the FOLDED alias so one row covers every way the harakat and hamza
// carriers can be typed. Folded by `ar_fold` in the database rather than by a
// JavaScript copy of it — one implementation, and the seed cannot disagree
// with the column it is compared against.
//
// Several alias spellings differ ONLY in the characters ar_fold normalises —
// `المدينه المنوره` and `المدينه المنورة`, `الاحساء` and `الإحساء`, `مكه` and
// `مكة` — so they collapse onto one key and a single multi-row upsert would
// hit the same row twice. That is the folding doing its job: the pair existed
// because two spellings had to be listed separately, and here they need not
// be.
//
// Staged rather than deduplicated in JavaScript, so the fold stays a single
// implementation. The guard is the point: if one folded spelling ever named
// two different cities the seed must stop, not pick one.
const aliases = [
  ...Object.entries(CITY_ALIASES).map(([a, c]) => [a, c, true]),
  ...Object.entries(CITY_ALIASES_UNLISTED).map(([a, c]) => [a, c, false]),
];
chunks.push(
  `-- place_aliases: ${aliases.length} spellings, folded and merged by the database\n` +
  `CREATE TEMP TABLE _alias_in (alias text, city text, listed boolean) ON COMMIT DROP;\n` +
  `INSERT INTO _alias_in VALUES\n` +
  aliases.map(([a, c, l]) => `  (${lit(a)}, ${place(c)}, ${bool(l)})`).join(',\n') + ';\n' +
  `DO $seed$\n` +
  `DECLARE clash text;\n` +
  `BEGIN\n` +
  `  SELECT string_agg(f || ' -> ' || cities, '; ') INTO clash FROM (\n` +
  `    SELECT ar_fold(alias) AS f, string_agg(DISTINCT city, ', ') AS cities\n` +
  `      FROM _alias_in GROUP BY 1 HAVING count(DISTINCT city) > 1) x;\n` +
  `  IF clash IS NOT NULL THEN\n` +
  `    RAISE EXCEPTION 'one folded spelling names two cities: %', clash;\n` +
  `  END IF;\n` +
  `END $seed$;\n` +
  `INSERT INTO place_aliases (alias_folded, city_id, listed)\n` +
  `SELECT ar_fold(a.alias), min(c.id), bool_or(a.listed)\n` +
  `  FROM _alias_in a JOIN cities c ON c.name_ar = a.city\n` +
  ` GROUP BY ar_fold(a.alias)\n` +
  `ON CONFLICT (alias_folded) DO UPDATE SET city_id = EXCLUDED.city_id, listed = EXCLUDED.listed;\n`);

// --- Trades ----------------------------------------------------------------
// RETIRED (0575, legal issue 19) is exactly «in service_icons.dart and not in `jobs`»: a trade the app's pickers no longer offer.
// A label of `jobs` the icon list lacks is not a trade at all, and the seed test refuses it. Written on every run, as the pairs are.
const topTrades = new Set(TOP_TRADES);
for (const j of JOBS) if (!TRADES.some((t) => t.label === j)) throw new Error(`data.dart: «${j}» is in jobs and not in service_icons.dart`);
table('trades', ['label', 'icon', 'is_top', 'ordinal', 'retired'],
  TRADES.map((t, i) => [lit(t.label), lit(t.icon ?? ''), bool(topTrades.has(t.label)), num(i + 1), bool(!JOBS.has(t.label))]),
  ['label']);

// --- Offer groups ----------------------------------------------------------
// Both catalogues label the same three; properties add a fourth. One table,
// because the pair (offer type, offer group) becomes a composite foreign key
// and `propertyOfferPairOk` stops being thirteen lines of rules.
const groupLabels = { ...list.OFFER_GROUP_LABEL, ...prop.OFFER_GROUP_LABEL };
table('offer_groups', ['key', 'label', 'ordinal'],
  Object.entries(groupLabels).map(([k, l], i) => [lit(k), lit(l), num(i + 1)]), ['key']);

// --- Property catalogue ----------------------------------------------------
table('property_groups', ['key', 'label', 'ordinal'],
  prop.PROPERTY_GROUPS.map((g, i) => [lit(g.key), lit(g.label), num(i + 1)]), ['key']);

table('property_offer_types',
  ['key', 'group_key', 'label', 'price_unit_label', 'extra_licence_label', 'ordinal'],
  prop.OFFER_TYPES.map((o, i) => [lit(o.key), lit(o.group), lit(o.label),
                                  lit(o.priceUnitLabel ?? ''), lit(o.extraLicenceLabel ?? null), num(i + 1)]),
  ['key']);

table('property_types', ['key', 'group_key', 'label', 'ordinal'],
  prop.PROPERTY_TYPES.map((t, i) => [lit(t.key), lit(t.group), lit(t.label), num(i + 1)]), ['key']);

table('property_type_offers', ['type_key', 'offer_key', 'ordinal'],
  prop.PROPERTY_TYPES.flatMap((t) =>
    (t.offerTypes ?? []).map((o, i) => [lit(t.key), lit(o), num(i + 1)])),
  ['type_key', 'offer_key']);

// --- Listing catalogue -----------------------------------------------------
table('listing_families', ['key', 'label', 'ordinal'],
  Object.entries(list.LISTING_FAMILY_LABEL).map(([k, l], i) => [lit(k), lit(l), num(i + 1)]), ['key']);

table('listing_groups', ['key', 'family_key', 'label', 'ordinal'],
  list.LISTING_GROUPS.map((g, i) => [lit(g.key), lit(g.family), lit(g.label), num(i + 1)]), ['key']);

table('listing_offer_types', ['key', 'group_key', 'label', 'price_unit_label', 'ordinal'],
  list.LISTING_OFFERS.map((o, i) => [lit(o.key), lit(o.group), lit(o.label),
                                     lit(o.priceUnitLabel ?? ''), num(i + 1)]), ['key']);

// The words: every unit the catalogue offers has a row in the app's kListingCountWords (its own test holds that), and so do the two time
// words an old sale carries. A unit with none would be seeded with no words and read as digits and its key, so it is refused here.
const countWords = loadListingCountWords();
for (const u of list.LISTING_UNITS) if (!Object.hasOwn(countWords, u)) throw new Error(`listing_units: ${u} has no count words in listing_words.dart`);
table('listing_units', ['key', 'ordinal', 'word_single', 'word_one', 'word_one_acc', 'word_two_obl', 'word_two_nom', 'word_plural',
                        'word_acc', 'decimals'],
  list.LISTING_UNITS.map((u, i) => {
    const w = countWords[u];
    return [lit(u), num(i + 1), lit(w.single), lit(w.one), lit(w.oneAcc), lit(w.twoObl), lit(w.twoNom), lit(w.plural), lit(w.acc),
            num(w.decimals)];
  }), ['key']);

table('listing_types', ['key', 'group_key', 'label', 'ordinal'],
  list.LISTING_TYPES.map((t, i) => [lit(t.key), lit(t.group), lit(t.label), num(i + 1)]), ['key']);

// A type's pairs: every one it had before goods plan B4 (the frozen record, each with the ordinal it had), then the ones the app's
// catalogue lists now that it did not, each next after them in the catalogue's own order. The app stopped OFFERING `clearance`, `exchange`,
// the four old rents and the two time words as a sale unit, but a phone built before that batch still publishes them and every row written
// under them keeps its foreign key to the pair, so none leaves the seed: the contract step (goods B12a, 0574) marks it `retired` instead.
// Nothing a database already holds changes but that flag: a migrated one gains rows, and `rent` takes the ordinal migration 0517 gave it
// (the next one).
//
// RETIRED is exactly «in the frozen record, and not in the app's catalogue now»: a pair the app lists is never retired, whatever the
// record says, and a pair only the app lists is new, so it is not retired either. Written on every run (`ON CONFLICT … DO UPDATE`), so a
// database seeded before B12a takes the flags from its next seed, and a pair the app lists again one day loses its flag the same way.
function pairsOf(type, kind, offered) {
  const before = PAIRS_BEFORE_B4[type.key]?.[kind] ?? [];
  const now = offered ?? [];
  const rows = before.map((key, i) => [key, i + 1, !now.includes(key)]);
  let next = before.length + 1;
  for (const key of now) if (!before.includes(key)) rows.push([key, next++, false]);
  return rows;
}

table('listing_type_units', ['type_key', 'unit_key', 'ordinal', 'retired'],
  list.LISTING_TYPES.flatMap((t) =>
    pairsOf(t, 'units', t.units).map(([u, ordinal, retired]) => [lit(t.key), lit(u), num(ordinal), String(retired)])),
  ['type_key', 'unit_key']);

table('listing_type_offers', ['type_key', 'offer_key', 'ordinal', 'retired'],
  list.LISTING_TYPES.flatMap((t) =>
    pairsOf(t, 'offers', t.offerTypes).map(([o, ordinal, retired]) => [lit(t.key), lit(o), num(ordinal), String(retired)])),
  ['type_key', 'offer_key']);

// --- Project catalogue -----------------------------------------------------
table('project_families', ['key', 'label', 'ordinal'],
  proj.PROJECT_FAMILIES.map((f, i) => [lit(f), lit(proj.PROJECT_FAMILY_LABEL[f]), num(i + 1)]), ['key']);

table('project_scopes', ['key', 'label', 'hint', 'group_key', 'ordinal'],
  proj.PROJECT_SCOPES.map((s, i) => [lit(s), lit(proj.PROJECT_SCOPE_LABEL[s]),
                                     lit(proj.PROJECT_SCOPE_HINT?.[s] ?? ''),
                                     lit(proj.PROJECT_SCOPE_GROUP[s]), num(i + 1)]), ['key']);

const projectTypes = Object.values(proj.PROJECT_TYPES);
// RETIRED (0575, legal issue 19): a type the app's catalogue no longer offers (`offered: false`), kept for the projects that hold it.
table('project_types', ['key', 'family_key', 'label', 'ordinal', 'retired'],
  projectTypes.map((t, i) => [lit(t.key), lit(t.family), lit(t.label), num(i + 1), bool(t.offered === false)]), ['key']);

// The join that replaces `onAskedServiceCreated`'s five array-contains queries.
const tradeLabels = new Set(TRADES.map((t) => t.label));
table('project_type_trades', ['type_key', 'trade_id', 'ordinal'],
  projectTypes.flatMap((t) => (t.trades ?? []).map((label, i) => {
    if (!tradeLabels.has(label)) throw new Error(`${t.key} names a trade that is not in TRADES: ${label}`);
    return [lit(t.key), tradeId(label), num(i + 1)];
  })), ['type_key', 'trade_id']);
// A pair the catalogue no longer lists goes (0575, legal issue 19: «عامل» left «توفير عمالة»), so a database seeded before holds what a
// fresh one does. Nothing references this table, and nothing reads it but the seed test, so nothing else moves.
chunks.push(
  `-- project_type_trades: the pairs the catalogue no longer lists\n` +
  `DELETE FROM project_type_trades p USING trades t\n` +
  ` WHERE t.id = p.trade_id AND (p.type_key, t.label) NOT IN (VALUES\n` +
  projectTypes.flatMap((t) => (t.trades ?? []).map((label) => `  (${lit(t.key)}, ${lit(label)})`)).join(',\n') + `);\n`);

table('project_type_scopes', ['type_key', 'scope_key', 'ordinal'],
  projectTypes.flatMap((t) => (t.scopes ?? []).map((s, i) => [lit(t.key), lit(s), num(i + 1)])),
  ['type_key', 'scope_key']);

// --- Spec fields -----------------------------------------------------------
// Shared blocks are UPPER_CASE so they cannot collide with a generated type
// key, which is always lowerCamel.
const specRows = [];
function specs(catalogue, ownerKey, fields) {
  const seen = new Set();
  (fields ?? []).forEach((f, i) => {
    if (seen.has(f.key)) throw new Error(`${catalogue}/${ownerKey}: duplicate field ${f.key}`);
    seen.add(f.key);
    const choice = f.kind === 'choice' || f.kind === 'multiChoice';
    if (choice !== Boolean(f.options)) {
      throw new Error(`${catalogue}/${ownerKey}/${f.key}: kind ${f.kind} and options disagree`);
    }
    specRows.push([lit(catalogue), lit(ownerKey), lit(f.key), lit(f.label), lit(f.kind),
                   arr(f.options), lit(f.unit ?? null), num(f.min), num(f.max),
                   bool(f.required), num(i + 1)]);
  });
}
specs('property', 'COMMON', prop.COMMON_FIELDS);
specs('property', 'RENT', prop.RENT_FIELDS);
// Owner decision Q: «حالة العقار» is asked only of built types, so it is its
// own shared block rather than a member of COMMON.
specs('property', 'BUILT', prop.BUILT_FIELDS);
for (const t of prop.PROPERTY_TYPES) specs('property', t.key, t.fields);

specs('listing', 'COMMON', list.COMMON_FIELDS);
specs('listing', 'UNIT', list.UNIT_FIELDS);
specs('listing', 'MACHINE', list.MACHINE_FIELDS);
specs('listing', 'SUPPLY', list.SUPPLY_FIELDS);
specs('listing', 'RENT', list.RENT_FIELDS);
specs('listing', 'WANTED', list.WANTED_FIELDS);
for (const t of list.LISTING_TYPES) specs('listing', t.key, t.fields);

specs('project', 'COMMON', proj.PROJECT_COMMON_FIELDS);
specs('project', 'SITE', proj.SITE_FIELDS);
specs('project', 'TIMELINE', proj.TIMELINE_FIELDS);
specs('project', 'EXECUTION', proj.EXECUTION_FIELDS);
specs('project', 'SUPPLY_SCOPE', proj.SUPPLY_SCOPE_FIELDS);
specs('project', 'PROFESSIONAL', proj.PROFESSIONAL_FIELDS);
for (const t of projectTypes) specs('project', t.key, t.fields);

table('spec_fields',
  ['catalogue', 'owner_key', 'key', 'label', 'kind', 'options', 'unit',
   'min_value', 'max_value', 'required', 'ordinal'],
  specRows, ['catalogue', 'owner_key', 'key']);

// The property questions the catalogue no longer asks a type (owner, 19 Nov 2026: «the details we ask should be
// precisely details that are only related to this type»). Every statement above is an upsert, so on a database seeded
// before, a question taken off a type would stay declared there: the server would go on publishing a stored answer to
// it, and an edit would drop that answer as one the form cleared (core `keptSpecs`) instead of keeping it unseen.
// Deleted in the same transaction, for the property catalogue only — the listing and project catalogues are other
// lanes', and keep what an older seed left. Nothing references these rows; the adverts' own answers
// (`properties.specs`) are not touched: an answer to a question no longer declared is kept, unpublished and
// unfilterable (batch 3a). `test/0010_reference.test.mjs` holds it.
const propertyDeclared = specRows.filter((r) => r[0] === lit('property')).map((r) => `(${r[1]}, ${r[2]})`);
if (!propertyDeclared.length) throw new Error('spec_fields: no property questions, refusing to delete them all');
chunks.push(
  `-- spec_fields: the property catalogue's ${propertyDeclared.length} questions above, and no other\n` +
  `DELETE FROM spec_fields WHERE catalogue = 'property'\n` +
  `  AND (owner_key, key) NOT IN (VALUES\n    ${propertyDeclared.join(',\n    ')});\n`);

// The listing and project questions an older seed declared and this one does not are kept, as above, but not where
// they were. A kept row holds the ordinal it had, and when the questions after it move up one, its block's
// UNIQUE (catalogue, owner_key, ordinal) breaks. That constraint is deferred, so the break surfaces at COMMIT and rolls
// the whole seed back. It did, on the shared server, deploying 18c8665d1 (19 Nov 2026): the site's regeneration had
// dropped listing SUPPLY «vatIncluded» and «hasInvoice» and project EXECUTION «invoiceRequired». So each kept row moves
// past every ordinal the seed gives, to 10000 + its rank among its block's kept rows (in the order they had), where the
// next run leaves it. Only these catalogues have dropped a row so far; a table whose catalogue drops one needs the same
// (`docs/LESSONS.md`, 19 Nov 2026). `test/0010_reference.test.mjs` holds it.
const keptCatalogues = [...new Set(specRows.map((r) => r[0]))].filter((c) => c !== lit('property'));
const keptDeclared = specRows.filter((r) => keptCatalogues.includes(r[0])).map((r) => `(${r[0]}, ${r[1]}, ${r[2]})`);
if (!keptDeclared.length) throw new Error('spec_fields: no listing or project questions, refusing to move them all');
if (specRows.some((r) => Number(r[10]) >= 10000)) throw new Error('spec_fields: a block reaches ordinal 10000');
chunks.push(
  `-- spec_fields: the ${keptCatalogues.map((c) => c.slice(1, -1)).join(' and ')} questions not among the ${keptDeclared.length} above, kept past them\n` +
  `UPDATE spec_fields s SET ordinal = 10000 + x.n\n` +
  `  FROM (SELECT catalogue, owner_key, key,\n` +
  `               row_number() OVER (PARTITION BY catalogue, owner_key ORDER BY ordinal, key) AS n\n` +
  `          FROM spec_fields\n` +
  `         WHERE catalogue IN (${keptCatalogues.join(', ')})\n` +
  `           AND (catalogue, owner_key, key) NOT IN (VALUES\n    ${keptDeclared.join(',\n    ')})) x\n` +
  ` WHERE (s.catalogue, s.owner_key, s.key) = (x.catalogue, x.owner_key, x.key)\n` +
  `   AND s.ordinal <> 10000 + x.n;\n`);

table('reject_reasons', ['catalogue', 'ordinal', 'text_ar'], [
  ...prop.PROPERTY_REJECT_REASONS.map((r, i) => [lit('property'), num(i + 1), lit(r)]),
  ...list.LISTING_REJECT_REASONS.map((r, i) => [lit('listing'), num(i + 1), lit(r)]),
], ['catalogue', 'ordinal']);

// The reasons a report may give, in the sheet's order (legal issue 20, 11 Dec 2026). 0120 wrote the first six by hand; the
// seventh, `fakeBusiness`, is a value 0576 adds to the enum, which no migration of the same deploy may use, and the seed runs
// after the migrations commit. `ordinal` is DEFERRABLE, so «سبب آخر» moving from 6 to 7 does not collide on the way.
table('report_reasons', ['reason', 'ordinal', 'label_ar'],
  loadReportReasons().map((r, i) => [lit(r.reason), num(i + 1), lit(r.label)]), ['reason']);

// --- Emit ------------------------------------------------------------------
const header = `-- منصة مقاولون
-- © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
--
--   GENERATED FILE — do not edit. Run \`npm run seed:gen\` in backend/db.
--
-- Source: the app's Dart (mobile-app/lib/**) for the property, project and goods catalogues,
-- the trades and the reasons a report may give, read through backend/tools/generate_*_schema.mjs
-- and seeds/*.mjs; and the site's
-- webapp/src/lib/generated/{geo,places,cityAliases,services}.ts and webapp/src/lib/cities.ts
-- for the places and the top-trade flags. Change the Dart, then regenerate this. The drift
-- test in test/0010_reference.test.mjs fails if the source moved and this file did not.
--
-- Idempotent: the rows are upserts, and the ordinal uniqueness constraints
-- are DEFERRABLE so a reordered catalogue re-seeds in one transaction instead
-- of colliding with the rows it has not reached yet. A question the catalogue
-- no longer asks is deleted (property) or kept past the asked ones (listing,
-- project), in the same transaction.

BEGIN;
SET CONSTRAINTS ALL DEFERRED;

`;

writeFileSync(OUT, header + chunks.join('\n') + '\nCOMMIT;\n');

// Rows written; the deletion above writes none and says no count.
const rows = chunks.reduce((n, c) => n + Number(/: (\d+) (?:row|spelling)/.exec(c)?.[1] ?? 0), 0);
console.log(`wrote ${OUT.split('/').slice(-2).join('/')} — ${chunks.filter((c) => c.includes("INSERT INTO")).length} tables, ${rows} rows`);
