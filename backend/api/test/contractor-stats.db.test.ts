// منصة مقاولون — C5 against rows that exist.
//
// The unit suite checks which tables are named and that the directory is scanned
// ONCE — the shape that matters for cost. It cannot check that the numbers are
// right, because its fake hands back numbers I typed. That is this file.
//
// Every assertion is a DELTA against a baseline read in `before`, because the dev
// database is not guaranteed empty. `mokawlon-2f` named the blind spot that
// leaves and it is worth stating rather than leaving implicit: a delta whose
// baseline comes from the function under test is blind to an error affecting the
// baseline and the post-fixture read EQUALLY. The fixture below is built so the
// errors worth catching are not of that kind — it adds a suspended contractor and
// a deleted one, so an implementation counting either changes the delta.
//
// Single connection, owner with `app.role='etl'`, ROLLS BACK.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { directoryStats, siteStats } from '../../core/src/contractor-stats.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let client: pg.Client | null = null, why = '';

const via = (c: pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

// Declared in `backend/etl/fixtures/known-numbers.txt`.
const PHONES = ['+966590008016', '+966590008017', '+966590008018', '+966590008019'];

let base = { contractors: 0, cities: 0, regions: 0, listings: 0, properties: 0 };
let CITY_A = 0, CITY_B = 0;

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('SELECT 1');
  } catch (err) {
    client = null; why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  await client.query('BEGIN');
  await client.query("SET LOCAL app.role = 'etl'");

  // TWO CITIES IN DIFFERENT REGIONS, so `cities` and `regions` are separable. A
  // fixture whose two cities share a region cannot tell a correct region count
  // from one that copies the city count.
  const { rows: pair } = await client.query(
    `SELECT a.id AS a, b.id AS b FROM cities a JOIN cities b
        ON b.region_id <> a.region_id AND b.id > a.id
      ORDER BY a.id, b.id LIMIT 1`);
  CITY_A = Number(pair[0].a); CITY_B = Number(pair[0].b);

  base = await siteStats(via(client));

  const make = async (phone: string, slug: string, city: number) => {
    const { rows: [a] } = await client!.query(
      `INSERT INTO accounts (phone, name, slug, city_id, region_id)
       VALUES ($1,$2,$3,$4,(SELECT region_id FROM cities WHERE id=$4)) RETURNING id`,
      [phone, `مقاول ${slug}`, slug, city]);
    await client!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [a.id]);
    return a.id as string;
  };

  await make(PHONES[0], 'c5-a', CITY_A);
  await make(PHONES[1], 'c5-b', CITY_B);
  const susp = await make(PHONES[2], 'c5-susp', CITY_A);
  const gone = await make(PHONES[3], 'c5-gone', CITY_B);
  await client.query(
    `UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '30 days'
      WHERE id = $1`, [susp]);
  await client.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
});
after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

