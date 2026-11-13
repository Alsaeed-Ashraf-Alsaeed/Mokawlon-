// منصة مقاولون — 0442 over HTTP: a chat says when the other party has deleted their account (the owner, 13 Nov 2026, first-hand:
// «just in the chat write this account does not exist»). J1 and J3 carry `otherGone`, which the app reads (mokawlon-25, 4593036f):
// true only when the OTHER party deleted their account, the way production deletes one (POST /me/delete-code, DELETE /me).
//
//   G1  the leaver is the HIGH party of one thread and the LOW party of another, so both of the view's columns are read: before
//       the deletion both threads say false, after it both say true, on J1 and on J3, and the leaver's name and picture are ''.
//   G2  not gone: a live account with no name ('' is not gone), a suspended account, and the caller's own side.
//   G3  the field is on every J1 item, a boolean, whatever the thread.
//   G4  0443: J5 to a person who has left is 409 `conflict` with reason `other_gone`, for words and for a picture; nothing is
//       stored, and J3 says otherGone for the same thread (the control: a message lands while they are here).
import { test, before, after } from 'node:test';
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
// Declared in backend/etl/fixtures/known-numbers.txt.
const X = '+966590044201', G = '+966590044202', Y = '+966590044203', N = '+966590044204', S = '+966590044205', L = '+966590044206';
const PHONES = [X, G, Y, N, S, L];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
/** x and y: live, each with a thread with g. g: leaves. n: live, with no name. s: suspended. leaver: leaves in G4. */
let x: Who, g: Who, y: Who, nameless: Who, suspended: Who, leaver: Who;
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });

async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query('DELETE FROM notifications WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM conversations WHERE party_low IN (SELECT id FROM accounts WHERE phone = ANY($1)) OR party_high IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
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
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${phone.slice(-3)} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    // In this order: account ids are uuidv7, so x < g < y, and g is the HIGH party of (x, g) and the LOW party of (g, y). G1 checks it.
    try {
      x = await signIn(X, 'سامر'); g = await signIn(G, 'مغادر'); y = await signIn(Y, 'يوسف');
      nameless = await signIn(N, ''); suspended = await signIn(S, 'موقوف'); leaver = await signIn(L, 'راحل');
    } finally { await first.close(); }
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(c: { skip(r: string): void }): boolean { if (pool) return false; c.skip(`no database: ${why}`); return true; }

const open = async (app: Server, who: Who, other: Who): Promise<string> => {
  const r = await app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { otherUserId: other.id } });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().id as string;
};
const listed = async (app: Server, who: Who, id: string) => {
  const r = await app.inject({ method: 'GET', url: '/api/v1/chats?limit=50', headers: who.headers });
  assert.equal(r.statusCode, 200, r.body);
  const hit = (r.json().items as Array<Record<string, unknown>>).filter((t) => t.id === id);
  assert.equal(hit.length, 1, `thread ${id} is listed once`);
  return hit[0];
};
const readOne = async (app: Server, who: Who, id: string) => {
  const r = await app.inject({ method: 'GET', url: `/api/v1/chats/${id}`, headers: who.headers });
  assert.equal(r.statusCode, 200, r.body);
  return r.json().thread as Record<string, unknown>;
};
/** What a card and a room draw about the other party: J1's item and J3's thread must say the same. */
const seen = async (app: Server, who: Who, id: string) => {
  const [a, b] = [await listed(app, who, id), await readOne(app, who, id)];
  const pick = (t: Record<string, unknown>) => ({ otherId: t.otherId, otherName: t.otherName, otherImageUrl: t.otherImageUrl, otherGone: t.otherGone });
  assert.deepEqual(pick(a), pick(b), 'J1 and J3 agree');
  return pick(a);
};

