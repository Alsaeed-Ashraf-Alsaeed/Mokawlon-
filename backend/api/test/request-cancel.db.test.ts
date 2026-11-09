// منصة مقاولون — «إلغاء المشروع» over HTTP (0390; owner, 9 Nov, items 14 and 16): POST /requests/:id/cancel, the
// customer's alone; both sides rate once it is cancelled; D9/D10 say `cancelledAt`; D5 will not reopen it; and D7
// refuses a hired project's delete, telling nobody, until it is cancelled.
//
// What the doors DO is proved in `backend/db/test/0390_the_customer_cancels_a_hired_project.test.mjs`. This file
// proves the ROUTES: each outcome's status and reason, and that a refused delete's notices are rolled back with it.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552183896', CONTRACTOR = '+966552183897', STRANGER = '+966552183898';
const PHONES = [CUSTOMER, CONTRACTOR, STRANGER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, stranger: Who;
let city = 0, trade = 0;
const store: ObjectStore = {
  name: 'fake', async delete() {}, async move() {}, async settle() {},
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head() { return null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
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
      assert.ok(d.accessToken, `${name} never signed in`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل الإلغاء', false);
    contractor = await signIn(CONTRACTOR, 'مقاول الإلغاء', true);
    stranger = await signIn(STRANGER, 'غريب الإلغاء', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['ترميم حمامات شقة مع تغيير التمديدات كاملة', 'تركيب مظلات حديد مجلفن لموقف سيارتين', 'دهان واجهة فيلا من دورين مع المعالجة',
  'عزل مائي لخزان علوي وسطح الملحق الخارجي', 'تبليط حوش خارجي بحجر طبيعي مع التصريف', 'تمديد كهرباء كاملة لملحق جديد من غرفتين',
  'تركيب مطبخ ألمنيوم جديد مع سطح رخام', 'صيانة شبكة سباكة قديمة وتغيير السخانات', 'بناء سور خارجي بارتفاع ثلاثة أمتار',
  'تركيب أرضيات باركيه لثلاث غرف نوم', 'تشطيب مجلس رجال مع جبس وإنارة مخفية', 'تركيب نظام كاميرات مراقبة للمنزل كاملًا'];
for (const j of JOBS) assert.ok(j.length >= 20, `D3 takes twenty characters at least: ${j}`);
let n = 0;
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00390';

/** A project posted through D3 and opened; `hire` hires the contractor through D13 and D16. */
async function project(app: Server, { hire = true }: { hire?: boolean } = {}): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const req = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [req]);
  if (!hire) return req;
  const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload: { message: 'عرض', price: 1000 } });
  assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
  const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q.json().id}/decision`, headers: customer.headers, payload: { decision: 'approved' } });
  assert.equal(d.statusCode, 200, JSON.stringify(d.json()));
  await owner!.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[customer.id, contractor.id]]);
  return req;
}
const cancel = (app: Server, who: Who, req: string) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/cancel`, headers: who.headers });
const titles = async (who: Who) => (await owner!.query(
  "SELECT title FROM notifications WHERE account_id = $1 AND type = 'requestUpdate' ORDER BY created_at, id", [who.id])).rows.map((r) => r.title as string);

