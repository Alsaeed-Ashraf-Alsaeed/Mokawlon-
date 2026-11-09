// منصة مقاولون — E1, E2, E3, E4 and E6 over HTTP, against the database (batch 37, migration 0267).
//
// What the doors DO is 0060's suite and 0267's. This file proves the ROUTES: the party-only
// read, a draft that opens the schedule, the acceptance at a version, every named refusal as a
// named answer, the oracle at the HTTP layer, and core reached directly.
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
import { planFor, savePlan } from '../../core/src/plan.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180078', CONTRACTOR = '+966552180079', RIVAL = '+966552180080';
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
  'تركيب مظلة سيارات من الحديد المجلفن', 'عزل مائي لسطح الفيلا ومعالجة تسريبات', 'تشطيب شقة كاملة دهان وأرضيات وأبواب', 'تنسيق حديقة منزلية وزراعة نجيل طبيعي',
  'صيانة مكيفات مركزية وتنظيف مجاري الهواء', 'بناء سور خارجي للمنزل مع بوابة حديد',
  'استبدال سباكة الحمامات بالكامل وتركيب سخانات', 'بناء ملحق علوي مع درج خارجي'];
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

describe('the schedule is drafted, read, accepted and walked (E1–E4)', () => {
  test('the customer\'s first draft opens it; both parties read it with their own role; a stranger reads nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      assert.deepEqual(refusal(await get(app, customer, req)), { status: 404, code: 'not_found' }, 'a project without a schedule');
      const r = await put(app, customer, req, THREE);
      assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
      const plan = r.json();
      assert.equal(plan.myRole, 'customer'); assert.equal(plan.contractorId, contractor.id); assert.equal(plan.contractorName, 'مقاول');
      assert.equal(plan.acceptedAt, null); assert.equal(plan.totalAmount, 300000); assert.equal(plan.paidAmount, 0);
      assert.deepEqual(plan.stages.map((s: { key: string; title: string; amount: number; status: string; dueAt: string | null; photos: string[] }) => [s.key, s.title, s.amount, s.status, s.dueAt, s.photos]),
        [['s1', 'الأساسات', 100000, 'pending', null, []], ['s2', 'العظم', 120000, 'pending', '2027-03-01', []], ['s3', 'التشطيب', 80000, 'pending', null, []]]);
      assert.equal((await get(app, contractor, req)).json().myRole, 'contractor');
      assert.deepEqual(refusal(await get(app, rival, req)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await get(app, customer, NOWHERE)), { status: 404, code: 'not_found' });
      // The contractor cannot draft; a stranger drafting gets the missing answer.
      assert.deepEqual(refusal(await put(app, contractor, req, THREE)), { status: 403, code: 'forbidden', reason: 'not_the_customer' });
      assert.deepEqual(refusal(await put(app, rival, req, THREE)), { status: 404, code: 'not_found' });
      assert.equal((await put(app, customer, req, [])).statusCode, 400, 'an empty schedule');
      assert.equal((await put(app, customer, req, Array.from({ length: 31 }, (_, i) => ({ title: `م${i}`, amount: 1 })))).statusCode, 400, 'thirty-one milestones: the wire\'s own cap');
    } finally { await app.close(); }
  });
  test('the acceptance names a version; a stale one is 409; then the matrix over the wire, and its refusals', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const v1 = (await put(app, customer, req, THREE)).json().structureVersion as string;
      assert.deepEqual(refusal(await accept(app, customer, req, v1)), { status: 403, code: 'forbidden', reason: 'not_the_contractor' });
      assert.deepEqual(refusal(await accept(app, rival, req, v1)), { status: 404, code: 'not_found' });
      const s1 = (await get(app, contractor, req)).json().stages[0].id as string;
      assert.deepEqual(refusal(await move(app, contractor, req, s1, 'inProgress')), { status: 409, code: 'conflict', reason: 'unaccepted' });
      // The customer re-prices before the contractor accepts: the shown version is stale.
      const v2 = (await put(app, customer, req, [THREE[0], { ...THREE[1], amount: 130000 }, THREE[2]])).json().structureVersion as string;
      assert.notEqual(v1, v2);
      assert.deepEqual(refusal(await accept(app, contractor, req, v1)), { status: 409, code: 'conflict', reason: 'changed' });
      const a = await accept(app, contractor, req, v2);
      assert.equal(a.statusCode, 200, JSON.stringify(a.json())); assert.ok(a.json().acceptedAt);
      assert.equal((await get(app, customer, req)).json().acceptedTotal, 310000);
      // The hole SECURITY.md describes, over the wire: the contractor cannot approve or pay.
      assert.deepEqual((await move(app, contractor, req, s1, 'inProgress')).json(), { status: 'inProgress' });
      assert.deepEqual(refusal(await move(app, customer, req, s1, 'submitted')), { status: 403, code: 'move_not_allowed', reason: 'submitted' });
      assert.deepEqual((await move(app, contractor, req, s1, 'submitted', 'تم صب الأساسات')).json(), { status: 'submitted' });
      for (const next of ['approved', 'paid'])
        assert.deepEqual(refusal(await move(app, contractor, req, s1, next)), { status: 403, code: 'move_not_allowed', reason: next }, next);
      assert.deepEqual((await move(app, customer, req, s1, 'approved')).json(), { status: 'approved' });
      assert.deepEqual((await move(app, customer, req, s1, 'paid')).json(), { status: 'paid' });
      const after = (await get(app, customer, req)).json();
      assert.equal(after.paidAmount, 100000); assert.equal(after.stages[0].status, 'paid'); assert.equal(after.stages[0].note, 'تم صب الأساسات');
      // A milestone of ANOTHER project, or none, is one answer; a stranger the same.
      const other = await hired(app); await put(app, customer, other, THREE);
      const o1 = (await get(app, customer, other)).json().stages[0].id as string;
      assert.deepEqual(refusal(await move(app, contractor, req, o1, 'inProgress')), { status: 404, code: 'not_found' }, 'a milestone from another project');
      assert.deepEqual(refusal(await move(app, contractor, req, NOWHERE, 'inProgress')), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await move(app, rival, req, s1, 'inProgress')), { status: 404, code: 'not_found' });
      // Started milestones are frozen in a redraft; removing one is refused by name.
      assert.deepEqual(refusal(await put(app, customer, req, [{ ...THREE[0], amount: 1 }, THREE[1], THREE[2]])), { status: 409, code: 'conflict', reason: 'stage_started_frozen' });
      assert.deepEqual(refusal(await put(app, customer, req, [THREE[1], THREE[2]])), { status: 409, code: 'conflict', reason: 'stage_started_kept' });
    } finally { await app.close(); }
  });
});