test('G1 each thread the leaver was in says they are gone, from either side of the pair (both columns), and nobody is told', async (c) => {
  if (needDb(c)) return; const app = serve();
  try {
    const high = await open(app, x, g), low = await open(app, y, g);
    const sides = (await owner!.query('SELECT id, party_low, party_high FROM conversations WHERE id = ANY($1)', [[high, low]])).rows;
    assert.deepEqual(sides.find((r) => r.id === high), { id: high, party_low: x.id, party_high: g.id }, 'g is the HIGH party of (x, g)');
    assert.deepEqual(sides.find((r) => r.id === low), { id: low, party_low: g.id, party_high: y.id }, 'g is the LOW party of (g, y)');
    // Before: live, named.
    assert.deepEqual(await seen(app, x, high), { otherId: g.id, otherName: 'مغادر', otherImageUrl: '', otherGone: false });
    assert.deepEqual(await seen(app, y, low), { otherId: g.id, otherName: 'مغادر', otherImageUrl: '', otherGone: false });
    assert.equal((await seen(app, g, high)).otherGone, false, 'g reads x as live');

    // g deletes their account the way the app does it: a code to their own number, then DELETE /me with it.
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/me/delete-code', headers: g.headers })).statusCode, 200);
    const done = await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: g.headers, payload: { code: sent.get(G) } });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true }]);
    assert.equal((await owner!.query('SELECT deleted_at IS NOT NULL AS d FROM accounts WHERE id = $1', [g.id])).rows[0].d, true);

    // After: gone, from both sides of the pair; the id is kept (blocking and reporting take it), the name and picture are ''.
    assert.deepEqual(await seen(app, x, high), { otherId: g.id, otherName: '', otherImageUrl: '', otherGone: true }, 'g was the HIGH party');
    assert.deepEqual(await seen(app, y, low), { otherId: g.id, otherName: '', otherImageUrl: '', otherGone: true }, 'g was the LOW party');
    // The owner's answer 3: nobody is TOLD (no notice); the chat itself says so.
    const told = (await owner!.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1)', [[x.id, y.id]])).rows[0].n;
    assert.equal(told, 0, 'no notice to the people g chatted with');
  } finally { await app.close(); }
});

test('G2 not gone: a live account with no name, a suspended account, and the caller\'s own side', async (c) => {
  if (needDb(c)) return; const app = serve();
  try {
    const t1 = await open(app, x, nameless);
    assert.deepEqual(await seen(app, x, t1), { otherId: nameless.id, otherName: '', otherImageUrl: '', otherGone: false }, "'' alone is not gone");
    const t2 = await open(app, x, suspended);
    await owner!.query("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [suspended.id]);
    try {
      assert.equal((await seen(app, x, t2)).otherGone, false, 'a suspended account is not gone');
    } finally { await owner!.query('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [suspended.id]); }
    assert.equal((await seen(app, nameless, t1)).otherGone, false, 'the other side reads the caller as live');
  } finally { await app.close(); }
});

test('G3 every J1 item carries otherGone as a boolean (the response schema names it, so it is not stripped)', async (c) => {
  if (needDb(c)) return; const app = serve();
  try {
    await open(app, x, nameless); await open(app, x, suspended);
    const r = await app.inject({ method: 'GET', url: '/api/v1/chats?limit=50', headers: x.headers });
    assert.equal(r.statusCode, 200, r.body);
    const items = r.json().items as Array<Record<string, unknown>>;
    assert.ok(items.length >= 1, 'x has threads');
    for (const t of items) assert.equal(typeof t.otherGone, 'boolean', `thread ${t.id}`);
  } finally { await app.close(); }
});

test('G4 0443: J5 to a person who has left is 409 conflict other_gone, for words and for a picture; nothing is stored, and J3 says otherGone', async (c) => {
  if (needDb(c)) return; const app = serve();
  let t = '';
  const send = (payload: object) => app.inject({ method: 'POST', url: `/api/v1/chats/${t}/messages`, headers: x.headers, payload });
  const refusal = (r: { statusCode: number; json(): { error: Record<string, unknown> } }) => ({ status: r.statusCode, ...r.json().error });
  try {
    t = await open(app, x, leaver);
    // The control: while they are here, words land.
    const ok = await send({ text: 'مرحبا' });
    assert.equal(ok.statusCode, 200, ok.body);
    // They leave the way the app does it: a code to their own number, then DELETE /me with it.
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/me/delete-code', headers: leaver.headers })).statusCode, 200);
    const done = await app.inject({ method: 'DELETE', url: '/api/v1/me', headers: leaver.headers, payload: { code: sent.get(L) } });
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true }]);

    const stored = async () => (await owner!.query('SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1', [t])).rows[0].n as number;
    const was = await stored();
    assert.deepEqual(refusal(await send({ text: 'هل أنت هنا؟' })), { status: 409, code: 'conflict', reason: 'other_gone' }, 'words');
    // x's own finished chat picture: it would pass every photo check, so the thread is what refuses it.
    const up = (await owner!.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
       VALUES ($1::uuid, 'chat_image', 'chat/' || $1::text || '/' || gen_random_uuid() || '.webp', 'image/webp', 64, now()) RETURNING id`,
      [x.id])).rows[0].id as string;
    assert.deepEqual(refusal(await send({ uploadId: up })), { status: 409, code: 'conflict', reason: 'other_gone' }, 'a picture');
    assert.deepEqual(refusal(await send({ text: 'وهذه', uploadId: up })), { status: 409, code: 'conflict', reason: 'other_gone' }, 'a picture with words');
    assert.equal(await stored(), was, 'nothing stored');
    assert.equal((await seen(app, x, t)).otherGone, true, 'J3 and J1 say otherGone where J5 answered other_gone');
  } finally { await app.close(); }
});
