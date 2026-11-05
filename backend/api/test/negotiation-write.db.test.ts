// منصة مقاولون — D15 and D17 over HTTP, against the database (batch 35, migration 0262): rounds and site visits.
//
// What the doors DO is proved against them in `backend/db/test/0260_a_quote_is_negotiated.test.mjs`.
// This file proves the ROUTES: the pair check, every named refusal as a named answer, the wire's
// own refusals (a past visit is a 400 with an issue, not a 500), and the oracle at the HTTP layer.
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
import { fileRound, setVisit } from '../../core/src/application-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180025', CONTRACTOR = '+966552180026', RIVAL = '+966552180027';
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
  // As the loader: these fixtures hold negotiation rounds, which are append-only (batch 34).
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); await owner!.query('COMMIT'); }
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
  'تركيب مظلة سيارات من الحديد المجلفن', 'عزل مائي لسطح الفيلا ومعالجة تسريبات', 'تشطيب شقة كاملة دهان وأرضيات وأبواب', 'تنسيق حديقة منزلية وزراعة نجيل طبيعي', 'صيانة مكيفات مركزية وتنظيف مجاري الهواء', 'عزل أسطح مائي وحراري لمبنى من دورين'];
let n = 0;
async function situation(app: Server): Promise<{ req: string; q: string }> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const req = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [req]);
  const r = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload: { message: 'عرض', price: 15000 } });
  assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
  return { req, q: r.json().id as string };
}
const round = (app: Server, who: Who, req: string, q: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/rounds`, headers: who.headers, payload: body });
const visit = (app: Server, who: Who, req: string, q: string, body: object) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/${q}/visit`, headers: who.headers, payload: body });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const FUTURE = '2026-12-01T09:30:00+03:00';

describe('a round in the negotiation (D15)', () => {
  test('both sides file, the quote\'s summary follows, and the ninth is refused by name', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    let r = await round(app, customer, req, q, { kind: 'counter', price: 12000, note: 'ممكن؟' });
    assert.equal(r.statusCode, 200, JSON.stringify(r.json())); assert.equal(r.json().negotiation, 'countered');
    r = await round(app, contractor, req, q, { kind: 'accepted', price: 12000 });
    assert.equal(r.json().negotiation, 'agreed');
    const mine = (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers })).json();
    assert.equal(mine.price, 12000); assert.equal(mine.negotiation, 'agreed');
    for (let i = 0; i < 6; i++) assert.equal((await round(app, i % 2 ? customer : contractor, req, q, { kind: 'counter' })).statusCode, 200);
    assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'counter' })), { status: 409, code: 'conflict', reason: 'rounds_full' });
    } finally { await app.close(); }
  });
  test('0263: an acceptance records the counter it answers; a number of its own is 400, nothing to answer is 409', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    // Nothing to accept yet: the contractor has quoted, nobody has countered.
    assert.deepEqual(refusal(await round(app, contractor, req, q, { kind: 'accepted' })), { status: 409, code: 'conflict', reason: 'nothing_to_accept' });
    assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 9000 })).statusCode, 200);
    // Arm B (c8): the contractor "accepts" carrying 13000 — refused, and the issue names the counter.
    const b = await round(app, contractor, req, q, { kind: 'accepted', price: 13000 });
    assert.equal(b.statusCode, 400, JSON.stringify(b.json()));
    assert.equal(b.json().error.code, 'validation_failed'); assert.match(b.json().error.issues[0], /9000/);
    let mine = (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers })).json();
    assert.equal(mine.price, 15000, 'a refused acceptance moved the price'); assert.equal(mine.negotiation, 'countered');
    // Arm A (c8): the contractor accepts carrying nothing — the quote takes the counter's 9000.
    const a = await round(app, contractor, req, q, { kind: 'accepted' });
    assert.equal(a.statusCode, 200, JSON.stringify(a.json())); assert.equal(a.json().negotiation, 'agreed');
    mine = (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers })).json();
    assert.equal(mine.price, 9000, 'the accepted counter\'s number was not recorded');
    } finally { await app.close(); }
  });
  test('0356: a counter out of its maker\'s turn is 409 not_your_turn — nothing recorded; the other side\'s goes through', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    const count = async () => Number((await owner!.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count);
    assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 14000 })).statusCode, 200);
    assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'counter', price: 13000 })), { status: 409, code: 'conflict', reason: 'not_your_turn' });
    assert.equal(await count(), 1, 'a refused counter was recorded');
    // CONTROL: the contractor's, in its turn, goes through — and then the contractor's own second is refused alike.
    assert.equal((await round(app, contractor, req, q, { kind: 'counter', price: 14500 })).statusCode, 200);
    assert.deepEqual(refusal(await round(app, contractor, req, q, { kind: 'counter', price: 14600 })), { status: 409, code: 'conflict', reason: 'not_your_turn' });
    // An acceptance ends the exchange; then either side may counter again.
    assert.equal((await round(app, customer, req, q, { kind: 'accepted' })).json().negotiation, 'agreed');
    assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 14400 })).statusCode, 200);
    assert.equal(await count(), 4);
    } finally { await app.close(); }
  });
  test('0356 (FR17 T-b): a decline answers the other side\'s latest counter — one\'s own, or a second one, is 409 nothing_to_decline, nothing recorded', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    const count = async () => Number((await owner!.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count);
    // Nothing to decline before any counter.
    assert.deepEqual(refusal(await round(app, contractor, req, q, { kind: 'declined' })), { status: 409, code: 'conflict', reason: 'nothing_to_decline' });
    assert.equal((await round(app, customer, req, q, { kind: 'counter', price: 14000 })).statusCode, 200);
    // THE DEFECT, rev11's HTTP arm: the customer declined their own counter and countered again, the contractor's answer owed.
    assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'declined' })), { status: 409, code: 'conflict', reason: 'nothing_to_decline' });
    assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'counter', price: 13000 })), { status: 409, code: 'conflict', reason: 'not_your_turn' });
    assert.equal(await count(), 1, 'a refused round was recorded');
    // CONTROL: the contractor's decline, the answer owed, goes through; a second (a stale tab's) has nothing left to answer.
    assert.equal((await round(app, contractor, req, q, { kind: 'declined' })).json().negotiation, 'declined');
    assert.deepEqual(refusal(await round(app, contractor, req, q, { kind: 'declined' })), { status: 409, code: 'conflict', reason: 'nothing_to_decline' });
    assert.equal(await count(), 2);
    // The core's own answer, called as the website calls it.
    const sessionId = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [contractor.id])).rows[0].id as string;
    const actor = { role: 'user' as const, accountId: contractor.id, sessionId };
    assert.deepEqual(await withActor(pool!, actor, (tx) => fileRound(tx, req, q, { kind: 'declined' })), { outcome: 'nothing_to_decline' });
    assert.equal(await count(), 2);
    } finally { await app.close(); }
  });
  test('0263: a proposal with no owner on record is answerable by nobody over the wire', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    await owner!.query("UPDATE applications SET visit_status = 'proposed', visit_at = now() + interval '3 days', visit_proposed_by = NULL WHERE id = $1", [q]);
    for (const who of [contractor, customer])
      assert.deepEqual(refusal(await visit(app, who, req, q, { status: 'confirmed' })), { status: 409, code: 'conflict', reason: 'own_proposal' });
    const r = await visit(app, contractor, req, q, { status: 'proposed', visitAt: FUTURE });
    assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
    assert.equal((await visit(app, customer, req, q, { status: 'confirmed' })).statusCode, 200);
    } finally { await app.close(); }
  });
  test('the wire refuses a bad kind, an oversized note, a decided quote, and a stranger', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    assert.equal((await round(app, customer, req, q, { kind: 'haggle' })).statusCode, 400);
    assert.equal((await round(app, customer, req, q, { kind: 'counter', note: 'x'.repeat(281) })).statusCode, 400);
    assert.deepEqual(refusal(await round(app, rival, req, q, { kind: 'counter' })), { status: 404, code: 'not_found' });
    assert.deepEqual(refusal(await round(app, customer, NOWHERE, q, { kind: 'counter' })), { status: 404, code: 'not_found' });
    await owner!.query("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [q]);
    assert.deepEqual(refusal(await round(app, customer, req, q, { kind: 'counter' })), { status: 409, code: 'conflict', reason: 'not_pending' });
    } finally { await app.close(); }
  });
});

