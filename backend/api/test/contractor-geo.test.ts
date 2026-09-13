// منصة مقاولون — C6, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../src/properties.ts';
import { contractorGeo, MIN_FOR_PAGE, GEO_INDEX_SCHEMA } from '../src/contractor-geo.ts';

/** A fake that answers each statement in turn, so the three are distinguishable. */
function spy(...results: Record<string, unknown>[][]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      seen.push({ sql, params });
      return { rows: results[seen.length - 1] ?? [] };
    },
  };
  return { db, seen };
}

const city = (over: Record<string, unknown> = {}) =>
  ({ city_id: 3, name_ar: 'الرياض', region_id: 1, n: '42', ...over });
const pair = (over: Record<string, unknown> = {}) =>
  ({ city_id: 3, trade_id: 7, label: 'سباكة', n: '9', ...over });

describe('C6 counts what the sweep counted, in the database', () => {
  test('THE FLOOR IS EXPORTED AND NOT APPLIED', async () => {
    // The sitemap wants the pairs above it; the directory wants every pair that
    // exists, because that is its filter list — and a filter offered for a pair
    // that finds nothing is worse than a pair with one contractor in it.
    assert.equal(MIN_FOR_PAGE, 2);
    const { db, seen } = spy([city()], [pair({ n: '1' })], [{ n: '0' }]);
    const geo = await contractorGeo(db);
    assert.equal(geo.pairs.length, 1, 'a pair below the floor was dropped by the endpoint');
    assert.equal(geo.pairs[0].count, 1);
    for (const { sql } of seen) {
      assert.ok(!/HAVING/i.test(sql), 'a floor was pushed into SQL');
    }
  });

  test('IT COUNTS ONE CONTRACTOR ONCE PER PAIR, by the primary key', async () => {
    // `geoIndex.ts` kept a `seen` Set because a contractor can list the same
    // trade twice. `contractor_trades`' PK is `(account_id, trade_id)`, so a
    // duplicate cannot be stored — `count(*)` equals `count(DISTINCT account_id)`
    // by construction, and the db suite holds that against the real key.
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    assert.ok(seen[1].sql.includes('contractor_trades'), 'the pairs read no trade table');
    assert.ok(!/DISTINCT/i.test(seen[1].sql), 'a DISTINCT stands in for the key');
  });

  test('FREETEXT CANNOT REACH IT, because the join is to the taxonomy', async () => {
    // `services` mixed labels with free text — one account stores its whole
    // company bio, phone number included, as a "service". The sweep filtered
    // against a KNOWN_TRADES set; here `contractor_trades.trade_id` is a FK and
    // freetext lives in `contractor_profiles.services_freetext`.
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    assert.ok(seen[1].sql.includes('JOIN trades t'), 'the trade name is not taken from the taxonomy');
    assert.ok(!seen[1].sql.includes('services_freetext'), 'freetext reaches the landing pages');
  });

  test('the population is the directory, not every account', async () => {
    // Narrower than `wasCustomer == false`: also excludes suspended, deleted and
    // canary accounts, so a suspended contractor stops counting toward a city
    // page they can no longer be found on.
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    for (const { sql } of seen) {
      assert.ok(sql.includes('contractor_directory'), 'a statement read something wider');
      assert.ok(!/FROM accounts\b/.test(sql), 'a statement read accounts directly');
    }
  });
});

describe('C6 reports the unplaced instead of dropping them', () => {
  test('THE THIRD STATEMENT EXISTS, and it counts the null city', async () => {
    // `geoIndex.ts` did `if (!city) continue` and the number went nowhere, so
    // the index silently described a subset of the directory.
    const { db, seen } = spy([city()], [pair()], [{ n: '451' }]);
    const geo = await contractorGeo(db);
    assert.equal(geo.unplaced, 451);
    assert.equal(seen.length, 3, 'the unplaced count was not asked for');
    assert.ok(seen[2].sql.includes('city_id IS NULL'));
  });

  test('AND IT IS SKIPPED FOR ONE CITY, because it is not that city s number', async () => {
    const { db, seen } = spy([city()], [pair()]);
    const geo = await contractorGeo(db, 3);
    assert.equal(seen.length, 2, 'the global unplaced figure was fetched beside one city');
    assert.equal(geo.unplaced, 0);
    assert.ok(seen[0].params.includes(3), 'the city never reached the statement');
    assert.ok(seen[1].params.includes(3), 'the pairs were not narrowed to the city');
  });

  test('a non-integer city is ignored rather than half-applied', async () => {
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db, Number.NaN);
    assert.equal(seen.length, 3, 'a bad city narrowed the query anyway');
    assert.equal(seen[0].params.length, 0);
  });
});

