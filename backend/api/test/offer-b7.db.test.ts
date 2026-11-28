// منصة مقاولون — offrw B7 over HTTP, against the database (migration 0521): the visit door's new refusals and its meter (D17), the closed-state codes of an offer said to its contractor as D15
// says them, the hire's `contractor_away` and `offer_moved` (D16, `seenChanges`), the lift of a block metered per pair (M3) while the block itself is never refused, and the previous API's SQL
// against the new schema. What the DOORS do is proved against the database in backend/db/test/0521_*.test.mjs; this file proves the ROUTES and CORE.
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
import type { ObjectStore, StoredObject } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552198560', CONTRACTOR = '+966552198561', RIVAL = '+966552198562', SECOND = '+966552198563';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL, SECOND];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who, second: Who;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1' OR (scope = 'visit' AND key ~ '^(contractor|customer):') OR scope = 'unblock'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('DELETE FROM blocks WHERE blocker_id IN (SELECT id FROM accounts WHERE phone = ANY($1)) OR blocked_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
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
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'محمد القحطاني', false); contractor = await signIn(CONTRACTOR, 'مقاول', true);
    rival = await signIn(RIVAL, 'منافس', true); second = await signIn(SECOND, 'مقاول ثانٍ', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });

async function etl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
let n = 0;
async function project(): Promise<string> {
  const r = await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'مشروع لاختبار المعاينة والحظر', 'open', now(), now()) RETURNING id`, [customer.id, `p-b7-${process.pid}-${++n}`]);
  return r.rows[0].id as string;
}
async function quote(req: string, who: Who, price = 150000): Promise<string> {
  return (await owner!.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on)
     VALUES ($1, $2, 'عرض', $3, $3, (now() AT TIME ZONE 'Asia/Riyadh')::date + 10, (now() AT TIME ZONE 'Asia/Riyadh')::date + 40) RETURNING id`, [req, who.id, price])).rows[0].id as string;
}
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; field?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const CONFLICT = (reason: string, field?: string) => ({ status: 409, code: 'conflict', reason, ...(field ? { field } : {}) });
const soon = (days: number) => new Date(Date.now() + days * 86400e3).toISOString();
const visit = (app: Server, who: Who, req: string, q: string, status: string, visitAt?: string) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/${q}/visit`, headers: who.headers, payload: { status, ...(visitAt ? { visitAt } : {}) } });
const decide = (app: Server, req: string, q: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/decision`, headers: customer.headers, payload: body });
const told = async (who: Who) => Number((await owner!.query('SELECT count(*) AS c FROM notifications WHERE account_id = $1', [who.id])).rows[0].c);
const inbox = async (who: Who) => (await owner!.query('SELECT title, body FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who.id])).rows as { title: string; body: string }[];
const visitOf = async (q: string) => (await owner!.query('SELECT visit_status::text AS s, visit_proposed_by AS by FROM applications WHERE id = $1', [q])).rows[0] as { s: string; by: string | null };
async function asActor<T>(who: Who, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool!.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who.id]);
    return await fn(c);
  } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
}

