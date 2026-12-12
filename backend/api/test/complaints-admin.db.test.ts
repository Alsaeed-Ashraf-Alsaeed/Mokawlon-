// منصة مقاولون — Q7, Q8, Q9 over HTTP, against the database (batch 45, migration 0279).
//
// What the decision door DOES is 0130's (the clock, the closure, the routing, the admission).
// This file proves the ROUTES: elevation is the guard; the queue pages and says who is stuck;
// one case carries what the complainant is not shown and never the sealed id, the address
// or the digest; a file is a signed GET and never a key; the decision answers by name.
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
import { complaintCase, complaintQueue } from '../../core/src/complaints-admin.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const MODERATOR = '+966552180104', CUSTOMER = '+966552180105', COMPLAINANT = '+966552180106', ANOTHER = '+966552180107';
// B4b (0529): a second moderator, who is tied to COMPLAINANT by a complaint he files himself; the number is declared too.
const TIED = '+966552181000';
const PHONES = [MODERATOR, CUSTOMER, COMPLAINANT, ANOTHER, TIED];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let moderator: Who, customer: Who;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(x, y) { const o = objects.get(x); if (o) { objects.set(y, o); objects.delete(x); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
  async signGet(key, expiresInSeconds) { return { url: `https://store.test/signed/${key}?ttl=${expiresInSeconds}`, expiresInSeconds }; },
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_evidence' AND key IN (SELECT case_number FROM complaints WHERE complainant_phone = ANY($1))", [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM complaint_evidence WHERE complaint_id IN (SELECT id FROM complaints WHERE complainant_phone = ANY($1))', [PHONES]);
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'complaint' AND aggregate_id IN (SELECT id::text FROM complaints WHERE complainant_phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM complaints WHERE complainant_phone = ANY($1)', [PHONES]);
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    moderator = await signIn(MODERATOR, 'مشرف'); customer = await signIn(CUSTOMER, 'عميل');
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [moderator.id]);
    const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [moderator.id, session]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
const WEB = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
const DRAFT = { name: 'سعد العتيبي', phone: COMPLAINANT, category: 'ad', subject: 'إعلان عقاري بسعر غير صحيح', details: 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.', againstPhone: CUSTOMER, email: 'saad@example.com' };
const fileOne = async (app: Server, over: object = {}) => (await app.inject({ method: 'POST', url: '/api/v1/complaints', headers: WEB, payload: { ...DRAFT, ...over } })).json().caseNumber as string;
const queue = (app: Server, who: Who, qs = '') => app.inject({ method: 'GET', url: `/api/v1/admin/complaints${qs}`, headers: who.headers });
const one = (app: Server, who: Who, c: string) => app.inject({ method: 'GET', url: `/api/v1/admin/complaints/${c}`, headers: who.headers });
const fileOf = (app: Server, who: Who, c: string, n: number) => app.inject({ method: 'GET', url: `/api/v1/admin/complaints/${c}/evidence/${n}`, headers: who.headers });
const decide = (app: Server, who: Who, c: string, body: object) => app.inject({ method: 'POST', url: `/api/v1/admin/complaints/${c}/decision`, headers: who.headers, payload: body });

describe('elevation is the guard, and the queue is the register\'s (Q7)', () => {
  test('a customer is 403; the moderator pages newest first, open only, and sees who is stuck', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const a = await fileOne(app); const b = await fileOne(app, { subject: 'إعلان ثانٍ بسعر غير صحيح' }); const c = await fileOne(app, { subject: 'إعلان ثالث', phone: ANOTHER });
      assert.deepEqual(refusal(await queue(app, customer)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/admin/complaints', headers: APP })).statusCode, 401);
      const p1 = (await queue(app, moderator, '?open=true&limit=2')).json();
      assert.deepEqual(p1.items.map((x: { caseNumber: string }) => x.caseNumber), [c, b]); assert.ok(p1.nextCursor);
      const p2 = (await queue(app, moderator, `?open=true&limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`)).json();
      assert.deepEqual(p2.items.map((x: { caseNumber: string }) => x.caseNumber).slice(0, 1), [a]);
      const row = p1.items[1];
      assert.deepEqual([row.complainantName, row.complainantPhone, row.againstPhone, row.againstId, row.isOpen, row.stuck, row.evidenceCount, row.stageCount],
        ['سعد العتيبي', COMPLAINANT, CUSTOMER, customer.id, true, false, 0, 1]);
      assert.ok(!('id' in row) && !JSON.stringify(p1).includes('national') && !JSON.stringify(p1).includes('intake'), 'an internal column reached the queue');
      assert.equal((await queue(app, moderator, '?cursor=garbage')).statusCode, 400);
      // Decided → out of the open queue, in the whole one.
      assert.equal((await decide(app, moderator, b, { status: 'resolved', action: 'adRemoved', note: 'تمت إزالة الإعلان.' })).statusCode, 200);
      assert.ok(!(await queue(app, moderator, '?open=true')).json().items.some((x: { caseNumber: string }) => x.caseNumber === b));
      assert.ok((await queue(app, moderator)).json().items.some((x: { caseNumber: string; isOpen: boolean }) => x.caseNumber === b && !x.isOpen));
    } finally { await app.close(); }
  });

  // The closed view filters the register's index rather than read one of its own (0282), so the plan test
  // (admin-lists.db.test.ts) passes it with its filter deleted: the rows are pinned here (mokawlon-2a's reviewer, A5).
  test('the closed view, `open=false`, lists the decided cases and none that is still open', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const open = await fileOne(app, { subject: 'شكوى ما زالت مفتوحة' });
      const closed = await fileOne(app, { subject: 'شكوى أغلقها المشرف' });
      assert.equal((await decide(app, moderator, closed, { status: 'resolved', action: 'adRemoved', note: 'تمت إزالة الإعلان.' })).statusCode, 200);
      const r = await queue(app, moderator, '?open=false&limit=50');
      assert.equal(r.statusCode, 200);
      const items = r.json().items as { caseNumber: string; isOpen: boolean }[];
      assert.ok(items.some((x) => x.caseNumber === closed), 'the decided case is missing from the closed view');
      assert.ok(!items.some((x) => x.caseNumber === open), 'a case still open is in the closed view');
      assert.deepEqual(items.filter((x) => x.isOpen).map((x) => x.caseNumber), [], 'the closed view lists open cases');
    } finally { await app.close(); }
  });
});

