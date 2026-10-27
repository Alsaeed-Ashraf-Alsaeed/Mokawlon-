// منصة مقاولون — W-8g over HTTP: a project's page (D2) says whether the caller blocked its customer. The app's saved
// projects screen skipped such a project on Firebase by the customer's number, which D2 does not send, and a saved
// project is opened by its id, past the board's filter — so the bit is the server's, from the caller's own `blocks`
// rows, the direction D1's clause reads. The direction it does NOT say, because saying it would tell a customer who
// blocked them. And the page still opens: what to do with the bit is the screen's.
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
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: the viewer who blocks, the customer
// blocked, a customer who blocked the viewer, and another caller.
const V = '+966552160365', C = '+966552160366', D = '+966552160367', W = '+966552160368';
const PHONES = [V, C, D, W];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
/** C's project on the open board and C's on the closed tab; D's on the open board. */
const P: Record<'cOpen' | 'cClosed' | 'd', string> = { cOpen: '', cClosed: '', d: '' };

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
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.v = await signIn(V, 'زائر يحجب');
      who.c = await signIn(C, 'عميل محجوب');
      who.d = await signIn(D, 'عميل حجب الزائر');
      who.w = await signIn(W, 'زائر آخر');
      // Published and past review, as the board shows them.
      const project = async (by: Who, status: string, key: string) => (await owner!.query(
        `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
         VALUES ($1, $2, 'ترميم واجهة', $3, now(), now()) RETURNING id`,
        [by.id, `w8g-${key}-${process.pid}`, status])).rows[0].id as string;
      P.cOpen = await project(who.c, 'open', 'c-open');
      P.cClosed = await project(who.c, 'closed', 'c-closed');
      P.d = await project(who.d, 'open', 'd');
      // Through M2, each as themselves — `blocks` refuses a block written by anyone else.
      for (const [by, of] of [[who.v, who.c], [who.d, who.v]] as const) {
        const b = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${of.id}`, headers: by.headers });
        assert.ok(b.statusCode < 300, `the block did not land: ${b.statusCode} ${b.body}`);
      }
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Server = ReturnType<typeof buildServer>;
/** D2 for [id], as whoever [headers] say: the page must open, and this is its flag. */
async function flag(app: Server, id: string, headers: Record<string, string>): Promise<unknown> {
  const res = await app.inject({ method: 'GET', url: `/api/v1/requests/${id}`, headers });
  assert.equal(res.statusCode, 200, `the page did not open: ${res.body}`);
  const body = res.json() as { id: string; details: string; customerBlockedByCaller?: unknown };
  assert.equal(body.id, id);
  assert.equal(body.details, 'ترميم واجهة', 'the page opened without its body');
  return body.customerBlockedByCaller;
}

describe('W-8g: a project\'s page says whether the caller blocked its customer', () => {
  test('to the blocker, on both tabs\' states; the page still opens, whole', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.equal(await flag(app, P.cOpen, who.v.headers), true, 'an open project of a customer the caller blocked');
      assert.equal(await flag(app, P.cClosed, who.v.headers), true, 'a closed project of a customer the caller blocked');
      assert.equal(await flag(app, P.d, who.v.headers), false, 'a project of a customer the caller did not block');
    } finally { await app.close(); }
  });

  test('not to another caller, nor to a guest — the CONTROL: the same pages, false', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (const id of [P.cOpen, P.cClosed]) {
        assert.equal(await flag(app, id, who.w.headers), false, 'another caller read the blocker\'s block');
        assert.equal(await flag(app, id, APP), false, 'a guest read a block');
      }
    } finally { await app.close(); }
  });

  test('ONE DIRECTION: a customer who blocked the caller is not said to be blocked, and no customer\'s own page says who blocked them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // D blocked V: V's page of D's project says nothing of it.
      assert.equal(await flag(app, P.d, who.v.headers), false, 'the caller learned that the customer blocked them');
      // C was blocked by V, D blocked V: each one's own page is false.
      assert.equal(await flag(app, P.cOpen, who.c.headers), false, 'a customer learned that someone blocked them');
      assert.equal(await flag(app, P.d, who.d.headers), false);
    } finally { await app.close(); }
  });

  test('unblocked, it is false again — read when asked, not kept', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const u = await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${who.c.id}`, headers: who.v.headers });
      assert.ok(u.statusCode < 300, `the unblock did not land: ${u.statusCode} ${u.body}`);
      assert.equal(await flag(app, P.cOpen, who.v.headers), false);
      const b = await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.c.id}`, headers: who.v.headers });
      assert.ok(b.statusCode < 300, `the block did not land again: ${b.statusCode} ${b.body}`);
      assert.equal(await flag(app, P.cOpen, who.v.headers), true);
    } finally { await app.close(); }
  });
});
