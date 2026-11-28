// منصة مقاولون — the block batch (offrw BL2, migration 0526) over HTTP, against the database: D13's two refusals of a pair that blocks each other (409 `apply_blocked`, `apply_i_blocked`, asked after `not_open`, leaving nothing behind),
// what an unblock lifts (those two: a fact of the pair) and what it does not (`quote_blocked`, a fact of the offer), and the invitation's three (409 `invitation_blocked`, `invitation_blocked_them`, `invitation_quote_blocked`: never `quote_blocked`).
// The reasons are exactly the ones the app's BL0 reads (`api_messages.dart`, `quote_failure.dart`'s `kRefusalsFromOutsideTheOffer`, `invite_to_bid_sheet.dart`). What the gate and the door do is proved in backend/db/test/0526_*.test.mjs.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { fileQuote } from '../../core/src/application-write.ts';
import { inviteContractor } from '../../core/src/request-write.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552198590', CONTRACTOR = '+966552198591', SECOND = '+966552198592', OTHER = '+966552198593';
const PHONES = [CUSTOMER, CONTRACTOR, SECOND, OTHER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, second: Who, other: Who;
const mineIds = 'SELECT id FROM accounts WHERE phone = ANY($1)';
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = '127.0.0.1' OR scope IN ('invitation', 'unblock')", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query(`DELETE FROM blocks WHERE blocker_id IN (${mineIds}) OR blocked_id IN (${mineIds})`, [PHONES]);
    await owner!.query(`DELETE FROM request_invitations WHERE contractor_id IN (${mineIds})`, [PHONES]);
    await owner!.query(`DELETE FROM requests WHERE customer_id IN (${mineIds})`, [PHONES]);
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    // Not test accounts: the invitation door invites only a contractor the directory shows, and the directory leaves test accounts out.
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, false) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'محمد القحطاني', false); contractor = await signIn(CONTRACTOR, 'مؤسسة البناء الحديث', true);
    second = await signIn(SECOND, 'مقاول ثانٍ', true); other = await signIn(OTHER, 'عميل آخر', false);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
async function etl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function reset(): Promise<void> {
  await etl('DELETE FROM blocks WHERE blocker_id = ANY($1) OR blocked_id = ANY($1)', [[customer.id, contractor.id, second.id, other.id]]);
  await etl('DELETE FROM request_invitations WHERE contractor_id = ANY($1)', [[contractor.id, second.id]]);
  await etl('DELETE FROM requests WHERE customer_id = ANY($1)', [[customer.id, other.id]]);
  await owner!.query("DELETE FROM rate_limits WHERE scope IN ('invitation', 'unblock')");
  await owner!.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[customer.id, contractor.id, second.id, other.id]]);
}
let n = 0;
async function project(by: Who = customer, details = 'بناء فيلا دورين مع ملحق'): Promise<string> {
  return (await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`,
    [by.id, `p-bl2-${process.pid}-${++n}`, details])).rows[0].id as string;
}
const refusal = (res: { statusCode: number; json(): { error: Record<string, unknown> } }) => ({ status: res.statusCode, ...res.json().error });
const CONFLICT = (reason: string) => ({ status: 409, code: 'conflict', reason });
const put = (app: Server, who: Who, id: string) => app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${id}`, headers: who.headers });
const del = (app: Server, who: Who, id: string) => app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${id}`, headers: who.headers });
const SENT = { message: 'عرض بسعر مناسب وتنفيذ متقن', price: 150000 };
const send = (app: Server, who: Who, req: string, body: object = SENT) => app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload: body });
const invite = (app: Server, req: string, contractorId: string, who: Who = customer) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/invitations`, headers: who.headers, payload: { contractorId } });
const offersOf = async (req: string, who: Who) => (await owner!.query(
  'SELECT id, status::text AS status, closed_by_block_at IS NOT NULL AS blocked FROM applications WHERE request_id = $1 AND contractor_id = $2', [req, who.id])).rows as { id: string; status: string; blocked: boolean }[];
const countOf = async (req: string) => Number((await owner!.query('SELECT applications_count AS c FROM requests WHERE id = $1', [req])).rows[0].c);
const told = async (who: Who) => Number((await owner!.query('SELECT count(*) AS c FROM notifications WHERE account_id = $1', [who.id])).rows[0].c);
const invitedCount = async (req: string) => Number((await owner!.query('SELECT count(*) AS c FROM request_invitations WHERE request_id = $1', [req])).rows[0].c);
const sessionOf = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
const stagedBody = { ...SENT, proposedStages: [{ stageKey: 'a', title: 'المرحلة الأولى', amount: 150000, durationDays: 10 }] };