describe('a milestone\'s note belongs to the move that carried it (finder, E-1 L2)', () => {
  test('a move carrying an EMPTY note clears the one before it; a move carrying none keeps it — which is why the app now always sends one', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const v = (await put(app, customer, req, THREE)).json().structureVersion as string;
      assert.equal((await accept(app, contractor, req, v)).statusCode, 200);
      const s1 = (await get(app, contractor, req)).json().stages[0].id as string;
      const noteOf = async () => (await get(app, customer, req)).json().stages[0].note as string;
      assert.deepEqual((await move(app, contractor, req, s1, 'inProgress', 'بدأنا الحفر')).json(), { status: 'inProgress' });
      assert.equal(await noteOf(), 'بدأنا الحفر', 'CONTROL: the note is read back');
      const emptyNote = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/plan/stages/${s1}/move`,
        headers: contractor.headers, payload: { next: 'submitted', note: '' } });
      assert.deepEqual(emptyNote.json(), { status: 'submitted' });
      assert.equal(await noteOf(), '', 'an empty note left the last one standing');
      // The customer hands it back with a complaint; the contractor resubmits sending NO note.
      assert.deepEqual((await move(app, customer, req, s1, 'inProgress', 'الصب غير مطابق')).json(), { status: 'inProgress' });
      assert.deepEqual((await move(app, contractor, req, s1, 'submitted')).json(), { status: 'submitted' });
      assert.equal(await noteOf(), 'الصب غير مطابق', 'a move carrying no note keeps the one before: the customer\'s words on the contractor\'s resubmission — what the app sent until this fix');
    } finally { await app.close(); }
  });
});

describe('whether the caller may review the other party (E1\'s canReview, E-4)', () => {
  test('neither party may while the hire runs; both may once it has ended; the one who has reviewed may not, the other still may — and the answer names nobody', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      assert.equal((await put(app, customer, req, THREE)).statusCode, 200);
      const running = await Promise.all([get(app, customer, req), get(app, contractor, req)]);
      assert.deepEqual(running.map((r) => r.json().canReview), [false, false], 'a hire is rated once it has ended (0389)');
      // Ended as a paid-up schedule ends it (0387's recount sets the hire's completed_at); written directly, because
      // paying three milestones through the doors is the plan suite's own subject, not this question's.
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role','etl',true)");
        await owner!.query('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [req]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      const before = await Promise.all([get(app, customer, req), get(app, contractor, req)]);
      assert.deepEqual(before.map((r) => r.json().canReview), [true, true]);
      const w = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/reviews`, headers: customer.headers, payload: { rate: 5 } });
      assert.equal(w.statusCode, 200, w.body);
      const after = await Promise.all([get(app, customer, req), get(app, contractor, req)]);
      assert.deepEqual(after.map((r) => r.json().canReview), [false, true], 'only the customer has written theirs');
      assert.ok(!after[1].body.includes(customer.id), 'the contractor\'s schedule names the customer');
      // A moderator takes the customer's review down (the state O3 leaves: deleted_at set). E1 still
      // says they may not: a taken-down review is still the job's one review, as F1's door holds (0313).
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role','etl',true)");
        // `deleted_by` beside `deleted_at`, as review_delete sets them (reviews_check3 keeps them together).
        await owner!.query('UPDATE reviews SET deleted_at = now(), deleted_by = $2 WHERE id = $1', [w.json().id, rival.id]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      const takenDown = await Promise.all([get(app, customer, req), get(app, contractor, req)]);
      assert.deepEqual(takenDown.map((r) => r.json().canReview), [false, true], 'the question and the door agree after a takedown');
    } finally { await app.close(); }
  });
});

