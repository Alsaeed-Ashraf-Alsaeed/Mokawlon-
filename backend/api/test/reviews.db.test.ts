// منصة مقاولون — F1, F2 and F3 over HTTP, against the database (batch 39, migration 0271), and
// F4, the other party on a project reviewed without being named (E-4).
//
// What the doors DO is proved in `backend/db/test/0271_a_review_is_written.test.mjs`. This file
// proves the ROUTES: the one-answer 403 for every way of not being hired, `already_reviewed` as
// its own 409, the wire's own refusals (a fifth criterion, a rate outside the range, a long
// body), the author reading back what the public sees, the reply's three refusals, and core
// reached directly.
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
import { myReview, writeCounterpartyReview, writeReview } from '../../core/src/reviews-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180087', CONTRACTOR = '+966552180088', RIVAL = '+966552180089';
// Shared with reports.db.test.ts: the suite runs one file at a time, and each removes its accounts by phone.
const MODERATOR = '+966552180115';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL, MODERATOR];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who, moderator: Who;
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
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    // One statement, in whatever order the rows go: since 0315 a takedown outlives the moderator
    // who made it (the actor goes NULL), so erasing the moderator first no longer fails.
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
    const signIn = async (phone: string, name: string, con = true): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      // The customer is a customer: no contractor profile, so rating them exercises 0272.
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل', false); contractor = await signIn(CONTRACTOR, 'مقاول'); rival = await signIn(RIVAL, 'منافس');
    // A moderator with a live elevation, for O3's takedown.
    moderator = await signIn(MODERATOR, 'مشرف', false);
    await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [moderator.id]);
    const modSession = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id;
    await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [moderator.id, modSession]);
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
const JOBS = ['بناء ملحق خارجي من غرفتين ودورة مياه', 'تمديد شبكة كهرباء كاملة وتركيب لوحة توزيع', 'ترميم المطبخ مع تغيير السيراميك والدواليب',
  'تركيب مظلة سيارات من الحديد المجلفن', 'عزل مائي لسطح الفيلا ومعالجة تسريبات', 'تشطيب شقة كاملة دهان وأرضيات وأبواب',
  'تركيب نظام طاقة شمسية على سطح المنزل مع البطاريات',
  'صيانة مكيفات مركزية وتنظيف مجاري الهواء', 'تركيب عشب صناعي وإنارة للحديقة الخلفية', 'تبليط ممرات خارجية بحجر طبيعي',
  'استبدال نوافذ الألمنيوم بعزل حراري مزدوج'];
let n = 0;
/** A hired project, through the doors (D3, D13, D16), then completed by the customer (D6): a hire is rated once it
 *  has ended, done or cancelled (0389). `live` leaves it running. */
async function hired(app: Server, { live = false }: { live?: boolean } = {}): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const req = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [req]);
  const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload: { message: 'عرض', price: 1000 } });
  assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
  const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q.json().id}/decision`, headers: customer.headers, payload: { decision: 'approved' } });
  assert.equal(d.statusCode, 200, JSON.stringify(d.json()));
  if (!live) await closedByBoth(app, req);
  return req;
}
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const write = (app: Server, who: Who, subject: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/contractors/${subject}/reviews`, headers: who.headers, payload: body });
const mine = (app: Server, who: Who, subject: string, projectId: string) =>
  app.inject({ method: 'GET', url: `/api/v1/contractors/${subject}/reviews/mine?projectId=${projectId}`, headers: who.headers });
const reply = (app: Server, who: Who, review: string, text: string) =>
  app.inject({ method: 'POST', url: `/api/v1/reviews/${review}/reply`, headers: who.headers, payload: { reply: text } });