describe('D13 — a pair that blocks each other files no new offer (0526, rule 1)', () => {
  test('API-APPLY-BLOCKED: the customer blocked him: 409 `apply_blocked`; he blocked the customer: 409 `apply_i_blocked`; the customer\'s block is told first; the whole send leaves NOTHING behind (no offer, no stages, no count, nobody told)', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project();
      const before = [await told(customer), await told(contractor), await countOf(req)];
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      const haveContractor = await told(contractor);
      assert.deepEqual(refusal(await send(app, contractor, req, stagedBody)), CONFLICT('apply_blocked'), 'the exact body: code conflict, reason apply_blocked');
      assert.deepEqual(await offersOf(req, contractor), []);
      assert.equal(Number((await owner!.query('SELECT count(*) AS c FROM proposed_stages ps JOIN applications a ON a.id = ps.application_id WHERE a.request_id = $1', [req])).rows[0].c), 0, 'nor its milestones');
      assert.deepEqual([await told(customer), await told(contractor), await countOf(req)], [before[0], haveContractor, before[2]]);
      assert.equal((await del(app, customer, contractor.id)).statusCode, 204);
      assert.equal((await put(app, contractor, customer.id)).statusCode, 204);
      assert.deepEqual(refusal(await send(app, contractor, req)), CONFLICT('apply_i_blocked'));
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      assert.deepEqual(refusal(await send(app, contractor, req)), CONFLICT('apply_blocked'), 'a pair that blocks each other: the customer\'s block first');
    } finally { await app.close(); }
  });

  test('API-APPLY-ORDER: a closed project answers `not_open` as it always did (asked first); the blocked contractor still files on another customer\'s project and a third contractor files on this one', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(), otherReq = await project(other, 'مشروع عميل آخر');
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [req]);
      assert.deepEqual(refusal(await send(app, contractor, req)), CONFLICT('not_open'), 'not_open before the block\'s answer');
      assert.equal((await send(app, contractor, otherReq)).statusCode, 200, 'another customer\'s project');
      await etl("UPDATE requests SET status = 'open' WHERE id = $1", [req]);
      assert.equal((await send(app, second, req)).statusCode, 200, 'a third contractor');
    } finally { await app.close(); }
  });

  test('API-APPLY-UNBLOCK: an unblock lifts `apply_*` (a fact of the pair: the same body files on the customer\'s other project) and not `quote_blocked` (a fact of the offer: the project the block ended him on stays closed to him)', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const first = await project(), secondReq = await project(customer, 'مشروع ثان للعميل');
      assert.equal((await send(app, contractor, first)).statusCode, 200, 'an offer waiting');
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);          // ends it
      assert.deepEqual((await offersOf(first, contractor)).map((o) => [o.status, o.blocked]), [['rejected', true]]);
      assert.deepEqual(refusal(await send(app, contractor, secondReq)), CONFLICT('apply_blocked'));
      assert.equal((await del(app, customer, contractor.id)).statusCode, 204);
      assert.equal((await send(app, contractor, secondReq)).statusCode, 200, 'lifted: the pair\'s refusal is gone');
      assert.deepEqual(refusal(await send(app, contractor, first)), CONFLICT('quote_blocked'), 'but the offer the block ended stays closed');
      // and the contractor's own block is lifted the same way
      const third = await project(customer, 'مشروع ثالث');
      assert.equal((await put(app, contractor, customer.id)).statusCode, 204);
      assert.deepEqual(refusal(await send(app, contractor, third)), CONFLICT('apply_i_blocked'));
      assert.equal((await del(app, contractor, customer.id)).statusCode, 204);
      assert.equal((await send(app, contractor, third)).statusCode, 200);
    } finally { await app.close(); }
  });

  test('API-APPLY-CORE: core\'s fileQuote answers the two outcomes after `ROLLBACK TO SAVEPOINT quote_file`: the transaction goes on (a second send in the same transaction is answered the same way, nothing half-written)', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project();
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      const out = await withActor(pool!, { role: 'user', accountId: contractor.id, sessionId: await sessionOf(contractor) }, async (tx) => {
        const a = await fileQuote(tx, req, { message: SENT.message, price: SENT.price });
        const b = await fileQuote(tx, req, { message: SENT.message, price: SENT.price });
        return [a, b];
      });
      assert.deepEqual(out, [{ outcome: 'apply_blocked' }, { outcome: 'apply_blocked' }]);
      assert.deepEqual(await offersOf(req, contractor), []);
    } finally { await app.close(); }
  });
});

