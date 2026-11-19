// منصة مقاولون — F5 over HTTP: GET /requests/:id/reviews/mine, F4's read back (C2, agreed with the app's lane, 9 Nov).
// The contractor's view of a project asks it to draw «قيّم العميل»: the caller's own review of THE OTHER PARTY of
// their hire there, and whether one may be written now, without that party's account id reaching them.
//
// What `can_review` and the door hold is proved in backend/db (0389's tests). This file proves the ROUTE: each
// party's answer through a hire's life (live, done, cancelled, rated), that it equals F2's where the caller can name
// the subject, that nothing in it names the other party, and one 404 for everybody who is no party to a hire there.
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
const CUSTOMER = '+966552183908', CONTRACTOR = '+966552183909', QUOTED = '+966552183910', STRANGER = '+966552183911';
const PHONES = [CUSTOMER, CONTRACTOR, QUOTED, STRANGER];
const NAMES = { customer: 'عميل التقييم المتبادل', contractor: 'مقاول التقييم المتبادل', quoted: 'مقاول بعرض فقط', stranger: 'غريب عن المشروع' };
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, quoted: Who, stranger: Who;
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
    customer = await signIn(CUSTOMER, NAMES.customer, false);
    contractor = await signIn(CONTRACTOR, NAMES.contractor, true);
    quoted = await signIn(QUOTED, NAMES.quoted, true);
    stranger = await signIn(STRANGER, NAMES.stranger, true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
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
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['ترميم حمامات شقة مع تغيير التمديدات كاملة', 'تركيب مظلات حديد مجلفن لموقف سيارتين', 'دهان واجهة فيلا من دورين مع المعالجة',
  'عزل مائي لخزان علوي وسطح الملحق الخارجي', 'تبليط حوش خارجي بحجر طبيعي مع التصريف'];
let n = 0;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00391';

/** A project posted through D3 and opened, the contractor hired through D13 and D16, `quoted` quoting beside them. */
async function hired(app: Server): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const req = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [req]);
  const other = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: quoted.headers, payload: { message: 'عرض آخر', price: 95000 } });
  assert.equal(other.statusCode, 200, JSON.stringify(other.json()));
  const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload: { message: 'عرض', price: 90000 } });
  assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
  const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q.json().id}/decision`, headers: customer.headers, payload: { decision: 'approved' } });
  assert.equal(d.statusCode, 200, JSON.stringify(d.json()));
  return req;
}
const mine = (app: Server, who: Who | null, req: string, query = '') =>
  app.inject({ method: 'GET', url: `/api/v1/requests/${req}/reviews/mine${query}`, headers: who ? who.headers : APP });
type Answer = { review: { rate: number; body: string; raterName: string } | null; canReview: boolean };
const brief = (a: Answer) => ({ review: a.review && `${a.review.rate} ${a.review.body} (${a.review.raterName})`, canReview: a.canReview });

describe('F5: the caller\'s own review of the other party on a project', () => {
  test('through a hire\'s life: live, nothing yet; done, both may rate; rated, the rater reads it back and may not again', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      for (const who of [contractor, customer]) {
        const live = await mine(app, who, req);
        assert.equal(live.statusCode, 200, live.body);
        assert.deepEqual(brief(live.json()), { review: null, canReview: false }, 'a live hire is rated when it ends (0389)');
      }
      await closedByBoth(app, req);
      for (const who of [contractor, customer]) assert.deepEqual(brief((await mine(app, who, req)).json()), { review: null, canReview: true });

      // The contractor rates the customer through F4, unnamed, and reads it back here.
      const f4 = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/reviews`, headers: contractor.headers, payload: { rate: 4.5, body: 'عميل ملتزم بالدفعات' } });
      assert.equal(f4.statusCode, 200, f4.body);
      const back = await mine(app, contractor, req);
      assert.deepEqual(brief(back.json()), { review: `4.5 عميل ملتزم بالدفعات (${NAMES.contractor})`, canReview: false });
      assert.equal(back.json().review.id, f4.json().id);
      // The customer's own question is untouched by the contractor's review.
      assert.deepEqual(brief((await mine(app, customer, req)).json()), { review: null, canReview: true });
      // A second F4 is refused, as F5 said it would be.
      const again = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/reviews`, headers: contractor.headers, payload: { rate: 1 } });
      assert.deepEqual([again.statusCode, again.json().error.code], [409, 'already_reviewed']);
    } finally { await app.close(); }
  });

  test('a cancelled project: both may rate, the contractor without naming the customer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const c = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/cancel`, headers: customer.headers });
      assert.equal(c.statusCode, 200, c.body);
      for (const who of [contractor, customer]) assert.deepEqual(brief((await mine(app, who, req)).json()), { review: null, canReview: true });
    } finally { await app.close(); }
  });

  test('the customer\'s answer is F2\'s, which the customer can ask by the contractor\'s id: before and after rating', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      await closedByBoth(app, req);
      const f2 = () => app.inject({ method: 'GET', url: `/api/v1/contractors/${contractor.id}/reviews/mine?projectId=${req}`, headers: customer.headers });
      assert.deepEqual((await mine(app, customer, req)).json(), (await f2()).json());
      const f1 = await app.inject({ method: 'POST', url: `/api/v1/contractors/${contractor.id}/reviews`, headers: customer.headers, payload: { projectId: req, rate: 3, body: 'تأخر في التسليم' } });
      assert.equal(f1.statusCode, 200, f1.body);
      const after = (await mine(app, customer, req)).json();
      assert.deepEqual(after, (await f2()).json());
      assert.deepEqual(brief(after), { review: `3 تأخر في التسليم (${NAMES.customer})`, canReview: false });
    } finally { await app.close(); }
  });

  test('nothing in the contractor\'s answer names the customer: neither their id nor their name, before or after', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      await closedByBoth(app, req);
      const before = (await mine(app, contractor, req)).body;
      await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/reviews`, headers: contractor.headers, payload: { rate: 5, body: 'تعامل راقٍ' } });
      const after = (await mine(app, contractor, req)).body;
      assert.ok(after.includes('تعامل راقٍ'), 'the control: the answer carries the review');
      for (const body of [before, after]) {
        assert.ok(!body.includes(customer.id), 'the customer\'s id');
        assert.ok(!body.includes(NAMES.customer), 'the customer\'s name');
      }
    } finally { await app.close(); }
  });

  test('one 404 for everybody who is no party to a hire there; 401 for a guest; 400 for what the route does not take', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      await closedByBoth(app, req);
      // The control: the hired contractor is answered.
      assert.equal((await mine(app, contractor, req)).statusCode, 200);
      const nobody = [[quoted, req, 'a contractor who quoted and was not hired'], [stranger, req, 'a stranger'],
        [contractor, NOWHERE, 'no such project']] as const;
      for (const [who, id, why] of nobody) {
        const res = await mine(app, who, id);
        assert.deepEqual([res.statusCode, res.json()], [404, { error: { code: 'not_found' } }], why);
      }
      const guest = await mine(app, null, req);
      assert.deepEqual([guest.statusCode, guest.json().error.code], [401, 'unauthenticated']);
      assert.equal((await mine(app, contractor, 'not-a-uuid')).statusCode, 400);
      assert.equal((await mine(app, contractor, req, `?projectId=${req}`)).statusCode, 400, 'an unknown parameter');
    } finally { await app.close(); }
  });
});
