// منصة مقاولون — Q1–Q5 over HTTP, against the database (batch 43, migration 0275).
//
// What the doors DO — the gapless number, the digest, the clock, the window — is proved in
// `backend/db/test/0130_complaints.test.mjs`. This file proves the ROUTES: a complaint is
// filed and answered with its number, every refusal arrives as the code the two clients
// switch on, the pair is the credential and every miss is one 404 that never echoes the
// pair, the three actions answer the fresh case with its actions listed and nobody named,
// a national id is sealed before the database sees it, and an address has a share.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { openSecret } from '../src/totp.ts';
import { NID_AAD } from '../src/complaint-routes.ts';
import { describeRejection } from '../../core/src/errors.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { sweepEvidence } from '../src/worker.ts';
import { withActor } from '../../core/src/actor.ts';
import { trackComplaint } from '../../core/src/complaints.ts';
import { PUT_SECONDS } from '../src/s3-store.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt. The register stores them E.164.
const A = '+966552180101', B = '+966552180102', MOD = '+966552180103';
const PHONES = [A, B, MOD];
let mod = '', modSession = '';
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE scope IN ('complaint_intake', 'complaint_track') AND key = '127.0.0.1'");
  await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_evidence' AND key IN (SELECT case_number FROM complaints WHERE complainant_phone = ANY($1))", [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM complaint_evidence WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM complaints WHERE complainant_phone = ANY($1)', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    mod = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف', true) RETURNING id", [MOD])).rows[0].id as string;
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    modSession = (await owner.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id as string;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod, modSession]);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
/** Every test starts with a fresh share: the intake meter is per address, and the suite is one address. */
const freshMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope IN ('complaint_intake', 'complaint_track') AND key = '127.0.0.1'");
type Server = ReturnType<typeof buildServer>;
const nidKey = randomBytes(32);
/** The store, faked: what was signed and what "arrived" (the test PUTs by writing the map). */
const objects = new Map<string, StoredObject>();
const signed: { key: string; contentType: string; bytes: number }[] = [];
const settled: [string, string, boolean][] = [];
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(x, y) { const o = objects.get(x); if (o) { objects.set(y, o); objects.delete(x); } },
  async settle(k, t) {
    if (!objects.has(k)) throw new Error('NoSuchKey');
    // Whether the file was still pending when the store was asked — settle first (59d).
    const e = (await owner!.query('SELECT completed_at FROM complaint_evidence WHERE object_path = $1', [k])).rows[0];
    settled.push([k, t, e !== undefined && e.completed_at === null]);
  },
  async signPut(key, contentType, bytes) { signed.push({ key, contentType, bytes }); return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
const serve = (over: { nidKey?: Buffer | null; store?: ObjectStore | null } = {}) => buildServer({ probes: [], keys: [], tx: pool!, db: pool!, nidKey: over.nidKey ?? null, store: over.store === null ? undefined : (over.store ?? store),
  // Sign-in is not needed by any route here, but `ready` wants the configuration present.
  auth: { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: { kid: 'k1', sign: async () => ({ token: '', expiresInSeconds: 0 }) }, verifier: { verify: async () => ({ ok: false, code: 'token_invalid' as const }) },
    totpKey: null, sender: { name: 'capture', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true } });
const WEB = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const post = (app: Server, path: string, payload: object) => app.inject({ method: 'POST', url: `/api/v1/complaints${path}`, headers: WEB, payload });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const DRAFT = { name: 'سعد العتيبي', phone: A, category: 'ad', subject: 'إعلان عقاري بسعر غير صحيح', details: 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.' };
/** The seeded moderator decides, in a transaction that is rolled back on any failure — an aborted one left open hung the suite once. */
const decide = async (caseNumber: string, status: string) => {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)", [mod, modSession]);
    await owner!.query("SELECT complaint_decide($1, $2::complaint_status, 'adRemoved', 'تمت إزالة الإعلان.')", [caseNumber, status]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
};

describe('a complaint is filed (Q1)', () => {
  test('a number comes back; every refusal is its code; the national id is sealed, or refused, or unavailable', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const ok = await post(app, '', DRAFT);
      assert.equal(ok.statusCode, 200, ok.body);
      const { caseNumber, registeredAt, dueAt } = ok.json();
      assert.match(caseNumber, /^MK-\d{4}-\d{6}-[A-Z2-9]{4}$/); assert.ok(Date.parse(registeredAt) < Date.parse(dueAt));
      for (const [over, code] of [
        [{ name: 'س' }, 'invalid_name'], [{ phone: 'ليس رقمًا' }, 'invalid_phone'], [{ email: 'not-an-email' }, 'invalid_email'],
        [{ subject: 'قصير' }, 'invalid_subject'], [{ details: 'مشكلة' }, 'invalid_details'], [{ category: 'other2' }, 'invalid_category'],
        [{ nationalId: '3123456789' }, 'invalid_national_id'],
      ] as [object, string][]) {
        assert.deepEqual(refusal(await post(app, '', { ...DRAFT, ...over })), { status: 400, code }, JSON.stringify(over));
      }
      assert.equal((await post(app, '', { ...DRAFT, extra: 1 })).statusCode, 400, 'an unknown field was stripped, not refused');
      assert.deepEqual(refusal(await post(app, '', { ...DRAFT, nationalId: '1012345678' })), { status: 503, code: 'not_configured', reason: 'national_id' });
      // With the key: the row holds ciphertext that opens to the digits under the register's AAD, and nothing else does.
      const sealed = serve({ nidKey });
      try {
        const withId = await post(sealed, '', { ...DRAFT, nationalId: '1012345678', email: 'saad@example.com', source: 'app' });
        assert.equal(withId.statusCode, 200, withId.body);
        const { rows: [row] } = await owner!.query('SELECT complainant_national_id_enc AS enc, source, complainant_email AS email FROM complaints WHERE case_number = $1', [withId.json().caseNumber]);
        assert.equal(openSecret(nidKey, NID_AAD, row.enc as Buffer), '1012345678');
        assert.equal(openSecret(nidKey, 'some-account-id', row.enc as Buffer), null, 'the seal opens under another AAD');
        assert.deepEqual([row.source, row.email], ['app', 'saad@example.com']);
      } finally { await sealed.close(); }
    } finally { await app.close(); }
  });
});

describe('the pair is the credential (Q2)', () => {
  test('the right pair reads the case with its first action; any other pair is one 404 that never echoes the pair', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const { caseNumber } = (await post(app, '', DRAFT)).json();
      const hit = await post(app, '/track', { caseNumber, phone: A });
      assert.equal(hit.statusCode, 200, hit.body);
      const c = hit.json().complaint;
      assert.deepEqual([c.caseNumber, c.status, c.canRespond, c.canWithdraw, c.canAppeal, c.appealCount, c.evidence], [caseNumber, 'received', true, true, false, 0, []]);
      assert.equal(c.timeline.length, 1); assert.deepEqual([c.timeline[0].status, c.timeline[0].actor], ['received', 'platform']);
      assert.ok(!('id' in c) && !('complainantPhone' in c), 'an internal column reached the wire');
      assert.ok(!hit.body.includes(A), 'the phone was echoed');
      // The number in any case, the phone in its local form: complaint_open normalises both.
      assert.equal((await post(app, '/track', { caseNumber: caseNumber.toLowerCase(), phone: '0552180101' })).statusCode, 200);
      for (const pair of [{ caseNumber, phone: B }, { caseNumber: 'MK-2026-999999-ZZZZ', phone: A }]) {
        const miss = await post(app, '/track', pair);
        assert.deepEqual(refusal(miss), { status: 404, code: 'not_found' });
        assert.ok(!miss.body.includes(pair.phone) && !miss.body.includes(pair.caseNumber), 'a miss echoed the pair');
      }
    } finally { await app.close(); }
  });
});