describe('D17 — a site visit, its refusals and its meter (0521, API-VISIT)', () => {
  test('API-VISIT: the new refusals by their reasons — not_open, blocked, visit_waiting, visit_in_past — write and tell nothing; a decline passes in each state', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // not_open: the project is closed
      const a = await project(); const qa = await quote(a, contractor);
      await etl("UPDATE requests SET status = 'closed' WHERE id = $1", [a]);
      const before = [await told(customer), await told(contractor)];
      assert.deepEqual(refusal(await visit(app, contractor, a, qa, 'proposed', soon(2))), CONFLICT('not_open'));
      assert.deepEqual([await told(customer), await told(contractor)], before); assert.equal((await visitOf(qa)).s, 'none');
      // blocked: a block stands between the pair
      const b = await project(); const qb = await quote(b, contractor);
      await etl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [customer.id, contractor.id]);
      assert.deepEqual(refusal(await visit(app, contractor, b, qb, 'proposed', soon(2))), CONFLICT('blocked'));
      assert.deepEqual(refusal(await visit(app, customer, b, qb, 'proposed', soon(2))), CONFLICT('blocked'));
      await etl('DELETE FROM blocks WHERE blocker_id = $1', [customer.id]);
      // visit_waiting, then an answer lets the proposer propose again; a confirmation after the moment is visit_in_past, a decline of it passes
      const c = await project(); const qc = await quote(c, contractor);
      assert.equal((await visit(app, contractor, c, qc, 'proposed', soon(2))).statusCode, 200);
      assert.deepEqual(refusal(await visit(app, contractor, c, qc, 'proposed', soon(3))), CONFLICT('visit_waiting'));
      await etl("UPDATE applications SET visit_at = now() - interval '1 minute' WHERE id = $1", [qc]);
      assert.deepEqual(refusal(await visit(app, customer, c, qc, 'confirmed')), CONFLICT('visit_in_past'));
      assert.equal((await visit(app, customer, c, qc, 'declined')).statusCode, 200, 'a decline passes');
      assert.equal((await visit(app, contractor, c, qc, 'proposed', soon(3))).statusCode, 200, 'after an answer the proposer proposes again');
    } finally { await app.close(); }
  });

  test('API-VISIT: the fifth proposal in the hour is 429 visit_limit, a decline and a confirmation are never metered, the other side proposes', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      for (let i = 1; i <= 4; i++) {
        assert.equal((await visit(app, contractor, req, q, 'proposed', soon(i + 1))).statusCode, 200, `proposal ${i}`);
        assert.equal((await visit(app, customer, req, q, 'declined')).statusCode, 200);
      }
      const before = [await told(customer), await told(contractor), await visitOf(q)];
      const res = await visit(app, contractor, req, q, 'proposed', soon(9));
      assert.equal(res.statusCode, 429); assert.equal(res.json().error.code, 'visit_limit');
      assert.deepEqual([await told(customer), await told(contractor), await visitOf(q)], before, 'a refused proposal wrote and told nothing');
      assert.equal((await visit(app, customer, req, q, 'proposed', soon(9))).statusCode, 200, 'the customer\'s own count');
      assert.equal((await visit(app, contractor, req, q, 'declined')).statusCode, 200, 'a decline passes with the contractor\'s count spent');
      assert.equal((await visit(app, customer, req, q, 'proposed', soon(10))).statusCode, 200);
      assert.equal((await visit(app, contractor, req, q, 'confirmed')).statusCode, 200, 'and so does a confirmation');
    } finally { await app.close(); }
  });

  test('API-RD-CLOSED-CODES: an offer that is closed answers its CONTRACTOR by how it closed, in D15\'s words; the customer keeps quote_not_live', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const mk = async (set: string) => { const req = await project(); const q = await quote(req, contractor); await etl(`UPDATE applications SET ${set} WHERE id = $1`, [q]); return { req, q }; };
      const refused = await mk("status = 'rejected', decided_at = now()");
      const withdrawn = await mk("status = 'withdrawn', withdrawn_at = now()");
      const passed = await mk("status = 'rejected', decided_at = now(), lost_to_hire_at = now()");
      for (const [name, x, reason] of [['refused', refused, 'quote_refused'], ['withdrawn', withdrawn, 'quote_withdrawn'], ['passed over', passed, 'not_picked']] as const) {
        assert.deepEqual(refusal(await visit(app, contractor, x.req, x.q, 'proposed', soon(2))), CONFLICT(reason), `the contractor, ${name}`);
        assert.deepEqual(refusal(await visit(app, customer, x.req, x.q, 'proposed', soon(2))), CONFLICT('quote_not_live'), `the customer, ${name}: the contractor's sentences are not his`);
      }
      // a hired offer arranges a visit (it is live); the project is under way
      const hired = await project(); const qh = await quote(hired, contractor);
      assert.equal((await decide(app, hired, qh, { decision: 'approved' })).statusCode, 200);
      assert.equal((await visit(app, contractor, hired, qh, 'proposed', soon(2))).statusCode, 200);
      // a stranger and a pair that does not match are one answer
      assert.equal((await visit(app, rival, hired, qh, 'proposed', soon(2))).statusCode, 404);
    } finally { await app.close(); }
  });
});

