// منصة مقاولون — P1, P2, P3 over HTTP, against the database (batch 46a, migration 0283).
//
// What the trigger DOES — born pending, a malformed number refused for free, a resubmission
// counted and every mirror reset — is 0110's. This file proves the ROUTES: a contractor asks
// with a CHECKED upload and is answered what the platform decided; a customer cannot ask; an
// upload that is not theirs, not completed or already filed is refused; the read is their own
// and shows the note and never the registry; a pending ask is theirs to take back and a verdict is not.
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
import { myVerification } from '../../core/src/verification.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CONTRACTOR = '+966552180108', OTHER = '+966552180109', CUSTOMER = '+966552180110';
const PHONES = [CONTRACTOR, OTHER, CUSTOMER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let contractor: Who, other: Who, customer: Who;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(x, y) { const o = objects.get(x); if (o) { objects.set(y, o); objects.delete(x); } },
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
    contractor = await signIn(CONTRACTOR, 'مؤسسة البناء الحديث', true); other = await signIn(OTHER, 'مقاول آخر', true); customer = await signIn(CUSTOMER, 'عميل', false);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
/** A completed `verification_doc` upload of `who`'s: U1, the "PUT" (the map), U2. */
async function uploaded(app: Server, who: Who, bytes = 2048): Promise<string> {
  const sign = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'verification_doc', contentType: 'application/pdf', bytes }, headers: who.headers });
  assert.equal(sign.statusCode, 200, sign.body);
  const id = sign.json().id as string;
  const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0].object_key as string;
  objects.set(key, { bytes, contentType: 'application/pdf' });
  const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: who.headers });
  assert.equal(done.statusCode, 200, done.body);
  return id;
}
const ask = (app: Server, who: Who, body: object) => app.inject({ method: 'PUT', url: '/api/v1/me/verification', headers: who.headers, payload: body });
const read = (app: Server, who: Who) => app.inject({ method: 'GET', url: '/api/v1/me/verification', headers: who.headers });
const withdraw = (app: Server, who: Who) => app.inject({ method: 'DELETE', url: '/api/v1/me/verification', headers: who.headers });

