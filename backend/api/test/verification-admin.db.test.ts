// منصة مقاولون — P4, P5, P6 over HTTP, against the database (batch 46b, migration 0284).
//
// What the verdict door DOES — the badge, the routing, a replaced submission refused — is
// 0110's. This file proves the ROUTES: elevation is the guard; the queue is pending oldest
// first and decided newest first, with the phone, the scan and the registry the contractor is
// not shown; a document is a signed GET, never a key, and the look is on the record; the
// verdict answers by name and lands on the submission the moderator read. And 0524 (owner, 27 Nov 2026, «1-a»): any moderator decides any OTHER
// person's badge, whatever ties they share; a moderator's OWN request is refused him (409 `party`) and the queue marks it `own`.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { verificationOf, verificationQueue } from '../../core/src/verification-admin.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt. The last is a second moderator who is also a contractor, so he has a request of his own.
const MODERATOR = '+966552180111', A = '+966552180112', B = '+966552180113', CUSTOMER = '+966552180114', MODERATOR_CONTRACTOR = '+966552180214';
// 0531: people the owner plants (nobody signs in as them): badges that stand, and the states the verified list must leave out.
const V1 = '+966552180301', V2 = '+966552180302', V3 = '+966552180303', PENDING = '+966552180304', REFUSED = '+966552180305',
  RENAMED = '+966552180306', DELETED = '+966552180307', SUSPENDED = '+966552180308', W1 = '+966552180309', W2 = '+966552180310', W3 = '+966552180311';
const PHONES = [MODERATOR, A, B, CUSTOMER, MODERATOR_CONTRACTOR, V1, V2, V3, PENDING, REFUSED, RENAMED, DELETED, SUSPENDED, W1, W2, W3];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let moderator: Who, a: Who, b: Who, customer: Who, both: Who;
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
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    // 0531: a removal is on the record (account_moderation, RESTRICT both ways), and the record is append-only outside the loader's mode.
    await owner!.query('DELETE FROM account_moderation WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1)) OR by_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM verification_requests WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM verification_documents WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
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
    const signIn = async (phone: string, name: string, isContractor: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (isContractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    moderator = await signIn(MODERATOR, 'مشرف', false); a = await signIn(A, 'مؤسسة الأولى', true); b = await signIn(B, 'مؤسسة الثانية', true); customer = await signIn(CUSTOMER, 'عميل', false);
    both = await signIn(MODERATOR_CONTRACTOR, 'مشرف ومقاول', true);
    for (const m of [moderator, both]) {
      await owner.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [m.id]);
      const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [m.id])).rows[0].id;
      await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [m.id, session]);
    }
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
/** A contractor's ask through P1 with a completed upload. */
async function asked(app: Server, who: Who, number = '1010101010', bytes = 2048): Promise<void> {
  const sign = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'verification_doc', contentType: 'application/pdf', bytes }, headers: who.headers });
  const id = sign.json().id as string;
  const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0].object_key as string;
  objects.set(key, { bytes, contentType: 'application/pdf' });
  assert.equal((await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: who.headers })).statusCode, 200);
  const put = await app.inject({ method: 'PUT', url: '/api/v1/me/verification', headers: who.headers, payload: { document: 'commercialRegistration', documentNumber: number, uploadId: id } });
  assert.equal(put.statusCode, 200, put.body);
}
const queue = (app: Server, who: Who, qs = '') => app.inject({ method: 'GET', url: `/api/v1/admin/verification${qs}`, headers: who.headers });
const one = (app: Server, who: Who, id: string) => app.inject({ method: 'GET', url: `/api/v1/admin/verification/${id}`, headers: who.headers });
const doc = (app: Server, who: Who, id: string, n: number) => app.inject({ method: 'GET', url: `/api/v1/admin/verification/${id}/document/${n}`, headers: who.headers });
const decide = (app: Server, who: Who, id: string, body: object) => app.inject({ method: 'POST', url: `/api/v1/admin/verification/${id}/decision`, headers: who.headers, payload: body });

describe('the queue and one request (P4)', () => {
  test('a customer is 403; pending oldest first with the phone, the scan and the registry; decided newest first', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await asked(app, a); await asked(app, b);
      assert.deepEqual(refusal(await queue(app, customer)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await queue(app, a)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      // Other files' pending asks may sit in the same register: the order of OURS is what is asserted.
      const all = (await queue(app, moderator, '?status=pending&limit=50')).json().items as { accountId: string; [k: string]: unknown }[];
      const ia = all.findIndex((x) => x.accountId === a.id), ib = all.findIndex((x) => x.accountId === b.id);
      assert.ok(ia >= 0 && ib >= 0 && ia < ib, `pending is not oldest first: a at ${ia}, b at ${ib}`);
      const p = (await queue(app, moderator, '?status=pending&limit=1')).json();
      assert.equal(p.items.length, 1); assert.ok(p.nextCursor);
      const p2 = (await queue(app, moderator, `?status=pending&limit=1&cursor=${encodeURIComponent(p.nextCursor)}`)).json();
      assert.notEqual(p2.items[0]?.accountId, p.items[0].accountId, 'the cursor did not advance');
      const row = all[ia];
      assert.deepEqual([row.contractorPhone, row.status, row.submissions, row.documentOrdinal, row.documentScanned, row.documentMatches, row.documentScanNote, row.numberWellFormed],
        [A, 'pending', 1, 1, false, null, 'لم يُفحص المستند بعد', true]);
      // The registry's answer is withheld until a worker writes one: an absence must not read as an answer (c8).
      for (const word of ['registry', 'object_path', 'verification/']) assert.ok(!JSON.stringify(p).includes(word), `${word} reached the queue`);
      assert.equal((await one(app, moderator, a.id)).json().accountId, a.id);
      assert.deepEqual(refusal(await one(app, moderator, '01890a5d-ac96-774b-bcce-b30209a00999')), { status: 404, code: 'not_found' });
      assert.equal((await queue(app, moderator, '?cursor=garbage')).statusCode, 400);
      // Core control: nothing for an un-elevated actor.
      const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
      assert.equal((await withActor(pool!, { role: 'user', accountId: customer.id, sessionId: await session(customer) }, (tx) => verificationQueue(tx, {}))).items.length, 0);
    } finally { await app.close(); }
  });
});