describe('C6 orders and shapes what it returns', () => {
  test('busiest first, with a total order', async () => {
    const { db, seen } = spy([], [], [{ n: '0' }]);
    await contractorGeo(db);
    assert.ok(seen[0].sql.includes('ORDER BY count(*) DESC, d.city_id'));
    assert.ok(seen[1].sql.includes('ORDER BY count(*) DESC, d.city_id, ct.trade_id'));
  });

  test('counts arrive as numbers, not as the strings pg hands back', async () => {
    // `count(*)` is bigint and node-postgres gives it as a string; a response
    // schema typed `integer` would then serialise it wrongly or drop it.
    const { db } = spy([city({ n: '42' })], [pair({ n: '9' })], [{ n: '451' }]);
    const geo = await contractorGeo(db);
    assert.strictEqual(geo.cities[0].count, 42);
    assert.strictEqual(geo.pairs[0].count, 9);
    assert.strictEqual(geo.unplaced, 451);
  });

  test('a city with no region is null, not zero', async () => {
    const { db } = spy([city({ region_id: null })], [], [{ n: '0' }]);
    assert.equal((await contractorGeo(db)).cities[0].regionId, null);
  });
});

describe('the route serves the schema and nothing else', () => {
  const boot = async (...r: Record<string, unknown>[][]) => {
    const { db } = spy(...r);
    return buildServer({ probes: [], keys: [], db });
  };

  test('the index comes back whole', async () => {
    const app = await boot([city()], [pair()], [{ n: '451' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.cities[0].name, 'الرياض');
    assert.equal(body.pairs[0].tradeName, 'سباكة');
    assert.equal(body.unplaced, 451);
    await app.close();
  });

  test('GEO IS NOT READ AS A SLUG, though a contractor could be called that', async () => {
    // find-my-way prefers a static segment over a parametric one, so
    // `/contractors/geo` cannot fall through to `/contractors/:slugOrId`. Worth
    // asserting rather than trusting: the two routes answer different shapes and
    // the wrong one would 404 rather than error.
    const app = await boot([city()], [pair()], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo' });
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.json().cities), 'the detail route answered instead');
    await app.close();
  });

  test('AN UNKNOWN FILTER IS REFUSED, not silently dropped', async () => {
    const app = await boot([], [], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo?citty=3' });
    assert.equal(res.statusCode, 400, 'a misspelled filter was ignored and the index widened');
    await app.close();
  });

  test('a non-numeric city is 400', async () => {
    const app = await boot([], [], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo?city=abc' });
    assert.equal(res.statusCode, 400);
    await app.close();
  });

  test('without a database it is 503, never an empty index', async () => {
    // An empty index 404s every city page. `geoIndex.ts` needed a whole sentinel
    // class to stop its cache storing one; here it is a status code.
    const app = await buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/geo' });
    assert.equal(res.statusCode, 503);
    await app.close();
  });

  test('the schema names every field the mapper builds', async () => {
    const cityProps = GEO_INDEX_SCHEMA.properties.cities.items.properties;
    const pairProps = GEO_INDEX_SCHEMA.properties.pairs.items.properties;
    const { db } = spy([city()], [pair()], [{ n: '1' }]);
    const geo = await contractorGeo(db);
    for (const k of Object.keys(geo.cities[0])) {
      assert.ok(k in cityProps, `the serialiser will drop cities[].${k}`);
    }
    for (const k of Object.keys(geo.pairs[0])) {
      assert.ok(k in pairProps, `the serialiser will drop pairs[].${k}`);
    }
  });
});
