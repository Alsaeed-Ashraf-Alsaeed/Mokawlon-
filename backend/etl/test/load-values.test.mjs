// منصة مقاولون — values the loaders translate on the way in, driven end to end.
//
// Two translations, each once a defect: a zero price, and a listing's enum wire values.
//
// ## A Firestore zero price loads as NO price, on properties and listings
//
// Firestore stores «السعر عند الطلب» / «على السوم» as `price: 0`. Postgres says "not
// stated" with NULL, and both boards are built on that: the price orders put NULL last
// and a price range excludes it. Both loaders wrote `data.price ?? null`, which keeps the
// zero, so an unpriced advert sorted first under «الأقل سعرًا» and matched every range
// with a floor of 0 — and L4 compared `Number(r.price)` with `Number(d.price ?? 0)`, which
// is 0 either way, so the verifier could not see it. See `src/price.mjs`.
//
// Driven end to end over a fabricated export, in one rolled-back transaction as the
// pipeline, the way `load-plans.test.mjs` does — whose header argues the harness, and
// why no database is a failure unless `MK_DB_OPTIONAL=1` says otherwise.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import * as properties from '../src/load/properties.mjs';
import * as listings from '../src/load/listings.mjs';
import { propertiesMatchSource, listingsMatchSource } from '../src/verifiers.mjs';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let db = null, dir = null, why = '';

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mk-prices-'));
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — the price checks below would have skipped`);
    return;
  }
  db = new pg.Client({ connectionString: CONN });
  // An unreachable database that was NAMED fails whatever MK_DB_OPTIONAL says (load-plans.test.mjs).
  await db.connect();
});
after(async () => {
  await db?.end();
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function needDb(t) {
  if (db) return false;
  console.log(`NO DATABASE — zero prices are NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

async function asPipeline(body) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    return await body();
  } finally { await db.query('ROLLBACK'); }
}

/** Built, never typed: `+96650000000N` is the invented shape the fixtures use (known-numbers.txt). */
const phone = (n) => '+9665' + String(n).padStart(8, '0');

const write = (name, docs) =>
  writeFileSync(join(dir, `${name.replace(/[*/]/g, '_')}.jsonl`),
                docs.map((d) => JSON.stringify(d)).join('\n') + (docs.length ? '\n' : ''));

async function owner(tag) {
  const p = phone(90 + tag);
  await db.query('INSERT INTO accounts (phone, legacy_phone) VALUES ($1, $1)', [p]);
  return p;
}

const newRun = async (collection) => (await db.query(
  'INSERT INTO migration_runs (collection) VALUES ($1) RETURNING id', [collection])).rows[0].id;

/** What each fabricated price loads as — keyed by the document id, read back through the identity map. */
async function loadedPrices(entity) {
  const { rows } = await db.query(
    `SELECT m.source_path, t.price FROM migration_id_map m JOIN ${entity} t ON t.id = m.entity_id
      WHERE m.entity = $1`, [entity]);
  return Object.fromEntries(rows.map((r) => [r.source_path.split('/').pop(), r.price === null ? null : Number(r.price)]));
}

// The zero Firestore writes, a real price and an absent one — kept apart from the values
// no price column accepts at all (a negative, words), because those fail the INSERT on
// their own and a test mixing them in is killed by that failure rather than by the zero.
const MAIN = { zero: 0, real: 1500, absent: undefined };
const MAIN_WANT = { zero: null, real: 1500, absent: null };
const ODD = { negative: -5, words: 'على السوم' };
const ODD_WANT = { negative: null, words: null };

const LOADERS = {
  properties: {
    run: properties.run, collection: 'properties',
    // wanted: no licence fields needed.
    data: (who, id) => ({ ownerPhone: who, title: `عقار ${id} للاختبار`, status: 'pending',
                          propertyType: 'apartment', offerType: 'wantedBuy', offerGroup: 'wanted' }),
  },
  listings: {
    run: listings.run, collection: 'listings',
    data: (who, id) => ({ ownerPhone: who, title: `عرض ${id} للاختبار`, status: 'pending',
                          category: 'cement', offerType: 'sale', offerGroup: 'sale' }),
  },
};

let tag = 0;
async function loadPrices(entity, prices) {
  const l = LOADERS[entity];
  const who = await owner(++tag);
  const docs = Object.entries(prices).map(([id, price]) => ({
    path: `${l.collection}/${id}`, id,
    data: { ...l.data(who, id), ...(price === undefined ? {} : { price }) },
  }));
  write(l.collection, docs);
  write('*/goods', []);
  const out = await l.run({ sql: db, dir, runId: await newRun(l.collection), log: () => {} });
  assert.equal(out.loaded, docs.length, `CONTROL: every fabricated ${entity} row loaded: ` + JSON.stringify(out));
  return loadedPrices(entity);
}

