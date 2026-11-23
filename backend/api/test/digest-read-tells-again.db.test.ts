// منصة مقاولون — a new project posted after a moderator READ the quarter hour's digest tells that moderator again, over HTTP (0509).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OWNER, 23 Nov 2026, first-hand: «alert again». The moderators' digest («مشاريع جديدة بانتظار المراجعة») is one notice per
// moderator per quarter hour; before 0509 a moderator who had read it heard nothing of the projects posted after, until the
// quarter hour was over. Now a moderator who has read it is told again by the next one, and a moderator who has not still has
// one notice. Walked through the routes the apps call — D3 post, K3 read-all, K1/K2 the inbox and its badge — and read in each
// moderator's own inbox. The door-level cases for all seven digests are in
// backend/db/test/0509_a_moderator_who_read_the_digest_is_told_again.test.mjs.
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
const CUSTOMER = '+966552190525', MOD_A = '+966552190526', MOD_B = '+966552190527';
const PHONES = [CUSTOMER, MOD_A, MOD_B];
// The words, written here and never read from the function under test.
const DIGEST = 'مشاريع جديدة بانتظار المراجعة';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let customer: Who, modA: Who, modB: Who;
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
    await owner!.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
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
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id', [phone, name, city])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    customer = await signIn(CUSTOMER, 'عميل'); modA = await signIn(MOD_A, 'مشرف أ'); modB = await signIn(MOD_B, 'مشرف ب');
    // Both listed as moderators; their inbox needs no elevation.
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1), ($2) ON CONFLICT DO NOTHING', [modA.id, modB.id]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
type Notice = { id: string; title: string; body: string; type: string; targetType: string | null; targetId: string | null; read: boolean };
const inbox = async (app: Server, who: Who): Promise<Notice[]> => {
  const r = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: who.headers });
  assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
  return r.json().items as Notice[];
};
const badge = async (app: Server, who: Who) => (await app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers: who.headers })).json();
const readAll = async (app: Server, who: Who) =>
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/notifications/read-all', headers: who.headers, payload: {} })).statusCode, 200);
const draft = (details: string) => ({ details, cityId: city, budgetMax: 45000, isUrgent: false, tradeIds: [trade], siteUploadIds: [], inspirationUploadIds: [] });

describe('a new project after the digest was read (owner, 23 Nov: «alert again»)', () => {
  test('A read the digest, B did not: the next project gives A a new unread notice (badge 1, push queued) and B nothing more; the '
    + 'one after rides A\'s new notice', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const post = async (details: string) => {
        const r = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers, payload: draft(details) });
        assert.equal(r.statusCode, 200, JSON.stringify(r.json()));
      };
      // D3: the first project rings the digest for both.
      await post('ترميم واجهة فيلا مع دهان خارجي للأسوار');
      for (const m of [modA, modB]) assert.deepEqual((await inbox(app, m)).map((n) => n.title), [DIGEST], 'CONTROL: the digest rang');
      // K3: A reads the inbox; B does not.
      await readAll(app, modA);
      assert.deepEqual(await badge(app, modA), { count: 0, capped: false });
      // D3 again, inside the same quarter hour.
      await post('تمديد شبكة كهرباء كاملة وتركيب لوحة توزيع');
      const a = await inbox(app, modA);
      assert.deepEqual(a.map((n) => [n.title, n.read]), [[DIGEST, false], [DIGEST, true]], 'A, who had read the digest, was not told again');
      assert.deepEqual([a[0].type, a[0].targetType, a[0].targetId], ['system', 'projectQueue', null]);
      assert.deepEqual(await badge(app, modA), { count: 1, capped: false }, 'the badge did not count the new notice');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM outbox WHERE dedupe_key = $1', [`push:${a[0].id}`])).rows[0].count), 1,
        'no push was queued for it');
      assert.deepEqual((await inbox(app, modB)).map((n) => [n.title, n.read]), [[DIGEST, false]], 'B, still unread, was told twice');
      assert.deepEqual(await badge(app, modB), { count: 1, capped: false });
      // A third project: A's new notice is unread, so it rides it.
      await post('تركيب مظلة سيارات من الحديد المجلفن');
      assert.equal((await inbox(app, modA)).length, 2, 'A was told a third time under an unread notice');
      assert.equal((await inbox(app, modB)).length, 1);
    } finally { await app.close(); }
  });
});