describe('the evidence on a milestone (E5): checked uploads, private, served to a party by a signed GET', () => {
  /** A completed `stage_evidence` upload by `who`, through U1/U2 with the fake store. */
  async function evidence(app: Server, who: Who): Promise<string> {
    const signed = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'stage_evidence', contentType: 'image/webp', bytes: 64 }, headers: who.headers });
    assert.equal(signed.statusCode, 200, JSON.stringify(signed.json()));
    const id = signed.json().id as string;
    const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
    objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: who.headers });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true, url: null }], 'a private upload completed with a public address');
    return id;
  }
  const photos = (app: Server, who: Who, req: string, stage: string, uploadIds: string[]) =>
    app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/plan/stages/${stage}/photos`, headers: who.headers, payload: { uploadIds } });
  test('the contractor attaches, the read carries the API\'s address, and the address answers a party with a signed GET — or 503 without a signer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      await put(app, customer, req, THREE);
      const s1 = (await get(app, contractor, req)).json().stages[0].id as string;
      const [a, b] = [await evidence(app, contractor), await evidence(app, contractor)];
      assert.deepEqual(refusal(await photos(app, customer, req, s1, [await evidence(app, customer)])), { status: 403, code: 'forbidden', reason: 'not_the_contractor' });
      assert.deepEqual(refusal(await photos(app, rival, req, s1, [a])), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await photos(app, contractor, req, s1, [a, NOWHERE])), { status: 409, code: 'conflict', reason: 'unknown_photo' });
      // Sent and never completed — so never settled (59d): not a photograph a party's signed GET may open.
      const pending = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'stage_evidence', contentType: 'image/webp', bytes: 64 }, headers: contractor.headers })).json().id as string;
      objects.set((await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [pending])).rows[0].object_key, { bytes: 64, contentType: 'image/webp' });
      assert.deepEqual(refusal(await photos(app, contractor, req, s1, [pending])), { status: 409, code: 'conflict', reason: 'unknown_photo' });
      assert.deepEqual(refusal(await photos(app, contractor, req, s1, [a, a])), { status: 409, code: 'conflict', reason: 'duplicate_photo' });
      assert.equal((await photos(app, contractor, req, s1, Array.from({ length: 7 }, () => a))).statusCode, 400, 'seven: the wire\'s own cap');
      const set = await photos(app, contractor, req, s1, [a, b]);
      assert.deepEqual([set.statusCode, set.json()], [200, { photos: 2 }]);
      const shown = (await get(app, customer, req)).json().stages[0].photos as string[];
      assert.deepEqual(shown, [1, 2].map((n) => `/api/v1/requests/${req}/plan/stages/${s1}/photos/${n}`));
      // THE OBJECT KEY NEVER REACHES THE WIRE: the read carries the API's address, not the key.
      const keyA = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [a])).rows[0].object_key as string;
      assert.match(keyA, /^stages\//); assert.ok(!(await get(app, customer, req)).body.includes(keyA), 'a private object key reached the wire');
      // The fake store cannot sign a GET: 503, never a guess at an address.
      assert.deepEqual(refusal(await app.inject({ method: 'GET', url: shown[0], headers: customer.headers })), { status: 503, code: 'not_configured' });
      assert.deepEqual(refusal(await app.inject({ method: 'GET', url: shown[0], headers: rival.headers })), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/plan/stages/${s1}/photos/3`, headers: customer.headers })), { status: 404, code: 'not_found' });
      // A store that can sign: 302 to the signed address, no-store, for both parties.
      const signing = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!,
        store: { ...store, async signGet(key, seconds) { return { url: `https://store.test/signed/${key}?ttl=${seconds}`, expiresInSeconds: seconds }; } } });
      try {
        for (const who of [customer, contractor]) {
          const r = await signing.inject({ method: 'GET', url: shown[1], headers: who.headers });
          assert.equal(r.statusCode, 302, r.body);
          const key = (await owner!.query('SELECT url FROM plan_stage_photos WHERE stage_id = $1 AND ordinal = 2', [s1])).rows[0].url as string;
          assert.equal(r.headers.location, `https://store.test/signed/${key}?ttl=300`); assert.equal(r.headers['cache-control'], 'private, no-store');
          assert.match(key, /^stages\//);
        }
      } finally { await signing.close(); }
      // Replacing the set lets the dropped picture go (detached), and keeps the kept one.
      assert.deepEqual((await photos(app, contractor, req, s1, [b])).json(), { photos: 1 });
      const rows = (await owner!.query('SELECT id, detached_at IS NOT NULL AS gone FROM uploads WHERE id = ANY($1) ORDER BY id = $2 DESC', [[a, b], a])).rows;
      assert.deepEqual(rows.map((x) => [x.id === a ? 'a' : 'b', x.gone]), [['a', true], ['b', false]]);
    } finally { await app.close(); }
  });
  test('ONCE THE CUSTOMER APPROVES, the evidence is the record: approved and paid alike, E5 answers 409 evidence_frozen to a new set and an empty one, and the set read back is the one approved (0314, rev E-3b-2)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const v = (await put(app, customer, req, THREE)).json().structureVersion as string;
      assert.equal((await accept(app, contractor, req, v)).statusCode, 200);
      const s1 = (await get(app, contractor, req)).json().stages[0].id as string;
      const [a, b, c] = [await evidence(app, contractor), await evidence(app, contractor), await evidence(app, contractor)];
      assert.equal((await move(app, contractor, req, s1, 'inProgress')).statusCode, 200);
      assert.deepEqual((await photos(app, contractor, req, s1, [a, b])).json(), { photos: 2 });
      assert.equal((await move(app, contractor, req, s1, 'submitted')).statusCode, 200);
      const approvedOn = (await get(app, customer, req)).json().stages[0].photos as string[];
      for (const next of ['approved', 'paid']) {
        assert.equal((await move(app, customer, req, s1, next)).statusCode, 200, next);
        assert.deepEqual(refusal(await photos(app, contractor, req, s1, [c])), { status: 409, code: 'conflict', reason: 'evidence_frozen' }, `${next}: a new set`);
        assert.deepEqual(refusal(await photos(app, contractor, req, s1, [])), { status: 409, code: 'conflict', reason: 'evidence_frozen' }, `${next}: an empty set`);
        assert.deepEqual((await get(app, customer, req)).json().stages[0].photos, approvedOn, `${next}: the customer sees other photographs`);
      }
    } finally { await app.close(); }
  });
});