for (const entity of Object.keys(LOADERS)) {
  test(`${entity}: a zero or absent price loads as NULL, a real one as itself`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => assert.deepEqual(await loadPrices(entity, MAIN), MAIN_WANT));
  });
  test(`${entity}: a negative or worded price loads as NULL too, rather than failing the row`, async (t) => {
    if (needDb(t)) return;
    await asPipeline(async () => assert.deepEqual(await loadPrices(entity, ODD), ODD_WANT));
  });
}

// ## A listing's enum wire values load as their labels
//
// Firestore holds `condition: 'new'` for «جديد» — the wire name both clients write — and
// the enum label is `isNew`. `data.condition || null` failed that INSERT, and the listings
// load is one transaction, so ONE such listing stopped every listing loading. An unknown
// value loads NULL with a flag rather than failing the load. See ENUM_WIRE.
test('listings: every wire condition loads as its label, "new" included; unknown and empty load NULL', async (t) => {
  if (needDb(t)) return;
  await asPipeline(async () => {
    const who = await owner(++tag);
    const cases = { new: 'isNew', likeNew: 'likeNew', used: 'used', refurbished: 'refurbished',
                    scrap: 'scrap', '': null, excellent: null, toString: null };
    const docs = Object.keys(cases).map((c, i) => ({
      path: `listings/cond${i}`, id: `cond${i}`,
      data: { ...LOADERS.listings.data(who, `cond${i}`), condition: c,
              // The other three enums, each with a real wire value and one unknown.
              priceUnit: i === 0 ? 'perDay' : i === 1 ? 'hourly' : '',
              deliveryScope: i === 0 ? 'kingdom' : i === 1 ? 'everywhere' : '',
              dealStatus: i === 0 ? 'reserved' : i === 1 ? 'gone' : 'available' },
    }));
    write('listings', docs);
    write('*/goods', []);
    const out = await listings.run({ sql: db, dir, runId: await newRun('listings'), log: () => {} });
    assert.equal(out.loaded, docs.length, 'CONTROL: every listing loaded, "new" included: ' + JSON.stringify(out));
    const { rows } = await db.query(
      `SELECT m.source_path, l.condition::text AS condition, l.price_unit::text AS price_unit,
              l.delivery_scope::text AS delivery_scope, l.deal_status::text AS deal_status
         FROM migration_id_map m JOIN listings l ON l.id = m.entity_id WHERE m.entity = 'listings'`);
    const by = Object.fromEntries(rows.map((r) => [r.source_path.split('/').pop(), r]));
    Object.values(cases).forEach((want, i) => assert.equal(by[`cond${i}`].condition, want, `condition case ${i}`));
    assert.deepEqual([by.cond0.price_unit, by.cond0.delivery_scope, by.cond0.deal_status], ['perDay', 'kingdom', 'reserved']);
    // An unknown deal status loads as the column default, not as the unknown string.
    assert.deepEqual([by.cond1.price_unit, by.cond1.delivery_scope, by.cond1.deal_status], [null, null, 'available']);
  });
});

// The verifiers, with no database: a pure compare over a row and its source document.
const priceMismatch = (verifier, row, doc) => verifier.compare(row, doc.data, doc)
  .filter(([label, got, want]) => label === 'price' && got != want);   // eslint-disable-line eqeqeq

test('L4 and L5 tell a zero from a NULL, which Number(null) === 0 could not', () => {
  const property = { path: 'properties/x', id: 'x', data: { price: 0 } };
  assert.deepEqual(priceMismatch(propertiesMatchSource, { price: null }, property), []);
  assert.equal(priceMismatch(propertiesMatchSource, { price: '0.00' }, property).length, 1,
    'a zero loaded from a zero passed L4 — the defect this file is about');
  const priced = { path: 'properties/y', id: 'y', data: { price: 1500 } };
  assert.deepEqual(priceMismatch(propertiesMatchSource, { price: '1500.00' }, priced), []);
  assert.equal(priceMismatch(propertiesMatchSource, { price: null }, priced).length, 1);

  const listing = { path: 'listings/x', id: 'x', data: { price: 0 } };
  assert.deepEqual(priceMismatch(listingsMatchSource, { price: null }, listing), []);
  assert.equal(priceMismatch(listingsMatchSource, { price: '0.00' }, listing).length, 1);
  const conditionMismatch = (row, data) => listingsMatchSource.compare(row, data, { path: 'listings/z', id: 'z' })
    .filter(([label, got, want]) => label === 'condition' && got != want);   // eslint-disable-line eqeqeq
  assert.deepEqual(conditionMismatch({ condition: 'isNew' }, { condition: 'new' }), []);
  assert.equal(conditionMismatch({ condition: null }, { condition: 'new' }).length, 1, 'L5 accepted a dropped «جديد»');
  assert.deepEqual(conditionMismatch({ condition: null }, { condition: 'excellent' }), []);
  const good = { path: 'users/p/goods/d', id: 'd', data: { price: 'حسب الطلب' } };
  assert.deepEqual(priceMismatch(listingsMatchSource, { price: null }, good), []);
  assert.equal(priceMismatch(listingsMatchSource, { price: '5.00' }, good).length, 1);
});
