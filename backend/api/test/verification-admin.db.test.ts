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
import { verificationQueue } from '../../core/src/verification-admin.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt. The last is a second moderator who is also a contractor, so he has a request of his own.
const MODERATOR = '+966552180111', A = '+966552180112', B = '+966552180113', CUSTOMER = '+966552180114', MODERATOR_CONTRACTOR = '+966552180214';
const PHONES = [MODERATOR, A, B, CUSTOMER, MODERATOR_CONTRACTOR];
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
      // The badge is taken away by the same tied moderator (revoke), and a second tied moderator gives it back.
      const revoked = await decide(app, moderator, b.id, { status: 'rejected', submissions: n, note: 'انتهت الوثيقة' });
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
      // The row's key set is exact, `own` and `anotherModerator` included.
      assert.deepEqual(Object.keys(ok.json()).sort(), ['accountId', 'anotherModerator', 'contractorName', 'accountName', 'contractorPhone', 'decidedAt', 'decidedBy', 'document', 'documentMatches',
        'documentNumber', 'documentOrdinal', 'documentScanNote', 'documentScanned', 'note', 'numberWellFormed', 'own', 'status', 'submissions', 'submittedAt'].sort());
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
