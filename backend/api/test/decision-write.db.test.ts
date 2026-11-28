// منصة مقاولون — D16 over HTTP, against the database (batch 33): the decision that hires.
//
// Everything the decision DOES is proved in `backend/db/test/0259_the_decision_that_hires.test.mjs`
// against the door — the three sets, the near-misses, the injected failure, the race. This file
// proves the ROUTE: that the customer's tap reaches that door with the right pair, that every
// named refusal comes back as a named answer rather than a 500, and that the oracle holds at
// the HTTP layer too.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { decideApplication } from '../../core/src/application-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180017', WINNER = '+966552180018', RIVAL = '+966552180019';
const PHONES = [CUSTOMER, WINNER, RIVAL];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, winner: Who, rival: Who;
let city = 0, trade = 0;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل', false); winner = await signIn(WINNER, 'فائز', true); rival = await signIn(RIVAL, 'منافس', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['بناء ملحق خارجي من غرفتين ودورة مياه', 'تمديد شبكة كهرباء كاملة وتركيب لوحة توزيع', 'ترميم المطبخ مع تغيير السيراميك والدواليب',
  'تركيب مظلة سيارات من الحديد المجلفن', 'عزل مائي لسطح الفيلا ومعالجة تسريبات', 'تشطيب شقة كاملة دهان وأرضيات وأبواب', 'تنسيق حديقة منزلية وزراعة نجيل طبيعي',
  'صيانة مكيفات مركزية وتنظيف المجاري', 'هدم جدار داخلي وتوسعة صالة المجلس', 'تركيب مصعد منزلي لثلاثة أدوار'];
