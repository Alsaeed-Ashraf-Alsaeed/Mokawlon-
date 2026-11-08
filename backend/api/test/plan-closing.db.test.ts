// منصة مقاولون — E7 over HTTP, against the database (0385): an agreed schedule is deleted by both. The customer asks
// (POST /plan/closing) or takes it back (DELETE /plan/closing); the contractor answers (POST /plan/closing/answer), yes
// deleting it and no leaving it exactly as it was; while an ask stands no milestone moves.
//
// What the doors DO is 0385's suite. This file proves the ROUTES: the read's `closeAskedAt`, every named refusal as a
// named answer, the oracle at the HTTP layer, and an answer that is only ever a JSON boolean.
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
import { answerPlanClose } from '../../core/src/plan.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552183732', CONTRACTOR = '+966552183733', RIVAL = '+966552183734';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who;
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
  // The cleanup asks for the stage key's deferral (0270); every route keeps it immediate.
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED'); await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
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
    customer = await signIn(CUSTOMER, 'عميل', false); contractor = await signIn(CONTRACTOR, 'مقاول', true); rival = await signIn(RIVAL, 'منافس', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['بناء ملحق خارجي من غرفتين ودورة مياه', 'تمديد شبكة كهرباء كاملة وتركيب لوحة توزيع', 'ترميم المطبخ مع تغيير السيراميك والدواليب',
  'تركيب مظلة سيارات من الحديد المجلفن', 'عزل مائي لسطح الفيلا ومعالجة تسريبات', 'تشطيب شقة كاملة دهان وأرضيات وأبواب',
  'بناء سور خارجي للفيلا مع بوابة حديد'];
let n = 0;
/** A hired project, through the doors: posted, opened by the owner, quoted, and the quote approved (D16). */
async function hired(app: Server): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const req = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [req]);
  const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload: { message: 'عرض', price: 300000 } });
  assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
  const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q.json().id}/decision`, headers: customer.headers, payload: { decision: 'approved' } });
  assert.equal(d.statusCode, 200, JSON.stringify(d.json()));
  return req;
}
const THREE = [{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'العظم', amount: 120000, dueAt: '2027-03-01' }, { id: 's3', title: 'التشطيب', amount: 80000 }];
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const get = (app: Server, who: Who, req: string) => app.inject({ method: 'GET', url: `/api/v1/requests/${req}/plan`, headers: who.headers });
const put = (app: Server, who: Who, req: string, stages: object[]) => app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/plan`, headers: who.headers, payload: { stages } });
const accept = (app: Server, who: Who, req: string, structureVersion: string) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/plan/accept`, headers: who.headers, payload: { structureVersion } });
const move = (app: Server, who: Who, req: string, stage: string, next: string, note?: string) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/plan/stages/${stage}/move`, headers: who.headers, payload: { next, ...(note ? { note } : {}) } });
const del = (app: Server, who: Who, req: string) => app.inject({ method: 'DELETE', url: `/api/v1/requests/${req}/plan`, headers: who.headers });

const closing = (app: Server, who: Who, req: string, method: 'POST' | 'DELETE') =>
  app.inject({ method, url: `/api/v1/requests/${req}/plan/closing`, headers: who.headers });