describe('a page boundary inside one millisecond (c8\'s arm, 46b)', () => {
  test('six open cases one microsecond apart, pages of two: the walk returns all six exactly once, in order', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const numbers: string[] = [];
      for (let i = 0; i < 6; i++) numbers.push(await fileOne(app, { subject: `شكوى داخل الملّي ${i}`, phone: ANOTHER }));
      // All six inside ONE millisecond, one microsecond apart: every page boundary is sub-millisecond.
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      for (let i = 0; i < 6; i++) await owner!.query(`UPDATE complaints SET registered_at = timestamptz '2026-09-20 07:00:00.123000+00' + ($2::int * interval '1 microsecond') WHERE case_number = $1`, [numbers[i], i + 1]);
      await owner!.query('COMMIT');
      const seen: string[] = []; let cursor: string | null = null;
      for (let page = 0; page < 10; page++) {
        const res: { items: { caseNumber: string }[]; nextCursor: string | null } = (await queue(app, moderator, `?open=true&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json();
        for (const x of res.items) if (numbers.includes(x.caseNumber)) seen.push(x.caseNumber);
        cursor = res.nextCursor; if (!cursor) break;
      }
      assert.deepEqual(seen, [...numbers].reverse(), 'the walk did not return the six exactly once, newest first');
    } finally { await app.close(); }
  });
});

describe('one case, whole, and its files (Q8)', () => {
  test('every stage with who signed and whether it is public; the sealed id, the address and the digest never; a file is a signed GET, never a key', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const c = await fileOne(app, { nationalId: undefined });
      // A completed file and a pending one, through the complainant's own doors.
      const sign = async (bytes: number) => (await app.inject({ method: 'POST', url: '/api/v1/complaints/evidence', headers: WEB, payload: { caseNumber: c, phone: COMPLAINANT, name: 'العقد', contentType: 'image/png', bytes } })).json().ordinal as number;
      const n1 = await sign(100); objects.set(`evidence/${c}/${n1}.png`, { bytes: 100, contentType: 'image/png' });
      assert.equal((await app.inject({ method: 'POST', url: '/api/v1/complaints/evidence/complete', headers: WEB, payload: { caseNumber: c, phone: COMPLAINANT, ordinal: n1 } })).statusCode, 200);
      const n2 = await sign(200);
      assert.equal((await decide(app, moderator, c, { status: 'awaitingComplainant', action: 'clarificationRequested', note: 'نرجو إرفاق صورة الإعلان' })).statusCode, 200);
      const res = await one(app, moderator, c);
      assert.equal(res.statusCode, 200, res.body);
      const v = res.json();
      assert.deepEqual([v.caseNumber, v.status, v.complainantEmail, v.source, v.resolutionNote, v.paused], [c, 'awaitingComplainant', 'saad@example.com', 'web', 'نرجو إرفاق صورة الإعلان', true]);
      assert.deepEqual(v.timeline.map((s: { actor: string; public: boolean; byId: string | null }) => [s.actor, s.public, s.byId]),
        [['platform', true, null], ['complainant', true, null], ['platform', true, moderator.id]]);
      assert.deepEqual(v.evidence.map((e: { ordinal: number; completed: boolean; bytes: number }) => [e.ordinal, e.completed, e.bytes]), [[n1, true, 100], [n2, false, 200]]);
      // The record counts the files the case holds: the completed one, not the signature still waiting for its bytes (0360).
      assert.equal(v.evidenceCount, 1, 'the case counts a file that is not there yet');
      assert.equal((await queue(app, moderator)).json().items.find((x: { caseNumber: string }) => x.caseNumber === c)?.evidenceCount, 1, 'the queue counts a file that is not there yet');
      for (const word of ['national', 'intake', 'digest', 'object_path', 'evidence/']) assert.ok(!res.body.includes(word), `${word} reached the moderator's view`);
      assert.deepEqual(refusal(await one(app, customer, c)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await one(app, moderator, 'MK-2026-999999-ZZZZ')), { status: 404, code: 'not_found' });
      const f = await fileOf(app, moderator, c, n1);
      assert.equal(f.statusCode, 302); assert.equal(f.headers.location, `https://store.test/signed/evidence/${c}/${n1}.png?ttl=300`); assert.equal(f.headers['cache-control'], 'private, no-store');
      // The pending file's bytes ARE in the store — sent, not yet checked or settled (59d) — and
      // still no signed GET is made for it: it would serve whatever headers the complainant chose.
      objects.set(`evidence/${c}/${n2}.png`, { bytes: 200, contentType: 'image/png' });
      assert.deepEqual(refusal(await fileOf(app, moderator, c, n2)), { status: 404, code: 'not_found' }, 'a pending file was served');
      assert.deepEqual(refusal(await fileOf(app, moderator, c, 5)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await fileOf(app, customer, c, n1)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      // Core, as the control: the same case through the reader, and nothing for an un-elevated actor.
      const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
      assert.equal((await withActor(pool!, { role: 'user', accountId: moderator.id, sessionId: await session(moderator) }, (tx) => complaintCase(tx, c)))?.timeline.length, 3);
      assert.equal(await withActor(pool!, { role: 'user', accountId: customer.id, sessionId: await session(customer) }, (tx) => complaintCase(tx, c)), null);
      assert.equal((await withActor(pool!, { role: 'user', accountId: customer.id, sessionId: await session(customer) }, (tx) => complaintQueue(tx, {}))).items.length, 0);
    } finally { await app.close(); }
  });
});

describe('the decision answers by name (Q9)', () => {
  test('a customer is 403; nowhere is 404; the complainant\'s statuses are refused; a decision closes with its clock and the complainant sees it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const c = await fileOne(app);
      assert.deepEqual(refusal(await decide(app, customer, c, { status: 'resolved', action: 'adRemoved' })), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await decide(app, moderator, 'MK-2026-999999-ZZZZ', { status: 'resolved', action: 'adRemoved' })), { status: 404, code: 'not_found' });
      assert.equal((await decide(app, moderator, c, { status: 'withdrawn', action: 'none' })).statusCode, 400, 'the schema let a complainant\'s status through');
      assert.equal((await decide(app, moderator, c, { status: 'resolved', action: 'notAnAction' })).statusCode, 400);
      // E2E E2 (0581): an action that does not fit the move is refused by name, and the case is as it was. «لم يثبت وجود مخالفة» is a
      // closure WITHOUT action, so it never closes a case as «تمت المعالجة»; «بدء المعالجة» never records a closure's action either.
      const untouched = (await one(app, moderator, c)).json();
      assert.deepEqual(refusal(await decide(app, moderator, c, { status: 'resolved', action: 'noViolationFound', note: 'لم يثبت وجود مخالفة بعد الدراسة.' })), { status: 400, code: 'validation_failed', issues: ['action_unfit'] });
      assert.deepEqual(refusal(await decide(app, moderator, c, { status: 'rejected', action: 'adRemoved', note: 'أزيل الإعلان.' })), { status: 400, code: 'validation_failed', issues: ['action_unfit'] });
      assert.deepEqual(refusal(await decide(app, moderator, c, { status: 'inReview', action: 'noViolationFound' })), { status: 400, code: 'validation_failed', issues: ['action_unfit'] });
      assert.deepEqual((await one(app, moderator, c)).json(), untouched, 'an unfit decision changed the case');
      const d = await decide(app, moderator, c, { status: 'rejected', action: 'noViolationFound', note: 'لم يثبت وجود مخالفة بعد الدراسة.' });
      assert.equal(d.statusCode, 200, d.body);
      const v = d.json().complaint;
      assert.deepEqual([v.status, v.isOpen, v.lastAction, v.resolvedBy, typeof v.metSla], ['rejected', false, 'noViolationFound', moderator.id, 'boolean']);
      assert.ok(v.closedAt);
      // The complainant's own view carries the decision and its note, and never who signed.
      const mine = (await app.inject({ method: 'POST', url: '/api/v1/complaints/track', headers: WEB, payload: { caseNumber: c, phone: COMPLAINANT } })).json().complaint;
      assert.deepEqual([mine.status, mine.resolutionNote, mine.canAppeal], ['rejected', 'لم يثبت وجود مخالفة بعد الدراسة.', true]);
      assert.ok(!JSON.stringify(mine).includes(moderator.id));
    } finally { await app.close(); }
  });

  // rev22's O-1: «بدء المعالجة» on a stale row reopened a case its complainant had withdrawn, `closed_at` kept (0352).
  test('a case closed since the page was read is 409 `closed` and unchanged; the same decision again is its 200', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const w = await fileOne(app, { subject: 'شكوى تُسحب ثم يُبت فيها' });
      const out = await app.inject({ method: 'POST', url: '/api/v1/complaints/withdraw', headers: WEB, payload: { caseNumber: w, phone: COMPLAINANT } });
      assert.equal(out.statusCode, 200, out.body);
      const before = (await one(app, moderator, w)).json();
      for (const status of ['inReview', 'awaitingComplainant', 'resolved']) {
        assert.deepEqual(refusal(await decide(app, moderator, w, { status, action: 'underStudy', note: 'قرار على شكوى مسحوبة' })), { status: 409, code: 'conflict', reason: 'closed' }, status);
      }
      assert.deepEqual((await one(app, moderator, w)).json(), before, 'a refused decision changed the case');
      const mine = (await app.inject({ method: 'POST', url: '/api/v1/complaints/track', headers: WEB, payload: { caseNumber: w, phone: COMPLAINANT } })).json().complaint;
      assert.equal(mine.status, 'withdrawn');

      const r = await fileOne(app, { subject: 'شكوى تُغلق مرتين' });
      const body = { status: 'resolved', action: 'adRemoved', note: 'أزيل الإعلان.' };
      assert.equal((await decide(app, moderator, r, body)).statusCode, 200);
      const closed = (await one(app, moderator, r)).json();
      assert.deepEqual(refusal(await decide(app, moderator, r, { ...body, status: 'rejected' })), { status: 409, code: 'conflict', reason: 'closed' });
      // A double click, or a retry after a lost answer: the decision that closed it, answered as it was.
      const again = await decide(app, moderator, r, body);
      assert.equal(again.statusCode, 200, again.body);
      assert.deepEqual(again.json().complaint, closed);
    } finally { await app.close(); }
  });
});