describe('the schedule is closed (E6), and core is reached directly', () => {
  test('the customer closes an unaccepted, unstarted schedule; accepted is 409; a stranger and no schedule are 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      assert.deepEqual(refusal(await del(app, customer, req)), { status: 404, code: 'not_found' }, 'no schedule yet');
      const v = (await put(app, customer, req, THREE)).json().structureVersion as string;
      assert.deepEqual(refusal(await del(app, rival, req)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await del(app, contractor, req)), { status: 403, code: 'forbidden', reason: 'not_the_customer' });
      assert.equal((await del(app, customer, req)).statusCode, 204);
      assert.deepEqual(refusal(await get(app, customer, req)), { status: 404, code: 'not_found' });
      // Re-drafted and accepted: closing is theirs to agree to as well.
      await put(app, customer, req, THREE);
      const v2 = (await get(app, customer, req)).json().structureVersion as string; assert.notEqual(v, v2);
      assert.equal((await accept(app, contractor, req, v2)).statusCode, 200);
      assert.deepEqual(refusal(await del(app, customer, req)), { status: 409, code: 'conflict', reason: 'accepted' });
    } finally { await app.close(); }
  });
  test('core: the read is empty for a non-party, and a draft by the contractor is refused by name', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      await put(app, customer, req, THREE);
      const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
      const asRival = { role: 'user' as const, accountId: rival.id, sessionId: await session(rival) };
      const asContractor = { role: 'user' as const, accountId: contractor.id, sessionId: await session(contractor) };
      assert.equal(await withActor(pool!, asRival, (tx) => planFor(tx, req)), null);
      assert.equal((await withActor(pool!, asContractor, (tx) => planFor(tx, req)))?.myRole, 'contractor');
      assert.deepEqual(await withActor(pool!, asContractor, (tx) => savePlan(tx, req, THREE)), { outcome: 'not_the_customer' });
      assert.deepEqual(await withActor(pool!, asRival, (tx) => savePlan(tx, req, THREE)), { outcome: 'unknown' });
      // THE SAVEPOINT (c8, batch 37): a first draft the door refuses leaves no empty schedule
      // behind AND core answers an outcome rather than the transaction dying — the conjunction
      // is the property, since removing the savepoint also leaves nothing (the whole
      // transaction aborts) but throws instead of answering.
      const fresh = await hired(app);
      const asCustomer = { role: 'user' as const, accountId: customer.id, sessionId: await session(customer) };
      const out = await withActor(pool!, asCustomer, async (tx) => {
        const o = await savePlan(tx, fresh, Array.from({ length: 31 }, (_, i) => ({ title: `م${i}`, amount: 1 })));
        const { rows: [n] } = await tx.query('SELECT count(*)::int AS n FROM project_plans WHERE request_id = $1', [fresh]);
        return { o, inside: n.n as number };
      });
      assert.deepEqual(out, { o: { outcome: 'too_many_stages' }, inside: 0 });
      assert.equal(Number((await owner!.query('SELECT count(*) FROM project_plans WHERE request_id = $1', [fresh])).rows[0].count), 0, 'a refused first draft left an empty schedule');
    } finally { await app.close(); }
  });
});