describe('the document is a signed GET and the look is on the record (P6)', () => {
  test('302 for sixty seconds, private; the row says who and when; a document that is not there is 404; a customer is 403', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const before = Number((await owner!.query('SELECT count(*) FROM verification_document_views WHERE account_id = $1', [a.id])).rows[0].count);
      const res = await doc(app, moderator, a.id, 1);
      assert.equal(res.statusCode, 302, res.body);
      assert.match(res.headers.location as string, new RegExp(`^https://store\\.test/signed/verification/${a.id}/[^?]+\\?ttl=60$`));
      assert.equal(res.headers['cache-control'], 'private, no-store');
      const { rows } = await owner!.query('SELECT viewed_by, ordinal FROM verification_document_views WHERE account_id = $1 ORDER BY viewed_at DESC', [a.id]);
      assert.equal(rows.length, before + 1); assert.deepEqual([rows[0].viewed_by, rows[0].ordinal], [moderator.id, 1]);
      assert.deepEqual(refusal(await doc(app, moderator, a.id, 9)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await doc(app, customer, a.id, 1)), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await doc(app, a, a.id, 1)), { status: 403, code: 'forbidden', reason: 'not_elevated' }, 'the contractor reached their own document through the moderator\'s route');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM verification_document_views WHERE account_id = $1', [a.id])).rows[0].count), before + 1, 'a refused look was recorded');
      // The app role holds nothing on the record itself.
      for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) assert.equal((await owner!.query(`SELECT ${p === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege'}('mokawlon_app', 'verification_document_views', $1) AS v`, [p])).rows[0].v, false, p);
    } finally { await app.close(); }
  });
});

describe('the verdict (P5)', () => {
  test('lands on the submission read; a replaced one is 409; the badge follows; a customer 403; nowhere 404', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(refusal(await decide(app, customer, a.id, { status: 'verified', submissions: 1 })), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await decide(app, moderator, '01890a5d-ac96-774b-bcce-b30209a00999', { status: 'verified', submissions: 1 })), { status: 404, code: 'not_found' });
      assert.equal((await decide(app, moderator, a.id, { status: 'unverified', submissions: 1 })).statusCode, 400, 'the schema let a non-verdict through');
      // The contractor resubmits after the moderator read submission 1: the verdict on 1 is refused.
      await asked(app, a, '1010101011', 4096);
      assert.deepEqual(refusal(await decide(app, moderator, a.id, { status: 'verified', submissions: 1 })), { status: 409, code: 'conflict', reason: 'replaced' });
      const ok = await decide(app, moderator, a.id, { status: 'verified', submissions: 2, note: 'تم التحقق' });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual([ok.json().status, ok.json().decidedBy, ok.json().note], ['verified', moderator.id, 'تم التحقق']);
      assert.equal((await owner!.query('SELECT verification_status FROM accounts WHERE id = $1', [a.id])).rows[0].verification_status, 'verified');
      assert.ok((await queue(app, moderator, '?status=verified')).json().items.some((x: { accountId: string }) => x.accountId === a.id));
      assert.ok(!(await queue(app, moderator, '?status=pending')).json().items.some((x: { accountId: string }) => x.accountId === a.id));
      // The contractor's own read carries the verdict and the note, and nothing of who decided.
      const mine = await app.inject({ method: 'GET', url: '/api/v1/me/verification', headers: a.headers });
      assert.deepEqual([mine.json().status, mine.json().note], ['verified', 'تم التحقق']); assert.ok(!mine.body.includes(moderator.id));
    } finally { await app.close(); }
  });
});

