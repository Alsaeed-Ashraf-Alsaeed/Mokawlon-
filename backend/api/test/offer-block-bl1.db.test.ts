// منصة مقاولون — the block batch (offrw BL1, migration 0528) over HTTP, against the database: the 409 `block_hired` and `block_working` of M2 and M2b with the project they name (the wire the app's BL0 reads: `reason`, `projectId`, `label`),
// the meter M2b spent on a refusal, `closedByBlock` on every reader of an offer (D11, D12, D18, D19 and the moderator's), the chips' partition, `quote_blocked` at every closed door of the offer's contractor (D13, D14, D15, D17 and the
// offer card's three) and the generic answer the customer keeps, the notices read in the receiver's inbox through core's reader, and the disclosure pin (the blocked contractor reads the same board as a stranger).
// What the TRIGGER does is proved in backend/db/test/0528_*.test.mjs; this file proves the ROUTES and CORE.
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
import { withActor } from '../../core/src/actor.ts';
import { block, blockByContent } from '../../core/src/social.ts';
import { MY_OFFER_CHIPS } from '../../core/src/application-read.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552198574', CONTRACTOR = '+966552198575', SECOND = '+966552198576', MODERATOR = '+966552198577', OUTSIDER = '+966552198578';
const PHONES = [CUSTOMER, CONTRACTOR, SECOND, MODERATOR, OUTSIDER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who, second: Who, moderator: Who, outsider: Who;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
const mineIds = `SELECT id FROM accounts WHERE phone = ANY($1)`;
async function clean(): Promise<void> {
  await owner!.query(`DELETE FROM rate_limits WHERE key = ANY($1) OR key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = '127.0.0.1' OR scope IN ('block_by_content', 'unblock')`, [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query(`DELETE FROM moderators WHERE account_id IN (${mineIds})`, [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query(`DELETE FROM blocks WHERE blocker_id IN (${mineIds}) OR blocked_id IN (${mineIds})`, [PHONES]);
    await owner!.query(`DELETE FROM listings WHERE owner_id IN (${mineIds})`, [PHONES]);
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
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'محمد القحطاني', false); contractor = await signIn(CONTRACTOR, 'مؤسسة البناء الحديث', true);
    second = await signIn(SECOND, 'مقاول ثانٍ', true); moderator = await signIn(MODERATOR, 'مشرف', false); outsider = await signIn(OUTSIDER, 'مقاول غريب', true);
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator.id]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const elevate = async (): Promise<void> => {
  const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [moderator.id])).rows[0].id;
  await owner!.query('UPDATE moderator_elevations SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL', [moderator.id]);
  await owner!.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [moderator.id, session]);
};
async function etl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query(sql, params); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
let n = 0;
const DETAILS = 'بناء فيلا دورين مع ملحق';
async function project(details = DETAILS): Promise<string> {
  return (await owner!.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`,
    [customer.id, `p-bl1-${process.pid}-${++n}`, details])).rows[0].id as string;
}
async function quote(req: string, who: Who, price = 150000): Promise<string> {
  return (await owner!.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on)
     VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, (now() AT TIME ZONE 'Asia/Riyadh')::date + 10, (now() AT TIME ZONE 'Asia/Riyadh')::date + 40) RETURNING id`, [req, who.id, price])).rows[0].id as string;
}
const refusal = (res: { statusCode: number; json(): { error: Record<string, unknown> } }) => ({ status: res.statusCode, ...res.json().error });
const CONFLICT = (reason: string, extra: Record<string, unknown> = {}) => ({ status: 409, code: 'conflict', reason, ...extra });
const decide = (app: Server, req: string, q: string, body: object) =>
  app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${q}/decision`, headers: customer.headers, payload: body });
const put = (app: Server, who: Who, id: string) => app.inject({ method: 'PUT', url: `/api/v1/me/blocked/${id}`, headers: who.headers });
const del = (app: Server, who: Who, id: string) => app.inject({ method: 'DELETE', url: `/api/v1/me/blocked/${id}`, headers: who.headers });
const hasBlock = async (a: Who, b: Who) => (await owner!.query('SELECT count(*)::int AS c FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [a.id, b.id])).rows[0].c === 1;
const told = async (who: Who) => Number((await owner!.query('SELECT count(*) AS c FROM notifications WHERE account_id = $1', [who.id])).rows[0].c);
const stateOf = async (q: string) => (await owner!.query(
  `SELECT status::text AS status, closed_by_block_at IS NOT NULL AS blocked FROM applications WHERE id = $1`, [q])).rows[0] as { status: string; blocked: boolean };
const meter = async (who: Who) => Number((await owner!.query("SELECT coalesce(max(day_count), 0) AS c FROM rate_limits WHERE scope = 'block_by_content' AND key = $1", [who.id])).rows[0]?.c ?? 0);
const inboxOf = async (app: Server, who: Who) => (await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: who.headers })).json().items as { title: string; body: string }[];
async function reset(): Promise<void> {
  await etl('DELETE FROM blocks WHERE blocker_id = ANY($1) OR blocked_id = ANY($1)', [[customer.id, contractor.id, second.id, outsider.id]]);
  await etl('DELETE FROM requests WHERE customer_id = $1', [customer.id]);
  await owner!.query("DELETE FROM rate_limits WHERE scope IN ('block_by_content', 'unblock')");
  await owner!.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[customer.id, contractor.id, second.id, outsider.id]]);
}
async function listing(): Promise<string> {
  let id = '';
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role','etl',true)");
    id = (await owner!.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, 'إسمنت للبيع', 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`, [contractor.id, `p-bl1-l-${process.pid}-${++n}`])).rows[0].id as string;
    await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, $2)`, [id, `https://files.mokawlon.com/public/images/p-bl1-${process.pid}-${n}.webp`]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
  return id;
}