describe('«إلغاء المشروع» over HTTP', () => {
  test('the customer cancels: 200 closed, D10 and D9 say cancelledAt, the contractor is told, and both sides rate', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(app);
      const before = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${req}`, headers: customer.headers })).json();
      assert.equal(before.status, 'inProgress'); assert.equal(before.cancelledAt, null);
      const c = await cancel(app, customer, req);
      assert.equal(c.statusCode, 200, JSON.stringify(c.json()));
      assert.deepEqual(c.json(), { status: 'closed' });

      const mine = (await app.inject({ method: 'GET', url: `/api/v1/me/requests/${req}`, headers: customer.headers })).json();
      assert.equal(mine.status, 'closed');
      assert.ok(typeof mine.cancelledAt === 'string' && !Number.isNaN(Date.parse(mine.cancelledAt)), JSON.stringify(mine.cancelledAt));
      const list = (await app.inject({ method: 'GET', url: '/api/v1/me/requests', headers: customer.headers })).json();
      assert.equal(list.items.find((r: { id: string }) => r.id === req)?.cancelledAt, mine.cancelledAt);
      // A project merely posted says null, in the list as in the row.
      const plain = await project(app, { hire: false });
      const listed = (await app.inject({ method: 'GET', url: '/api/v1/me/requests', headers: customer.headers })).json();
      assert.equal(listed.items.find((r: { id: string }) => r.id === plain)?.cancelledAt, null);

      assert.deepEqual(await titles(contractor), ['تم إلغاء المشروع']);
      assert.deepEqual(await titles(customer), []);

      // 0389: a cancelled hire is rated, both ways — F1 by the customer, F4 by the contractor.
      const f1 = await app.inject({ method: 'POST', url: `/api/v1/contractors/${contractor.id}/reviews`, headers: customer.headers, payload: { projectId: req, rate: 2 } });
      assert.equal(f1.statusCode, 200, JSON.stringify(f1.json()));
      const f4 = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/reviews`, headers: contractor.headers, payload: { rate: 3 } });
      assert.equal(f4.statusCode, 200, JSON.stringify(f4.json()));
    } finally { await app.close(); }
  });

  test('the customer\'s alone: the hired contractor, a stranger, no project — one 404; nothing changes', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(app);
      for (const [label, who, id] of [['the hired contractor', contractor, req], ['a stranger', stranger, req], ['no such project', customer, NOWHERE]] as const) {
        assert.deepEqual(refusal(await cancel(app, who, id)), { status: 404, code: 'not_found' }, label);
      }
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/cancel`, headers: APP })).statusCode, 401);
      assert.equal((await app.inject({ method: 'POST', url: '/api/v1/requests/not-a-uuid/cancel', headers: customer.headers })).statusCode, 400);
      assert.equal((await owner!.query('SELECT status::text FROM requests WHERE id = $1', [req])).rows[0].status, 'inProgress');
      assert.deepEqual(await titles(contractor), []);
    } finally { await app.close(); }
  });

  test('only a project in progress: an open one, and a second cancel, are 409 not_cancellable', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const open = await project(app, { hire: false });
      assert.deepEqual(refusal(await cancel(app, customer, open)), { status: 409, code: 'conflict', reason: 'not_cancellable' });
      const req = await project(app);
      assert.equal((await cancel(app, customer, req)).statusCode, 200);
      assert.deepEqual(refusal(await cancel(app, customer, req)), { status: 409, code: 'conflict', reason: 'not_cancellable' });
      assert.deepEqual(await titles(contractor), ['تم إلغاء المشروع'], 'the second cancel told the contractor again');
    } finally { await app.close(); }
  });

  test('D5: a cancelled project is not reopened, 409 request_cancelled; a project merely closed still reopens', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(app);
      await cancel(app, customer, req);
      const open = (id: string) => app.inject({ method: 'POST', url: `/api/v1/requests/${id}/status`, headers: customer.headers, payload: { status: 'open' } });
      assert.deepEqual(refusal(await open(req)), { status: 409, code: 'conflict', reason: 'request_cancelled' });
      const plain = await project(app, { hire: false });
      await owner!.query("UPDATE requests SET status = 'closed' WHERE id = $1", [plain]);
      const back = await open(plain);
      assert.equal(back.statusCode, 200, JSON.stringify(back.json()));
    } finally { await app.close(); }
  });

  test('D7: a hired project\'s delete is 409 request_hired and tells nobody; cancelled, it is deleted', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(app);
      const del = () => app.inject({ method: 'DELETE', url: `/api/v1/requests/${req}`, headers: customer.headers });
      assert.deepEqual(refusal(await del()), { status: 409, code: 'conflict', reason: 'request_hired' });
      // The applicants' notice is written first and rolled back with the refusal (core's savepoint).
      assert.deepEqual(await titles(contractor), [], 'a refused delete told the contractor it was deleted');
      assert.equal((await owner!.query('SELECT deleted_at IS NULL AS live FROM requests WHERE id = $1', [req])).rows[0].live, true);
      assert.equal((await cancel(app, customer, req)).statusCode, 200);
      assert.equal((await del()).statusCode, 204);
      assert.deepEqual(await titles(contractor), ['تم إلغاء المشروع', 'تم حذف الطلب']);
      assert.deepEqual(refusal(await del()), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });
});
