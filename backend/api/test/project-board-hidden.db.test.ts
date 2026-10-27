// منصة مقاولون — W-8d over HTTP: the projects board (D1, both tabs), a project's page (D2) and a view of it (D8) answer
// the public set whoever asks. Both read as the caller (H5-0b-1, for the caller's blocks), and as the caller row
// security's own arm admits the caller's project and an elevated moderator's arm admits every project, `owner_visible`
// or not (the W-8b/W-8c review's N1). Both views now leave such a project out themselves (0340), whoever reads them. No
// door writes the flag: the account's triggers do, at a suspension or a deletion, and a suspension whose end date has
// passed leaves it false until the worker's suspension_end_sweep ends it (0211) and the account's trigger restores it.
// That is the state set here, as the owner, on a customer who can still sign in.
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
const C = '+966552160354', W = '+966552160355', V = '+966552160356';
const PHONES = [C, W, V];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
/** The customer's two projects: one on the open board, one on the closed tab. */
const P: { open: string; closed: string } = { open: '', closed: '' };
/** The open project's three other addresses D2 takes: its slug, and a legacy address that moved to it. */
const A = { slug: '', legacy: `w8d-legacy-${Date.now()}` };

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query("DELETE FROM legacy_slugs WHERE entity = 'request' AND old_slug LIKE 'w8d-legacy-%'");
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
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.c = await signIn(C, 'عميل');
      who.w = await signIn(W, 'مشرف');
      who.v = await signIn(V, 'زائر آخر');
    } finally { await first.close(); }
    // Published and past review, as the board shows them; the newest projects, so each is on its tab's first page.
    for (const [k, status] of [['open', 'open'], ['closed', 'closed']] as const) {
      P[k] = (await owner.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
        VALUES ($1, $2, 'بناء ملحق خارجي', $3, now(), now()) RETURNING id`, [who.c.id, `w8d-${k}-${Date.now()}`, status])).rows[0].id as string;
    }
    A.slug = (await owner.query('SELECT slug FROM requests WHERE id = $1', [P.open])).rows[0].slug as string;
    await owner.query("INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('request', $1, $2)", [A.legacy, P.open]);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
/** Which of the customer's two projects D1 lists on [tab], and what D2 and D8 answer for each, as whoever [headers] say. */
async function seen(app: Server, headers: Record<string, string>): Promise<{ open: boolean; closed: boolean; pages: number[]; views: number[] }> {
  const listed = async (tab: string, id: string) => {
    const res = await app.inject({ method: 'GET', url: `/api/v1/requests?status=${tab}&limit=50`, headers });
    assert.equal(res.statusCode, 200, `${tab}: ${res.body}`);
    return (res.json().items as { id: string }[]).some((r) => r.id === id);
  };
  const page = async (address: string) =>
    (await app.inject({ method: 'GET', url: `/api/v1/requests/${encodeURIComponent(address)}`, headers })).statusCode;
  // A guest's view is counted by the client's own key (8–64 characters); a signed-in caller's by the account.
  const view = async (id: string) => (await app.inject({ method: 'POST', url: `/api/v1/requests/${id}/views`, headers,
    payload: { viewer: 'w8d-test-viewer' } })).statusCode;
  return { open: await listed('open', P.open), closed: await listed('closed', P.closed),
    // D2 by each address it takes: the open project by id, by slug and by a legacy address (a 301 to the slug), and
    // the closed one by id.
    pages: [await page(P.open), await page(A.slug), await page(A.legacy), await page(P.closed)],
    views: [await view(P.open), await view(P.closed)] };
}

describe('W-8d: a project that is not owner_visible is on nobody\'s board and opens for nobody', () => {
  test('owner_visible: on both tabs, open, and a view taken, for its customer, a moderator, a guest and another account (the control)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const headers of [who.c.headers, who.w.headers, APP, who.v.headers]) {
        assert.deepEqual(await seen(app, headers), { open: true, closed: true, pages: [200, 200, 301, 200], views: [200, 200] });
      }
    } finally { await app.close(); }
  });

  test('not owner_visible: neither tab lists it, and its page and a view of it are a 404 — to its own customer, to an elevated moderator, to a guest and to another account', async (t) => {
    if (needDb(t)) return; const app = serve();
    const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1', [who.w.id])).rows.map((r) => r.id as string);
    assert.equal(session.length, 1, 'W signed in once');
    try {
      await owner!.query('UPDATE requests SET owner_visible = false WHERE id = ANY($1)', [[P.open, P.closed]]);
      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1)', [who.w.id]);
      await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
        [who.w.id, session[0]]);
      // CONTROL: W's own session is an elevated moderator's, read as withActor sets it, and row security admits the
      // hidden projects to W and to their customer, on the table the views read — so what the routes leave out, the
      // views leave out themselves (0340).
      const c = await pool!.connect();
      try {
        for (const [id, sess] of [[who.w.id, session[0]], [who.c.id, null]] as const) {
          await c.query('BEGIN');
          const s = sess ?? (await owner!.query('SELECT id FROM sessions WHERE account_id = $1', [id])).rows[0].id;
          await c.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)",
            [id, s]);
          const { rows: [r] } = await c.query('SELECT app_is_moderator() AS m, count(*)::int AS n FROM requests WHERE id = ANY($1)', [[P.open, P.closed]]);
          assert.deepEqual([r.m, r.n], [id === who.w.id, 2], `CONTROL: row security admits both hidden projects to ${id === who.w.id ? 'W' : 'their customer'}`);
          await c.query('COMMIT');
        }
      } finally { c.release(); }
      assert.deepEqual(await seen(app, who.c.headers), { open: false, closed: false, pages: [404, 404, 404, 404], views: [404, 404] }, 'its own customer');
      assert.deepEqual(await seen(app, who.w.headers), { open: false, closed: false, pages: [404, 404, 404, 404], views: [404, 404] }, 'an elevated moderator');
      assert.deepEqual(await seen(app, APP), { open: false, closed: false, pages: [404, 404, 404, 404], views: [404, 404] }, 'a guest');
      assert.deepEqual(await seen(app, who.v.headers), { open: false, closed: false, pages: [404, 404, 404, 404], views: [404, 404] }, 'another account');
    } finally {
      await owner!.query('DELETE FROM moderator_elevations WHERE account_id = $1', [who.w.id]);
      await owner!.query('DELETE FROM moderators WHERE account_id = $1', [who.w.id]);
      await owner!.query('UPDATE requests SET owner_visible = true WHERE id = ANY($1)', [[P.open, P.closed]]);
      await app.close();
    }
  });
});