describe('M2 and M2b — a block over a hire under way is a 409 that names the project (0528, the wire the app\'s BL0 reads)', () => {
  test('API-BLOCK-HIRED: the customer blocks the contractor he hired: 409 conflict reason `block_hired` with projectId and label; no row, nothing moved; after the cancel the block stands (204)', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      assert.equal((await decide(app, req, q, { decision: 'approved' })).statusCode, 200);
      const other = await project('مشروع ثان'); const qo = await quote(other, contractor);
      const before = [await told(customer), await told(contractor)];
      const r = refusal(await put(app, customer, contractor.id));
      assert.deepEqual(r, CONFLICT('block_hired', { projectId: req, label: DETAILS }), 'the keys the app reads: reason, projectId, label');
      assert.equal(await hasBlock(customer, contractor), false);
      assert.deepEqual(await stateOf(qo), { status: 'pending', blocked: false });
      assert.deepEqual([await told(customer), await told(contractor)], before);
      assert.equal((await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/cancel`, headers: customer.headers })).statusCode < 300, true, 'the project is cancelled by its customer');
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      assert.deepEqual(await stateOf(qo), { status: 'rejected', blocked: true });
    } finally { await app.close(); }
  });

  test('API-BLOCK-WORKING: the hired contractor blocks his customer: 409 reason `block_working` with projectId and label; a hidden project gives an empty label that is STILL a key of the body', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      assert.equal((await decide(app, req, q, { decision: 'approved' })).statusCode, 200);
      assert.deepEqual(refusal(await put(app, contractor, customer.id)), CONFLICT('block_working', { projectId: req, label: DETAILS }));
      await etl('UPDATE requests SET owner_visible = false WHERE id = $1', [req]);
      const hidden = (await put(app, contractor, customer.id)).json().error;
      assert.deepEqual({ reason: hidden.reason, projectId: hidden.projectId, label: hidden.label }, { reason: 'block_working', projectId: req, label: '' }, 'an empty label is sent, not dropped');
      assert.equal(await hasBlock(contractor, customer), false);
    } finally { await app.close(); }
  });

  test('API-BLOCK-BY-CONTENT: M2b answers the same two refusals with the same keys, and the meter it took first STAYS SPENT; a plain 404 and a self-block keep their own answers', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      assert.equal((await decide(app, req, q, { decision: 'approved' })).statusCode, 200);
      const byContent = (who: Who, body: object) => app.inject({ method: 'POST', url: '/api/v1/me/blocked/by-content', headers: who.headers, payload: body });
      assert.equal(await meter(contractor), 0);
      // the hired contractor blocks his customer from the project's own page
      assert.deepEqual(refusal(await byContent(contractor, { requestId: req })), CONFLICT('block_working', { projectId: req, label: DETAILS }));
      assert.equal(await meter(contractor), 1, 'the refusal spent the meter');
      // the customer blocks the contractor from the contractor's advert
      const ad = await listing();
      assert.deepEqual(refusal(await byContent(customer, { listingId: ad })), CONFLICT('block_hired', { projectId: req, label: DETAILS }));
      assert.equal(await meter(customer), 1, 'and so did this one');
      assert.equal(await hasBlock(customer, contractor), false); assert.equal(await hasBlock(contractor, customer), false);
      // a block of one's own content is still 409 self; an unknown id is still 404
      const own = await byContent(contractor, { listingId: ad });
      assert.deepEqual(refusal(own), { status: 409, code: 'conflict', reason: 'self' });
      assert.equal((await byContent(customer, { requestId: '01890a5d-ac96-774b-bcce-b30209a00999' })).statusCode, 404);
    } finally { await app.close(); }
  });

  test('API-BLOCK-CORE: core\'s block() answers `hired` / `working` with the project, AFTER ROLLBACK TO SAVEPOINT: the transaction goes on, and a block of someone else in the same transaction stands', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      assert.equal((await decide(app, req, q, { decision: 'approved' })).statusCode, 200);
      const out = await withActor(pool!, { role: 'user', accountId: customer.id, sessionId: await sessionOf(customer) }, async (tx) => {
        const hired = await block(tx, contractor.id);
        const again = await block(tx, contractor.id);                    // the second press: refused the same way, the transaction is alive
        const other = await block(tx, second.id);                        // and an ordinary block in the same transaction stands
        return { hired, again, other };
      });
      assert.deepEqual(out.hired, { outcome: 'hired', projectId: req, label: DETAILS }); assert.deepEqual(out.again, out.hired); assert.equal(out.other, 'blocked');
      assert.equal(await hasBlock(customer, second), true); assert.equal(await hasBlock(customer, contractor), false);
      const w = await withActor(pool!, { role: 'user', accountId: contractor.id, sessionId: await sessionOf(contractor) }, (tx) => block(tx, customer.id));
      assert.deepEqual(w, { outcome: 'working', projectId: req, label: DETAILS });
      // M2b through core, the meter first
      const via = await withActor(pool!, { role: 'user', accountId: contractor.id, sessionId: await sessionOf(contractor) }, (tx) => blockByContent(tx, { kind: 'request', id: req }));
      assert.deepEqual(via, { outcome: 'working', projectId: req, label: DETAILS });
    } finally { await app.close(); }
  });
});
const sessionOf = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;

describe('the readers of an offer say `closedByBlock`, and the chips keep their partition', () => {
  test('API-READERS: D11, D12, D18, D19 and the moderator\'s read carry the flag (true on a block-ended offer, false elsewhere); «ملغي» lists it and «مرفوض» does not; the eight chips still sum to «الكل»', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      const reqR = await project('مشروع رفض عرضه'); const qR = await quote(reqR, contractor);
      const reqS = await project('مشروع عرض منافس'); const qS = await quote(reqS, second);
      assert.equal((await decide(app, reqR, qR, { decision: 'rejected' })).statusCode, 200, 'a plain refusal first');
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      assert.deepEqual(await stateOf(q), { status: 'rejected', blocked: true });
      assert.deepEqual(await stateOf(qR), { status: 'rejected', blocked: false }, 'a refusal the block found is not marked');
      assert.deepEqual(await stateOf(qS), { status: 'pending', blocked: false }, 'a rival\'s offer is not touched');
      // D12
      const d12 = (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers })).json();
      assert.equal(d12.closedByBlock, true); assert.equal(d12.status, 'rejected'); assert.equal(d12.lostToHire, false);
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/requests/${reqR}/applications/me`, headers: contractor.headers })).json().closedByBlock, false);
      // D11 (the customer's list) and D18 (one quote)
      const d11 = (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications`, headers: customer.headers })).json();
      assert.equal(d11.items.find((x: { id: string }) => x.id === q).closedByBlock, true);
      const d18 = (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}/applications/${q}`, headers: customer.headers })).json();
      assert.equal(d18.quote.closedByBlock, true);
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/requests/${reqS}/applications/${qS}`, headers: customer.headers })).json().quote.closedByBlock, false);
      // D19 and the chips
      const d19 = (await app.inject({ method: 'GET', url: '/api/v1/me/offers?limit=50', headers: contractor.headers })).json();
      const byId = new Map<string, { closedByBlock: boolean; chip: string }>(d19.items.map((x: { id: string; closedByBlock: boolean; chip: string }) => [x.id, x]));
      assert.deepEqual([byId.get(q)!.closedByBlock, byId.get(q)!.chip], [true, 'cancelled'], 'a block-ended offer is «ملغي»');
      assert.deepEqual([byId.get(qR)!.closedByBlock, byId.get(qR)!.chip], [false, 'notAccepted'], 'a refused one is «مرفوض»');
      const counts = d19.counts as Record<string, number>;
      assert.equal(MY_OFFER_CHIPS.reduce((sum, chip) => sum + counts[chip], 0), counts.all, 'the partition of eight still sums to all');
      const list = async (filter: string) => ((await app.inject({ method: 'GET', url: `/api/v1/me/offers?filter=${filter}&limit=50`, headers: contractor.headers })).json().items as { id: string }[]).map((x) => x.id);
      assert.ok((await list('cancelled')).includes(q)); assert.ok(!(await list('notAccepted')).includes(q)); assert.ok((await list('notAccepted')).includes(qR));
      // the moderator's reader
      await elevate();
      const mod = (await app.inject({ method: 'GET', url: `/api/v1/admin/applications/${q}`, headers: moderator.headers })).json();
      assert.equal(mod.quote.closedByBlock, true);
      assert.equal((await app.inject({ method: 'GET', url: `/api/v1/admin/applications/${qR}`, headers: moderator.headers })).json().quote.closedByBlock, false);
    } finally { await app.close(); }
  });
});

describe('every closed door of a block-ended offer says `quote_blocked` to its contractor', () => {
  test('API-QUOTE-BLOCKED: D13 (apply again), D14 (withdraw), D15 (a round), D17 (a visit) and the three offer-card doors answer 409 `quote_blocked`; the customer keeps the generic answers; a refused offer still says `quote_refused`; after an unblock nothing returns', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); const q = await quote(req, contractor);
      const reqR = await project('مشروع رفض عرضه'); const qR = await quote(reqR, contractor);
      assert.equal((await decide(app, reqR, qR, { decision: 'rejected' })).statusCode, 200);
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      const as = (who: Who, method: 'POST' | 'DELETE' | 'PUT' | 'PATCH', url: string, payload?: object) => app.inject({ method, url, headers: who.headers, ...(payload ? { payload } : {}) });
      const BLOCKED = CONFLICT('quote_blocked');
      const soon = new Date(Date.now() + 3 * 86400e3).toISOString();
      const doors: [string, () => ReturnType<typeof as>][] = [
        ['D13 apply again', () => as(contractor, 'PUT', `/api/v1/requests/${req}/applications/me`, { message: 'عرض جديد', price: 1000 })],
        ['D14 withdraw', () => as(contractor, 'DELETE', `/api/v1/requests/${req}/applications/me`)],
        ['D15 counter', () => as(contractor, 'POST', `/api/v1/requests/${req}/applications/${q}/rounds`, { kind: 'counter', price: 120000, note: 'سعر جديد من المقاول' })],
        ['D17 visit', () => as(contractor, 'PUT', `/api/v1/requests/${req}/applications/${q}/visit`, { status: 'proposed', visitAt: soon })],
        ['the price door', () => as(contractor, 'POST', `/api/v1/requests/${req}/applications/me/price`, { price: 130000, priceMode: 'total' })],
        ['the details door', () => as(contractor, 'PATCH', `/api/v1/requests/${req}/applications/me/details`, { message: 'رسالة جديدة للعميل عن العرض' })],
        ['the re-split door', () => as(contractor, 'POST', `/api/v1/requests/${req}/applications/me/amounts`, { stageAmounts: [] })],
      ];
      for (const [name, call] of doors) assert.deepEqual(refusal(await call()), BLOCKED, name);
      // the customer is not answered by the contractor's sentence
      assert.deepEqual(refusal(await as(customer, 'POST', `/api/v1/requests/${req}/applications/${q}/rounds`, { kind: 'counter', price: 120000, note: 'سعر من العميل' })), CONFLICT('not_pending'), 'the customer reads the generic answer');
      assert.deepEqual(refusal(await as(customer, 'PUT', `/api/v1/requests/${req}/applications/${q}/visit`, { status: 'proposed', visitAt: soon })), CONFLICT('quote_not_live'), 'and the generic visit answer');
      // an offer the customer REFUSED keeps its own word
      assert.deepEqual(refusal(await as(contractor, 'PUT', `/api/v1/requests/${reqR}/applications/me`, { message: 'مرة أخرى', price: 1000 })), CONFLICT('quote_refused'));
      assert.deepEqual(refusal(await as(contractor, 'DELETE', `/api/v1/requests/${reqR}/applications/me`)), CONFLICT('not_undecided'), 'the withdrawal of a refused offer keeps its own answer');
      // an unblock restores nothing
      assert.equal((await del(app, customer, contractor.id)).statusCode, 204);
      assert.deepEqual(refusal(await as(contractor, 'PUT', `/api/v1/requests/${req}/applications/me`, { message: 'عرض جديد', price: 1000 })), BLOCKED, 'after the lift: still closed');
      assert.deepEqual(await stateOf(q), { status: 'rejected', blocked: true });
    } finally { await app.close(); }
  });
});

describe('the notices, read in the receiver\'s inbox; the disclosure the block must not open', () => {
  test('API-NOTICES: after a customer\'s block the contractor reads «تم إلغاء عرضك بسبب الحظر» and the customer, who acted, reads «تم إلغاء عرض بسبب الحظر» in HIS OWN inbox (no actor: his own block does not hide it); a lift tells the contractor the offer does not return', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project(); await quote(req, contractor);
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      const forContractor = await inboxOf(app, contractor), forCustomer = await inboxOf(app, customer);
      assert.ok(forContractor.some((x) => x.title === 'تم إلغاء عرضك بسبب الحظر' && x.body.includes('بسبب حظر محمد لك')), JSON.stringify(forContractor));
      assert.ok(!forContractor.some((x) => x.title === 'تم حظرك'), 'no anonymous notice beside an offer notice');
      assert.ok(forCustomer.some((x) => x.title === 'تم إلغاء عرض بسبب الحظر' && x.body.includes('لن يعود العرض إن ألغيت الحظر')), JSON.stringify(forCustomer));
      assert.equal((await del(app, customer, contractor.id)).statusCode, 204);
      const lifted = (await inboxOf(app, contractor)).find((x) => x.title === 'أُلغي حظرك')!;
      assert.equal(lifted.body, 'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد. أما العرض الذي أُلغي بسبب الحظر فلا يعود.');
    } finally { await app.close(); }
  });

  test('API-DISCLOSURE: a contractor the customer blocked reads the same board and the same project page as a stranger (no reverse filter, no new read): the refusal at the door is where he learns', async (t) => {
    if (needDb(t)) return; await reset(); const app = serve();
    try {
      const req = await project('مشروع يراه كل مقاول'); await quote(req, contractor);
      assert.equal((await put(app, customer, contractor.id)).statusCode, 204);
      const board = async (who: Who) => (await app.inject({ method: 'GET', url: '/api/v1/requests?limit=50', headers: who.headers })).json();
      const page = async (who: Who) => (await app.inject({ method: 'GET', url: `/api/v1/requests/${req}`, headers: who.headers })).json();
      const [bBlocked, bStranger] = [await board(contractor), await board(outsider)];
      assert.deepEqual(bBlocked.items.map((x: { id: string }) => x.id), bStranger.items.map((x: { id: string }) => x.id), 'the same board');
      assert.ok(bBlocked.items.some((x: { id: string }) => x.id === req), 'the project is on his board');
      const [pBlocked, pStranger] = [await page(contractor), await page(outsider)];
      assert.deepEqual(pBlocked, pStranger, 'the same project page');
    } finally { await app.close(); }
  });
});