describe('the complainant\'s three actions (Q3, Q4, Q5)', () => {
  test('respond lists the stage; withdraw closes; a closed case refuses; a grievance needs a decision, a reason and the window', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const { caseNumber } = (await post(app, '', DRAFT)).json();
      assert.deepEqual(refusal(await post(app, '/respond', { caseNumber, phone: A, message: 'x' })), { status: 400, code: 'invalid_message' });
      assert.deepEqual(refusal(await post(app, '/respond', { caseNumber, phone: B, message: 'رد على الاستيضاح' })), { status: 404, code: 'not_found' });
      const r = await post(app, '/respond', { caseNumber, phone: A, message: 'رد على الاستيضاح' });
      assert.equal(r.statusCode, 200, r.body);
      assert.deepEqual(r.json().complaint.timeline.map((s: { actor: string; note: string }) => [s.actor, s.note]).at(-1), ['complainant', 'رد على الاستيضاح']);
      assert.deepEqual(refusal(await post(app, '/appeal', { caseNumber, phone: A, reason: 'أطلب إعادة النظر في القرار' })), { status: 409, code: 'appeal_closed' }, 'an open case took a grievance');
      const w = await post(app, '/withdraw', { caseNumber, phone: A });
      assert.equal(w.statusCode, 200, w.body); assert.deepEqual([w.json().complaint.status, w.json().complaint.canRespond, w.json().complaint.metSla], ['withdrawn', false, null]);
      assert.deepEqual(refusal(await post(app, '/respond', { caseNumber, phone: A, message: 'بعد السحب' })), { status: 409, code: 'case_closed' });
      assert.deepEqual(refusal(await post(app, '/withdraw', { caseNumber, phone: A })), { status: 409, code: 'case_closed' });
      assert.deepEqual(refusal(await post(app, '/appeal', { caseNumber, phone: A, reason: 'أطلب إعادة النظر في القرار' })), { status: 409, code: 'appeal_closed' }, 'a withdrawn case has nothing to appeal against');
      // A decided case: the grievance reopens it on the same number with a fresh clock, and its stage names nobody.
      const second = (await post(app, '', { ...DRAFT, subject: 'إعلان ثانٍ بسعر غير صحيح' })).json().caseNumber as string;
      await decide(second, 'resolved');
      assert.equal((await post(app, '/track', { caseNumber: second, phone: A })).json().complaint.canAppeal, true);
      assert.deepEqual(refusal(await post(app, '/appeal', { caseNumber: second, phone: A, reason: 'قصير' })), { status: 400, code: 'invalid_reason' });
      const ap = await post(app, '/appeal', { caseNumber: second, phone: A, reason: 'أطلب إعادة النظر في القرار لأن الإعلان ما زال منشورًا' });
      assert.equal(ap.statusCode, 200, ap.body);
      const c = ap.json().complaint;
      assert.deepEqual([c.status, c.appealCount, c.closedAt, c.canRespond], ['appealed', 1, null, true]);
      assert.ok(c.timeline.some((s: { actor: string; status: string }) => s.actor === 'platform' && s.status === 'resolved'), 'the decision is not listed');
      assert.ok(!JSON.stringify(c.timeline).includes(mod), 'the moderator\'s id reached the complainant');
      assert.ok(!Object.keys(c.timeline[0]).includes('byId'));
      // Core, as a control that the route added nothing: the same case through the reader.
      const viaCore = await withActor(pool!, { role: 'anon' }, (tx) => trackComplaint(tx, second, A));
      assert.deepEqual(viaCore?.timeline.length, c.timeline.length);
    } finally { await app.close(); }
  });
});

