// منصة مقاولون — W-8i over HTTP: a customer invites a named contractor to quote (0345), POST /requests/:id/invitations.
// The customer is the actor and the project is in the path; the contractor's id is the body's one field. The answer
// says whether this call invited — `invited: false` is the app's «سبق أن دعوت هذا المقاول لهذا المشروع» — and the
// refusals are the customer's own: their project not there, not open, the contractor not one the directory shows,
// themself, their meter. A block between the two is not in the answer. The contractor reads «دعوة لتقديم عرض» in K1
// with no actor and none of the customer's phone. The door's own rules are held in
// backend/db/test/0345_a_customer_invites_a_contractor.test.mjs.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: the customer, the contractor, and a
// second customer (a stranger to the project, and one the contractor blocked).
const C = '+966552160388', K = '+966552160389', B = '+966552160390';
const PHONES = [C, K, B];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
const who: Record<string, Who> = {};
const project: Record<string, string> = {};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM requests WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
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
    const first = serve();
    // Not test accounts: the door invites only a contractor contractor_directory shows, and it leaves test accounts out.
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, false) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try {
      who.c = await signIn(C, 'سارة');
      who.k = await signIn(K, 'مؤسسة البناء');
      who.b = await signIn(B, 'عميل محجوب');
      await owner.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who.k.id]);
      const mk = async (customer: string, status: string, slug: string) => (await owner!.query(
        `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
         VALUES ($1, $2, 'ترميم واجهة', $3::request_status, now(), now()) RETURNING id`, [customer, `${slug}-${process.pid}`, status])).rows[0].id as string;
      project.open = await mk(who.c.id, 'open', 'invite-open');
      project.pending = await mk(who.c.id, 'pending', 'invite-pending');
      project.b = await mk(who.b.id, 'open', 'invite-blocked');
      const blocked = await first.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.b.id}`, headers: who.k.headers });
      assert.ok(blocked.statusCode < 300, `the block did not land: ${blocked.body}`);
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const invite = (app: Server, request: string, payload: unknown, headers: Record<string, string>) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${request}/invitations`, payload: payload as object, headers });
const inbox = async (app: Server, w: Who) =>
  ((await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: w.headers })).json().items as Record<string, unknown>[])
    .filter((n) => n.title === 'دعوة لتقديم عرض');

