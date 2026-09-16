// منصة مقاولون — C5, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import { siteStats, SITE_STATS_SCHEMA } from '../../core/src/contractor-stats.ts';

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

const directory = (over: Record<string, unknown> = {}) =>
  [{ contractors: '2500', cities: '40', regions: '11', ...over }];

describe('C5 measures what it reports', () => {
  test('THE CITY FIGURE IS A COUNT, and it is not thirteen', async () => {
    // `siteStats()` ended `return { contractors: snap.data().count, cities: 13 }`
    // — a real aggregate beside a typed-in number, in the same typeface, under a
    // label naming two different things. The catalogue holds 13 regions and 138
    // cities, so 13 was the region count and «منطقة ومدينة» was half right by
    // accident.
    const { db, seen } = spy(directory({ cities: '40' }), [{ n: '900' }], [{ n: '20' }]);
    const s = await siteStats(db);
    assert.equal(s.cities, 40, 'the city figure did not come from the database');
    assert.notEqual(s.cities, 13, 'the literal survived');
    assert.ok(seen[0].sql.includes('count(DISTINCT city_id)'), 'no city aggregate was asked for');
    assert.ok(seen[0].sql.includes('count(DISTINCT region_id)'), 'no region aggregate either');
  });

  test('AND CITIES AND REGIONS ARE BOTH RETURNED, so the caller can say which it means', async () => {
    const s = await siteStats(spy(directory(), [{ n: '0' }], [{ n: '0' }]).db);
    assert.equal(s.cities, 40);
    assert.equal(s.regions, 11);
    assert.notEqual(s.cities, s.regions, 'the fixture cannot tell the two fields apart');
  });

  test('it counts things that EXIST, not catalogue rows', async () => {
    // A directory advertising 138 cities while holding contractors in 40 is the
    // same defect one step along.
    const { db, seen } = spy(directory(), [{ n: '0' }], [{ n: '0' }]);
    await siteStats(db);
    assert.ok(seen[0].sql.includes('FROM contractor_directory'), 'the counts are not of the live set');
    for (const { sql } of seen) {
      assert.ok(!/FROM cities\b/.test(sql), 'a catalogue table was counted');
      assert.ok(!/FROM regions\b/.test(sql), 'a catalogue table was counted');
    }
  });
});

describe('C5 reads the directory once, because the reading is the cost', () => {
  test('ONE PASS FOR THE THREE DIRECTORY FIGURES, not three', async () => {
    // Measured at 2,500 contractors as `mokawlon_app` with RLS active: three
    // scans 26,122 buffers / 96 ms, one scan 7,636 / 30 ms. The counting is not
    // the cost — the same count over `contractor_profiles` is 0.17 ms — every row
    // passes `accounts_read`'s seven-way disjunction, and three scans pay it
    // three times.
    const { db, seen } = spy(directory(), [{ n: '0' }], [{ n: '0' }]);
    await siteStats(db);
    const directoryReads = seen.filter((s) => s.sql.includes('contractor_directory'));
    assert.equal(directoryReads.length, 1,
      `the directory was scanned ${directoryReads.length} times; each pays the RLS disjunction`);
    assert.equal(seen.length, 3, 'the statement count changed');
  });

  test('the other two count different tables and are their own statements', async () => {
    const { db, seen } = spy(directory(), [{ n: '900' }], [{ n: '20' }]);
    const s = await siteStats(db);
    assert.ok(seen[1].sql.includes('listings_live'), 'listings are not counted from the live view');
    assert.ok(seen[2].sql.includes('properties_live'), 'properties are not counted from the live view');
    assert.equal(s.listings, 900);
    assert.equal(s.properties, 20);
  });

  test('THE LEAD PRODUCT IS COUNTED, though the strip never showed it', async () => {
    const s = await siteStats(spy(directory(), [{ n: '0' }], [{ n: '20' }]).db);
    assert.equal(s.properties, 20, 'properties are absent from the figures entirely');
  });
});

describe('C5 hands back numbers, and never a missing one', () => {
  test('counts arrive as numbers, not as the strings pg hands back', async () => {
    const s = await siteStats(spy(directory(), [{ n: '900' }], [{ n: '20' }]).db);
    for (const [k, v] of Object.entries(s)) {
      assert.equal(typeof v, 'number', `${k} came back as ${typeof v}`);
    }
  });

  test('AN EMPTY RESULT IS ZERO, not undefined', async () => {
    // A count query always returns a row, so this is defensive — but `rows[0]`
    // on an empty array is `undefined` and `undefined` serialises out of an
    // `integer` field entirely, which the schema declares required. A missing
    // field on the strip renders as a gap rather than as a zero.
    const s = await siteStats(spy([], [], []).db);
    assert.deepEqual(s, { contractors: 0, cities: 0, regions: 0, listings: 0, properties: 0 });
  });

  test('the schema names every field the mapper builds', async () => {
    const s = await siteStats(spy(directory(), [{ n: '1' }], [{ n: '1' }]).db);
    for (const k of Object.keys(s)) {
      assert.ok(k in SITE_STATS_SCHEMA.properties, `the serialiser will drop ${k}`);
      assert.ok((SITE_STATS_SCHEMA.required as readonly string[]).includes(k),
        `${k} is optional, so a gap renders instead of a zero`);
    }
  });
});

describe('the route serves the figures and caches them', () => {
  const boot = async (...r: Record<string, unknown>[][]) =>
    buildServer({ probes: [], keys: [], db: spy(...r).db });

  test('the figures come back whole', async () => {
    const app = await boot(directory(), [{ n: '900' }], [{ n: '20' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/stats' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.json(),
      { contractors: 2500, cities: 40, regions: 11, listings: 900, properties: 20 });
    await app.close();
  });

  test('IT IS CACHEABLE, because the homepage is the most crawled URL there is', async () => {
    const app = await boot(directory(), [{ n: '0' }], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/stats' });
    assert.match(res.headers['cache-control'] as string, /max-age=300/);
    await app.close();
  });

  test('stats is not read as a contractor slug', async () => {
    const app = await boot(directory(), [{ n: '0' }], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/stats' });
    assert.equal(res.statusCode, 200);
    assert.equal(typeof res.json().contractors, 'number', 'the detail route answered instead');
    await app.close();
  });

  test('a parameter is refused rather than ignored', async () => {
    // Every figure is site-wide; a filter would make this a different endpoint,
    // and one silently dropped would return the whole site under a label saying
    // otherwise.
    const app = await boot(directory(), [{ n: '0' }], [{ n: '0' }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/stats?city=3' });
    assert.equal(res.statusCode, 400);
    await app.close();
  });

  test('WITHOUT A DATABASE IT IS 503, and the caller drops the strip', async () => {
    // `siteStats()` returned null on any error, so the page rendered without the
    // strip — "a stat strip is decoration; it must never be the reason the
    // landing page 500s". That judgement is right and it now belongs to the
    // caller: this endpoint says it could not answer, and the homepage omits
    // three numbers rather than the API inventing them.
    const app = await buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors/stats' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'not_configured');
    await app.close();
  });
});