describe('a review is written and read back (F1, F2)', () => {
  test('every way of not being hired is ONE 403; the hire opens it; once per job is its own 409; the author reads back what the public sees', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      assert.deepEqual((await mine(app, customer, contractor.id, req)).json(), { review: null, canReview: true });
      assert.deepEqual((await mine(app, rival, contractor.id, req)).json(), { review: null, canReview: false });
      for (const [label, who, subject, project] of [['a stranger', rival, contractor.id, req], ['no such project', customer, contractor.id, NOWHERE], ['hired somebody else', customer, rival.id, req]] as const)
        assert.deepEqual(refusal(await write(app, who, subject, { projectId: project, rate: 5 })), { status: 403, code: 'not_hired' }, label);
      const w = await write(app, customer, contractor.id, { projectId: req, rate: 4.5, body: 'عمل ممتاز', criteria: { workmanship: 5, punctuality: 4 } });
      assert.equal(w.statusCode, 200, JSON.stringify(w.json()));
      const id = w.json().id as string;
      assert.deepEqual(refusal(await write(app, customer, contractor.id, { projectId: req, rate: 3 })), { status: 409, code: 'already_reviewed' });
      const back = (await mine(app, customer, contractor.id, req)).json();
      assert.equal(back.canReview, false);
      assert.deepEqual([back.review.id, back.review.rate, back.review.body, back.review.raterName, back.review.legacy, back.review.reply, back.review.criteria],
        [id, 4.5, 'عمل ممتاز', 'عميل', false, null, { workmanship: 5, punctuality: 4 }]);
      // And the cached rating moved with it (the aggregate trigger, untouched by 0271, fed by a
      // door instead of a direct INSERT): the review-batch equivalent of the agreed_price check.
      const agg = (await owner!.query('SELECT rating_count, rating_avg FROM contractor_profiles WHERE account_id = $1', [contractor.id])).rows[0];
      assert.deepEqual([Number(agg.rating_count), Number(agg.rating_avg)], [1, 4.5], 'the rating cache disagrees with the reviews');
      // The other direction is its own review — of a CUSTOMER, who has no contractor profile
      // (c8: this was a 500 on the criteria cache's foreign key; 0272).
      // 0505: a customer is scored on the customer's own four.
      const ofCustomer = await write(app, contractor, customer.id, { projectId: req, rate: 5, criteria: { responsiveness: 5 } });
      assert.equal(ofCustomer.statusCode, 200, ofCustomer.body);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM contractor_criteria_avg WHERE account_id = $1', [customer.id])).rows[0].count), 0);
    } finally { await app.close(); }
  });
  test('the wire refuses a fifth criterion, a rate outside the range, a long body; the door refuses a rate off the half-step and self', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      assert.equal((await write(app, customer, contractor.id, { projectId: req, rate: 5, criteria: { vibes: 5 } })).statusCode, 400);
      assert.equal((await write(app, customer, contractor.id, { projectId: req, rate: 6 })).statusCode, 400);
      assert.equal((await write(app, customer, contractor.id, { projectId: req, rate: 5, body: 'x'.repeat(401) })).statusCode, 400);
      const half = await write(app, customer, contractor.id, { projectId: req, rate: 4.3 });
      assert.deepEqual([half.statusCode, half.json().error.code, half.json().error.issues.length], [400, 'validation_failed', 1]);
      assert.deepEqual(refusal(await write(app, customer, customer.id, { projectId: req, rate: 5 })), { status: 409, code: 'conflict', reason: 'self' });
      assert.deepEqual((await mine(app, customer, contractor.id, req)).json(), { review: null, canReview: true }, 'a refused write left a review');
    } finally { await app.close(); }
  });
});

