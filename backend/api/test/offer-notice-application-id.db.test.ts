// منصة مقاولون — offrw S2 over HTTP, against the database: the notices of a filed offer, a visit and a withdrawal name the offer they are about, and the customer's `GET /api/v1/notifications` serves it as
// `applicationId` (the migration `…_the_visit_the_withdrawal_and_the_new_offer_notices_name_the_offer_they_are_about.sql`). What the DOORS write is proved against the database in backend/db/test/0532_*.test.mjs;
// this file proves the routes and core: the writes go through the real PUT, PUT and DELETE routes (the way the phone makes them), and the read through the real inbox route.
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
const CUSTOMER = '+966552198560', CONTRACTOR = '+966552198561', RIVAL = '+966552198562';
const PHONES = [CUSTOMER, CONTRACTOR, RIVAL];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, rival: Who;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1' OR (scope = 'visit' AND split_part(key, ':', 2) IN (SELECT a.id::text FROM applications a JOIN accounts c ON c.id = a.contractor_id WHERE c.phone = ANY($1))) OR (scope = 'quote_withdraw' AND key IN (SELECT a.id::text FROM applications a JOIN accounts c ON c.id = a.contractor_id WHERE c.phone = ANY($1)))", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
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
    rival = await signIn(RIVAL, 'منافس', true);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });

let n = 0;
async function project(): Promise<string> {
  const r = await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'مشروع لاختبار أرقام العروض في الإشعارات', 'open', now(), now()) RETURNING id`, [customer.id, `p-s2-${process.pid}-${++n}`]);
  return r.rows[0].id as string;
}
const file = (app: Server, who: Who, req: string, price = 150000) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers, payload: { message: 'عرض سعر مناسب وتنفيذ متقن', price } });
const withdraw = (app: Server, who: Who, req: string) =>
  app.inject({ method: 'DELETE', url: `/api/v1/requests/${req}/applications/me`, headers: who.headers });
const visit = (app: Server, who: Who, req: string, q: string, status: string, visitAt?: string) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/${q}/visit`, headers: who.headers, payload: { status, ...(visitAt ? { visitAt } : {}) } });
const offerOf = async (req: string, who: Who) => (await owner!.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [req, who.id])).rows[0].id as string;
type Item = { id: string; type: string; title: string; targetType: string | null; targetId: string | null; applicationId: string | null };
const inbox = async (app: Server, who: Who): Promise<Item[]> => {
  const res = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: who.headers });
  assert.equal(res.statusCode, 200, JSON.stringify(res.json()));
  return res.json().items as Item[];
};
const soon = (days: number) => new Date(Date.now() + days * 86400e3).toISOString();

describe('S2 — the customer\'s inbox names the offer on the three notices (HTTP)', () => {
  test('API-FILED: a contractor files an offer: the customer\'s «عرض جديد على طلبك» carries `applicationId` = the offer, `targetId` = the project', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      assert.equal((await file(app, rival, req, 120000)).statusCode, 200);            // a rival's offer stands on the project too
      assert.equal((await file(app, contractor, req)).statusCode, 200);
      const q = await offerOf(req, contractor), rq = await offerOf(req, rival);
      const items = (await inbox(app, customer)).filter((i) => i.targetId === req);
      const filed = items.filter((i) => i.title === 'عرض جديد على طلبك');
      assert.equal(filed.length, 2, 'one notice for each offer filed');
      assert.deepEqual(filed.map((i) => i.applicationId).sort(), [q, rq].sort(), 'each names ITS offer');
      assert.ok(filed.every((i) => i.type === 'serviceRequested' && i.targetType === 'request'));
      assert.ok(!filed.some((i) => i.applicationId === req), 'never the project');
    } finally { await app.close(); }
  });

  test('API-VISIT: the contractor proposes a visit: the customer reads «طلب معاينة للموقع» with `applicationId` = the offer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      assert.equal((await file(app, contractor, req)).statusCode, 200);
      const q = await offerOf(req, contractor);
      assert.equal((await visit(app, contractor, req, q, 'proposed', soon(3))).statusCode, 200);
      const proposed = (await inbox(app, customer)).filter((i) => i.targetId === req && i.title === 'طلب معاينة للموقع');
      assert.equal(proposed.length, 1);
      assert.equal(proposed[0]!.applicationId, q); assert.equal(proposed[0]!.type, 'applicationUpdate');
      // and the customer's answer reaches the contractor with the same id
      assert.equal((await visit(app, customer, req, q, 'confirmed')).statusCode, 200);
      const confirmed = (await inbox(app, contractor)).filter((i) => i.targetId === req && i.title === 'تم تأكيد موعد المعاينة');
      assert.equal(confirmed.length, 1); assert.equal(confirmed[0]!.applicationId, q);
    } finally { await app.close(); }
  });

  test('API-WITHDRAW: the contractor withdraws: the customer reads «تم سحب أحد العروض» with `applicationId` = the offer', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await project();
      assert.equal((await file(app, contractor, req)).statusCode, 200);
      const q = await offerOf(req, contractor);
      assert.equal((await withdraw(app, contractor, req)).statusCode, 204);
      const gone = (await inbox(app, customer)).filter((i) => i.targetId === req && i.title === 'تم سحب أحد العروض');
      assert.equal(gone.length, 1);
      assert.equal(gone[0]!.applicationId, q); assert.equal(gone[0]!.type, 'applicationUpdate');
    } finally { await app.close(); }
  });
});