describe('0524: any moderator decides any other person\'s badge; his own request is refused him, and the queue says which is his', () => {
  const rowsOf = async (app: Server, who: Who) => (await queue(app, who, '?status=pending&limit=50')).json().items as { accountId: string; own: boolean; anotherModerator: boolean | null; [k: string]: unknown }[];

  test('a moderator TIED to the applicant (he reported them) decides: 200, the badge follows and the applicant reads the verdict; with no other free moderator and any verdict', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await asked(app, b, '1010101012');
      const n = (await one(app, moderator, b.id)).json().submissions as number;      // the P4 test asked for b once already
      // The tie the old door refused (`verification_routed`): the moderator reported the applicant, and the other moderator is tied to them too.
      for (const m of [moderator, both]) {
        await owner!.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary) VALUES ($1, $2, 'profile', 'spam', 'بلاغ')`, [m.id, b.id]);
      }
      const ok = await decide(app, moderator, b.id, { status: 'verified', submissions: n, note: 'تم التحقق' });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual([ok.json().status, ok.json().decidedBy, ok.json().own], ['verified', moderator.id, false]);
      assert.equal((await owner!.query('SELECT verification_status FROM accounts WHERE id = $1', [b.id])).rows[0].verification_status, 'verified');
      const mine = await app.inject({ method: 'GET', url: '/api/v1/me/verification', headers: b.headers });
      assert.deepEqual([mine.json().status, mine.json().note], ['verified', 'تم التحقق']);
      // The badge is taken away by the same tied moderator (revoke), and a second tied moderator gives it back. Since 0564 the taking away is
      // the removal route's: «rejected» on a badge that stands is 409 `verified` and moves nothing.
      const asVerdict = await decide(app, moderator, b.id, { status: 'rejected', submissions: n, note: 'انتهت الوثيقة' });
      assert.equal(asVerdict.statusCode, 409, asVerdict.body);
      const revoked = await app.inject({ method: 'POST', url: `/api/v1/admin/verification/${b.id}/removal`, headers: moderator.headers,
        payload: { submissions: n, note: 'انتهت الوثيقة' } });
      assert.equal(revoked.statusCode, 200, revoked.body);
      assert.equal((await owner!.query('SELECT verification_status FROM accounts WHERE id = $1', [b.id])).rows[0].verification_status, 'rejected');
      assert.equal((await decide(app, both, b.id, { status: 'verified', submissions: n })).statusCode, 200);
      // WRONG PICK for `own`: a request THIS moderator decided is not his own. `moderator` rejected it earlier and `both` verified it last, so
      // `decidedBy` is a moderator on each read, and `own` is the applicant's identity and nothing else.
      const decidedRows = (await queue(app, moderator, '?status=verified&limit=50')).json().items as { accountId: string; decidedBy: string; own: boolean }[];
      const decided = decidedRows.find((x) => x.accountId === b.id)!;
      assert.deepEqual([decided.decidedBy, decided.own], [both.id, false], 'a request decided by a moderator is not the applicant\'s own');
      const read = (await queue(app, both, '?status=verified&limit=50')).json().items as { accountId: string; decidedBy: string; own: boolean }[];
      assert.deepEqual([read.find((x) => x.accountId === b.id)!.decidedBy, read.find((x) => x.accountId === b.id)!.own], [both.id, false], 'the moderator who decided it reads it as not his own');
    } finally { await app.close(); }
  });

  test('his OWN request: 409 conflict `party` in exactly that body, the request is as it was; another moderator decides it; `own` is true on his row only', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await asked(app, both, '1010101013');
      const mineRow = (await rowsOf(app, both)).find((x) => x.accountId === both.id)!;
      assert.equal(mineRow.own, true, 'the caller\'s own request is marked own');
      assert.ok((await rowsOf(app, both)).every((x) => x.own === (x.accountId === both.id)), 'only the caller\'s row is own');
      const others = await rowsOf(app, moderator);
      assert.equal(others.find((x) => x.accountId === both.id)!.own, false, 'the same request, read by another moderator, is not his own');
      assert.equal((await one(app, both, both.id)).json().own, true);
      assert.equal((await one(app, moderator, both.id)).json().own, false);
      // Refused to him, each verdict, by name.
      for (const status of ['verified', 'rejected']) {
        const res = await decide(app, both, both.id, { status, submissions: 1 });
        assert.equal(res.statusCode, 409);
        assert.deepEqual(res.json(), { error: { code: 'conflict', reason: 'party' } }, status);
      }
      assert.equal((await owner!.query('SELECT status::text FROM verification_requests WHERE account_id = $1', [both.id])).rows[0].status, 'pending', 'a refused verdict changed the request');
      // Another moderator decides it, and the contractor who is a moderator is told like anybody (their own queue now shows it decided, not pending).
      const ok = await decide(app, moderator, both.id, { status: 'rejected', submissions: 1, note: 'الصورة غير واضحة' });
      assert.equal(ok.statusCode, 200, ok.body);
      assert.deepEqual([ok.json().status, ok.json().decidedBy, ok.json().own], ['rejected', moderator.id, false]);
      // A refusal of his own after the fact is still the party's, not a conflict of some other kind.
      assert.deepEqual(refusal(await decide(app, both, both.id, { status: 'verified', submissions: 1 })), { status: 409, code: 'conflict', reason: 'party' });
      // The row's key set is exact, `own`, `anotherModerator` and `lastRemoval` (pwR5-A5c) included.
      assert.deepEqual(Object.keys(ok.json()).sort(), ['accountId', 'anotherModerator', 'contractorName', 'accountName', 'contractorPhone', 'decidedAt', 'decidedBy', 'document', 'documentMatches',
        'documentNumber', 'documentOrdinal', 'documentScanNote', 'documentScanned', 'lastRemoval', 'note', 'numberWellFormed', 'own', 'status', 'submissions', 'submittedAt'].sort());
      // And no tie answers `routed` any more: the route and core say neither the reason nor the constraint (a tied moderator was answered 200 above).
      const route = readFileSync(new URL('../src/verification-admin-routes.ts', import.meta.url), 'utf8');
      const core = readFileSync(new URL('../../core/src/verification-admin.ts', import.meta.url), 'utf8');
      const code = (text: string) => text.split('\n').filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*')).join('\n');
      assert.deepEqual([code(route).includes("'routed'"), code(route).includes('verification_routed'), code(core).includes('verification_routed')], [false, false, false]);
    } finally { await app.close(); }
  });

  test('his own row says whether ANOTHER live moderator exists (so the card may promise «another moderator decides it»): true beside one, false alone, null on every row that is not his', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      await asked(app, both, '1010101014');                          // his own request is pending again (a resubmission)
      const own = async (who: Who) => (await rowsOf(app, who)).find((x) => x.accountId === both.id)!;
      // Two live moderators: he reads the long form's flag as true, the OTHER moderator reads the same request as not his own, so null.
      assert.deepEqual([(await own(both)).own, (await own(both)).anotherModerator], [true, true]);
      assert.deepEqual([(await own(moderator)).own, (await own(moderator)).anotherModerator], [false, null], 'a row that is not his own carries no answer');
      assert.equal((await one(app, both, both.id)).json().anotherModerator, true, 'the single read says the same');
      assert.ok((await rowsOf(app, both)).filter((x) => x.accountId !== both.id).every((x) => x.anotherModerator === null), 'another row carried the answer');
      // ALONE: every OTHER live moderator in the database goes off the list (other files leave theirs behind), and the same row says false (WRONG PICK: the long form
      // when he is the only one). Exactly those are put back after.
      const others = (await owner!.query('SELECT account_id FROM moderators WHERE revoked_at IS NULL AND account_id <> $1', [both.id])).rows.map((r) => r.account_id as string);
      assert.ok(others.includes(moderator.id), 'CONTROL: the other moderator of this file is among them');
      await owner!.query('UPDATE moderators SET revoked_at = now() WHERE account_id = ANY($1)', [others]);
      try {
        assert.deepEqual([(await own(both)).own, (await own(both)).anotherModerator], [true, false]);
        assert.equal((await one(app, both, both.id)).json().anotherModerator, false);
      } finally { await owner!.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1)', [others]); }
      assert.equal((await own(both)).anotherModerator, true, 'CONTROL: another moderator is live again');
    } finally { await app.close(); }
  });
});

describe('0531: a moderator removes a badge already given: the verified list, and the removal', () => {
  type Item = { accountId: string; own: boolean; anotherModerator: boolean | null; status: string; note: string; decidedBy: string | null; decidedAt: string | null; submissions: number; [k: string]: unknown };
  const ROW_KEYS = ['accountId', 'anotherModerator', 'contractorName', 'accountName', 'contractorPhone', 'decidedAt', 'decidedBy', 'document', 'documentMatches',
    'documentNumber', 'documentOrdinal', 'documentScanNote', 'documentScanned', 'lastRemoval', 'note', 'numberWellFormed', 'own', 'status', 'submissions', 'submittedAt'].sort();
  const removal = (app: Server, who: Who, id: string, body: object) => app.inject({ method: 'POST', url: `/api/v1/admin/verification/${id}/removal`, headers: who.headers, payload: body });
  const verifiedList = async (app: Server, who: Who, qs = '') => (await queue(app, who, `?status=verified${qs}`)).json() as { items: Item[]; nextCursor: string | null };
  const idOf = async (phone: string) => (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [phone])).rows[0].id as string;
  const submissionsNow = async (id: string) => Number((await owner!.query('SELECT submissions FROM verification_requests WHERE account_id = $1', [id])).rows[0].submissions);
  const stateOf = async (id: string) => (await owner!.query(
    `SELECT r.status::text AS request, a.verification_status::text AS account FROM verification_requests r JOIN accounts a ON a.id = r.account_id WHERE r.account_id = $1`, [id])).rows[0] as { request: string; account: string };
  const inboxCounts = async () => Object.fromEntries((await owner!.query('SELECT account_id, count(*)::int AS n FROM notifications GROUP BY 1')).rows.map((r) => [r.account_id as string, r.n as number]));
  const changed = (before: Record<string, number>, after: Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) if ((after[k] ?? 0) !== (before[k] ?? 0)) out[k] = (after[k] ?? 0) - (before[k] ?? 0);
    return out;
  };
  /** A person the owner plants with a pending request (as the person; nobody signs in), then, when `by` is given, given the badge through the verdict route. */
  async function plant(app: Server, phone: string, name: string, verdict?: { by: Who; status: 'verified' | 'rejected' }): Promise<string> {
    const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
    await owner!.query(`INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)`, [id, `verification/${id}/cr.jpg`]);
    await owner!.query('BEGIN');
    try {
      await owner!.query("SELECT set_config('app.account_id', $1, true)", [id]);
      await owner!.query(`INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
                          VALUES ($1, $2, 'commercialRegistration', '1010101010', 1)`, [id, name]);
      await owner!.query('COMMIT');
    } catch (e) { await owner!.query('ROLLBACK'); throw e; }
    if (verdict) assert.equal((await decide(app, verdict.by, id, { status: verdict.status, submissions: 1, note: verdict.status === 'rejected' ? 'الصورة غير واضحة' : null })).statusCode, 200);
    return id;
  }
  const decidedAt = (id: string, at: Date) => owner!.query('UPDATE verification_requests SET decided_at = $2 WHERE account_id = $1', [id, at]);

  test('the verified list: newest decided first by KEYSET (a page boundary inside two rows of one instant repeats and skips nothing), the 20 keys, the customer and the contractor 403, a moderator who has not stepped up 403', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const mod = (await owner!.query('SELECT id FROM accounts WHERE phone = $1', [MODERATOR])).rows[0].id as string;
      assert.equal(mod, moderator.id);
      const v1 = await plant(app, V1, 'مؤسسة الأولى للتوثيق', { by: moderator, status: 'verified' });
      const v2 = await plant(app, V2, 'مؤسسة الثانية للتوثيق', { by: moderator, status: 'verified' });
      const v3 = await plant(app, V3, 'مؤسسة الثالثة للتوثيق', { by: moderator, status: 'verified' });
      const suspended = await plant(app, SUSPENDED, 'مؤسسة الموقوفة', { by: moderator, status: 'verified' });
      await owner!.query(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '3 days' WHERE id = $1`, [suspended]);
      // What the list must leave out, each one given the NEWEST date so that a missing filter puts it at the top:
      const pending = await plant(app, PENDING, 'مؤسسة بانتظار القرار');
      const refused = await plant(app, REFUSED, 'مؤسسة رُفض طلبها', { by: moderator, status: 'rejected' });
      const renamed = await plant(app, RENAMED, 'مؤسسة غيرت اسمها', { by: moderator, status: 'verified' });
      await owner!.query('UPDATE accounts SET name = $2 WHERE id = $1', [renamed, 'اسم جديد بعد التوثيق']);          // the rename takes the account's badge and leaves the request verified (0110 decision Y)
      const deleted = await plant(app, DELETED, 'مؤسسة محذوفة', { by: moderator, status: 'verified' });
      await owner!.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [deleted]);
      // The moderator who is also a contractor: his own badge, given by the other moderator.
      const own = (await one(app, moderator, both.id)).json();
      assert.equal((await decide(app, moderator, both.id, { status: 'verified', submissions: own.submissions })).statusCode, 200);
      assert.deepEqual(await stateOf(renamed), { request: 'verified', account: 'unverified' }, 'CONTROL: the request says verified over an account that does not');
      // Dates far in the future, so these sit above whatever other files left: v2 and v3 share ONE instant (the tiebreak is the account id).
      const base = Date.now() + 5 * 365 * 86_400_000, day = 86_400_000;
      for (const [id, offset] of [[both.id, 4], [renamed, 3.5], [deleted, 3.25], [refused, 5], [v1, 2], [v2, 1], [v3, 1], [suspended, -1]] as const) await decidedAt(id, new Date(base + offset * day));
      const mine = new Set([both.id, v1, v2, v3, suspended, pending, refused, renamed, deleted]);
      const hi = v2 > v3 ? v2 : v3, lo = v2 > v3 ? v3 : v2;
      const first = await verifiedList(app, moderator, '&limit=3');
      assert.deepEqual(first.items.map((x) => x.accountId), [both.id, v1, hi], 'newest decided first, the equal instant by account id descending; a pending, a refused, a renamed and a deleted account are not in it');
      assert.ok(first.nextCursor, 'a page that ends inside a pair of equal instants has a next page');
      const second = await verifiedList(app, moderator, `&limit=3&cursor=${encodeURIComponent(first.nextCursor!)}`);
      assert.equal(second.items[0].accountId, lo, 'the next page repeats or skips the row of the same instant');
      assert.ok(!first.items.some((x) => x.accountId === lo), 'the row after the boundary was already on the first page');
      const all = (await verifiedList(app, moderator, '&limit=50')).items.filter((x) => mine.has(x.accountId));
      assert.deepEqual(all.map((x) => x.accountId), [both.id, v1, hi, lo, suspended], 'a suspended account stays; pending, refused, renamed and deleted do not');
      for (const x of all) assert.deepEqual(Object.keys(x).sort(), ROW_KEYS, 'the row has exactly the 19 keys');
      assert.deepEqual(all.map((x) => [x.status, x.own]), [['verified', false], ['verified', false], ['verified', false], ['verified', false], ['verified', false]], 'read by the other moderator, no row is his own');
      // The caller's own row says so, and the other moderator exists for the long form.
      const mineAsOwner = (await verifiedList(app, both, '&limit=50')).items.find((x) => x.accountId === both.id)!;
      assert.deepEqual([mineAsOwner.own, mineAsOwner.anotherModerator], [true, true]);
      // 403s.
      assert.deepEqual(refusal(await queue(app, customer, '?status=verified')), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await queue(app, a, '?status=verified')), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      // His step-up taken back (the row's `revoked_at`; its expiry is bounded by when it was granted, so it cannot be moved into the past), and put back after.
      await owner!.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1', [both.id]);
      try { assert.deepEqual(refusal(await queue(app, both, '?status=verified')), { status: 403, code: 'forbidden', reason: 'not_elevated' }, 'a moderator who has not stepped up'); }
      finally { await owner!.query('UPDATE moderator_elevations SET revoked_at = NULL WHERE account_id = $1', [both.id]); }
    } finally { await app.close(); }
  });

  test('the verified list breaks a tie by its OWN order, not by the index it happens to be served from: with every index scan switched off, three badges decided at one instant still come newest account id first, and a cursor inside them repeats and skips nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const ids: string[] = [];
      for (const [phone, name] of [[W1, 'مؤسسة التعادل الأولى'], [W2, 'مؤسسة التعادل الثانية'], [W3, 'مؤسسة التعادل الثالثة']]) ids.push(await plant(app, phone, name, { by: moderator, status: 'verified' }));
      // One instant, above every other case's dates. The ids are time-ordered, so the order the rows were written in is the REVERSE of the order the list owes.
      const at = new Date(Date.now() + 6 * 365 * 86_400_000);
      for (const id of ids) await decidedAt(id, at);
      const owed = [...ids].sort().reverse();
      assert.deepEqual(owed, [...ids].reverse(), 'CONTROL: the rows were written oldest id first, so a heap-order answer is the wrong one');
      const sessionId = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id as string;
      // The read is core's own, as the route calls it, with the planner kept off every index: the page's order is then the query's ORDER BY alone.
      const page = (cursor: string | null, limit: number) => withActor(pool!, { role: 'user', accountId: moderator.id, sessionId }, async (tx) => {
        for (const knob of ['enable_indexscan', 'enable_indexonlyscan', 'enable_bitmapscan']) await tx.query(`SET LOCAL ${knob} = off`);
        return verificationQueue(tx, { status: 'verified', limit, cursor });
      });
      const first = await page(null, 2);
      assert.deepEqual(first.items.map((x) => x.accountId), [owed[0], owed[1]], 'a tie is broken by the plan, not by account id descending');
      assert.ok(first.nextCursor, 'a page that ends inside a run of equal instants has a next page');
      const second = await page(first.nextCursor, 2);
      assert.deepEqual(second.items.map((x) => x.accountId).slice(0, 1), [owed[2]], 'the next page repeats or skips a row of the same instant');
    } finally { await app.close(); }
  });

  test('the removal: 200 with the ROW (rejected, decided by him, the removal\'s words); the person reads the notice and his card; the public page, /me and the directory say it; nobody else is told', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // `a` is the contractor who is signed in: he gets his badge (if an earlier case left it otherwise) and then loses it.
      const now = (await one(app, moderator, a.id)).json() as Item;
      if ((await stateOf(a.id)).account !== 'verified') assert.equal((await decide(app, moderator, a.id, { status: 'verified', submissions: now.submissions })).statusCode, 200);
      const seen = await submissionsNow(a.id);
      // The test accounts are canaries, which the public directory and page leave out; `a` is a real contractor for as long as this case reads them.
      await owner!.query('UPDATE accounts SET is_canary = false WHERE id = $1', [a.id]);
      const directory = async () => ((await app.inject({ method: 'GET', url: '/api/v1/contractors?verified=true&limit=50' })).json().items as { id: string }[]).map((x) => x.id);
      const publicVerified = async () => (await app.inject({ method: 'GET', url: `/api/v1/contractors/${a.id}` })).json().verified as boolean;
      assert.deepEqual([await publicVerified(), (await directory()).includes(a.id)], [true, true], 'CONTROL: the badge stands on his public page and in the verified directory');
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me', headers: a.headers })).json().verificationStatus, 'verified', 'CONTROL: /me');
      const before = await inboxCounts();

      const res = await removal(app, moderator, a.id, { submissions: seen, note: 'انتهت صلاحية الوثيقة' });
      assert.equal(res.statusCode, 200, res.body);
      const row = res.json() as Item;
      assert.deepEqual(Object.keys(row).sort(), ROW_KEYS);
      assert.deepEqual([row.status, row.decidedBy, row.own, row.note], ['rejected', moderator.id, false, 'تمت إزالة توثيق حسابك بعد المراجعة. السبب: «انتهت صلاحية الوثيقة»']);
      assert.deepEqual(await stateOf(a.id), { request: 'rejected', account: 'rejected' });
      // The person reads it, as the person, through the inbox route.
      const inbox = (await app.inject({ method: 'GET', url: '/api/v1/notifications?limit=50', headers: a.headers })).json().items as { title: string; body: string; type: string; targetType: string | null; targetId: string | null; read: boolean }[];
      const got = inbox.filter((n) => n.title === 'تمت إزالة توثيق حسابك');
      assert.equal(got.length, 1, 'the person was told once');
      assert.deepEqual([got[0].body, got[0].type, got[0].targetType, got[0].targetId, got[0].read],
        ['تمت إزالة توثيق حسابك بعد المراجعة. السبب: «انتهت صلاحية الوثيقة». يمكنك إرسال طلب توثيق جديد من «حسابي».', 'moderation', 'account', null, false]);
      // Every page that shows the seal reads it from the account, so it is gone at the next read.
      assert.deepEqual([await publicVerified(), (await directory()).includes(a.id)], [false, false], 'the seal is still on his public page or in the verified directory');
      const me = (await app.inject({ method: 'GET', url: '/api/v1/me', headers: a.headers })).json();
      assert.equal(me.verificationStatus, 'rejected');
      const mine = (await app.inject({ method: 'GET', url: '/api/v1/me/verification', headers: a.headers })).json();
      assert.deepEqual([mine.status, mine.note], ['rejected', 'تمت إزالة توثيق حسابك بعد المراجعة. السبب: «انتهت صلاحية الوثيقة»']);
      assert.ok(!(await app.inject({ method: 'GET', url: '/api/v1/me/verification', headers: a.headers })).body.includes(moderator.id), 'who removed it reached the person');
      // Nobody else was told: every other inbox in the database holds what it held (the moderators, the owner accounts, every bystander).
      assert.deepEqual(changed(before, await inboxCounts()), { [a.id]: 1 });
      // He is out of the verified list.
      assert.ok(!(await verifiedList(app, moderator, '&limit=50')).items.some((x) => x.accountId === a.id));
      // The record of the removal: one row, the words the person was told.
      const rec = (await owner!.query('SELECT action, by_id, reason FROM account_moderation WHERE account_id = $1', [a.id])).rows;
      assert.deepEqual(rec, [{ action: 'unverify', by_id: moderator.id, reason: 'تمت إزالة توثيق حسابك بعد المراجعة. السبب: «انتهت صلاحية الوثيقة»' }]);
    } finally { await owner!.query('UPDATE accounts SET is_canary = true WHERE id = $1', [a.id]); await app.close(); }
  });

  test('the refusals, each by name and in exactly its body: his own badge 409 party; a badge that does not stand (pending, refused, already removed, renamed) 409 not_verified; a replaced submission 409 replaced; none 404; the bounds 400; a customer and a contractor 403', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const body = (reason: string) => ({ error: { code: 'conflict', reason } });
      const v1 = await idOf(V1), pending = await idOf(PENDING), refused = await idOf(REFUSED), renamed = await idOf(RENAMED);
      // His own: `both` is verified (the list case gave it him) and he is the caller.
      assert.deepEqual(await stateOf(both.id), { request: 'verified', account: 'verified' }, 'CONTROL: his own badge stands');
      const ownRes = await removal(app, both, both.id, { submissions: await submissionsNow(both.id), note: 'x' });
      assert.equal(ownRes.statusCode, 409); assert.deepEqual(ownRes.json(), body('party'));
      assert.deepEqual(await stateOf(both.id), { request: 'verified', account: 'verified' }, 'a refused removal changed his badge');
      // A badge that does not stand: pending, refused, renamed (the request says verified over an account that does not), and one already removed.
      for (const [name, id] of [['pending', pending], ['refused', refused], ['renamed', renamed], ['already removed', a.id]] as const) {
        const res = await removal(app, moderator, id, { submissions: await submissionsNow(id), note: 'سبب' });
        assert.equal(res.statusCode, 409, name); assert.deepEqual(res.json(), body('not_verified'), name);
      }
      // A replaced submission: the number the moderator read is not the one the request holds.
      const stale = await removal(app, moderator, v1, { submissions: (await submissionsNow(v1)) + 5, note: 'سبب' });
      assert.equal(stale.statusCode, 409); assert.deepEqual(stale.json(), body('replaced'));
      assert.deepEqual(await stateOf(v1), { request: 'verified', account: 'verified' }, 'a refused removal changed the badge');
      // Nobody at that account: 404. A malformed account is the framework's 400.
      assert.deepEqual(refusal(await removal(app, moderator, '01890a5d-ac96-774b-bcce-b30209a00999', { submissions: 1, note: 'سبب' })), { status: 404, code: 'not_found' });
      assert.equal((await removal(app, moderator, 'not-a-uuid', { submissions: 1 })).statusCode, 400);
      // The bounds: a note of 301 characters, no submission, submission 0, a verdict word, an extra property.
      const n = await submissionsNow(v1);
      assert.equal((await removal(app, moderator, v1, { submissions: n, note: 'ب'.repeat(301) })).statusCode, 400, 'a note over 300');
      assert.equal((await removal(app, moderator, v1, { note: 'سبب' })).statusCode, 400, 'no submissions');
      assert.equal((await removal(app, moderator, v1, { submissions: 0 })).statusCode, 400, 'submissions 0');
      assert.equal((await removal(app, moderator, v1, { submissions: n, status: 'rejected' })).statusCode, 400, 'an extra property');
      assert.deepEqual(await stateOf(v1), { request: 'verified', account: 'verified' }, 'a refused body changed the badge');
      // Not a moderator: 403 not_elevated, whoever he is.
      assert.deepEqual(refusal(await removal(app, customer, v1, { submissions: n })), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(refusal(await removal(app, a, v1, { submissions: n })), { status: 403, code: 'forbidden', reason: 'not_elevated' });
      assert.deepEqual(await stateOf(v1), { request: 'verified', account: 'verified' });
      // CONTROL: the other moderator removes his badge, and the answer is the row, with no reason a short body (the app always sends one; a caller of the API need not).
      const last = await removal(app, moderator, both.id, { submissions: await submissionsNow(both.id) });
      assert.equal(last.statusCode, 200, last.body);
      assert.deepEqual([last.json().status, last.json().decidedBy, last.json().note, last.json().own], ['rejected', moderator.id, 'تمت إزالة توثيق حسابك بعد المراجعة', false]);
    } finally { await app.close(); }
  });

  // 0564 (Q3 review N-4): a badge that stands is taken away by the removal route only. The verdict route refuses «rejected» on it, by name.
  test('0564: «rejected» on a badge that stands is 409 verified, with no seenStatus or with seenStatus verified; seen pending is 409 state_changed; nothing moves, nobody is told', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const v1 = await idOf(V1);
      assert.deepEqual(await stateOf(v1), { request: 'verified', account: 'verified' }, 'CONTROL: the badge stands');
      const before = await inboxCounts();
      const n = await submissionsNow(v1);
      const presses = [
        ['no seenStatus (the paused site, an old build)', {}, 'verified'],
        ['seenStatus verified', { seenStatus: 'verified' }, 'verified'],
        ['seenStatus pending (a colleague verified it since the page was read)', { seenStatus: 'pending' }, 'state_changed'],
      ] as const;
      for (const [name, extra, reason] of presses) {
        const res = await decide(app, moderator, v1, { status: 'rejected', submissions: n, note: 'سبب', ...extra });
        assert.equal(res.statusCode, 409, `${name}: ${res.body}`);
        assert.deepEqual(res.json(), { error: { code: 'conflict', reason } }, name);
      }
      assert.deepEqual(await stateOf(v1), { request: 'verified', account: 'verified' }, 'a refused verdict took the badge away');
      assert.deepEqual(changed(before, await inboxCounts()), {}, 'somebody was told of presses that changed nothing');
    } finally { await app.close(); }
  });

  test('pwR5-A5c: a request sent again after a removal shows the moderator, on that waiting row only, when the badge was taken away and the reason he wrote; the latest removal wins and one with no reason says null; no other row carries it; the person reads none of it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      type Removal = { at: string; reason: string | null } | null;
      const pendingRows = async () => (await queue(app, moderator, '?status=pending&limit=50')).json().items as (Item & { lastRemoval: Removal })[];
      const lastOf = async (id: string) => ((await one(app, moderator, id)).json() as Item & { lastRemoval: Removal }).lastRemoval;
      const recordAt = async (id: string) => (await owner!.query(
        "SELECT at FROM account_moderation WHERE account_id = $1 AND action = 'unverify' ORDER BY at DESC, id LIMIT 1", [id])).rows[0].at.toISOString() as string;
      const badge = async () => {
        if ((await stateOf(a.id)).account === 'verified') return;
        assert.equal((await decide(app, moderator, a.id, { status: 'verified', submissions: await submissionsNow(a.id) })).statusCode, 200);
      };
      // `a` holds a badge, and a moderator takes it away with a reason.
      await badge();
      assert.equal((await removal(app, moderator, a.id, { submissions: await submissionsNow(a.id), note: 'صورة السجل التجاري منتهية' })).statusCode, 200);
      const first = await recordAt(a.id);
      // CONTROL: removed and not asked again, the row is a refusal, which carries none: the waiting tab is where it is said.
      assert.equal(await lastOf(a.id), null, 'a row that is not waiting carries the removal');

      // He asks again, as the person, through his own route: the row waits, and says when and why.
      await asked(app, a, '1010101011');
      const waiting = (await pendingRows()).find((x) => x.accountId === a.id);
      assert.ok(waiting, 'his request is not on the waiting tab');
      assert.ok(!waiting.note.includes('صورة السجل التجاري منتهية'), 'CONTROL: a re-request replaces the request row\'s own note (0110), so the record is the only place the reason is kept');
      assert.deepEqual(waiting.lastRemoval, { at: first, reason: 'صورة السجل التجاري منتهية' });
      assert.deepEqual(await lastOf(a.id), { at: first, reason: 'صورة السجل التجاري منتهية' }, 'the one-row read (after a verdict) does not say it');
      // Every other waiting row says it exactly when its account has a removal on the record.
      for (const row of await pendingRows()) {
        const n = Number((await owner!.query("SELECT count(*) FROM account_moderation WHERE account_id = $1 AND action = 'unverify'", [row.accountId])).rows[0].count);
        if (n === 0) assert.equal(row.lastRemoval, null, `${row.accountId}: a removal with none on the record`);
        else assert.equal(row.lastRemoval?.at, await recordAt(row.accountId), `${row.accountId}: not its latest removal`);
      }

      // The person reads none of it: his own row, read by core as himself, is his (0110's own policy) and carries null, because the record is a moderator's
      // to read (0190). CONTROL: the same read as the moderator carries it.
      const sessionOf = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
      const asHimself = await withActor(pool!, { role: 'user', accountId: a.id, sessionId: await sessionOf(a) }, (tx) => verificationOf(tx, a.id));
      assert.equal(asHimself?.accountId, a.id, 'CONTROL: the person reads his own request row');
      assert.equal(asHimself?.status, 'pending');
      assert.equal(asHimself?.lastRemoval, null, 'the person read the record of his removal');
      const asModerator = await withActor(pool!, { role: 'user', accountId: moderator.id, sessionId: await sessionOf(moderator) }, (tx) => verificationOf(tx, a.id));
      assert.deepEqual(asModerator?.lastRemoval, { at: first, reason: 'صورة السجل التجاري منتهية' });
      const mine = await app.inject({ method: 'GET', url: '/api/v1/me/verification', headers: a.headers });
      assert.equal(mine.statusCode, 200);
      assert.ok(!mine.body.includes('صورة السجل التجاري منتهية') && !mine.body.includes('lastRemoval'), 'his own route says the removal');

      // The latest removal wins, and one with no reason (the API's caller only) says null: the badge is given on this request, taken away with no note, and he asks again.
      await badge();
      assert.equal((await removal(app, moderator, a.id, { submissions: await submissionsNow(a.id) })).statusCode, 200);
      const second = await recordAt(a.id);
      assert.notEqual(second, first, 'CONTROL: two removals on the record');
      // The record holds other acts on the person: a suspension written after the removal is not a removal (the owner appends it, as the loader would).
      await owner!.query(`INSERT INTO account_moderation (account_id, action, reason, by_id, until, at) VALUES ($1, 'suspend', 'إيقاف للتجربة بعد الإزالة', $2, now() + interval '3 days', now() + interval '1 minute')`, [a.id, moderator.id]);
      await asked(app, a, '1010101012');
      assert.deepEqual((await pendingRows()).find((x) => x.accountId === a.id)?.lastRemoval, { at: second, reason: null });

      // Given the badge again, his row is on the verified tab, which carries none, whatever the record holds.
      await badge();
      const verified = (await verifiedList(app, moderator, '&limit=50')).items as (Item & { lastRemoval: Removal })[];
      assert.ok(verified.some((x) => x.accountId === a.id), 'CONTROL: he is on the verified tab');
      assert.deepEqual(verified.filter((x) => x.lastRemoval !== null).map((x) => x.accountId), [], 'a verified row carries a removal');
    } finally { await app.close(); }
  });

  test('the decision route is as it was (the site pins two of its lines byte for byte), and the removal route is its own, with the takedown\'s 300', async () => {
    const route = readFileSync(new URL('../src/verification-admin-routes.ts', import.meta.url), 'utf8');
    assert.ok(route.includes("properties: { status: { type: 'string', enum: ['verified', 'rejected'] }, submissions: { type: 'integer', minimum: 1 }, note: { type: ['string', 'null'], maxLength: 500 } } },"));
    assert.ok(route.includes("if (out.code === 'verification_replaced') return fail(reply, 409, 'conflict', { reason: 'replaced' });"));
    assert.ok(route.includes("app.post('/api/v1/admin/verification/:accountId/removal'"));
    assert.ok(route.includes("note: { type: ['string', 'null'], maxLength: 300 } } },"));
    assert.equal(route.split("app.post('/api/v1/admin/verification/:accountId/decision'").length, 2, 'the decision route is still one route');
  });
});
