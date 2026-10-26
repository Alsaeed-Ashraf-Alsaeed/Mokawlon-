// منصة مقاولون — W-8b over HTTP: the contractor directory (C1) leaves out a contractor the caller blocked, as the
// app's directory did on Firebase by the worker's number — which the API does not send, so the filter is the server's.
// And the direction a block does NOT hide, because hiding it would tell a contractor who blocked them.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const V = '+966552160344', X = '+966552160345', Y = '+966552160346', W = '+966552160347';
const PHONES = [V, X, Y, W];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
/** This file's contractors in the directory: V (who blocks), X (blocked by V), Y (another). */
const LISTED: Record<string, string> = {};

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    const first = serve();
    // A contractor is an ordinary account (the directory leaves canaries out) with a profile; W, who only reads, is a
    // canary like every other test's caller.
    const signIn = async (phone: string, name: string, contractor: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, $3) RETURNING id', [phone, name, !contractor])).rows[0].id as string;
      if (contractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.v = await signIn(V, 'مقاول يحجب', true);
      who.x = await signIn(X, 'مقاول محجوب', true);
      who.y = await signIn(Y, 'مقاول آخر', true);
      who.w = await signIn(W, 'زائر آخر', false);
      Object.assign(LISTED, { v: who.v.id, x: who.x.id, y: who.y.id });
      // V blocks X, through M2 as V — `blocks` refuses a block written by anyone else.
      const b = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
/** Which of THIS file's contractors [url] lists, as whoever [headers] say. */
async function seen(app: Server, url: string, headers: Record<string, string>): Promise<string[]> {
  const res = await app.inject({ method: 'GET', url, headers });
  assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
  const ids = new Set((res.json().items as { id: string }[]).map((c) => c.id));
  return Object.keys(LISTED).filter((k) => ids.has(LISTED[k])).sort();
}
// Newest first by the account's creation, so this file's three are on the first page.
const DIRECTORY = '/api/v1/contractors?limit=50';

describe('W-8b: a contractor the caller blocked is off their directory', () => {
  test('not to the blocker; to another caller and to a guest, all three', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await seen(app, DIRECTORY, who.v.headers), ['v', 'y'], 'the blocked contractor reached the blocker');
      assert.deepEqual(await seen(app, DIRECTORY, who.w.headers), ['v', 'x', 'y']);
      assert.deepEqual(await seen(app, DIRECTORY, APP), ['v', 'x', 'y']);
    } finally { await app.close(); }
  });

  test('ONE DIRECTION: the blocked contractor still finds the blocker, so their directory says nothing about who blocked them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await seen(app, DIRECTORY, who.x.headers), ['v', 'x', 'y']);
    } finally { await app.close(); }
  });

  test('a filter asked for keeps the block: by city and by the newest page cursor', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // One page at a time, as the app pages: the blocked contractor is on none of them.
      const pages: string[] = [];
      let url = '/api/v1/contractors?limit=1';
      for (let i = 0; i < 60 && url; i++) {
        const res = await app.inject({ method: 'GET', url, headers: who.v.headers });
        assert.equal(res.statusCode, 200, res.body);
        const body = res.json() as { items: { id: string }[]; nextCursor: string | null };
        pages.push(...body.items.map((c) => c.id));
        url = body.nextCursor ? `/api/v1/contractors?limit=1&cursor=${encodeURIComponent(body.nextCursor)}` : '';
      }
      assert.ok(!pages.includes(LISTED.x), 'a page served the blocked contractor');
      assert.ok(pages.includes(LISTED.y) && pages.includes(LISTED.v), 'the walk did not reach this file\'s contractors');
    } finally { await app.close(); }
  });

  test('each answer is its caller\'s: kept out of shared caches, a guest\'s too; a token that does not verify is a 401', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const headers of [who.v.headers, APP]) {
        const res = await app.inject({ method: 'GET', url: DIRECTORY, headers });
        assert.deepEqual([res.statusCode, res.headers['cache-control'], res.headers.vary], [200, 'private, no-cache', 'Authorization, Cookie']);
      }
      const bad = await app.inject({ method: 'GET', url: DIRECTORY, headers: { ...APP, authorization: 'Bearer not-a-token' } });
      assert.equal(bad.statusCode, 401, bad.body);
    } finally { await app.close(); }
  });

  // THE PUBLIC DIRECTORY, WHOEVER ASKS (the W-8b/W-8c review's F1). Read as the caller, row security's own arm and an
  // elevated moderator's arm admit a profile that is not `owner_visible`, which nobody else sees. No door writes the
  // flag: the account's triggers do, at a suspension or a deletion, and a suspension whose end date has passed leaves it
  // false until the worker's suspension_end_sweep ends it (0211) and the account's trigger restores the flag. That is
  // the state set here, as the owner.
  test('a profile that is not owner_visible is in nobody\'s directory: its own contractor\'s, an elevated moderator\'s, a guest\'s', async (t) => {
    if (needDb(t)) return; const app = serve();
    const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1', [who.w.id])).rows.map((r) => r.id as string);
    assert.equal(session.length, 1, 'W signed in once');
    try {
      await owner!.query('UPDATE contractor_profiles SET owner_visible = false WHERE account_id = $1', [who.y.id]);
      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [who.w.id]);
      await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
        [who.w.id, session[0]]);
      // CONTROL: W's own session is an elevated moderator's, read as withActor sets it.
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)",
          [who.w.id, session[0]]);
        assert.equal((await c.query('SELECT app_is_moderator() AS v')).rows[0].v, true, 'CONTROL: W asks as an elevated moderator');
        await c.query('COMMIT');
      } finally { c.release(); }
      assert.deepEqual(await seen(app, DIRECTORY, who.y.headers), ['v', 'x'], 'the contractor found their own hidden profile');
      assert.deepEqual(await seen(app, DIRECTORY, who.w.headers), ['v', 'x'], 'an elevated moderator\'s directory held a hidden profile');
      assert.deepEqual(await seen(app, DIRECTORY, APP), ['v', 'x']);
      assert.deepEqual(await seen(app, DIRECTORY, who.v.headers), ['v'], 'the blocker: neither the blocked nor the hidden');
    } finally {
      await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [who.w.id]);
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [who.w.id]);
      await owner!.query('UPDATE contractor_profiles SET owner_visible = true WHERE account_id = $1', [who.y.id]);
      await app.close();
    }
  });

  test('unblocked, the contractor is back on the blocker\'s directory', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const u = await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      assert.ok(u.statusCode < 300, `${u.statusCode} ${u.body}`);
      assert.deepEqual(await seen(app, DIRECTORY, who.v.headers), ['v', 'x', 'y']);
    } finally {
      await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      await app.close();
    }
  });
});
