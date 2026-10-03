// منصة مقاولون — K1, K2, K4, K5, K6 over HTTP, against the database (batch 41; no migration).
//
// What the four doors DO is proved in `backend/db/test/0160_notifications.test.mjs`. This file
// proves the ROUTES: the inbox is the caller's own and pages by id, the badge caps at twenty-one,
// a mark and a delete touch only the caller's rows and answer 204 whatever the id names, and
// a target is published only when it resolved.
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
import { myNotifications, unreadBadge } from '../../core/src/notifications.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const A = '+966552180096', B = '+966552180097';
const PHONES = [A, B];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let a: Who, b: Who;
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    // Outbox rows outlive the accounts they were emitted for: delete by aggregate.
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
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
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    a = await signIn(A, 'أحمد'); b = await signIn(B, 'بدر');
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
/** An inbox row, written as the owner: what a door or a trigger does, never a client (0160). */
const notify = async (to: Who, over: Record<string, unknown> = {}) => (await owner!.query(
  `INSERT INTO notifications (account_id, type, title, body, actor_id, target_type, target_id, legacy_target)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
  [to.id, over.type ?? 'system', over.title ?? 'عنوان', over.body ?? 'نص', over.actor ?? null,
   over.targetType ?? null, over.targetId ?? null, over.legacyTarget ?? null])).rows[0].id as string;
const list = (app: Server, who: Who, qs = '') => app.inject({ method: 'GET', url: `/api/v1/notifications${qs}`, headers: who.headers });
const badge = (app: Server, who: Who) => app.inject({ method: 'GET', url: '/api/v1/notifications/unread', headers: who.headers });
const readOne = (app: Server, who: Who, id: string) => app.inject({ method: 'POST', url: `/api/v1/notifications/${id}/read`, headers: who.headers, payload: {} });
const readAll = (app: Server, who: Who) => app.inject({ method: 'POST', url: '/api/v1/notifications/read-all', headers: who.headers, payload: {} });
const remove = (app: Server, who: Who, id: string) => app.inject({ method: 'DELETE', url: `/api/v1/notifications/${id}`, headers: who.headers });
const rowOf = async (id: string) => (await owner!.query('SELECT read FROM notifications WHERE id = $1', [id])).rows[0] as { read: boolean } | undefined;

describe('the inbox is the caller\'s own (K1)', () => {
  test('newest first, paged by id, nobody else\'s rows, a target only when it resolved', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const resolved = await notify(a, { type: 'requestUpdate', title: 'تحديث طلبك', targetType: 'request', targetId: NOWHERE, actor: b.id });
      const legacy = await notify(a, { type: 'newRating', title: 'تقييم قديم', targetType: 'worker', legacyTarget: 'unresolved-legacy-address' });
      const ids: string[] = [resolved, legacy];
      for (let i = 1; i <= 23; i++) ids.push(await notify(a, { title: `إشعار ${i}` }));
      await notify(b, { title: 'لبدر' });
      const p1 = (await list(app, a)).json();
      assert.equal(p1.items.length, 20); assert.ok(p1.nextCursor);
      assert.equal(p1.items[0].title, 'إشعار 23', 'the newest is first');
      const p2 = (await list(app, a, `?cursor=${p1.nextCursor}`)).json();
      assert.equal(p2.items.length, 5); assert.equal(p2.nextCursor, null);
      const all = [...p1.items, ...p2.items] as { id: string; title: string; targetType: string | null; targetId: string | null; read: boolean; type: string }[];
      assert.deepEqual(all.map((n) => n.id), [...ids].reverse(), 'the two pages are not the inbox in id order');
      assert.ok(!all.some((n) => n.title === 'لبدر'), 'somebody else\'s row is in my inbox');
      const r = all.find((n) => n.id === resolved)!;
      assert.deepEqual([r.type, r.targetType, r.targetId, r.read], ['requestUpdate', 'request', NOWHERE, false]);
      // WHO CAUSED IT stays in the row and off the wire (a stand-in reviewer's F1, batch J): the
      // raw pages carry neither the field nor the actor's account id — which, for a customer's
      // counter or 0264's announcement, was the customer's id reaching a contractor.
      assert.equal((await owner!.query('SELECT actor_id FROM notifications WHERE id = $1', [resolved])).rows[0].actor_id, b.id,
        'CONTROL: the row has an actor, so its absence below is the wire\'s');
      assert.ok(!('actorId' in r), 'the actor\'s field reached the wire');
      assert.ok(!JSON.stringify(p1).includes(b.id) && !JSON.stringify(p2).includes(b.id), 'the actor\'s account id reached the wire');
      const l = all.find((n) => n.id === legacy)!;
      assert.deepEqual([l.targetType, l.targetId], [null, null], 'an unresolved legacy target is published');
      assert.ok(!JSON.stringify(p1).includes('unresolved-legacy-address') && !JSON.stringify(p2).includes('unresolved-legacy-address'), 'legacy_target reached the wire');
      assert.ok(!('legacyTarget' in l) && !('bySystem' in l), 'a column outside the shape reached the wire');
      assert.equal((await list(app, a, '?cursor=garbage')).statusCode, 400);
      assert.equal((await list(app, a, '?limit=99')).statusCode, 400);
      assert.equal((await list(app, b)).json().items.length, 1);
      assert.equal((await app.inject({ method: 'GET', url: '/api/v1/notifications', headers: APP })).statusCode, 401);
    } finally { await app.close(); }
  });
});

describe('the badge, the marks and the delete (K2, K4, K5, K6)', () => {
  test('counts to twenty-one and says twenty-plus; a mark and a delete are mine only and answer 204 whatever the id names', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      assert.deepEqual((await badge(app, b)).json(), { count: 1, capped: false });
      const first = (await list(app, a, '?limit=1')).json().items[0].id as string;
      const p = (await badge(app, a)).json();
      assert.deepEqual(p, { count: 21, capped: true }, `25 unread: ${JSON.stringify(p)}`);
      // K4: mine → read; b's on my id → nothing, 204 either way; nowhere → 204.
      assert.equal((await readOne(app, a, first)).statusCode, 204);
      assert.equal((await rowOf(first))!.read, true);
      const bs = (await list(app, b)).json().items[0].id as string;
      assert.equal((await readOne(app, a, bs)).statusCode, 204);
      assert.equal((await rowOf(bs))!.read, false, 'a mark reached somebody else\'s row');
      assert.equal((await readOne(app, a, NOWHERE)).statusCode, 204);
      assert.equal((await readOne(app, a, 'not-a-uuid')).statusCode, 400);
      // K5: the other twenty-four, and b's untouched.
      assert.deepEqual((await readAll(app, a)).json(), { marked: 24 });
      assert.deepEqual((await badge(app, a)).json(), { count: 0, capped: false });
      assert.deepEqual((await badge(app, b)).json(), { count: 1, capped: false });
      assert.deepEqual((await readAll(app, a)).json(), { marked: 0 });
      // K6: b's on my id → still there; mine → gone; nowhere → 204.
      assert.equal((await remove(app, a, bs)).statusCode, 204);
      assert.ok(await rowOf(bs), 'a delete reached somebody else\'s row');
      assert.equal((await remove(app, a, first)).statusCode, 204);
      assert.equal(await rowOf(first), undefined);
      assert.equal((await remove(app, a, NOWHERE)).statusCode, 204);
      assert.equal((await list(app, a)).json().items.length, 20);
      assert.equal((await app.inject({ method: 'POST', url: '/api/v1/notifications/read-all', headers: APP, payload: {} })).statusCode, 401);
    } finally { await app.close(); }
  });
  test('core: the inbox and the badge are the actor\'s own, under the policy and not a WHERE', async (t) => {
    if (needDb(t)) return;
    const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
    const asB = { role: 'user' as const, accountId: b.id, sessionId: await session(b) };
    const page = await withActor(pool!, asB, (tx) => myNotifications(tx, { limit: 50 }));
    assert.deepEqual(page.items.map((n) => n.title), ['لبدر']);
    assert.deepEqual(await withActor(pool!, asB, (tx) => unreadBadge(tx)), { count: 1, capped: false });
  });
});