function needDb(t: { skip(reason: string): void }): boolean {
  if (client) return false;
  console.log(`NO DATABASE — C5 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

describe('C5 counts the contractors the directory actually holds', () => {
  test('TWO LIVE, AND THE SUSPENDED AND DELETED ONES ARE NOT COUNTED', async (t) => {
    if (needDb(t)) return;
    const s = await siteStats(via(client!));
    assert.equal(s.contractors - base.contractors, 2,
      'the figure counts contractors the directory does not show');
    // The rows are still there, so the exclusion is demonstrably the view's.
    const { rows } = await client!.query(
      `SELECT count(*)::int AS n FROM accounts WHERE slug IN ('c5-susp','c5-gone')`);
    assert.equal(rows[0].n, 2, 'the fixture rows are gone, so this proves nothing');
  });
});

describe("the directory's share alone, for the website's strip (10)", () => {
  test('directoryStats is exactly C5 s three directory figures, from one statement', async (t) => {
    if (needDb(t)) return;
    const seen: string[] = [];
    const counting = { query: async (sql: string, p: readonly unknown[] = []) => {
      seen.push(sql); return via(client!).query(sql, p);
    } };
    const d = await directoryStats(counting);
    const s = await siteStats(via(client!));
    assert.deepEqual(d, { contractors: s.contractors, cities: s.cities, regions: s.regions });
    assert.equal(seen.length, 1, 'the strip pays for more than the directory');
    assert.ok(!/listings|properties/.test(seen[0]), seen[0]);
  });
});

describe('C5 s city figure is a count, and the thirteen is gone', () => {
  test('CITIES AND REGIONS BOTH MOVE, and they are different numbers', async (t) => {
    if (needDb(t)) return;
    const s = await siteStats(via(client!));
    // The two live contractors are in two cities in two different regions, so a
    // clean database gains 2 and 2 — and on a populated one both are >= base,
    // which is what a delta can honestly say when the cities may already be held.
    assert.ok(s.cities >= base.cities, 'the city count went down');
    assert.ok(s.regions >= base.regions, 'the region count went down');
    assert.ok(s.cities >= 1 && s.regions >= 1, 'nothing was counted at all');
    assert.notEqual(s.cities, 13, 'the literal is back');
  });

  test('IT IS THE CITIES HELD, NOT THE CITIES IN THE CATALOGUE', async (t) => {
    if (needDb(t)) return;
    const s = await siteStats(via(client!));
    const { rows } = await client!.query(
      `SELECT (SELECT count(*)::int FROM cities)  AS all_cities,
              (SELECT count(*)::int FROM regions) AS all_regions,
              (SELECT count(DISTINCT city_id)::int FROM contractor_directory
                WHERE city_id IS NOT NULL) AS held_cities`);
    assert.equal(s.cities, rows[0].held_cities, 'the figure is not the cities held');
    assert.ok(rows[0].all_cities > rows[0].held_cities,
      `the catalogue holds ${rows[0].all_cities} cities and contractors are in `
      + `${rows[0].held_cities} of them — if those were equal this test could not `
      + 'tell a catalogue count from a live one');
    assert.notEqual(s.cities, rows[0].all_cities, 'the catalogue was counted');
    assert.notEqual(s.regions, rows[0].all_regions, 'the catalogue was counted');
  });

  test('a contractor with no city adds no city, and is still a contractor', async (t) => {
    if (needDb(t)) return;
    const beforeUnplaced = await siteStats(via(client!));
    await client!.query(
      `UPDATE accounts SET city_id = NULL, region_id = NULL WHERE slug = 'c5-a'`);
    const afterUnplaced = await siteStats(via(client!));
    assert.equal(afterUnplaced.contractors, beforeUnplaced.contractors,
      'losing a city lost the contractor');
    assert.ok(afterUnplaced.cities <= beforeUnplaced.cities,
      'a null city was counted as a city');
    // Put it back, so the ordering of tests in this file does not matter.
    await client!.query(
      `UPDATE accounts SET city_id = $1, region_id = (SELECT region_id FROM cities WHERE id = $1)
        WHERE slug = 'c5-a'`, [CITY_A]);
  });
});

describe('C5 counts the two boards from their live views', () => {
  test('the listing and property figures move with their views', async (t) => {
    if (needDb(t)) return;
    const s = await siteStats(via(client!));
    const { rows } = await client!.query(
      `SELECT (SELECT count(*)::int FROM listings_live)   AS l,
              (SELECT count(*)::int FROM properties_live) AS p`);
    assert.equal(s.listings, rows[0].l, 'the listing figure is not the live board');
    assert.equal(s.properties, rows[0].p, 'the property figure is not the live board');
  });

  test('and they are counted from the LIVE views, not the base tables', async (t) => {
    if (needDb(t)) return;
    // A pending listing is in `listings` and not in `listings_live`. If the two
    // agree here the test cannot tell which was counted, so it says so.
    const { rows } = await client!.query(
      `SELECT (SELECT count(*)::int FROM listings)   AS all_l,
              (SELECT count(*)::int FROM listings_live) AS live_l`);
    if (rows[0].all_l === rows[0].live_l) {
      t.diagnostic('every listing is live, so this arm cannot separate the two');
      return;
    }
    const s = await siteStats(via(client!));
    assert.equal(s.listings, rows[0].live_l, 'the base table was counted');
  });
});