let n = 0;
/** An open project with a quote from each contractor; returns the three ids. */
async function situation(app: Server): Promise<{ req: string; win: string; riv: string }> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const req = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [req]);
  const q = async (who: Who) => {
    const r = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload: { message: 'عرض', price: 15000 } });
    assert.equal(r.statusCode, 200, JSON.stringify(r.json())); return r.json().id as string;
  };
  return { req, win: await q(winner), riv: await q(rival) };
}
const decide = (app: Server, who: Who, req: string, appId: string, decision: string) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${appId}/decision`, headers: who.headers, payload: { decision } });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const status = async (id: string) => (await owner!.query('SELECT status::text AS s FROM applications WHERE id = $1', [id])).rows[0].s;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

describe('the decision that hires (D16)', () => {
  test('approving hires: the winner reads approved, the rival reads rejected, the project left the board', async (t) => {
    if (needDb(t)) return; const app = serve();
    const { req, win, riv } = await situation(app);
    const res = await decide(app, customer, req, win, 'approved');
    assert.equal(res.statusCode, 200, JSON.stringify(res.json())); assert.equal(res.json().status, 'approved');
    // Each side reads its own quote back through D12 — the same route the screens use.
    const mineOf = async (who: Who) => (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers })).json();
    assert.equal((await mineOf(winner)).status, 'approved'); assert.equal((await mineOf(rival)).status, 'rejected');
    assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'inProgress');
    assert.equal(Number((await owner!.query('SELECT count(*) FROM engagements WHERE request_id = $1 AND cancelled_at IS NULL', [req])).rows[0].count), 1);
    // A second hire on the same project is refused by NAME, not as a 500.
    assert.deepEqual(refusal(await decide(app, customer, req, riv, 'approved')), { status: 409, code: 'conflict', reason: 'already_hired' });
    await app.close();
  });
  test('rejecting one is 200, and it is then not pending', async (t) => {
    if (needDb(t)) return; const app = serve();
    const { req, riv } = await situation(app);
    assert.equal((await decide(app, customer, req, riv, 'rejected')).statusCode, 200);
    assert.equal(await status(riv), 'rejected');
    assert.deepEqual(refusal(await decide(app, customer, req, riv, 'rejected')), { status: 409, code: 'conflict', reason: 'not_pending' });
    await app.close();
  });
  test('a project that is not open cannot hire, and the quote is untouched', async (t) => {
    if (needDb(t)) return; const app = serve();
    const { req, win } = await situation(app);
    await owner!.query("UPDATE requests SET status = 'closed' WHERE id = $1", [req]);
    assert.deepEqual(refusal(await decide(app, customer, req, win, 'approved')), { status: 409, code: 'conflict', reason: 'not_open' });
    assert.equal(await status(win), 'pending'); await app.close();
  });
  test('a contractor who blocked the customer cannot be hired — 409 by name, and the quote is untouched', async (t) => {
    if (needDb(t)) return; const app = serve();
    const { req, win } = await situation(app);
    // ONE CLIENT FOR THE WHOLE TRANSACTION. `pool.query('BEGIN')` runs on whichever pooled
    // client is free and the next `pool.query` may land on another — the first version of
    // this test did exactly that, left a client idle-in-transaction holding the block's row,
    // and the api db arm hung for minutes on a lock nobody would release.
    const asWinner = async (sql: string, params: unknown[]) => {
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [winner.id]);
        await c.query(sql, params); await c.query('COMMIT');
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    };
    // 0528: a block through the app withdraws the contractor's own pending offer, so the zombie pair this test hires is one the LOADER blocked (history keeps its state, 0261).
    await owner!.query('BEGIN');
    try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [winner.id, customer.id]); await owner!.query('COMMIT'); }
    catch (e) { await owner!.query('ROLLBACK'); throw e; }
    try {
      assert.deepEqual(refusal(await decide(app, customer, req, win, 'approved')), { status: 409, code: 'conflict', reason: 'blocked' });
      assert.equal(await status(win), 'pending');
    } finally {
      // A block belongs to the person who set it, so it is removed as them too.
      await asWinner('DELETE FROM blocks WHERE blocker_id = $1', [winner.id]);
    }
    await app.close();
  });
  test('THE ORACLE: not yours, no such quote, and a quote on the WRONG project are ONE 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    const a = await situation(app), b = await situation(app);
    assert.equal(await status(a.win), 'pending');           // control: the quote exists
    for (const [what, res] of [
      ['the rival deciding the customer\'s project', await decide(app, rival, a.req, a.win, 'approved')],
      ['the winner deciding their own quote', await decide(app, winner, a.req, a.win, 'approved')],
      ['a quote id that does not exist', await decide(app, customer, a.req, NOWHERE, 'approved')],
      ['a project id that does not exist', await decide(app, customer, NOWHERE, a.win, 'approved')],
      // The pair check in core: a quote of the customer's OWN project b, under project a's URL.
      ['a real quote under the wrong project', await decide(app, customer, a.req, b.win, 'approved')],
    ] as const) assert.deepEqual(refusal(res), { status: 404, code: 'not_found' }, `${what} got a distinguishable answer`);
    assert.equal(await status(a.win), 'pending'); assert.equal(await status(b.win), 'pending');
    await app.close();
  });
  test('the wire refuses what the door would: no un-decide, no unknown word, no anonymous tap', async (t) => {
    if (needDb(t)) return; const app = serve();
    const { req, win } = await situation(app);
    assert.equal((await decide(app, customer, req, win, 'pending')).statusCode, 400);
    assert.equal((await decide(app, customer, req, win, 'hired')).statusCode, 400);
    assert.equal((await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${win}/decision`, headers: APP, payload: { decision: 'approved' } })).statusCode, 401);
    assert.equal(await status(win), 'pending'); await app.close();
  });
  test('core answers the same as the wire, called as the website calls it', async (t) => {
    if (needDb(t)) return; const app = serve();
    const { req, win, riv } = await situation(app);
    const sessionId = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [customer.id])).rows[0]?.id as string;
    assert.ok(sessionId);
    const actor = { role: 'user' as const, accountId: customer.id, sessionId };
    assert.deepEqual(await withActor(pool!, actor, (tx) => decideApplication(tx, req, win, 'approved')), { outcome: 'decided', status: 'approved' });
    assert.deepEqual(await withActor(pool!, actor, (tx) => decideApplication(tx, req, riv, 'approved')), { outcome: 'already_hired' });
    assert.deepEqual(await withActor(pool!, actor, (tx) => decideApplication(tx, NOWHERE, win, 'approved')), { outcome: 'unknown' });
    await app.close();
  });
});