describe('a contractor asks to be verified (P1, P2)', () => {
  test('a checked upload of mine, a number: pending with the note; malformed is refused for free; the read is mine and shows no registry', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual(refusal(await read(app, contractor)), { status: 404, code: 'not_found' });
      const u = await uploaded(app, contractor);
      assert.deepEqual(refusal(await ask(app, customer, { document: 'commercialRegistration', documentNumber: '1010101010', uploadId: u })), { status: 403, code: 'forbidden', reason: 'not_a_contractor' });
      assert.deepEqual(refusal(await ask(app, other, { document: 'commercialRegistration', documentNumber: '1010101010', uploadId: u })), { status: 409, code: 'conflict', reason: 'nothing_uploaded' }, 'somebody else\'s upload was accepted');
      // Not completed yet: refused too.
      const pending = (await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind: 'verification_doc', contentType: 'image/jpeg', bytes: 10 }, headers: contractor.headers })).json().id as string;
      // Its bytes ARE in the store, never completed — so never settled (59d): refused all the same,
      // because a submitted document is what a moderator's signed GET opens.
      objects.set((await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [pending])).rows[0].object_key, { bytes: 10, contentType: 'image/jpeg' });
      assert.deepEqual(refusal(await ask(app, contractor, { document: 'commercialRegistration', documentNumber: '1010101010', uploadId: pending })), { status: 409, code: 'conflict', reason: 'nothing_uploaded' });
      const ok = await ask(app, contractor, { document: 'commercialRegistration', documentNumber: '1010-101-010', uploadId: u });
      assert.equal(ok.statusCode, 200, ok.body);
      const v = ok.json();
      assert.deepEqual([v.status, v.note, v.document, v.documentNumber, v.decidedAt, v.submissions], ['pending', 'تم استلام طلبك وهو قيد المراجعة', 'commercialRegistration', '1010-101-010', null, 1]);
      for (const word of ['registry', 'scan', 'decidedBy', 'object', 'verification/']) assert.ok(!ok.body.includes(word), `${word} reached the contractor`);
      // The document row names the upload the key was copied from, and the key is the store's, not typed.
      const { rows: [d] } = await owner!.query('SELECT d.object_path, d.upload_id, d.bytes, d.content_type FROM verification_documents d JOIN verification_requests r ON r.account_id = d.account_id AND r.document_ordinal = d.ordinal WHERE r.account_id = $1', [contractor.id]);
      assert.equal(d.upload_id, u); assert.match(String(d.object_path), new RegExp(`^verification/${contractor.id}/`)); assert.deepEqual([Number(d.bytes), d.content_type], [2048, 'application/pdf']);
      assert.equal((await owner!.query('SELECT verification_status FROM accounts WHERE id = $1', [contractor.id])).rows[0].verification_status, 'pending');
      // The same upload again is a duplicate; a fresh one with a malformed number is refused for free — and the read says so.
      assert.deepEqual(refusal(await ask(app, contractor, { document: 'commercialRegistration', documentNumber: '1010101010', uploadId: u })), { status: 409, code: 'conflict', reason: 'duplicate_document' });
      const u2 = await uploaded(app, contractor, 100);
      const bad = await ask(app, contractor, { document: 'commercialRegistration', documentNumber: '123', uploadId: u2 });
      assert.equal(bad.statusCode, 200); assert.deepEqual([bad.json().status, bad.json().note, bad.json().submissions], ['rejected', 'رقم السجل التجاري يتكون من 10 أرقام', 2]);
      assert.ok(bad.json().decidedAt);
      assert.deepEqual((await read(app, contractor)).json().status, 'rejected');
      assert.deepEqual(refusal(await read(app, other)), { status: 404, code: 'not_found' });
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/me/verification', headers: APP })).statusCode, 401);
      // Core, as the control.
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [contractor.id])).rows[0].id as string;
      assert.equal((await withActor(pool!, { role: 'user', accountId: contractor.id, sessionId: session }, (tx) => myVerification(tx)))?.submissions, 2);
    } finally { await app.close(); }
  });
});

describe('a pending ask is mine to take back; a verdict is not (P3)', () => {
  test('withdraw a pending one → 204 and the badge is back to unverified; nothing → 404; decided → 409', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Fresh: resubmit a well-formed number so the request is pending again.
      const u = await uploaded(app, contractor, 300);
      assert.equal((await ask(app, contractor, { document: 'freelanceCertificate', documentNumber: '1010101010', uploadId: u })).json().status, 'pending');
      assert.equal((await withdraw(app, contractor)).statusCode, 204);
      assert.deepEqual(refusal(await read(app, contractor)), { status: 404, code: 'not_found' });
      assert.equal((await owner!.query('SELECT verification_status FROM accounts WHERE id = $1', [contractor.id])).rows[0].verification_status, 'unverified');
      assert.deepEqual(refusal(await withdraw(app, contractor)), { status: 404, code: 'not_found' });
      // A withdrawn ask lets its documents go (0284): the rows are gone and their uploads are detached for the sweep.
      assert.equal(Number((await owner!.query('SELECT count(*) FROM verification_documents WHERE account_id = $1', [contractor.id])).rows[0].count), 0, 'a withdrawn ask kept its documents');
      assert.equal(Number((await owner!.query("SELECT count(*) FROM uploads WHERE account_id = $1 AND kind = 'verification_doc' AND detached_at IS NULL AND completed_at IS NOT NULL", [contractor.id])).rows[0].count), 0, 'a withdrawn document\'s upload was not let go');
      // Decided: the malformed-number refusal is a verdict, and stands.
      const u2 = await uploaded(app, contractor, 400);
      assert.equal((await ask(app, contractor, { document: 'commercialRegistration', documentNumber: '12', uploadId: u2 })).json().status, 'rejected');
      assert.deepEqual(refusal(await withdraw(app, contractor)), { status: 409, code: 'conflict', reason: 'decided' });
    } finally { await app.close(); }
  });
});