describe('G6 (0381): work after the handover over the wire', () => {
  test('a finished schedule takes additions after it, marked afterHandover; rewriting the handover is 409 handover_kept; an addition walks', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await hired(app);
      const one = [{ id: 's1', title: 'الأساسات', amount: 100000 }];
      const v = (await put(app, customer, req, one)).json().structureVersion as string;
      assert.equal((await accept(app, contractor, req, v)).statusCode, 200);
      const s1 = (await get(app, customer, req)).json().stages[0].id as string;
      for (const [who, next] of [[contractor, 'inProgress'], [contractor, 'submitted'], [customer, 'approved'], [customer, 'paid']] as const)
        assert.equal((await move(app, who, req, s1, next)).statusCode, 200, next);
      const done = (await get(app, customer, req)).json();
      assert.notEqual(done.completedAt, null);
      assert.deepEqual(done.stages.map((s: { afterHandover: boolean }) => s.afterHandover), [false]);
      assert.deepEqual(refusal(await put(app, customer, req, [{ ...one[0], title: 'أساسات' }, { id: 'x1', title: 'مظلة', amount: 15000 }])),
        { status: 409, code: 'conflict', reason: 'handover_kept' });
      const added = await put(app, customer, req, [...one, { id: 'x1', title: 'مظلة', amount: 15000 }]);
      assert.equal(added.statusCode, 200, JSON.stringify(added.json()));
      const plan = added.json();
      assert.deepEqual(plan.stages.map((s: { key: string; status: string; afterHandover: boolean }) => [s.key, s.status, s.afterHandover]),
        [['s1', 'paid', false], ['x1', 'pending', true]]);
      assert.equal(plan.completedAt, null); assert.equal(plan.acceptedAt, null);
      assert.deepEqual(refusal(await move(app, customer, req, s1, 'paid')), { status: 409, code: 'conflict', reason: 'finished' });
      assert.equal((await accept(app, contractor, req, plan.structureVersion)).statusCode, 200);
      const x1 = plan.stages[1].id as string;
      for (const [who, next] of [[contractor, 'inProgress'], [contractor, 'submitted'], [customer, 'approved'], [customer, 'paid']] as const)
        assert.equal((await move(app, who, req, x1, next)).statusCode, 200, `addition ${next}`);
      const after = (await get(app, contractor, req)).json();
      assert.notEqual(after.completedAt, null); assert.equal(after.paidAmount, 115000);
      assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'completed');
    } finally { await app.close(); }
  });
});
