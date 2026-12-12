// منصة مقاولون — a contractor's old address, against the real meter (legal issue 31e, migration 0582).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The routes as the phone and the browser reach them, on the app role, against the database's own meter: 30 answers
// an hour to one caller, then 429; the meter is the caller's address (an IPv6 caller's /64) and one meter is shared by
// every door that reaches such an address (C2, C3, C4, H12); an address that is not a contractor's old one is never
// charged. The address asked is not phone-shaped: a miss is charged exactly as a hit is, so no number is needed.
//
// NO DEFAULT URL, and no skipping where a database was named: both rules and their reasons are in
// `contractors.db.test.ts`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { resolveLegacyWorker, LegacyAddressLimited } from '../../core/src/legacy-address.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

const A = '198.51.100.41', B = '198.51.100.42', V6 = '2001:db8:31e:1::/64', CORE = 'test-legacy-address-core';
const KEYS = [A, B, V6, CORE];
const MISS = 'mk31e-api-not-a-slug';
const NOBODY = '01890a5d-ac96-774b-bcce-fffffffff31e';

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE scope = 'legacy_worker_address' AND key = ANY($1)", [KEYS]);
}
async function meter(key: string): Promise<number | null> {
  const { rows } = await owner!.query(
    "SELECT window_count FROM rate_limits WHERE scope = 'legacy_worker_address' AND key = $1", [key]);
  return rows.length ? Number(rows[0].window_count) : null;
}

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
  } catch (err) {
    why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  await clean();
});
after(async () => {
  if (owner) { try { await clean(); } finally { await owner.end(); } }
  await pool?.end();
});

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  t.skip(why);
  return true;
}

describe("a contractor's old address, through the routes, against the real meter", () => {
  test('30 an hour to one address, then 429 on every door that reaches one; another caller and a current address are untouched',
    async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], db: pool! });
      try {
        const c2 = (from: string, path = '') =>
          app.inject({ method: 'GET', url: `/api/v1/contractors/${MISS}${path}`, remoteAddress: from });
        for (let i = 1; i <= 30; i++) assert.equal((await c2(A)).statusCode, 404, `ask ${i} of 30 was refused`);
        assert.equal(await meter(A), 30, 'the 30 asks were not charged to the request\'s address');

        const refused = await c2(A);
        assert.equal(refused.statusCode, 429);
        assert.equal(refused.headers['retry-after'], '3600');
        assert.deepEqual(refused.json(), { error: { code: 'rate_limited' } });
        // One meter for every door that reaches such an address.
        assert.equal((await c2(A, '/reviews')).statusCode, 429, 'C3 kept its own meter');
        assert.equal((await c2(A, '/photos')).statusCode, 429, 'C4 kept its own meter');
        const h12 = await app.inject({ method: 'POST', url: '/api/v1/resolve',
          payload: { type: 'worker', id: MISS }, remoteAddress: A });
        assert.equal(h12.statusCode, 429, 'H12 kept its own meter');
        assert.equal(await meter(A), 30, 'a refused ask was counted');

        // Still reads everything that is not a contractor's old address, uncharged.
        assert.equal((await app.inject({ method: 'GET', url: `/api/v1/contractors/${NOBODY}`, remoteAddress: A })).statusCode, 404);
        const other = await app.inject({ method: 'POST', url: '/api/v1/resolve',
          payload: { type: 'property', id: MISS }, remoteAddress: A });
        assert.equal(other.statusCode, 404, 'a property address was charged to the contractor meter');
        assert.equal(await meter(A), 30);

        // Another caller has its own.
        assert.equal((await c2(B)).statusCode, 404);
        assert.equal(await meter(B), 1);
      } finally { await app.close(); }
    });

  test('an IPv6 caller is its /64: thirty from one address spend the meter of the next', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], db: pool! });
    try {
      for (let i = 1; i <= 30; i++) {
        const res = await app.inject({ method: 'GET', url: `/api/v1/contractors/${MISS}`, remoteAddress: '2001:db8:31e:1::5' });
        assert.equal(res.statusCode, 404, `ask ${i} of 30 was refused`);
      }
      const next = await app.inject({ method: 'GET', url: `/api/v1/contractors/${MISS}`, remoteAddress: '2001:db8:31e:1:abcd::6' });
      assert.equal(next.statusCode, 429, 'a new address in the same /64 started a fresh meter');
      assert.equal(await meter(V6), 30);
    } finally { await app.close(); }
  });

  test('core asks the metered door as the app role, and maps its refusal', async (t) => {
    if (needDb(t)) return;
    for (let i = 1; i <= 30; i++) assert.equal(await resolveLegacyWorker(pool!, MISS, CORE), null);
    await assert.rejects(resolveLegacyWorker(pool!, MISS, CORE), (e: unknown) => e instanceof LegacyAddressLimited);
  });
});