describe('a review a moderator took down (0313, rev H6-1)', () => {
  test('is still the job\'s one review: F2, B7 and F1 agree after O3\'s takedown — nothing offered that the door refuses — and the other party\'s own review is untouched', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const w = await write(app, customer, contractor.id, { projectId: req, rate: 4 });
      assert.equal(w.statusCode, 200, JSON.stringify(w.json()));
      const reviewId = w.json().id as string;
      const b7 = async () => ((await app.inject({ method: 'GET', url: `/api/v1/me/hires/${contractor.id}`, headers: customer.headers })).json().hires as Array<{ requestId: string; canReview: boolean; reviewId: string | null }>).find((h) => h.requestId === req)!;
      // The takedown, through the doors: the reviewed contractor reports it, a moderator resolves it with takedown.
      const filed = await app.inject({ method: 'POST', url: '/api/v1/reports', headers: contractor.headers,
        payload: { reportedUserId: customer.id, kind: 'review', reason: 'offensive', contentId: reviewId, contentSummary: 'تقييم' } });
      assert.equal(filed.statusCode, 200, JSON.stringify(filed.json()));
      const resolved = await app.inject({ method: 'POST', url: `/api/v1/admin/reports/${filed.json().id}/resolve`, headers: moderator.headers,
        payload: { status: 'resolved', note: 'مخالف', takedown: true } });
      assert.equal(resolved.statusCode, 200, JSON.stringify(resolved.json()));
      assert.equal((await owner!.query('SELECT deleted_at IS NOT NULL AS gone FROM reviews WHERE id = $1', [reviewId])).rows[0].gone, true, 'CONTROL: the takedown happened');
      // The question, asked two ways, and the door: all "no".
      assert.deepEqual((await mine(app, customer, contractor.id, req)).json(), { review: null, canReview: false }, 'F2: nothing to show, and nothing to write');
      const hire = await b7();
      assert.deepEqual([hire.canReview, hire.reviewId], [false, null], 'B7: the same answer');
      assert.deepEqual(refusal(await write(app, customer, contractor.id, { projectId: req, rate: 5 })), { status: 409, code: 'already_reviewed' }, 'F1: the door refuses by the same rule');
      // The other party is untouched: the contractor has not reviewed the customer, so B7 says they may.
      const theirs = ((await app.inject({ method: 'GET', url: `/api/v1/me/hires/${customer.id}`, headers: contractor.headers })).json().hires as Array<{ requestId: string; canReview: boolean }>).find((h) => h.requestId === req)!;
      assert.equal(theirs.canReview, true);
      // O3's RESTORE brings the review back, whole (0315). It answered 500 before: the restore cleared
      // deleted_at and left deleted_by, which reviews_check3 refused, and the review stayed down.
      const restored = await app.inject({ method: 'POST', url: `/api/v1/admin/reports/${filed.json().id}/restore`, headers: moderator.headers,
        payload: { note: 'أعيد بعد المراجعة' } });
      assert.equal(restored.statusCode, 200, JSON.stringify(restored.json()));
      assert.deepEqual((await owner!.query('SELECT deleted_at, deleted_by FROM reviews WHERE id = $1', [reviewId])).rows[0], { deleted_at: null, deleted_by: null });
      const back = (await mine(app, customer, contractor.id, req)).json();
      assert.deepEqual([back.review?.id, back.canReview], [reviewId, false], 'F2: the restored review is the job\'s one review again');
    } finally { await app.close(); }
  });
});