describe('W-8i: a customer invites a contractor to quote', () => {
  test('200 {invited: true}, and the contractor reads «دعوة لتقديم عرض» about the project, no actor, no phone; again {invited: false}', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const res = await invite(app, project.open, { contractorId: who.k.id }, who.c.headers);
      assert.equal(res.statusCode, 200, res.body);
      assert.deepEqual(res.json(), { invited: true });
      const items = await inbox(app, who.k);
      assert.equal(items.length, 1);
      const { id: _id, createdAt: _at, ...rest } = items[0];
      assert.deepEqual(rest, { type: 'serviceRequested', title: 'دعوة لتقديم عرض', body: 'دعوة من سارة لتقديم عرض على مشروع: ترميم واجهة',
        read: false, targetType: 'request', targetId: project.open, applicationId: null });
      const raw = JSON.stringify(items[0]);
      assert.ok(!raw.includes(who.c.id) && !raw.includes(C.slice(4)), 'the customer\'s id or phone reached the contractor');
      const again = await invite(app, project.open, { contractorId: who.k.id }, who.c.headers);
      assert.equal(again.statusCode, 200);
      assert.deepEqual(again.json(), { invited: false });
      assert.equal((await inbox(app, who.k)).length, 1);
    } finally { await app.close(); }
  });

  test('the refusals are the customer\'s own: 404 not theirs, 404 naming the contractor, 409 not open or themself; 401 and 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const notTheirs = await invite(app, project.b, { contractorId: who.k.id }, who.c.headers);
      assert.equal(notTheirs.statusCode, 404); assert.deepEqual(notTheirs.json(), { error: { code: 'not_found' } });
      const nobody = await invite(app, '01890a5d-ac96-774b-bcce-b30209a00999', { contractorId: who.k.id }, who.c.headers);
      assert.deepEqual([nobody.statusCode, nobody.json()], [404, { error: { code: 'not_found' } }], 'not there is not theirs');
      const customer = await invite(app, project.open, { contractorId: who.b.id }, who.c.headers);
      assert.deepEqual([customer.statusCode, customer.json()], [404, { error: { code: 'not_found', field: 'contractorId' } }]);
      const pending = await invite(app, project.pending, { contractorId: who.k.id }, who.c.headers);
      assert.deepEqual([pending.statusCode, pending.json()], [409, { error: { code: 'conflict', reason: 'not_open' } }]);
      const self = await invite(app, project.open, { contractorId: who.c.id }, who.c.headers);
      assert.deepEqual([self.statusCode, self.json()], [409, { error: { code: 'conflict', reason: 'self' } }]);
      assert.equal((await invite(app, project.open, { contractorId: who.k.id }, APP)).statusCode, 401);
      assert.equal((await invite(app, 'not-an-id', { contractorId: who.k.id }, who.c.headers)).statusCode, 400);
      assert.equal((await invite(app, project.open, { contractorId: 'not-an-id' }, who.c.headers)).statusCode, 400);
      assert.equal((await invite(app, project.open, {}, who.c.headers)).statusCode, 400);
      assert.equal((await invite(app, project.open, { contractorId: who.k.id, name: 'x' }, who.c.headers)).statusCode, 400, 'an unknown key');
    } finally { await app.close(); }
  });

  test('a contractor who blocked the customer: 409 `invitation_blocked_them` (0529; before, he was invited as anybody is), nothing written, and his inbox and badge show nothing of it', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const before = (await app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers: who.k.headers })).json();
      const stored0 = Number((await owner!.query(
        "SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND title = 'دعوة لتقديم عرض'", [who.k.id])).rows[0].n);
      const res = await invite(app, project.b, { contractorId: who.k.id }, who.b.headers);
      assert.deepEqual([res.statusCode, res.json()], [409, { error: { code: 'conflict', reason: 'invitation_blocked_them' } }]);
      const stored = Number((await owner!.query(
        "SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND title = 'دعوة لتقديم عرض'", [who.k.id])).rows[0].n);
      assert.equal(stored, stored0, 'nothing was written');
      assert.deepEqual((await inbox(app, who.k)).map((n) => n.targetId), [project.open]);
      assert.deepEqual((await app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers: who.k.headers })).json(), before);
    } finally { await app.close(); }
  });

  // 0510 (the owner, 23 Nov 2026, first-hand: «the user cna't reinvite and the contractor can't edit or apply again»).
  test('a contractor whose quote the customer refused, or who withdrew it: 409 quote_refused / quote_withdrawn, nothing written and nobody told; a pending quote is invited', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const mkProject = async (slug: string) => (await owner!.query(
        `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
         VALUES ($1, $2, 'ترميم واجهة', 'open', now(), now()) RETURNING id`, [who.c.id, `${slug}-${process.pid}`])).rows[0].id as string;
      const refused = await mkProject('invite-refused'), withdrawn = await mkProject('invite-withdrawn'), live = await mkProject('invite-live');
      const file = (req: string) => app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`,
        headers: who.k.headers, payload: { message: 'عرض سعر', price: 40000 } });
      const invited = async (req: string) => Number((await owner!.query(
        'SELECT count(*) AS n FROM request_invitations WHERE request_id = $1', [req])).rows[0].n);
      const told = async (req: string) => Number((await owner!.query(
        "SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = 'دعوة لتقديم عرض'", [who.k.id, req])).rows[0].n);
      for (const req of [refused, withdrawn, live]) assert.equal((await file(req)).statusCode, 200, 'the fixture: the quote is filed');
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who.c.id]);
        await owner!.query("SELECT application_decide((SELECT id FROM applications WHERE request_id = $1), 'rejected')", [refused]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      assert.equal((await app.inject({ method: 'DELETE', url: `/api/v1/requests/${withdrawn}/applications/me`, headers: who.k.headers })).statusCode,
        204, 'the fixture: the withdrawal');

      const r = await invite(app, refused, { contractorId: who.k.id }, who.c.headers);
      assert.deepEqual([r.statusCode, r.json()], [409, { error: { code: 'conflict', reason: 'quote_refused' } }]);
      const w = await invite(app, withdrawn, { contractorId: who.k.id }, who.c.headers);
      assert.deepEqual([w.statusCode, w.json()], [409, { error: { code: 'conflict', reason: 'quote_withdrawn' } }]);
      assert.deepEqual([await invited(refused), await invited(withdrawn), await told(refused), await told(withdrawn)], [0, 0, 0, 0],
        'a refused invitation writes nothing and tells nobody');
      // The control: the same contractor, on a project where its quote is pending, is invited and told.
      const ok = await invite(app, live, { contractorId: who.k.id }, who.c.headers);
      assert.deepEqual([ok.statusCode, ok.json(), await invited(live), await told(live)], [200, { invited: true }, 1, 1]);
    } finally { await app.close(); }
  });

  test('the customer\'s meter: past the hour\'s share a 429 by its name, and nothing written', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      for (let i = 0; i < 10; i++) await owner!.query("SELECT rate_limit_take('invitation', $1, 10, interval '1 hour', 30)", [who.c.id]);
      await owner!.query('DELETE FROM request_invitations WHERE request_id = $1', [project.open]);
      const res = await invite(app, project.open, { contractorId: who.k.id }, who.c.headers);
      assert.deepEqual([res.statusCode, res.json()], [429, { error: { code: 'invitation_limit' } }]);
      assert.deepEqual((await owner!.query('SELECT 1 FROM request_invitations WHERE request_id = $1', [project.open])).rows, []);
    } finally { await app.close(); }
  });
});