// 0527 (pwR5-B3): the two doors the reviewer saw refused with a raw 23514, answered over HTTP. The request's transaction BEGINS first,
// the case is then paused behind its back, and the request is let through: before 0527 `now()` (the request's start) was older than the
// pause, `v_now - sla_paused_since` was negative and `complaints_sla_paused_check` made it a 500; now it is answered.
describe('a request that waited behind a pause is answered, never a 500 (0527)', () => {
  /** Holds the case's lock, sends the request, sees it queued, pauses the case, holds a moment, releases. Answers what the request got. */
  async function sentBehindAPause<T>(caseNumber: string, send: () => Promise<T>): Promise<T> {
    const holder = new pg.Client({ connectionString: CONN });
    await holder.connect();
    try {
      await holder.query('BEGIN');
      const { rows: [c] } = await holder.query('SELECT id FROM complaints WHERE case_number = $1 FOR UPDATE', [caseNumber]);
      const pending = send();
      pending.catch(() => undefined);
      // The request is at the case's lock when a backend other than the holder's waits on one (pg_locks, not pg_stat_activity: the
      // owner is no superuser and another backend's wait event reads NULL to it). Nothing else of this file is running.
      const until = Date.now() + 15000;
      for (;;) {
        const { rows } = await holder.query('SELECT 1 FROM pg_locks WHERE NOT granted AND pid <> pg_backend_pid()');
        if (rows.length > 0) break;
        if (Date.now() > until) throw new Error('the request was never seen queued behind the holder');
        await new Promise((r) => setTimeout(r, 10));
      }
      await holder.query("UPDATE complaints SET status = 'awaitingComplainant', sla_paused_since = clock_timestamp() WHERE id = $1", [c.id]);
      await new Promise((r) => setTimeout(r, 150));
      await holder.query('COMMIT');
      return await pending;
    } finally { await holder.end(); }
  }

  test('a moderator\'s move to «قيد المعالجة» that queued behind a pause is 200 and banks it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const c = await fileOne(app, { subject: 'قرار ينتظر خلف طلب إيضاح' });
      const res = await sentBehindAPause(c, () => decide(app, moderator, c, { status: 'inReview', action: 'underStudy', note: 'بدأنا المعالجة.' }));
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().complaint.status, 'inReview');
      const { rows: [row] } = await owner!.query("SELECT sla_paused_since, extract(epoch FROM sla_paused) * 1000 AS ms FROM complaints WHERE case_number = $1", [c]);
      assert.equal(row.sla_paused_since, null);
      assert.ok(Number(row.ms) >= 150, `the pause banked ${row.ms} ms`);
    } finally { await app.close(); }
  });

  test('the complainant\'s reply that queued behind a pause is 200 and resumes the case', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope IN ('complaint_intake', 'complaint_track') AND key = '127.0.0.1'");
      const c = await fileOne(app, { subject: 'رد ينتظر خلف طلب إيضاح' });
      const res = await sentBehindAPause(c, () => app.inject({ method: 'POST', url: '/api/v1/complaints/respond', headers: WEB, payload: { caseNumber: c, phone: COMPLAINANT, message: 'أرفقت التوضيح المطلوب.' } }));
      assert.equal(res.statusCode, 200, res.body);
      assert.equal(res.json().complaint.status, 'inReview');
      const { rows: [row] } = await owner!.query("SELECT sla_paused_since, extract(epoch FROM sla_paused) * 1000 AS ms FROM complaints WHERE case_number = $1", [c]);
      assert.equal(row.sla_paused_since, null);
      assert.ok(Number(row.ms) >= 150, `the pause banked ${row.ms} ms`);
    } finally { await app.close(); }
  });
});

