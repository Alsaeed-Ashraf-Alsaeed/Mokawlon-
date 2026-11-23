// منصة مقاولون — a refused project edited and sent again tells every moderator, over HTTP, as the walk of 22 Nov did it.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OWNER, 22 Nov 2026 (pathwalk item 5, «5-fix it»): a rejected project edited and resubmitted reached no moderator, and the
// open «مراجعة المشاريع» stayed empty until it was pulled, because the moderators had read that quarter hour's «مشاريع جديدة
// بانتظار المراجعة» and 0298's digest stood for the whole quarter hour. 0507 tells a return to the queue on its own. This file
// walks it through the routes the two apps call — D3 post, K3 read-all, D21 refuse, D4 edit, K1/K2 the inbox and its badge,
// D20 the queue — and reads the notice in each moderator's own inbox (AGENTS.md: proven in the inbox, never in ETL mode).
// The door-level cases for the five kinds are in backend/db/test/0507_a_resubmission_tells_each_moderator_on_its_own.test.mjs.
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
const CUSTOMER = '+966552190510', MOD_A = '+966552190511', MOD_B = '+966552190512';
const PHONES = [CUSTOMER, MOD_A, MOD_B];
// The words, written here and never read from the function under test.
const DIGEST = 'مشاريع جديدة بانتظار المراجعة';
const BACK = 'مشروع أُعيد إرساله للمراجعة';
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
    // Both listed; A holds a live elevation on its session (H10's fixture), so A can refuse and read the queue.
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1), ($2) ON CONFLICT DO NOTHING', [modA.id, modB.id]);
    const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [modA.id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')", [modA.id, session]);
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

describe('a refused project edited and sent again (pathwalk item 5)', () => {
  test('inside the quarter hour of a digest every moderator READ: each gets a new unread notice that opens the projects\' queue, '
    + 'the badge counts it, its push is queued, the queue lists the project; the customer is not told', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // D3: the customer posts; the digest rings for both moderators.
      const made = await app.inject({ method: 'POST', url: '/api/v1/requests', headers: customer.headers,
        payload: draft('ترميم واجهة فيلا مع دهان خارجي للأسوار') });
      assert.equal(made.statusCode, 200, JSON.stringify(made.json()));
      const id = made.json().id as string;
      for (const m of [modA, modB]) assert.deepEqual((await inbox(app, m)).map((n) => n.title), [DIGEST], 'CONTROL: the digest rang');
      // K3: both read it, as the walk's moderator had.
      for (const m of [modA, modB]) { await readAll(app, m); assert.deepEqual(await badge(app, m), { count: 0, capped: false }); }
      // D21: A refuses it.
      const refused = await app.inject({ method: 'POST', url: `/api/v1/admin/requests/${id}/decision`, headers: modA.headers,
        payload: { status: 'rejected', note: 'اذكر الحي' } });
      assert.equal(refused.statusCode, 200, JSON.stringify(refused.json()));
      // D4: the customer edits it; the edit makes a new project and sends it.
      const saved = await app.inject({ method: 'PATCH', url: `/api/v1/requests/${id}`, headers: customer.headers,
        payload: draft('ترميم واجهة فيلا مع دهان خارجي للأسوار في حي النرجس') });
      assert.equal(saved.statusCode, 200, JSON.stringify(saved.json()));
      assert.equal(saved.json().status, 'pending');
      // 0511: the edit made a NEW project (the answer names it) and deleted the old one.
      const newId = saved.json().id as string;
      assert.notEqual(newId, id, 'the edit answered the old project');
      // K1/K2: each moderator's own inbox, newest first.
      for (const m of [modA, modB]) {
        const items = await inbox(app, m);
        assert.deepEqual(items.map((n) => n.title), [BACK, DIGEST], 'the return to the queue was not told');
        const n = items[0];
        assert.deepEqual([n.type, n.targetType, n.targetId, n.read], ['system', 'projectQueue', null, false]);
        // notice_cut at forty, at a word: «ترميم واجهة فيلا مع دهان خارجي للأسوار في حي النرجس» is 51 code points.
        assert.equal(n.body, 'أُعيد إرسال المشروع "ترميم واجهة فيلا مع دهان خارجي للأسوار…" وهو بانتظار المراجعة في قائمة المشاريع.');
        assert.deepEqual(await badge(app, m), { count: 1, capped: false }, 'the badge did not count the new notice');
        assert.equal(Number((await owner!.query('SELECT count(*) FROM outbox WHERE dedupe_key = $1', [`push:${n.id}`])).rows[0].count), 1,
          'no push was queued for it');
      }
      // D20: the project waits in «قيد المراجعة».
      const q = await app.inject({ method: 'GET', url: '/api/v1/admin/requests', headers: modA.headers });
      assert.equal(q.statusCode, 200, JSON.stringify(q.json()));
      const queued = (q.json().items as { id: string; previous: { reviewNote: string; reviewedAt: string | null } | null }[]);
      assert.ok(queued.some((x) => x.id === newId), 'the replacement is not in the queue');
      assert.ok(!queued.some((x) => x.id === id), 'the deleted old project is still in the queue');
      // API-MOD-QUEUE-PREVIOUS (M9): the card carries the refusal it answers, read through the link.
      const card = queued.find((x) => x.id === newId)!;
      assert.equal(card.previous?.reviewNote, 'اذكر الحي');
      assert.ok(card.previous?.reviewedAt, 'the previous refusal has no time');
      assert.ok(!(await inbox(app, customer)).some((n) => n.title === BACK), 'the customer was told of their own resubmission');
    } finally { await app.close(); }
  });
});