describe('D16 — the hire: contractor_away and seenChanges (0521, API-HIRE)', () => {
  test('API-HIRE: a suspended contractor is 409 contractor_away and nothing is hired; the refusal passes; the day it ends the hire goes on', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      await etl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [contractor.id]);
      const before = [await told(customer), await told(contractor)];
      assert.deepEqual(refusal(await decide(app, req, q, { decision: 'approved' })), CONFLICT('contractor_away'));
      assert.deepEqual([await told(customer), await told(contractor)], before);
      assert.equal((await owner!.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'open');
      const other = await project(); const qo = await quote(other, contractor);
      assert.equal((await decide(app, other, qo, { decision: 'rejected' })).statusCode, 200, 'a refusal of a suspended contractor\'s offer passes');
      await etl("UPDATE accounts SET suspended_until = now() - interval '1 minute' WHERE id = $1", [contractor.id]);
      assert.equal((await decide(app, req, q, { decision: 'approved' })).statusCode, 200);
    } finally { await app.close(); }
  });

  test('API-HIRE (LOW-3): seenChanges — a «حدد السعر» after the page read is 409 offer_moved, the count read is hired, a body without it is hired as before; a negative count is a 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const mkPriceless = async () => {
        const req = await project();
        const q = (await owner!.query('INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, $3, 0) RETURNING id', [req, contractor.id, 'عرض بلا سعر بعد'])).rows[0].id as string;
        return { req, q };
      };
      const setPrice = (req: string) => app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/me/price`, headers: contractor.headers,
        payload: { price: 180000, priceMode: 'total', startsOn: new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10), endsOn: new Date(Date.now() + 40 * 86400e3).toISOString().slice(0, 10) } });
      const a = await mkPriceless();
      assert.equal((await setPrice(a.req)).statusCode, 200);
      const before = [await told(customer), await told(contractor)];
      assert.deepEqual(refusal(await decide(app, a.req, a.q, { decision: 'approved', seenChanges: 0 })), CONFLICT('offer_moved'));
      assert.deepEqual([await told(customer), await told(contractor)], before, 'nothing written, nobody told');
      assert.equal((await decide(app, a.req, a.q, { decision: 'approved', seenChanges: 1 })).statusCode, 200, 'the page that read the one step hires');
      const b = await mkPriceless(); assert.equal((await setPrice(b.req)).statusCode, 200);
      assert.equal((await decide(app, b.req, b.q, { decision: 'approved' })).statusCode, 200, 'an older build, with no count, is not asked');
      const c = await mkPriceless(); assert.equal((await setPrice(c.req)).statusCode, 200);
      assert.equal((await decide(app, c.req, c.q, { decision: 'rejected', seenChanges: 0 })).statusCode, 200, 'a refusal is not asked');
      const d = await project(); const qd = await quote(d, contractor);
      assert.equal((await decide(app, d, qd, { decision: 'approved', seenChanges: -1 })).statusCode, 400);
      assert.equal((await decide(app, d, qd, { decision: 'approved', seenChanges: 0 })).statusCode, 200, 'an offer with no steps: zero read, zero now');
    } finally { await app.close(); }
  });
});

describe('M2/M3 — a block is refused only for a hire under way; its lift is metered per pair (0521, DB-BLOCK-METER; 0528)', () => {
  test('DB-BLOCK-METER: the fifth lift of one pair in an hour is 429 unblock_limit and leaves the block standing, unnoticed; every block and every lift passed tells; a lift of no block charges nothing; a block is never refused for a meter', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // 0528: the earlier tests of this file hired this contractor and left offers pending, and a block now REFUSES a hire under way and ENDS the waiting offers (told in their own words). This test is about the meter, so the
      // pair starts as a pair with no hire and no waiting offer: every block then writes the one anonymous notice, as it did.
      await etl("UPDATE engagements SET cancelled_at = now() WHERE contractor_id = $1 AND cancelled_at IS NULL AND completed_at IS NULL", [contractor.id]);
      await etl("UPDATE requests SET status = 'closed' WHERE customer_id = $1 AND status = 'inProgress'", [customer.id]);
      await etl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE contractor_id = $1 AND status = 'pending'", [contractor.id]);
      const put = () => app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${contractor.id}`, headers: customer.headers });
      const del = () => app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${contractor.id}`, headers: customer.headers });
      const stands = async () => (await owner!.query('SELECT count(*)::int AS c FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [customer.id, contractor.id])).rows[0].c as number;
      const have = await inbox(contractor);
      // a lift of no block: the same state, charges nothing
      assert.equal((await del()).statusCode, 204);
      for (let i = 1; i <= 4; i++) { assert.equal((await put()).statusCode, 204, `block ${i}`); assert.equal((await del()).statusCode, 204, `lift ${i}`); }
      assert.equal((await owner!.query("SELECT day_count FROM rate_limits WHERE scope = 'unblock' AND key = $1", [`${customer.id}:${contractor.id}`])).rows[0].day_count, 4, 'four lifts charged; the lift of no block did not');
      const told4 = (await inbox(contractor)).length - have.length;
      assert.equal(told4, 8, 'every block and every lift told the other person, once each');
      // the fifth block passes (a block is never refused); the fifth lift is refused and the block stands
      assert.equal((await put()).statusCode, 204); assert.equal(await stands(), 1);
      const mark = (await inbox(contractor)).length;
      const res = await del();
      assert.equal(res.statusCode, 429); assert.equal(res.json().error.code, 'unblock_limit');
      assert.equal(await stands(), 1, 'the block was put back'); assert.equal((await inbox(contractor)).length, mark, 'and the lift told nobody');
      // another pair is its own count; the same blocker's block of a second person lifts
      const putSecond = await app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${second.id}`, headers: customer.headers });
      assert.equal(putSecond.statusCode, 204);
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${second.id}`, headers: customer.headers })).statusCode, 204);
      // a block while the lift is spent still passes, once is once
      assert.equal((await put()).statusCode, 204);
    } finally { await etl('DELETE FROM blocks WHERE blocker_id = $1', [customer.id]); await app.close(); }
  });
});

describe('the previous API\'s SQL against the new schema (API-OLDCALL-VISIT, 0521)', () => {
  test('OLDCALL: the visit door\'s call and the decision door\'s two-argument call, as core ran them before this batch, resolve to the restated doors', async (t) => {
    if (needDb(t)) return;
    const req = await project(); const q = await quote(req, contractor);
    const at = soon(3);
    const v = await asActor(contractor, (c) => c.query('SELECT application_visit($1, $2::visit_status, $3::timestamptz) AS v', [q, 'proposed', at]));
    assert.equal(v.rows[0].v, 'proposed');
    const d = await asActor(customer, (c) => c.query('SELECT application_decide($1, $2::application_status) AS v', [q, 'approved']));
    assert.equal(d.rows[0].v, 'approved');
    // and the restated closings, called as the previous core called them: the project's close and its delete
    const r2 = await project(); await quote(r2, contractor);
    await asActor(customer, (c) => c.query('SELECT request_set_open($1, false)', [r2]));
    await asActor(customer, (c) => c.query('SELECT request_withdraw_tells_applicants($1)', [r2]));
  });
});