describe('evidence is a checked upload (Q6)', () => {
  test('signed for a size and a type, listed once the store has exactly that; every miss is one answer; five files; the sweep frees a number', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    const worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    try {
      const { caseNumber } = (await post(app, '', DRAFT)).json();
      assert.deepEqual(refusal(await post(app, '/evidence', { caseNumber, phone: A, name: 'الفاتورة', contentType: 'application/x-msdownload', bytes: 10 })), { status: 415, code: 'unsupported_type' });
      assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/png', bytes: 4 * 1024 * 1024 + 1 })).statusCode, 400, 'a file over the register\'s ceiling was signed');
      assert.deepEqual(refusal(await post(app, '/evidence', { caseNumber, phone: B, contentType: 'image/png', bytes: 10 })), { status: 404, code: 'not_found' });
      const s1 = await post(app, '/evidence', { caseNumber, phone: A, name: 'الفاتورة', contentType: 'application/pdf', bytes: 2048 });
      assert.equal(s1.statusCode, 200, s1.body);
      const { ordinal, upload } = s1.json();
      assert.equal(ordinal, 1); assert.equal(upload.url, `https://store.test/evidence/${caseNumber}/1.pdf`);
      assert.deepEqual(signed.at(-1), { key: `evidence/${caseNumber}/1.pdf`, contentType: 'application/pdf', bytes: 2048 }, 'the PUT was not signed for exactly the key, type and size');
      assert.ok(!('objectKey' in s1.json()) && !s1.body.includes('object_path'), 'the object key reached the wire outside the signed address');
      // Not listed yet; nothing uploaded → 409; a shorter object → 409 and still not listed; the right bytes → listed, with the stage.
      assert.deepEqual((await post(app, '/track', { caseNumber, phone: A })).json().complaint.evidence, []);
      assert.deepEqual(refusal(await post(app, '/evidence/complete', { caseNumber, phone: A, ordinal: 1 })), { status: 409, code: 'conflict', reason: 'nothing_uploaded' });
      objects.set(`evidence/${caseNumber}/1.pdf`, { bytes: 2047, contentType: 'application/pdf' });
      assert.deepEqual(refusal(await post(app, '/evidence/complete', { caseNumber, phone: A, ordinal: 1 })), { status: 409, code: 'conflict', reason: 'not_what_was_signed' });
      assert.deepEqual((await post(app, '/track', { caseNumber, phone: A })).json().complaint.evidence, []);
      assert.equal(settled.some(([k]) => k === `evidence/${caseNumber}/1.pdf`), false, 'settled on a mismatch (59d)');
      objects.set(`evidence/${caseNumber}/1.pdf`, { bytes: 2048, contentType: 'application/pdf; charset=binary' });
      assert.deepEqual(refusal(await post(app, '/evidence/complete', { caseNumber, phone: B, ordinal: 1 })), { status: 404, code: 'not_found' }, 'somebody else completed a file with the wrong pair');
      const done = await post(app, '/evidence/complete', { caseNumber, phone: A, ordinal: 1 });
      assert.equal(done.statusCode, 200, done.body);
      // Settled in place with the SIGNED type — not the store's echo — before the file was listed (59d).
      assert.deepEqual(settled.filter(([k]) => k === `evidence/${caseNumber}/1.pdf`), [[`evidence/${caseNumber}/1.pdf`, 'application/pdf', true]], 'settled with the signed type, while the file was pending');
      assert.deepEqual(done.json().complaint.evidence.map((e: { name: string }) => e.name), ['الفاتورة']);
      assert.equal(done.json().complaint.timeline.at(-1).note, 'أرفق مقدم الشكوى مستندًا.');
      assert.equal((await post(app, '/evidence/complete', { caseNumber, phone: A, ordinal: 1 })).statusCode, 200, 'a second completion is not idempotent');
      assert.equal((await post(app, '/track', { caseNumber, phone: A })).json().complaint.timeline.filter((s: { note: string }) => s.note === 'أرفق مقدم الشكوى مستندًا.').length, 1);
      // Four more signatures fill the case; the sixth is refused; a swept one frees its number.
      for (let i = 2; i <= 5; i++) assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/jpeg', bytes: 100 })).json().ordinal, i);
      assert.deepEqual(refusal(await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/jpeg', bytes: 100 })), { status: 400, code: 'too_many_files' });
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      await owner!.query(`UPDATE complaint_evidence SET at = now() - interval '2 hours' WHERE complaint_id = (SELECT id FROM complaints WHERE case_number = $1) AND completed_at IS NULL`, [caseNumber]);
      await owner!.query('COMMIT');
      for (let i = 2; i <= 5; i++) objects.set(`evidence/${caseNumber}/${i}.jpg`, { bytes: 100, contentType: 'image/jpeg' });
      const swept = await sweepEvidence(worker, store);
      assert.deepEqual(swept, { swept: 4, failed: 0 });
      for (let i = 2; i <= 5; i++) assert.equal(objects.has(`evidence/${caseNumber}/${i}.jpg`), false, `the swept object ${i} is still in the store`);
      assert.ok(objects.has(`evidence/${caseNumber}/1.pdf`), 'the sweep removed a completed file');
      assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/webp', bytes: 7 })).json().ordinal, 2, 'the smallest free number was not reused');
      // The case's own share: eight signatures an hour, refusals included (the meter is taken
      // before the door) — the wrong pair, the six that signed, the sixth-file refusal and the
      // one after the sweep are eight; the ninth is refused whatever it asks.
      assert.deepEqual(refusal(await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/webp', bytes: 7 })), { status: 429, code: 'rate_limited' });
      // Without a store, both routes say so rather than sign an address nobody serves.
      const bare = serve({ store: null });
      try { assert.deepEqual(refusal(await bare.inject({ method: 'POST', url: '/api/v1/complaints/evidence', headers: WEB, payload: { caseNumber, phone: A, contentType: 'image/png', bytes: 1 } })), { status: 503, code: 'not_configured' }); }
      finally { await bare.close(); }
    } finally { await worker.end(); await app.close(); }
  });
});

describe('a file whose signature died unfinished gives its place back (0353, rev11\'s SI-a)', () => {
  /** As the loader may: a file's signing moment moved `minutes` back, inside its signature's life or past it. */
  const age = async (caseNumber: string, ordinal: number, minutes: number) => {
    await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
    await owner!.query(`UPDATE complaint_evidence SET at = now() - make_interval(mins => $3)
      WHERE complaint_id = (SELECT id FROM complaints WHERE case_number = $1) AND ordinal = $2`, [caseNumber, ordinal, minutes]);
    await owner!.query('COMMIT');
  };
  const left = async (app: Server, caseNumber: string) => (await post(app, '/track', { caseNumber, phone: A })).json().complaint.slotsLeft;
  const rowsOf = async (caseNumber: string) => (await owner!.query(
    `SELECT ordinal, bytes, completed_at IS NOT NULL AS done FROM complaint_evidence
      WHERE complaint_id = (SELECT id FROM complaints WHERE case_number = $1) ORDER BY ordinal`, [caseNumber])).rows
    .map((r) => [Number(r.ordinal), Number(r.bytes), r.done]);

  test("the register's life of a signature outlasts the store's", async (t) => {
    if (needDb(t)) return;
    const { rows: [r] } = await owner!.query('SELECT extract(epoch FROM complaint_evidence_signature_life())::int AS s');
    // A PUT begun inside the signature's life may still be arriving at its end: a place is freed only after both.
    assert.ok(r.s >= PUT_SECONDS + 60, `a place is freed ${r.s} s after its signature, which lives ${PUT_SECONDS} s`);
  });

  test('the next signature frees it, the object first and then the row; the case counts what the door counts', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      const { caseNumber } = (await post(app, '', DRAFT)).json();
      assert.equal(await left(app, caseNumber), 5);
      assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/png', bytes: 10 })).json().ordinal, 1);
      assert.equal(await left(app, caseNumber), 4, 'a file still able to finish was counted free');
      // Its PUT arrived, late, and nobody asked Q6b: the object is in the store and the row never completed.
      objects.set(`evidence/${caseNumber}/1.png`, { bytes: 10, contentType: 'image/png' });
      await age(caseNumber, 1, 14);
      assert.equal(await left(app, caseNumber), 4, 'CONTROL: inside its life a file keeps its place');
      assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/png', bytes: 10 })).json().ordinal, 2,
        'a file inside its signature\'s life gave its place');
      assert.ok(objects.has(`evidence/${caseNumber}/1.png`), 'an object inside its signature\'s life was removed');
      await age(caseNumber, 1, 16); await age(caseNumber, 2, 16);
      assert.equal(await left(app, caseNumber), 5, 'a dead upload was counted as a place taken');
      const again = await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/png', bytes: 20 });
      assert.equal(again.json().ordinal, 1, 'the dead place was not given back');
      assert.equal(objects.has(`evidence/${caseNumber}/1.png`), false, "the dead upload's object outlived its row");
      assert.deepEqual(signed.at(-1), { key: `evidence/${caseNumber}/1.png`, contentType: 'image/png', bytes: 20 });
      // Both dead places went in one request, and the new file holds the first.
      assert.deepEqual(await rowsOf(caseNumber), [[1, 20, false]]);
      assert.equal(await left(app, caseNumber), 4);
    } finally { await app.close(); }
  });

  test('a store that will not remove the object keeps the row, and its place, for the sweep; a listed file is never freed', async (t) => {
    if (needDb(t)) return; await freshMeter();
    const stubborn: ObjectStore = { ...store, name: 'stubborn', async delete() { throw new Error('the store is down'); } };
    const app = serve({ store: stubborn });
    try {
      const { caseNumber } = (await post(app, '', DRAFT)).json();
      assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/png', bytes: 10 })).json().ordinal, 1);
      await age(caseNumber, 1, 16);
      assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/png', bytes: 11 })).json().ordinal, 2,
        'a row whose object the store kept gave its place');
      objects.set(`evidence/${caseNumber}/2.png`, { bytes: 11, contentType: 'image/png' });
      assert.equal((await post(app, '/evidence/complete', { caseNumber, phone: A, ordinal: 2 })).statusCode, 200);
      await age(caseNumber, 2, 16);
      assert.equal((await post(app, '/evidence', { caseNumber, phone: A, contentType: 'image/png', bytes: 12 })).json().ordinal, 3,
        'a listed file gave its place');
      assert.deepEqual(await rowsOf(caseNumber), [[1, 10, false], [2, 11, true], [3, 12, false]]);
      // The dead one is not counted, though it holds its row until the sweep: the next signature tries it again.
      assert.equal(await left(app, caseNumber), 3);
    } finally { await app.close(); }
  });
});

describe('an address has a share', () => {
  test('the published intake ceiling refuses the ninth complaint from one address in an hour, with Retry-After', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const { rows: [q] } = await owner!.query('SELECT per_hour FROM complaint_intake_quota()');
      assert.equal(Number(q.per_hour), 8, 'the published ceiling moved; re-derive this test');
      for (let i = 1; i <= 8; i++) assert.equal((await post(app, '', { ...DRAFT, phone: B, subject: `شكوى رقم ${i} عن إعلان` })).statusCode, 200, `complaint ${i}`);
      const ninth = await post(app, '', { ...DRAFT, phone: B });
      assert.deepEqual(refusal(ninth), { status: 429, code: 'rate_limited' }); assert.equal(ninth.headers['retry-after'], '3600');
      // A refused form spent the share too: the meter is taken before the door.
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      for (let i = 1; i <= 8; i++) assert.equal((await post(app, '', { ...DRAFT, name: 'س' })).statusCode, 400);
      assert.equal((await post(app, '', { ...DRAFT, phone: B })).statusCode, 429, 'eight refused forms did not count');
    } finally { await app.close(); }
  });
});