const other = (app: Server, who: Who, req: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/reviews`, headers: who.headers, payload: body });

describe('the other party on a project, reviewed without being named (F4)', () => {
  test('each party reviews the OTHER — the subject read from their own party row — and the answer names nobody; a stranger and no such project are F1\'s one 403; once per job is 409, shared with F1', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const byCustomer = await other(app, customer, req, { rate: 4, body: 'التزم بالمواعيد' });
      assert.equal(byCustomer.statusCode, 200, byCustomer.body);
      const byContractor = await other(app, contractor, req, { rate: 5 });
      assert.equal(byContractor.statusCode, 200, byContractor.body);
      const rows = (await owner!.query('SELECT id, rater_id, subject_id FROM reviews WHERE id = ANY($1) ORDER BY written_at, id',
        [[byCustomer.json().id, byContractor.json().id]])).rows;
      assert.deepEqual(rows.map((r: { rater_id: string; subject_id: string }) => [r.rater_id, r.subject_id]),
        [[customer.id, contractor.id], [contractor.id, customer.id]], 'each rated the other, and only the other');
      // The contractor's answer carries nothing of the customer: not their account, not their phone.
      for (const leak of [customer.id, CUSTOMER]) assert.ok(!byContractor.body.includes(leak), `the contractor's answer names ${leak}`);
      assert.deepEqual(Object.keys(byContractor.json()), ['id']);
      for (const [label, who, project] of [['a stranger', rival, req], ['no such project', customer, NOWHERE]] as const)
        assert.deepEqual(refusal(await other(app, who, project, { rate: 5 })), { status: 403, code: 'not_hired' }, label);
      assert.deepEqual(refusal(await other(app, customer, req, { rate: 3 })), { status: 409, code: 'already_reviewed' });
      assert.deepEqual(refusal(await write(app, contractor, customer.id, { projectId: req, rate: 3 })), { status: 409, code: 'already_reviewed' },
        'F1 and F4 are one door: the review written through F4 is the one F1 finds');
    } finally { await app.close(); }
  });
  test('a hire still running is 409 job_not_ended, through F4 and F1, either side; cancelled, it has ended and each side rates the other; the wire refuses what F1\'s refuses, and a name it does not take', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app, { live: true });
      assert.equal((await other(app, customer, req, { rate: 6 })).statusCode, 400);
      assert.equal((await other(app, customer, req, { rate: 5, subjectId: contractor.id })).statusCode, 400, 'the subject is never the caller\'s to name');
      assert.deepEqual(refusal(await other(app, customer, req, { rate: 5 })), { status: 409, code: 'job_not_ended' });
      assert.deepEqual(refusal(await other(app, contractor, req, { rate: 5 })), { status: 409, code: 'job_not_ended' });
      assert.deepEqual(refusal(await write(app, customer, contractor.id, { projectId: req, rate: 5 })), { status: 409, code: 'job_not_ended' });
      assert.deepEqual((await mine(app, customer, contractor.id, req)).json(), { review: null, canReview: false }, 'F2 offers what F1 refuses');
      // A stranger is not told the hire's state: F1's one 403, as for no hire at all.
      assert.deepEqual(refusal(await other(app, rival, req, { rate: 5 })), { status: 403, code: 'not_hired' });
      await owner!.query('BEGIN');
      try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query('UPDATE engagements SET cancelled_at = now(), cancelled_by = customer_id WHERE request_id = $1', [req]); await owner!.query('COMMIT'); }
      catch (e) { await owner!.query('ROLLBACK'); throw e; }
      assert.deepEqual((await mine(app, customer, contractor.id, req)).json(), { review: null, canReview: true });
      assert.equal((await other(app, customer, req, { rate: 2 })).statusCode, 200);
      assert.equal((await other(app, contractor, req, { rate: 3 })).statusCode, 200);
    } finally { await app.close(); }
  });
  test('AFTER A RE-HIRE the other party is the hire that STANDS — the customer rates the contractor hired second once it is done, and the one un-hired, whose hire ended in its cancelling, rates the customer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app, { live: true });
      // Un-hired as 0259's un-approval leaves it: the hire cancelled, the quote decided against, the
      // project open again — then a second contractor quotes and is hired.
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role', 'etl', true)");
        await owner!.query('UPDATE engagements SET cancelled_at = now(), cancelled_by = customer_id WHERE request_id = $1', [req]);
        await owner!.query("UPDATE applications SET status = 'rejected', decided_at = now() WHERE request_id = $1", [req]);
        await owner!.query("UPDATE requests SET status = 'open' WHERE id = $1", [req]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      const q = await app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: rival.headers, payload: { message: 'عرض ثانٍ', price: 900 } });
      assert.equal(q.statusCode, 200, q.body);
      const d = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q.json().id}/decision`, headers: customer.headers, payload: { decision: 'approved' } });
      assert.equal(d.statusCode, 200, d.body);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM engagements WHERE request_id = $1', [req])).rows[0].count), 2, 'CONTROL: two hires on the project, one cancelled');
      // The hire that stands is running: the customer's F4 is about it, not about the one that ended.
      assert.deepEqual(refusal(await other(app, customer, req, { rate: 4 })), { status: 409, code: 'job_not_ended' });
      await closedByBoth(app, req, rival);
      const w = await other(app, customer, req, { rate: 4 });
      assert.equal(w.statusCode, 200, w.body);
      assert.equal((await owner!.query('SELECT subject_id FROM reviews WHERE id = $1', [w.json().id])).rows[0].subject_id, rival.id, 'the un-hired contractor was rated');
      const back = await other(app, contractor, req, { rate: 5 });
      assert.equal(back.statusCode, 200, back.body);
      assert.equal((await owner!.query('SELECT subject_id FROM reviews WHERE id = $1', [back.json().id])).rows[0].subject_id, customer.id);
    } finally { await app.close(); }
  });

  test('0505: the contractor scores the customer on the customer\'s four, and each side\'s four are the other side\'s 400; the customer\'s ratings page carries them', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const bad = await other(app, contractor, req, { rate: 4, criteria: { workmanship: 5 } });
      assert.deepEqual([bad.statusCode, bad.json().error.code], [400, 'validation_failed'], 'the contractor scored the customer on the contractor\'s four');
      const badToo = await other(app, customer, req, { rate: 4, criteria: { paymentCommitment: 5 } });
      assert.deepEqual([badToo.statusCode, badToo.json().error.code], [400, 'validation_failed'], 'the customer scored the contractor on the customer\'s four');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM reviews r JOIN engagements e ON e.id = r.engagement_id WHERE e.request_id = $1', [req])).rows[0].count), 0,
        'a refused review was written');
      const given = { requirementsClarity: 4.5, paymentCommitment: 5, responsiveness: 4, agreementCommitment: 3.5 };
      const w = await other(app, contractor, req, { rate: 4.5, body: 'عميل واضح وملتزم', criteria: given });
      assert.equal(w.statusCode, 200, w.body);
      // CONTROL: the customer's own four, from the customer, are taken as before.
      assert.equal((await other(app, customer, req, { rate: 4, criteria: { workmanship: 4 } })).statusCode, 200);
      // Shown as the contractor's are: on the customer's own ratings page, the rating carries its four.
      const page = await app.inject({ method: 'GET', url: '/api/v1/me/ratings?kind=project', headers: customer.headers });
      assert.equal(page.statusCode, 200, page.body);
      const item = (page.json().items as { id: string; criteria: Record<string, number> }[]).find((i) => i.id === w.json().id);
      assert.ok(item, 'the customer\'s ratings page does not list the rating');
      assert.deepEqual(item.criteria, given);
    } finally { await app.close(); }
  });

  test('core: a stranger\'s review of the other party is not_hired, and writes nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [rival.id])).rows[0].id as string;
      const out = await withActor(pool!, { role: 'user', accountId: rival.id, sessionId: session }, (tx) => writeCounterpartyReview(tx, req, { rate: 5 }));
      assert.deepEqual(out, { outcome: 'not_hired' });
      assert.equal(Number((await owner!.query('SELECT count(*) FROM reviews r JOIN engagements e ON e.id = r.engagement_id WHERE e.request_id = $1', [req])).rows[0].count), 0);
    } finally { await app.close(); }
  });
});

describe('the reply (F3), and core reached directly', () => {
  test('the reviewed party replies once; the rater and a stranger cannot; no such review is 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const id = (await write(app, customer, contractor.id, { projectId: req, rate: 4 })).json().id as string;
      assert.deepEqual(refusal(await reply(app, customer, id, 'أرد على نفسي')), { status: 403, code: 'forbidden', reason: 'not_the_subject' });
      assert.deepEqual(refusal(await reply(app, rival, id, 'غريب')), { status: 403, code: 'forbidden', reason: 'not_the_subject' });
      assert.deepEqual(refusal(await reply(app, contractor, NOWHERE, 'x')), { status: 404, code: 'not_found' });
      assert.equal((await reply(app, contractor, id, '')).statusCode, 400);
      // Past the wire's minLength, blank to the door by the set either client trims (0339): a 400, never a 500, and
      // the right of reply still open.
      for (const blank of ['   ', '\n\t', '\u3000']) {
        assert.deepEqual(refusal(await reply(app, contractor, id, blank)),
          { status: 400, code: 'validation_failed', issues: ['reply: nothing is left once trimmed'] }, JSON.stringify(blank));
      }
      const r = await reply(app, contractor, id, 'شكرًا لك');
      assert.equal(r.statusCode, 200, JSON.stringify(r.json())); assert.ok(r.json().repliedAt);
      assert.deepEqual(refusal(await reply(app, contractor, id, 'ورد آخر')), { status: 409, code: 'conflict', reason: 'already_replied' });
      const back = (await mine(app, customer, contractor.id, req)).json().review;
      assert.equal(back.reply, 'شكرًا لك'); assert.ok(back.repliedAt);
    } finally { await app.close(); }
  });
  test('core: a stranger writing is not_hired, and the author\'s read-back is theirs alone', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
      const asRival = { role: 'user' as const, accountId: rival.id, sessionId: await session(rival) };
      const asCustomer = { role: 'user' as const, accountId: customer.id, sessionId: await session(customer) };
      assert.deepEqual(await withActor(pool!, asRival, (tx) => writeReview(tx, contractor.id, req, { rate: 5 })), { outcome: 'not_hired' });
      const out = await withActor(pool!, asCustomer, (tx) => writeReview(tx, contractor.id, req, { rate: 3.5, body: 'جيد' }));
      assert.equal(out.outcome, 'written');
      assert.equal((await withActor(pool!, asRival, (tx) => myReview(tx, contractor.id, req))).review, null);
      assert.equal((await withActor(pool!, asCustomer, (tx) => myReview(tx, contractor.id, req))).review?.rate, 3.5);
    } finally { await app.close(); }
  });
});