describe('a verified contractor is not asked again (0359; VERIFY-RESUBMIT)', () => {
  test('verified → 409 already_verified and nothing moves; renamed (the badge gone, the request still verified) → asks again', async (t) => {
    if (needDb(t)) return; const app = serve();
    const state = async () => (await owner!.query(
      `SELECT r.status::text AS status, r.submissions, a.verification_status::text AS badge,
              (SELECT count(*)::int FROM verification_documents d WHERE d.account_id = r.account_id) AS docs
         FROM verification_requests r JOIN accounts a ON a.id = r.account_id WHERE r.account_id = $1`, [contractor.id])).rows[0];
    try {
      // The last test left a rejected request: a verdict of verified, as a moderator's would land.
      await owner!.query(`UPDATE verification_requests SET status = 'verified', note = 'تم التوثيق', decided_at = now() WHERE account_id = $1`, [contractor.id]);
      const before = await state();
      assert.deepEqual([before.status, before.badge], ['verified', 'verified']);
      const u = await uploaded(app, contractor, 500);
      assert.deepEqual(refusal(await ask(app, contractor, { document: 'commercialRegistration', documentNumber: '1010101010', uploadId: u })), { status: 409, code: 'conflict', reason: 'already_verified' });
      assert.deepEqual(await state(), before, 'a refused ask moved the request, the badge or the documents');
      assert.equal((await read(app, contractor)).json().status, 'verified');
      // A rename takes the badge (0110 decision Y) and leaves the request verified: the rename's sentence tells the
      // contractor to ask again, so the door reads the badge, not the request.
      await owner!.query(`UPDATE accounts SET name = name || ' الجديد' WHERE id = $1`, [contractor.id]);
      assert.deepEqual([(await state()).status, (await state()).badge], ['verified', 'unverified']);
      const again = await ask(app, contractor, { document: 'commercialRegistration', documentNumber: '1010101010', uploadId: u });
      assert.equal(again.statusCode, 200, again.body);
      assert.equal(again.json().status, 'pending');
      assert.equal((await state()).submissions, before.submissions + 1);

      // THE RACE. A verdict of verified is landing (its transaction holds the request row, its trigger has moved the
      // badge, not committed) when the contractor asks. The ask waits for the row, then reads the badge the verdict
      // left: refused. Without the lock it read the badge before the verdict, waited only at its upsert, and wrote
      // the verified request back to pending.
      const hold = new pg.Client({ connectionString: CONN }); await hold.connect();
      try {
        await hold.query('BEGIN');
        await hold.query(`UPDATE verification_requests SET status = 'verified', note = 'تم التوثيق', decided_at = now() WHERE account_id = $1`, [contractor.id]);
        const xid = String((await hold.query('SELECT pg_current_xact_id()::text AS x')).rows[0].x);
        const u3 = await uploaded(app, contractor, 600);
        const racing = ask(app, contractor, { document: 'commercialRegistration', documentNumber: '1010101010', uploadId: u3 });
        // Inside the window: the ask is seen waiting on the verdict's own transaction (pg_locks, readable by any role).
        let waited = false;
        for (let i = 0; i < 100 && !waited; i++) {
          waited = Number((await owner!.query(`SELECT count(*) FROM pg_locks WHERE locktype = 'transactionid' AND NOT granted AND transactionid::text = $1`, [xid])).rows[0].count) > 0;
          if (!waited) await new Promise((r) => setTimeout(r, 50));
        }
        assert.ok(waited, 'CONTROL: the ask never waited on the verdict, so the race was not run');
        await hold.query('COMMIT');
        assert.deepEqual(refusal(await racing), { status: 409, code: 'conflict', reason: 'already_verified' });
        assert.deepEqual([(await state()).status, (await state()).badge], ['verified', 'verified']);
      } finally { await hold.query('ROLLBACK').catch(() => {}); await hold.end(); }
    } finally { await app.close(); }
  });
});
