// منصة مقاولون — H5-1a over HTTP: a quote carries its milestones (0303).
//
// A staged bid answers «كم، ومتى، وعلى ماذا», and until H5-1a an API build could not file one: D13
// took no milestones and no reader returned them. These drive the real routes — the contractor files
// and re-files through D13 and reads D12 and D19, the customer compares on D11, either reads D18 —
// and hold the one-save rule: a milestone list the door refuses leaves no quote, and no new terms.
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
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const CUSTOMER = '+966552160022', CONTRACTOR = '+966552160023';
const PHONES = [CUSTOMER, CONTRACTOR];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, contractor: Who;
let city = 0, trade = 0;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(a, b) { const o = objects.get(a); if (o) { objects.set(b, o); objects.delete(a); } },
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
    city = Number((await owner.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id);
    trade = Number((await owner.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const signIn = async (phone: string, name: string, con: boolean): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      if (con) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    try { customer = await signIn(CUSTOMER, 'عميل', false); contractor = await signIn(CONTRACTOR, 'مقاول', true); }
    finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const JOBS = ['بناء سور خارجي من البلك مع بوابة حديد', 'تركيب ألواح شمسية على سطح الفيلا', 'تجديد دورتي مياه بالكامل مع العزل',
  'صب أرضية خرسانية للحوش مع التصريف', 'تركيب نوافذ ألمنيوم عازلة لكامل المنزل', 'تمديد شبكة كهرباء لمستودع صغير مع لوحة توزيع'];
let n = 0;
async function openProject(app: Server): Promise<string> {
  const details = JOBS[n++]; assert.ok(details, 'more projects than JOBS');
  const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
    payload: { details, cityId: city, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] } });
  assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
  const id = made.json().id as string;
  await owner!.query("UPDATE requests SET status = 'open', published_at = now(), reviewed_at = now() WHERE id = $1", [id]);
  return id;
}
const file = (app: Server, req: string, payload: object) =>
  app.inject({ method: 'PUT', url: `/api/v1/requests/${req}/applications/me`, headers: contractor.headers, payload });
const get = (app: Server, who: Who, url: string) => app.inject({ method: 'GET', url, headers: who.headers });
const stage = (k: string, over: object = {}) => ({ stageKey: k, title: `مرحلة ${k}`, amount: 5000, durationDays: 7, note: `ما تشمله ${k}`, ...over });
const refusal = (res: { statusCode: number; json(): { error: { code: string; field?: string; reason?: string } } }) =>
  ({ status: res.statusCode, ...res.json().error });