describe('a site visit (D17)', () => {
  test('propose, the other side confirms; the proposer cannot answer their own; a past moment is a 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    assert.deepEqual(refusal(await visit(app, contractor, req, q, { status: 'proposed', visitAt: '2020-01-01T10:00:00Z' })).code, 'validation_failed');
    assert.equal((await visit(app, contractor, req, q, { status: 'proposed', visitAt: 'tomorrow' })).statusCode, 400, 'a non-date visitAt reached the door');
    let r = await visit(app, contractor, req, q, { status: 'proposed', visitAt: FUTURE });
    assert.equal(r.statusCode, 200, JSON.stringify(r.json())); assert.equal(r.json().status, 'proposed');
    assert.deepEqual(refusal(await visit(app, contractor, req, q, { status: 'confirmed' })), { status: 409, code: 'conflict', reason: 'own_proposal' });
    r = await visit(app, customer, req, q, { status: 'confirmed' });
    assert.equal(r.json().status, 'confirmed');
    const mine = (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers })).json();
    assert.equal(mine.visitStatus, 'confirmed'); assert.equal(mine.visitAt, '2026-12-01T06:30:00.000Z');
    } finally { await app.close(); }
  });
  test('nothing proposed, a stranger, and an anonymous tap', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    assert.deepEqual(refusal(await visit(app, customer, req, q, { status: 'declined' })), { status: 409, code: 'conflict', reason: 'nothing_proposed' });
    assert.deepEqual(refusal(await visit(app, rival, req, q, { status: 'proposed', visitAt: FUTURE })), { status: 404, code: 'not_found' });
    assert.equal((await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/${q}/visit`, headers: APP, payload: { status: 'proposed', visitAt: FUTURE } })).statusCode, 401);
    } finally { await app.close(); }
  });
  test('core answers the same, called as the website calls it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try { const { req, q } = await situation(app);
    const sessionId = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [customer.id])).rows[0].id as string;
    const actor = { role: 'user' as const, accountId: customer.id, sessionId };
    assert.deepEqual(await withActor(pool!, actor, (tx) => fileRound(tx, req, q, { kind: 'counter', price: 9000 })), { outcome: 'filed', negotiation: 'countered' });
    assert.deepEqual(await withActor(pool!, actor, (tx) => fileRound(tx, req, q, { kind: 'counter', price: 8500 })), { outcome: 'not_your_turn' });
    assert.deepEqual(await withActor(pool!, actor, (tx) => setVisit(tx, req, q, 'confirmed')), { outcome: 'nothing_proposed' });
    assert.deepEqual(await withActor(pool!, actor, (tx) => setVisit(tx, NOWHERE, q, 'proposed', FUTURE)), { outcome: 'unknown' });
    } finally { await app.close(); }
  });
});
