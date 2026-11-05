// منصة مقاولون — W-8a over HTTP: the market board (H1) and its strip (H2) leave out the listings of a seller the
// caller blocked, as the app's market promises (ListingsStripState) — the API sends no owner, so the filter is the
// server's. property-board-blocks.db.test.ts is the twin for G1 and G2. And the direction a block does NOT hide,
// because hiding it would tell a seller who blocked them.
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
const V = '+966552160400', X = '+966552160401', Y = '+966552160402', W = '+966552160403';
const PHONES = [V, X, Y, W];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
/** This file's listings by their seller: V's own, the one V blocked (X), and another (Y). */
const AD: Record<string, string> = {};

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM listings WHERE owner_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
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
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.v = await signIn(V, 'زائر يحجب');
      who.x = await signIn(X, 'بائع محجوب');
      who.y = await signIn(Y, 'بائع آخر');
      who.w = await signIn(W, 'زائر آخر');
      // Live as the board reads it: approved and unexpired, its photo in the same transaction (a listing with none is
      // refused at commit). Written as the owner, the moderation columns outside an author's edit.
      for (const [key, by] of [['v', who.v], ['x', who.x], ['y', who.y]] as const) {
        await owner!.query('BEGIN');
        try {
          const id = (await owner!.query(
            `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, quantity)
             VALUES ($1, $2, 'إسمنت لاختبار الحجب', 'cement', 'sale', 'sale', 1) RETURNING id`,
            [by.id, `listing-blocks-${process.pid}-${key}`])).rows[0].id as string;
          await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`, [id]);
          await owner!.query('COMMIT');
          await owner!.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '90 days' WHERE id = $1`, [id]);
          AD[key] = id;
        } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      }
      // V blocks X, through M2 as V — `blocks` refuses a block written by anyone else.
      const b = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
/** Which of THIS file's listings [url] shows, as whoever [headers] say. */
async function seen(app: Server, url: string, headers: Record<string, string>): Promise<string[]> {
  const res = await app.inject({ method: 'GET', url, headers });
  assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
  // H1 answers a page ({ items, nextCursor }); H2, unlike G2, a bare list.
  const body = res.json();
  const ids = new Set(((url.startsWith(STRIP) ? body : body.items) as { id: string }[]).map((c) => c.id));
  return Object.keys(AD).filter((k) => ids.has(AD[k])).sort();
}
const BOARD = '/api/v1/listings?limit=50&offerGroup=sale';
const STRIP = '/api/v1/listings/strip?limit=24';

describe('W-8a: a seller the caller blocked is off their market board and strip', () => {
  test('the board: not to the blocker; to another caller and to a guest, all three', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await seen(app, BOARD, who.v.headers), ['v', 'y'], "the blocked seller's listing reached the blocker");
      assert.deepEqual(await seen(app, BOARD, who.w.headers), ['v', 'x', 'y']);
      assert.deepEqual(await seen(app, BOARD, APP), ['v', 'x', 'y']);
    } finally { await app.close(); }
  });

  test('the strip, the same', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await seen(app, STRIP, who.v.headers), ['v', 'y']);
      assert.deepEqual(await seen(app, STRIP, who.w.headers), ['v', 'x', 'y']);
      assert.deepEqual(await seen(app, STRIP, APP), ['v', 'x', 'y']);
    } finally { await app.close(); }
  });

  test('ONE DIRECTION: the blocked seller still sees the blocker\'s listing, so their board says nothing about who blocked them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(await seen(app, BOARD, who.x.headers), ['v', 'x', 'y']);
      assert.deepEqual(await seen(app, STRIP, who.x.headers), ['v', 'x', 'y']);
    } finally { await app.close(); }
  });

  test('each answer is its caller\'s: kept out of shared caches, a guest\'s too; a token that does not verify is a 401, never a guest\'s board', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const url of [BOARD, STRIP]) {
        for (const headers of [who.v.headers, APP]) {
          const res = await app.inject({ method: 'GET', url, headers });
          assert.deepEqual([res.statusCode, res.headers['cache-control'], res.headers.vary], [200, 'private, no-cache', 'Authorization, Cookie'], url);
        }
        const bad = await app.inject({ method: 'GET', url, headers: { ...APP, authorization: 'Bearer not-a-token' } });
        assert.equal(bad.statusCode, 401, `${url}: ${bad.body}`);
      }
    } finally { await app.close(); }
  });

  test('unblocked, the listing is back on the blocker\'s board', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const u = await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      assert.ok(u.statusCode < 300, `${u.statusCode} ${u.body}`);
      assert.deepEqual(await seen(app, BOARD, who.v.headers), ['v', 'x', 'y']);
      assert.deepEqual(await seen(app, STRIP, who.v.headers), ['v', 'x', 'y']);
    } finally {
      await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.x.id}`, headers: who.v.headers });
      await app.close();
    }
  });
});