describe('W-8i — a pair that blocks each other sends no invitation (0526)', () => {
  test('API-INVITE-BLOCKED: the customer blocked him: 409 `invitation_blocked`; he blocked the customer: 409 `invitation_blocked_them`; both: the first; nothing written, nobody told; an unblock lifts both', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project();
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      const have = [await told(contractor), await invitedCount(req)];
      assert.deepEqual(refusal(await invite(app, req, contractor.id)), CONFLICT('invitation_blocked'));
      assert.deepEqual([await told(contractor), await invitedCount(req)], have, 'no row, no notice');
      assert.equal((await del(app, customer, contractor.id)).statusCode, 204);
      assert.equal((await put(app, contractor, customer.id)).statusCode, 204);
      assert.deepEqual(refusal(await invite(app, req, contractor.id)), CONFLICT('invitation_blocked_them'));
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      assert.deepEqual(refusal(await invite(app, req, contractor.id)), CONFLICT('invitation_blocked'), 'both: the customer\'s block first');
      assert.equal((await del(app, customer, contractor.id)).statusCode, 204); assert.equal((await del(app, contractor, customer.id)).statusCode, 204);
      assert.equal((await invite(app, req, contractor.id)).statusCode, 200, 'both lifted: the invitation goes out');
      assert.equal(await invitedCount(req), 1);
    } finally { await app.close(); }
  });

  test('API-INVITE-QUOTE-BLOCKED: an offer the customer\'s block ended: after the unblock the invitation is 409 `invitation_quote_blocked`, NEVER `quote_blocked` (that is the contractor\'s sentence); a refused or a withdrawn offer keeps its own reason', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); assert.equal((await send(app, contractor, req)).statusCode, 200);
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      assert.deepEqual(refusal(await invite(app, req, contractor.id)), CONFLICT('invitation_blocked'), 'while the block stands');
      assert.equal((await del(app, customer, contractor.id)).statusCode, 204);
      const r = refusal(await invite(app, req, contractor.id));
      assert.deepEqual(r, CONFLICT('invitation_quote_blocked'));
      assert.notEqual(r.reason, 'quote_blocked');
      // the other two closed offers
      const reqR = await project(customer, 'مشروع رفض عرضه'); assert.equal((await send(app, second, reqR)).statusCode, 200);
      const qR = (await offersOf(reqR, second))[0].id;
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/requests/${reqR}/applications/${qR}/decision`, headers: customer.headers, payload: { decision: 'rejected' } })).statusCode, 200);
      assert.deepEqual(refusal(await invite(app, reqR, second.id)), CONFLICT('quote_refused'), 'a refusal keeps `quote_refused`, which the sheet already reads');
      const reqW = await project(customer, 'مشروع سحب عرضه'); assert.equal((await send(app, second, reqW)).statusCode, 200);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${reqW}/applications/me`, headers: second.headers })).statusCode, 204);
      assert.deepEqual(refusal(await invite(app, reqW, second.id)), CONFLICT('quote_withdrawn'));
    } finally { await app.close(); }
  });

  test('API-INVITE-CORE: core\'s inviteContractor answers the three outcomes after the savepoint\'s rollback, and the meter is not spent by a refusal', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project();
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      const as = async (who: Who, fn: (tx: Parameters<Parameters<typeof withActor>[2]>[0]) => Promise<unknown>) => withActor(pool!, { role: 'user', accountId: who.id, sessionId: await sessionOf(who) }, fn);
      assert.equal(await as(customer, (tx) => inviteContractor(tx, req, contractor.id)), 'invitation_blocked');
      assert.equal(Number((await owner!.query("SELECT count(*) AS c FROM rate_limits WHERE scope = 'invitation' AND key = $1", [customer.id])).rows[0].c), 0, 'no meter spent');
      await del(app, customer, contractor.id); await put(app, contractor, customer.id);
      assert.equal(await as(customer, (tx) => inviteContractor(tx, req, contractor.id)), 'invitation_blocked_them');
    } finally { await app.close(); }
  });
});