// B4b (0529): the queue says up front that ANOTHER moderator decides a case, for the moderator who is tied to it. The field is about the
// CALLER, so two moderators read the same page differently, and the door is run beside it: what the card says before the press is what the
// press is answered.
describe('a tied moderator is told up front that another moderator decides (Q7, Q8, Q9)', () => {
  /** A listed moderator on a live sign-in who has stepped up, signed in over HTTP like the first. */
  async function enrolModerator(phone: string, name: string): Promise<Who> {
    const app = serve();
    try {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      await owner!.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [id])).rows[0].id;
      await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [id, session]);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    } finally { await app.close(); }
  }
  type Row = { caseNumber: string; routed: boolean; stuck: boolean; isOpen: boolean };
  const rowOf = (res: { json(): { items: Row[] } }, c: string): Row => {
    const row = res.json().items.find((x) => x.caseNumber === c);
    assert.ok(row, `${c} is not on the page`);
    return row;
  };
  /** The live moderator set is global: a test that asserts anything about ALL of it owns it, and puts it back. */
  async function ownLiveSet<T>(keep: Who[], body: () => Promise<T>): Promise<T> {
    const live = (await owner!.query('SELECT account_id FROM moderators WHERE revoked_at IS NULL')).rows.map((r) => r.account_id as string);
    await owner!.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL AND account_id <> ALL($1::uuid[])', [keep.map((k) => k.id)]);
    try { return await body(); }
    finally { await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [live]); }
  }

  // ONE tied moderator for the three tests (an account's number is unique), and the tie he made, filed once: his own complaint naming
  // the complainant's number. He is tied to every case COMPLAINANT files, and he is the complainant of his own.
  let tied: Who, mine: string;
  before(async () => {
    if (!pool) return;
    const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      tied = await enrolModerator(TIED, 'مشرف له صلة');
      mine = await fileOne(app, { phone: TIED, againstPhone: COMPLAINANT, subject: 'شكوى قدمها المشرف نفسه' });
    } finally { await app.close(); }
  });

  test('the tied moderator reads «routed» on the case and the free one does not, in the same page, in Q8 and in the page he is answered on; the door refuses the first and lets the second', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const x = await fileOne(app, { subject: 'شكوى طرفها من قدّم المشرف شكوى ضده' });
      const free = rowOf(await queue(app, moderator, '?open=true&limit=50'), x);
      const bound = rowOf(await queue(app, tied, '?open=true&limit=50'), x);
      assert.deepEqual([free.routed, free.stuck, bound.routed, bound.stuck], [false, false, true, false], 'the page said the same to both moderators, or said both «routed» and «stuck»');
      // The moderator who IS a party (the complainant of the first) is tied to it too, as at the door.
      assert.equal(rowOf(await queue(app, tied, '?open=true&limit=50'), mine).routed, true, 'the moderator who is the complainant is not routed away');
      assert.equal(rowOf(await queue(app, moderator, '?open=true&limit=50'), mine).routed, false);
      // Q8: one case, whole, carries the same word.
      assert.equal((await one(app, tied, x)).json().routed, true);
      assert.equal((await one(app, moderator, x)).json().routed, false);
      // THE DOOR, beside it: the tied moderator's press is refused 409 routed and writes nothing; the free moderator's goes through, and his
      // answer carries the same field, false.
      const before = (await one(app, moderator, x)).json();
      assert.deepEqual(refusal(await decide(app, tied, x, { status: 'inReview', action: 'underStudy' })), { status: 409, code: 'conflict', reason: 'routed' });
      assert.deepEqual((await one(app, moderator, x)).json(), before, 'a refused press changed the case');
      const ok = await decide(app, moderator, x, { status: 'inReview', action: 'underStudy' });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual([ok.json().complaint.routed, ok.json().complaint.stuck], [false, false]);
      // The case is still open and still routed away for him after the free moderator's move: nothing was lifted by it.
      assert.equal(rowOf(await queue(app, tied, '?open=true&limit=50'), x).routed, true);
      // A closed case is routed away from nobody: the card offers no move on it.
      assert.equal((await decide(app, moderator, x, { status: 'rejected', action: 'noViolationFound', note: 'لم يثبت وجود مخالفة بعد الدراسة.' })).statusCode, 200);
      const closed = (await one(app, tied, x)).json();
      assert.deepEqual([closed.isOpen, closed.routed], [false, false]);
      assert.equal(rowOf(await queue(app, tied, '?open=false&limit=50'), x).routed, false);
    } finally { await app.close(); }
  });

  test('at deadlock the tied moderator is not told «routed»: he is told «stuck», and his decision goes through and answers both false and true', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const z = await fileOne(app, { subject: 'شكوى يبت فيها المشرف الوحيد' });
      await ownLiveSet([tied], async () => {
        const row = rowOf(await queue(app, tied, '?open=true&limit=50'), z);
        assert.deepEqual([row.routed, row.stuck], [false, true], 'the deadlock was read as «another moderator decides»');
        const d = await decide(app, tied, z, { status: 'inReview', action: 'underStudy' });
        assert.equal(d.statusCode, 200, d.body);
        assert.deepEqual([d.json().complaint.routed, d.json().complaint.stuck], [false, true]);
      });
      // The control, with the free moderator live again: the same case is routed away from him and no longer stuck.
      const back = rowOf(await queue(app, tied, '?open=true&limit=50'), z);
      assert.deepEqual([back.routed, back.stuck], [true, false]);
    } finally { await app.close(); }
  });

  test('a customer is refused 403 and a read tells nobody anything: the queue writes no notice and no event', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await owner!.query("DELETE FROM rate_limits WHERE scope = 'complaint_intake' AND key = '127.0.0.1'");
      const c = await fileOne(app, { subject: 'شكوى تُقرأ فقط' });
      const counts = async () => (await owner!.query(
        `SELECT (SELECT count(*) FROM notifications)::int AS notices, (SELECT count(*) FROM outbox WHERE aggregate = 'complaint')::int AS events`)).rows[0];
      const before = await counts();
      for (const who of [tied, moderator]) { await queue(app, who, '?open=true&limit=50'); await one(app, who, c); }
      assert.deepEqual(await counts(), before, 'reading the queue told somebody something');
      assert.deepEqual(refusal(await queue(app, customer)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
    } finally { await app.close(); }
  });
});