const answer = (app: Server, who: Who, req: string, payload: unknown) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/plan/closing/answer`, headers: { ...who.headers, 'content-type': 'application/json' }, payload: JSON.stringify(payload) });
/** A hired project whose schedule the contractor accepted: what E7 is about. */
async function agreed(app: Server): Promise<string> {
  const req = await hired(app);
  const v = (await put(app, customer, req, THREE)).json().structureVersion as string;
  assert.equal((await accept(app, contractor, req, v)).statusCode, 200);
  return req;
}
const without = (plan: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(Object.entries(plan).filter(([k]) => !keys.includes(k)));

describe('an agreed schedule is deleted by both (E7)', () => {
  test('the read carries closeAskedAt to both parties; the ask is the customer\'s, once, and a never-accepted schedule is refused by name', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const fresh = await hired(app);
      await put(app, customer, fresh, THREE);
      assert.equal((await get(app, customer, fresh)).json().closeAskedAt, null);
      assert.deepEqual(refusal(await closing(app, customer, fresh, 'POST')), { status: 409, code: 'conflict', reason: 'never_accepted' });
      const req = await agreed(app);
      assert.equal((await get(app, contractor, req)).json().closeAskedAt, null);
      assert.deepEqual(refusal(await closing(app, contractor, req, 'POST')), { status: 403, code: 'forbidden', reason: 'not_the_customer' });
      assert.deepEqual(refusal(await closing(app, rival, req, 'POST')), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await closing(app, customer, NOWHERE, 'POST')), { status: 404, code: 'not_found' });
      const a = await closing(app, customer, req, 'POST');
      assert.equal(a.statusCode, 200, JSON.stringify(a.json()));
      const at = a.json().closeAskedAt as string; assert.ok(!Number.isNaN(Date.parse(at)));
      assert.equal((await closing(app, customer, req, 'POST')).json().closeAskedAt, at, 'a second ask is a new one');
      for (const who of [customer, contractor]) assert.equal((await get(app, who, req)).json().closeAskedAt, at);
      // While it stands no milestone moves.
      const s1 = (await get(app, contractor, req)).json().stages[0].id as string;
      assert.deepEqual(refusal(await move(app, contractor, req, s1, 'inProgress')), { status: 409, code: 'conflict', reason: 'close_asked' });
    } finally { await app.close(); }
  });

  test('the contractor refuses: 200 closed false, and the schedule reads as it did before the ask; answering again is not_asked', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await agreed(app);
      const before_ = (await get(app, customer, req)).json();
      await closing(app, customer, req, 'POST');
      assert.deepEqual(refusal(await answer(app, customer, req, { agree: false })), { status: 403, code: 'forbidden', reason: 'not_the_contractor' });
      assert.deepEqual(refusal(await answer(app, rival, req, { agree: false })), { status: 404, code: 'not_found' });
      const r = await answer(app, contractor, req, { agree: false });
      assert.equal(r.statusCode, 200, JSON.stringify(r.json())); assert.deepEqual(r.json(), { closed: false });
      const after_ = (await get(app, customer, req)).json();
      assert.equal(after_.closeAskedAt, null);
      // Only the row's touch moved (`updated_at`); the schedule itself is as it was.
      assert.deepEqual(without(after_, 'updatedAt'), without(before_, 'updatedAt'));
      assert.deepEqual(refusal(await answer(app, contractor, req, { agree: true })), { status: 409, code: 'conflict', reason: 'not_asked' });
      const s1 = after_.stages[0].id as string;
      assert.deepEqual((await move(app, contractor, req, s1, 'inProgress')).json(), { status: 'inProgress' });
      assert.deepEqual(refusal(await closing(app, customer, req, 'POST')), { status: 409, code: 'conflict', reason: 'stage_started' });
    } finally { await app.close(); }
  });

  test('the contractor agrees: 200 closed true, and the schedule is gone for both', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await agreed(app);
      await closing(app, customer, req, 'POST');
      const r = await answer(app, contractor, req, { agree: true });
      assert.equal(r.statusCode, 200, JSON.stringify(r.json())); assert.deepEqual(r.json(), { closed: true });
      for (const who of [customer, contractor]) assert.deepEqual(refusal(await get(app, who, req)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await answer(app, contractor, req, { agree: true })), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });

  test('the customer withdraws: 204 with an ask and without; the contractor and a stranger cannot; the contractor\'s answer then finds none', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await agreed(app);
      assert.equal((await closing(app, customer, req, 'DELETE')).statusCode, 204, 'nothing asked');
      await closing(app, customer, req, 'POST');
      assert.deepEqual(refusal(await closing(app, contractor, req, 'DELETE')), { status: 403, code: 'forbidden', reason: 'not_the_customer' });
      assert.deepEqual(refusal(await closing(app, rival, req, 'DELETE')), { status: 404, code: 'not_found' });
      assert.equal((await closing(app, customer, req, 'DELETE')).statusCode, 204);
      assert.equal((await get(app, contractor, req)).json().closeAskedAt, null);
      assert.deepEqual(refusal(await answer(app, contractor, req, { agree: true })), { status: 409, code: 'conflict', reason: 'not_asked' });
      assert.notDeepEqual(refusal(await get(app, customer, req)), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });

  test('only a JSON boolean is an answer: a string, a number, null, nothing or another field is a 400 and changes nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await agreed(app);
      await closing(app, customer, req, 'POST');
      for (const [payload, field] of [[{ agree: 'true' }, 'agree'], [{ agree: 1 }, 'agree'], [{ agree: null }, 'agree'], [{ agree: 'false' }, 'agree']] as const) {
        const r = await answer(app, contractor, req, payload);
        assert.equal(r.statusCode, 400, `${JSON.stringify(payload)} answered ${r.statusCode}`);
        assert.equal(r.json().error.field, field, JSON.stringify(payload));
      }
      assert.equal((await answer(app, contractor, req, {})).statusCode, 400, 'no answer');
      assert.equal((await answer(app, contractor, req, { agree: true, also: 1 })).statusCode, 400, 'an unknown field');
      // CONTROL: the ask is still standing, and a real answer is taken.
      assert.ok((await get(app, customer, req)).json().closeAskedAt);
      assert.deepEqual((await answer(app, contractor, req, { agree: false })).json(), { closed: false });
    } finally { await app.close(); }
  });

  test('a refusal may say why (0386): the customer\'s notice carries it; a reason with a yes, or not a string, or over 300, is a 400 and changes nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await agreed(app);
      await closing(app, customer, req, 'POST');
      const why = 'تم شراء مواد المرحلة الأولى، ونتفاهم على تعديلها بدل حذفها';
      for (const [payload, label] of [[{ agree: true, reason: why }, 'a reason with a yes'], [{ agree: false, reason: 7 }, 'a number'],
        [{ agree: false, reason: null }, 'null'], [{ agree: false, reason: 'س'.repeat(301) }, 'over 300']] as const) {
        const r = await answer(app, contractor, req, payload);
        assert.equal(r.statusCode, 400, `${label} answered ${r.statusCode}`);
        assert.equal(r.json().error.field, 'reason', label);
      }
      // Nothing above deleted it, or cleared the ask.
      assert.ok((await get(app, customer, req)).json().closeAskedAt, 'a refused answer touched the ask');
      const r = await answer(app, contractor, req, { agree: false, reason: `  ${why}\n` });
      assert.equal(r.statusCode, 200, JSON.stringify(r.json())); assert.deepEqual(r.json(), { closed: false });
      const told = (await owner!.query(
        `SELECT title, body FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'رُفض طلب حذف الخطة'`, [customer.id, req])).rows;
      assert.deepEqual(told, [{ title: 'رُفض طلب حذف الخطة', body: `رفض المقاول حذف خطة المراحل والدفعات، فبقيت كما هي. السبب: ${why}` }]);
      // Exactly 300 is a reason.
      await closing(app, customer, req, 'POST');
      assert.deepEqual((await answer(app, contractor, req, { agree: false, reason: 'س'.repeat(300) })).json(), { closed: false });
      // A reason with a yes is refused at the wire before anything is read: with nothing asked it is still the reason's
      // 400, never the door's not_asked — and to a stranger the same, never a 404.
      assert.equal((await get(app, customer, req)).json().closeAskedAt, null);
      for (const who of [contractor, rival]) {
        const r = await answer(app, who, req, { agree: true, reason: why });
        assert.deepEqual({ status: r.statusCode, field: r.json().error.field }, { status: 400, field: 'reason' });
      }
      // Behind the wire, the door refuses it too, and core names it: reached directly, as a live session.
      await closing(app, customer, req, 'POST');
      const sessionId = (await owner!.query(
        `SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`, [contractor.id])).rows[0].id as string;
      const out = await withActor(pool!, { role: 'user', accountId: contractor.id, sessionId }, (tx) => answerPlanClose(tx, req, true, why));
      assert.deepEqual(out, { outcome: 'reason_on_refusal' });
      assert.ok((await get(app, customer, req)).json().closeAskedAt, 'the refused yes deleted the schedule or took the ask');
    } finally { await app.close(); }
  });
});