describe('H5-1a: a quote carries its milestones', () => {
  test('filed with milestones, EVERY reader answers them in order — D12 the contractor, D11 the customer, D18 either, D19 «عروضي»', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const sentStages = [stage('found', { amount: 12000.5, durationDays: 20 }), stage('frame', { note: '' }), { stageKey: 'finish', title: 'التشطيب' }];
      const r = await file(app, req, { message: 'عرض مرحلي', price: 30000, proposedStages: sentStages });
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(r.json().isNew, true);
      // 0501: each answers its end date too, null for a milestone of this shape (days, no date).
      const want = [
        { stageKey: 'found', title: 'مرحلة found', amount: 12000.5, durationDays: 20, note: 'ما تشمله found', endsOn: null },
        { stageKey: 'frame', title: 'مرحلة frame', amount: 5000, durationDays: 7, note: '', endsOn: null },
        { stageKey: 'finish', title: 'التشطيب', amount: 0, durationDays: 0, note: '', endsOn: null },
      ];
      const mine = await get(app, contractor, `/api/v1/requests/${req}/applications/me`);
      assert.deepEqual(mine.json().proposedStages, want, 'D12');
      const list = await get(app, customer, `/api/v1/requests/${req}/applications`);
      assert.equal(list.statusCode, 200, list.body);
      assert.deepEqual(list.json().items[0].proposedStages, want, 'D11: the customer compares the schedule');
      const one = await get(app, customer, `/api/v1/requests/${req}/applications/${r.json().id}`);
      assert.deepEqual(one.json().quote.proposedStages, want, 'D18');
      const offers = await get(app, contractor, '/api/v1/me/offers');
      assert.deepEqual(offers.json().items.find((o: { requestId: string }) => o.requestId === req).proposedStages, want, 'D19');
    } finally { await app.close(); }
  });

  test('A SEND WITH NO MILESTONES IS A LUMP-SUM BID, and a second send changes nothing: the first send\'s milestones stand (0515: an offer is sent once)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      assert.equal((await file(app, req, { price: 20000, proposedStages: [stage('a'), stage('b')] })).statusCode, 200);
      const again = await file(app, req, { price: 21000, proposedStages: [stage('c')] });
      assert.deepEqual(refusal(again), { status: 409, code: 'conflict', reason: 'quote_sent_once' });
      const read = async (r: string) => (await get(app, contractor, `/api/v1/requests/${r}/applications/me`)).json();
      assert.deepEqual((await read(req)).proposedStages.map((s: { stageKey: string }) => s.stageKey), ['a', 'b'], 'the second send replaced the list');
      assert.equal((await read(req)).price, 20000);
      const lumpReq = await openProject(app);
      assert.equal((await file(app, lumpReq, { price: 22000 })).statusCode, 200);
      const lump = await read(lumpReq);
      assert.deepEqual([lump.proposedStages, lump.price], [[], 22000], 'an omitted list is none, as every omitted term lands on its default');
    } finally { await app.close(); }
  });

  test('ONE SAVE: a repeated key is refused by name — a first filing leaves no quote; once sent, the offer\'s terms and milestones stand against any second send', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const twice = [stage('same'), stage('same', { title: 'مفتاح مكرر' })];
      assert.deepEqual(refusal(await file(app, req, { price: 15000, proposedStages: twice })),
        { status: 422, code: 'duplicate_stage', field: 'proposedStages' });
      assert.equal((await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).statusCode, 404,
        'a refused milestone list left a quote filed without it');
      assert.equal((await file(app, req, { price: 15000, proposedStages: [stage('a')] })).statusCode, 200);
      assert.deepEqual(refusal(await file(app, req, { price: 99000, proposedStages: twice })),
        { status: 409, code: 'conflict', reason: 'quote_sent_once' }, '0515: the second send is the offer\'s own state, whatever its body');
      const kept = (await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json();
      assert.deepEqual([kept.price, kept.proposedStages.map((s: { stageKey: string }) => s.stageKey)], [15000, ['a']],
        'a second send changed the terms or the milestones');
    } finally { await app.close(); }
  });

  test('the table\'s own limits are the schema\'s: thirteen milestones, a long title or note, a stray key, a missing title — each a 400, and nothing filed', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const bad: Array<[string, unknown[]]> = [
        ['thirteen', Array.from({ length: 13 }, (_, i) => stage(`s${i}`))],
        ['a title of 121', [stage('t', { title: 'ب'.repeat(121) })]],
        ['a note of 281', [stage('n', { note: 'ب'.repeat(281) })]],
        ['a key of 61', [stage('k'.repeat(61))]],
        ['a stray key', [{ ...stage('x'), ordinal: 1 }]],
        ['no title', [{ stageKey: 'x' }]],
        ['a negative amount', [stage('m', { amount: -1 })]],
        ['days as a fraction', [stage('d', { durationDays: 1.5 })]],
      ];
      for (const [label, stages] of bad) {
        const r = await file(app, req, { price: 1000, proposedStages: stages });
        assert.deepEqual([r.statusCode, r.json().error?.code], [400, 'validation_failed'], label);
      }
      assert.equal((await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).statusCode, 404);
      // Twelve, and a title of 120 and a note of 280, are the ceilings, not past them.
      const twelve = Array.from({ length: 12 }, (_, i) => stage(`s${i}`, i === 0 ? { title: 'ب'.repeat(120), note: 'ب'.repeat(280) } : {}));
      assert.equal((await file(app, req, { price: 1000, proposedStages: twelve })).statusCode, 200);
    } finally { await app.close(); }
  });

  test('a HIRED quote\'s milestones are what was agreed: the re-file is refused, and they stay', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const req = await openProject(app);
      const filed = await file(app, req, { price: 18000, proposedStages: [stage('a'), stage('b')] });
      assert.equal(filed.statusCode, 200);
      const decide = await app.inject({ method: 'POST', url: `/api/v1/requests/${req}/applications/${filed.json().id}/decision`,
        headers: customer.headers, payload: { decision: 'approved' } });
      assert.equal(decide.statusCode, 200, decide.body);
      assert.deepEqual(refusal(await file(app, req, { price: 18000, proposedStages: [stage('z')] })),
        { status: 409, code: 'conflict', reason: 'already_approved' });
      assert.deepEqual((await get(app, contractor, `/api/v1/requests/${req}/applications/me`)).json().proposedStages.map((s: { stageKey: string }) => s.stageKey),
        ['a', 'b']);
    } finally { await app.close(); }
  });
});
