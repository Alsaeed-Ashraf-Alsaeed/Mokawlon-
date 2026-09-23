// منصة مقاولون — the place catalogue over HTTP (53a): regions, cities and districts by id,
// the one fetch a client makes to turn the ids every board and card carries into names
// and back — instead of a name lookup per row, or a copy of the seed that drifts.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { placeCatalogue, tradeCatalogue } from '../../core/src/places.ts';  // core is also held by places.db.test.ts, the seed's own test

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';
before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try { pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1'); }
  catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { await pool?.end(); });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

describe('the place catalogue (GET /places)', () => {
  test('answers the three tiers by id, consistent with each other, cacheable for an hour', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], db: pool! });
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/places' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.headers['cache-control'], 'public, max-age=3600');
      const { regions, cities, districts } = res.json() as { regions: { id: number; name: string }[]; cities: { id: number; name: string; regionId: number; isRegion: boolean }[]; districts: { id: number; cityId: number; name: string }[] };
      assert.ok(regions.length >= 13 && cities.length >= 100 && districts.length >= 500, `seeded catalogue expected: ${regions.length}/${cities.length}/${districts.length}`);
      const regionIds = new Set(regions.map((r) => r.id)), cityIds = new Set(cities.map((c) => c.id));
      assert.ok(cities.every((c) => regionIds.has(c.regionId)), 'a city names a region that is not listed');
      assert.ok(districts.every((d) => cityIds.has(d.cityId)), 'a district names a city that is not listed');
      assert.ok(cities.some((c) => c.isRegion) && cities.some((c) => !c.isRegion), 'the region-as-city rows are marked');
      assert.ok(regions.every((r) => r.name.length > 0) && cities.every((c) => c.name.length > 0), 'a nameless place');
      // Nothing but names and ids: no coordinates, no counts, no aliases — a shape a client caches whole.
      assert.deepEqual(Object.keys(regions[0]).sort(), ['id', 'name']);
      assert.deepEqual(Object.keys(cities[0]).sort(), ['id', 'isRegion', 'name', 'regionId']);
      assert.deepEqual(Object.keys(districts[0]).sort(), ['cityId', 'id', 'name']);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/places?city=1' })).statusCode, 400, 'a query it does not take is refused, not stripped');
      // Revalidation (53a fix, c8): the etag names this answer; a client holding it hears 304.
      const etag = String(res.headers.etag);
      assert.match(etag, /^W\/"[0-9a-f]{20}"$/);
      const again = await app.inject({ method: 'GET', url: '/api/v1/places', headers: { 'if-none-match': etag } });
      assert.deepEqual([again.statusCode, again.body], [304, '']);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/places', headers: { 'if-none-match': 'W/"stale"' } })).statusCode, 200);
      // The route is core's answer, whole: the schema drops nothing and adds nothing — LOAD-BEARING
      // in the other direction too: a field added to the catalogue and not to the schema would be
      // dropped silently, and this equality is what would say so.
      assert.deepEqual(res.json(), await placeCatalogue(pool!));
    } finally { await app.close(); }
  });

  test('the trade catalogue (GET /trades, 54a): the seeded trades by id with their labels, cacheable, revalidatable', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], db: pool! });
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/trades' });
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.headers['cache-control'], 'public, max-age=3600');
      const { items } = res.json() as { items: { id: number; label: string }[] };
      assert.ok(items.length >= 80, `seeded trades expected: ${items.length}`);
      assert.deepEqual(Object.keys(items[0]).sort(), ['id', 'label']);
      assert.ok(items.every((tr) => Number.isInteger(tr.id) && tr.label.length > 0));
      assert.equal(new Set(items.map((tr) => tr.label)).size, items.length, 'a duplicate label');
      const etag = String(res.headers.etag);
      assert.match(etag, /^W\/"[0-9a-f]{20}"$/);
      const again = await app.inject({ method: 'GET', url: '/api/v1/trades', headers: { 'if-none-match': etag } });
      assert.deepEqual([again.statusCode, again.body], [304, '']);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/trades?x=1' })).statusCode, 400);
      assert.deepEqual(res.json().items, await tradeCatalogue(pool!), 'the route is core\'s answer, whole');
    } finally { await app.close(); }
  });

  test('without a database it is 503 not_configured', async () => {
    const app = buildServer({ probes: [], keys: [] });
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/places' });
      assert.deepEqual([res.statusCode, res.json().error.code], [503, 'not_configured']);
    } finally { await app.close(); }
  });
});
