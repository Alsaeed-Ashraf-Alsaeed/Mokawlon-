// منصة مقاولون — core/src/places.ts against the real seed, as the app role, and
// against the website's own vocabulary: every place and district the website can put
// in a board URL must resolve, or the Postgres board would show nothing for it.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { placeCatalogue, tradeCatalogue, placeFilter, NO_PLACE, type PlaceCatalogue } from '../../core/src/places.ts';
import { describeRejection } from '../../core/src/errors.ts';

// The website's generated vocabulary. Loaded at run time, by a computed specifier:
// the files hold no imports and load in Node, but the API's typechecker would
// compile them as the website's CommonJS modules and refuse their exports (TS1287).
const load = (rel: string) => import(new URL(rel, import.meta.url).href);
let CITIES: string[] = [];
let DISTRICTS: Record<string, string[]> = {};

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';
let cat: PlaceCatalogue;

before(async () => {
  CITIES = (await load('../../../webapp/src/lib/generated/geo.ts')).CITIES;
  DISTRICTS = (await load('../../../webapp/src/lib/generated/places.ts')).DISTRICTS;
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null;
    why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') throw new Error(`these tests certify the app role's access, connected as '${who}'`);
  cat = await placeCatalogue({
    query: async (sql: string, params: readonly unknown[] = []) =>
      ({ rows: (await pool!.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
  });
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — the place catalogue is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

describe('the catalogue the app role reads is the seed', () => {
  test('13 regions, every one also a seat city of the same name', (t) => {
    if (needDb(t)) return;
    assert.equal(cat.regions.length, 13);
    for (const r of cat.regions) {
      assert.ok(cat.cities.some((c) => c.name === r.name && c.isRegion && c.regionId === r.id),
        `region ${r.name} has no seat city`);
    }
  });
  test('every city names a region that exists, and every district a city', (t) => {
    if (needDb(t)) return;
    assert.ok(cat.cities.length >= 100 && cat.districts.length >= 500,
      `CONTROL: ${cat.cities.length} cities, ${cat.districts.length} districts`);
    const regions = new Set(cat.regions.map((r) => r.id));
    const cities = new Set(cat.cities.map((c) => c.id));
    assert.deepEqual(cat.cities.filter((c) => !regions.has(c.regionId)).map((c) => c.name), []);
    assert.deepEqual(cat.districts.filter((d) => !cities.has(d.cityId)).map((d) => d.name), []);
  });
});

describe("every place the website can ask for resolves", () => {
  test('every CITIES entry but the sentinel is a region or a city — never NO_PLACE', (t) => {
    if (needDb(t)) return;
    const places = CITIES.filter((c) => c !== 'الكل');
    assert.ok(places.length >= 100, `CONTROL: only ${places.length} website places`);
    const lost = places.filter((p) => placeFilter(cat, p) === NO_PLACE);
    assert.deepEqual(lost, [], 'the website offers a place the database does not hold by that name (the tatweel aside)');
  });
  test('F03 (0569): the catalogue names every place without a tatweel, and the site\'s two stretched spellings still resolve', (t) => {
    if (needDb(t)) return;
    const stretched = [...cat.regions.map((r) => r.name), ...cat.cities.map((c) => c.name), ...cat.districts.map((d) => d.name)]
      .filter((n) => n.includes('\u0640'));
    assert.deepEqual(stretched, [], 'a place in the catalogue is still spelled with a tatweel');
    for (const name of ['مكة المكرمة', 'الجوف']) {
      assert.ok(cat.regions.some((r) => r.name === name), `CONTROL: the region ${name} is in the catalogue, bare`);
    }
    // The spellings the paused site still sends (its generated geo.ts, until the site lane regenerates it), written out
    // here so this test does not change when that file does.
    for (const s of ['مكـة المكرمة', 'الجـوف']) {
      assert.deepEqual(placeFilter(cat, s), { region: cat.regions.find((r) => r.name === s.replace(/\u0640/g, ''))!.id }, `${s}`);
    }
  });
  test('every DISTRICTS entry resolves to a district of its own city', (t) => {
    if (needDb(t)) return;
    const lost: string[] = [];
    let checked = 0;
    for (const [city, names] of Object.entries(DISTRICTS)) {
      const cityRow = cat.cities.find((c) => c.name === city.replace(/\u0640/g, ''));
      for (const d of names) {
        checked++;
        const f = placeFilter(cat, city, d) as { district?: number };
        const row = cat.districts.find((x) => x.id === f.district);
        if (!row || row.cityId !== cityRow?.id) lost.push(`${city} / ${d}`);
      }
    }
    assert.ok(checked >= 500, `CONTROL: only ${checked} website districts checked`);
    assert.deepEqual(lost, [], 'a district the website offers does not resolve within its city');
  });
});

describe('the trade catalogue over the real seed', () => {
  test('the app role may read it, and it is the seeded trades with their ids', async (t) => {
    if (needDb(t)) return;
    const trades = await tradeCatalogue({
      query: async (sql: string, params: readonly unknown[] = []) =>
        ({ rows: (await pool!.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
    });
    const { rows: [n] } = await pool!.query('SELECT count(*)::int AS n FROM trades');
    assert.equal(trades.length, n.n, 'the catalogue is not every seeded trade');
    assert.ok(trades.length >= 60, `only ${trades.length} trades were seeded`);
    assert.ok(trades.every((x) => Number.isInteger(x.id) && x.label.length > 0), 'a trade has no id or label');
    assert.equal(new Set(trades.map((x) => x.id)).size, trades.length, 'two trades share an id');
    // The order is the catalogue's own, which is what the website's filter list shows.
    const { rows } = await pool!.query('SELECT id FROM trades ORDER BY ordinal, id');
    assert.deepEqual(trades.map((x) => x.id), rows.map((r) => Number(r.id)));
  });
});
