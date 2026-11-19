// منصة مقاولون — two sends of one review at once (rev, H6-1 B): the second is `already_reviewed`,
// the same 409 as any second review of a job, never a 500.
//
// `review_write` checks, then inserts. Two F1 calls for one job can both pass the check before
// either commits; the partial unique index `reviews_once_per_job` — the once-per-job rule itself —
// then refuses the second when the first commits, and core names that refusal like the door's own.
// A race decided by timing proves nothing unless it was entered, so the first send is held open on
// a connection of its own, and the test commits it only once the second is seen WAITING on it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt. Shared with reviews.db.test.ts: the suite runs
// one file at a time, and each removes its accounts by phone.
const CUSTOMER = '+966552180087', CONTRACTOR = '+966552180088';
const PHONES = [CUSTOMER, CONTRACTOR];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who;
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
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
type Server = ReturnType<typeof buildServer>;
/** A live hire ended as production ends one while its contractor can answer (0491: the customer's D6 finishes alone only for a
 *  contractor gone): the customer's close request in the hire's chat (0481), and the contractor's yes. */
async function closedByBoth(app: Server, req: string, answerer: Who = contractor): Promise<void> {
  const { rows: [h] } = await owner!.query(
    'SELECT engagement_chat(e.id) AS chat FROM engagements e WHERE e.request_id = $1 AND e.cancelled_at IS NULL', [req]);
  const asked = await app.inject({ method: 'POST', url: `/api/v1/chats/${h.chat}/close`, headers: customer.headers });
  assert.equal(asked.statusCode, 200, asked.body);
  const yes = await app.inject({ method: 'POST', url: `/api/v1/project-asks/${asked.json().closing.id}/answer`,
    headers: answerer.headers, payload: { accept: true } });
  assert.equal(yes.statusCode, 200, yes.body);
}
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
    const first = serve();
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل', false); contractor = await signIn(CONTRACTOR, 'مقاول', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });

test('two sends of one review at once: the one that waited is refused as already_reviewed (409), and the job keeps one review', async (t) => {
  if (!pool) { t.skip(`no database: ${why}`); return; }
  const app = serve();
  const held = new pg.Client({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
  await held.connect();
  try {
    // A hired project, through the doors (D3, D13, D16).
    const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
      payload: { details: 'ترميم واجهة المنزل وتغيير البلاط الخارجي', cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
    assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
    const req = made.json().id as string;
    await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [req]);
    const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload: { message: 'عرض', price: 1000 } });
    assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
    const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q.json().id}/decision`, headers: customer.headers, payload: { decision: 'approved' } });
    assert.equal(d.statusCode, 200, JSON.stringify(d.json()));
    // A hire is rated once it has ended (0389): closed when both agree.
    await closedByBoth(app, req);

    // The first send, held open: the door F1 calls, as the same customer, not yet committed.
    await held.query('BEGIN');
    await held.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [customer.id]);
    assert.equal((await held.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
    await held.query("SELECT review_write($1, $2, 4, '', NULL::jsonb)", [contractor.id, req]);
    const heldPid = (await held.query('SELECT pg_backend_pid() AS p')).rows[0].p as number;

    // The second, through the route. The first is invisible to it, so it passes the check and
    // waits on the index. Proved by the lock table — every role reads pg_locks — before the first
    // commits: an answer from a second send that never waited would prove nothing about the race.
    const second = app.inject({ method: 'POST', url: `/api/v1/contractors/${contractor.id}/reviews`, headers: customer.headers, payload: { projectId: req, rate: 5 } });
    let waited = false;
    for (let i = 0; i < 200 && !waited; i++) {
      waited = (await owner!.query(`SELECT EXISTS (SELECT 1 FROM pg_locks w JOIN pg_locks h
                                      ON h.locktype = 'transactionid' AND h.transactionid = w.transactionid AND h.granted AND h.pid = $1
                                     WHERE w.locktype = 'transactionid' AND NOT w.granted) AS v`, [heldPid])).rows[0].v as boolean;
      if (!waited) await new Promise((r) => setTimeout(r, 50));
    }
    assert.ok(waited, 'the second send never waited on the first — the race was not entered');
    await held.query('COMMIT');

    const res = await second;
    assert.deepEqual({ status: res.statusCode, ...res.json().error }, { status: 409, code: 'already_reviewed' });
    const { rows: [n] } = await owner!.query('SELECT count(*)::int AS n FROM reviews r JOIN engagements e ON e.id = r.engagement_id WHERE e.request_id = $1', [req]);
    assert.equal(n.n, 1, 'the job keeps exactly one review');
  } finally {
    await held.query('ROLLBACK').catch(() => {});
    await held.end();
    await app.close();
  }
});
