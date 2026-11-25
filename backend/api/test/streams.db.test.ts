// منصة مقاولون — J7 and K3 over a real socket, against the database (batch 42, migration 0274).
//
// `inject` cannot hold a hijacked stream open, so this file LISTENS on a loopback port and
// reads the response body as the phone would. It proves: the snapshot and the live events;
// the replay after `Last-Event-ID`; that a stream is as live as a request — a session
// revoked mid-stream delivers NOTHING and the response is ENDED, not idle, and a block
// mid-stream ends it too; that a stranger never connects; that the hub is one backend
// however many streams are open; that a token's end is the stream's end (`reauth`); and that a
// row committed between a stream's first read and its hearing the topic still arrives (W14-1).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier, ISSUER, AUDIENCE } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import { openRealtime, type Realtime } from '../src/realtime.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor, type TxPool } from '../../core/src/actor.ts';
import { messageById, messagesAfter, sendMessage } from '../../core/src/chat.ts';
import { notificationById } from '../../core/src/notifications.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, realtime: Realtime | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const A = '+966552180098', B = '+966552180099', STRANGER = '+966552180100';
const PHONES = [A, B, STRANGER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let a: Who, b: Who, stranger: Who;
const failures: string[] = [];
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query("DELETE FROM outbox WHERE (aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))) OR (aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1)))", [PHONES]);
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
    const appUrl = CONN.replace('mokawlon_owner', 'mokawlon_app');
    pool = new pg.Pool({ connectionString: appUrl }); await pool.query('SELECT 1');
    realtime = await openRealtime(appUrl, (r) => failures.push(r));
    await clean();
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    a = await signIn(A, 'أحمد'); b = await signIn(B, 'بدر'); stranger = await signIn(STRANGER, 'غريب');
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await realtime?.close(); await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

/**
 * A listening server on a loopback port, and the base URL. `close` first cancels every reader
 * this file opened: a stream a MUTANT failed to end would otherwise hold the server's close
 * forever (measured — the first mutation round hung the runner instead of going red).
 */
const readers: { cancel(): void }[] = [];
async function listen(pingMs?: number, tx: TxPool = pool!) {
  const app = buildServer({ probes: [], keys: [], auth, tx, db: pool!, realtime: realtime!, streamPingMs: pingMs });
  const base = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, base, close: async () => { for (const r of readers.splice(0)) r.cancel(); await app.close(); } };
}
type Frame = { event: string; id?: string; data: unknown };
/** Reads SSE frames off a fetch body. `next(ms)` resolves the next frame, or `null` if the stream ENDED, or throws on a timeout. */
function frames(res: Response) {
  const reader = res.body!.getReader(); const dec = new TextDecoder();
  let buf = ''; const queue: Frame[] = []; let done = false;
  const pump = (async () => {
    for (;;) {
      const { value, done: d } = await reader.read();
      if (d) { done = true; return; }
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const raw = buf.slice(0, i); buf = buf.slice(i + 2);
        if (raw.startsWith(':') || raw.startsWith('retry:')) continue;
        const f: Frame = { event: 'message', data: null };
        for (const line of raw.split('\n')) {
          if (line.startsWith('event: ')) f.event = line.slice(7);
          else if (line.startsWith('id: ')) f.id = line.slice(4);
          else if (line.startsWith('data: ')) f.data = JSON.parse(line.slice(6));
        }
        queue.push(f);
      }
    }
  })().catch(() => { done = true; });
  const self = {
    async next(ms = 3000): Promise<Frame | null> {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        if (queue.length) return queue.shift()!;
        if (done) return null;
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error(`no frame within ${ms} ms (queue empty, stream ${done ? 'ended' : 'open'})`);
    },
    /** True once the server ended the response. */
    async ended(ms = 3000): Promise<boolean> { const until = Date.now() + ms; while (Date.now() < until) { if (done) return true; await new Promise((r) => setTimeout(r, 20)); } return false; },
    cancel: () => { reader.cancel().catch(() => {}); },
    pump,
  };
  readers.push(self);
  return self;
}
const open = (base: string, who: Who, other: string) => fetch(`${base}/api/v1/chats`, { method: 'POST', headers: { ...who.headers, 'content-type': 'application/json' }, body: JSON.stringify({ otherUserId: other }) }).then((r) => r.json() as Promise<{ id: string }>);
const send = (base: string, who: Who, id: string, text: string) => fetch(`${base}/api/v1/chats/${id}/messages`, { method: 'POST', headers: { ...who.headers, 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
const markRead = (base: string, who: Who, id: string) => fetch(`${base}/api/v1/chats/${id}/read`, { method: 'POST', headers: { ...who.headers, 'content-type': 'application/json' }, body: '{}' });
const stream = (base: string, who: Who, path: string, extra: Record<string, string> = {}) => fetch(`${base}${path}`, { headers: { ...who.headers, accept: 'text/event-stream', ...extra } });
const backends = async () => Number((await owner!.query("SELECT count(*) FROM pg_stat_activity WHERE usename = 'mokawlon_app' AND query ~ 'LISTEN' OR (usename = 'mokawlon_app' AND state = 'idle' AND query = 'LISTEN realtime')")).rows[0].count);
const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;

describe('J7 — a thread, live', () => {
  test('snapshot on connect, then each send and each read-mark as it happens; a stranger and a foreign id are 404', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const { id } = await open(s.base, a, b.id);
      await send(s.base, a, id, 'قبل الاتصال');
      assert.equal((await stream(s.base, stranger, `/api/v1/chats/${id}/stream`)).status, 404);
      assert.equal((await stream(s.base, a, '/api/v1/chats/01890a5d-ac96-774b-bcce-b30209a00999/stream')).status, 404);
      assert.equal((await fetch(`${s.base}/api/v1/chats/${id}/stream`, { headers: APP })).status, 401);
      const res = await stream(s.base, a, `/api/v1/chats/${id}/stream`);
      assert.equal(res.status, 200); assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
      assert.equal(res.headers.get('cache-control'), 'private, no-store');
      const f = frames(res);
      const snap = await f.next(); assert.equal(snap!.event, 'snapshot');
      assert.equal((snap!.data as { messages: { text: string }[] }).messages.at(-1)!.text, 'قبل الاتصال');
      assert.equal(realtime!.size(), 1);
      await send(s.base, b, id, 'مرحبا');
      const m = await f.next(); assert.equal(m!.event, 'message'); assert.equal((m!.data as { text: string; mine: boolean }).text, 'مرحبا'); assert.equal((m!.data as { mine: boolean }).mine, false); assert.ok(m!.id, 'a message frame carries its id for Last-Event-ID');
      await markRead(s.base, b, id);
      const r = await f.next(); assert.deepEqual(r, { event: 'read', data: { by: b.id } });
      // Replay: reconnect after the first message, get only what followed.
      const res2 = await stream(s.base, a, `/api/v1/chats/${id}/stream`, { 'last-event-id': (snap!.data as { messages: { id: string }[] }).messages.at(-1)!.id });
      const f2 = frames(res2); const rep = await f2.next(); assert.equal(rep!.event, 'message'); assert.equal((rep!.data as { text: string }).text, 'مرحبا');
      assert.equal(realtime!.size(), 2);
      f.cancel(); f2.cancel();
      const until = Date.now() + 3000; while (realtime!.size() > 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
      assert.equal(realtime!.size(), 0, 'a closed stream left its subscriber in the hub');
    } finally { await s.close(); }
  });
  // 0520 (F45, the owner's walk of 22 Nov 2026; F45 was NOT reproduced from origin, and the walk's likely cause was F33's keyboard):
  // a deal moving reaches the OPEN room on the stream it already holds, which closes the gaps of the push that also names the
  // conversation (best effort: a cap per recipient, a sixty-a-day ceiling, no permission or token, a read still out). A room that
  // holds its stream is told; a room whose stream dropped is told as it returns, by the app (a `deal` frame has no id to replay).
  test('a deal\'s wake is `event: deal` with no data, once per wake, to each party\'s open stream and to nobody else\'s', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const { id } = await open(s.base, a, b.id);
      const other = (await open(s.base, a, stranger.id)).id;
      const fa = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`)); assert.equal((await fa.next())!.event, 'snapshot');
      const fb = frames(await stream(s.base, b, `/api/v1/chats/${id}/stream`)); assert.equal((await fb.next())!.event, 'snapshot');
      const fo = frames(await stream(s.base, stranger, `/api/v1/chats/${other}/stream`)); assert.equal((await fo.next())!.event, 'snapshot');
      const wake = (conv: string) => owner!.query("SELECT pg_notify('realtime', json_build_object('t','deal','conv',$1::uuid)::text)", [conv]);
      await wake(id);
      assert.deepEqual(await fa.next(), { event: 'deal', data: {} }, 'the publisher\'s open room was not told');
      assert.deepEqual(await fb.next(), { event: 'deal', data: {} }, 'the person named\'s open room was not told');
      // The other conversation's stream hears nothing of this one's deal, and the next frame on these two is the next wake's, not a repeat.
      await wake(id);
      assert.deepEqual(await fa.next(), { event: 'deal', data: {} });
      await assert.rejects(() => fo.next(300), /no frame within/, 'a deal of another conversation woke this one');
      // A message still arrives as a message, after a deal, in order.
      await send(s.base, b, id, 'بعد الصفقة');
      assert.equal((await fb.next())!.event, 'deal');
      assert.equal((await fa.next())!.event, 'message');
      fa.cancel(); fb.cancel(); fo.cancel();
    } finally { await s.close(); }
  });
  test('a deal wake is as live as a request: a block ends the stream and tells nothing, a revoked session ends it too', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const { id } = await open(s.base, a, b.id);
      const wake = () => owner!.query("SELECT pg_notify('realtime', json_build_object('t','deal','conv',$1::uuid)::text)", [id]);
      const fa = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`)); assert.equal((await fa.next())!.event, 'snapshot');
      await wake(); assert.deepEqual(await fa.next(), { event: 'deal', data: {} }, 'CONTROL: the wake arrives before the block');
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [b.id]);
      await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, a.id]); await owner!.query('COMMIT');
      try {
        await wake();
        assert.equal(await fa.next(), null, 'a deal wake crossed a block');
        assert.equal(await fa.ended(), true);
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [b.id]);
        await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [b.id, a.id]); await owner!.query('COMMIT');
      }
      const fb = frames(await stream(s.base, b, `/api/v1/chats/${id}/stream`)); assert.equal((await fb.next())!.event, 'snapshot');
      const sid = await session(b);
      await owner!.query("UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1", [sid]);
      try {
        await wake();
        assert.equal(await fb.next(), null, 'a deal wake was written to a revoked session\'s stream');
        assert.equal(await fb.ended(), true);
      } finally { await owner!.query('UPDATE sessions SET revoked_at = NULL, revoked_reason = NULL WHERE id = $1', [sid]); }
    } finally { await s.close(); }
  });
  test('a REAL deal row written outside ETL mode wakes the chat the deal is shown in, through the database\'s own trigger', async (t) => {
    if (needDb(t)) return; const s = await listen();
    let listingId = '';
    try {
      const { id } = await open(s.base, a, b.id);
      const f = frames(await stream(s.base, b, `/api/v1/chats/${id}/stream`)); assert.equal((await f.next())!.event, 'snapshot');
      await owner!.query('BEGIN');
      try {
        await owner!.query("SELECT set_config('app.role','etl',true)");
        listingId = (await owner!.query(
          `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
           VALUES ($1, $2, 'أسمنت للبيع', 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
          [a.id, `s520-${process.pid}`])).rows[0].id as string;
        await owner!.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/s520.webp')`, [listingId]);
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      await assert.rejects(() => f.next(300), /no frame within/, 'a listing alone woke the chat');
      // The deal row: a plain INSERT as the owner role, which is not ETL mode.
      await owner!.query("INSERT INTO listing_deals (listing_id, owner_id, taker_id, listing_title) VALUES ($1, $2, $3, 'أسمنت للبيع')", [listingId, a.id, b.id]);
      assert.deepEqual(await f.next(), { event: 'deal', data: {} }, 'a deal written in the database did not reach the open stream of its chat');
      f.cancel();
    } finally {
      await s.close();
      if (listingId) {
        await owner!.query('BEGIN');
        try { await owner!.query("SELECT set_config('app.role','etl',true)");
          await owner!.query('DELETE FROM listing_deals WHERE listing_id = $1', [listingId]); await owner!.query('DELETE FROM listings WHERE id = $1', [listingId]); await owner!.query('COMMIT'); }
        catch (e) { await owner!.query('ROLLBACK'); throw e; }
      }
    }
  });
  test('a session revoked mid-stream: the next event delivers NOTHING and the response is ENDED; a block mid-stream ends it too', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const { id } = await open(s.base, a, b.id);
      const res = await stream(s.base, a, `/api/v1/chats/${id}/stream`); const f = frames(res); await f.next();
      const sid = await session(a);
      await owner!.query("UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1", [sid]);
      await send(s.base, b, id, 'بعد الخروج');
      assert.equal(await f.next(), null, 'a frame was written to a revoked session\'s stream');
      assert.equal(await f.ended(), true, 'the stream is quiet but not ended');
      assert.equal(realtime!.size(), 0);
      await owner!.query('UPDATE sessions SET revoked_at = NULL, revoked_reason = NULL WHERE id = $1', [sid]);
      // A block after connect: the pair is closed on every surface, the stream included. (Loaded, 0467: no «تم حظرك» frame.)
      const res2 = await stream(s.base, a, `/api/v1/chats/${id}/stream`); const f2 = frames(res2); await f2.next();
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [b.id]);
      await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, a.id]); await owner!.query('COMMIT');
      try {
        // Nothing can be sent across a block, so wake the topic with a read-mark by the blocker.
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [b.id]);
        await owner!.query("SELECT pg_notify('realtime', json_build_object('t','read','conv',$1::uuid,'by',$2::uuid)::text)", [id, b.id]); await owner!.query('COMMIT');
        assert.equal(await f2.next(), null, 'a frame crossed a block');
        assert.equal(await f2.ended(), true);
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [b.id]);
        await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [b.id, a.id]); await owner!.query('COMMIT');
      }
    } finally { await s.close(); }
  });
});

describe('the keepalive is a re-check (42 fix)', () => {
  test('a session revoked with NO traffic on the topic is closed by the next keepalive, and a block too', async (t) => {
    if (needDb(t)) return; const s = await listen(300);
    try {
      const { id } = await open(s.base, a, b.id);
      const res = await stream(s.base, a, `/api/v1/chats/${id}/stream`); const f = frames(res); await f.next();
      const sid = await session(a);
      await owner!.query("UPDATE sessions SET revoked_at = now(), revoked_reason = 'logout' WHERE id = $1", [sid]);
      // No send, no read-mark: only the keepalive can hear it. c8 measured the old shape open 2.5 s on.
      assert.equal(await f.ended(2500), true, 'a revoked session\'s idle stream stayed open past the keepalive');
      assert.equal(realtime!.size(), 0);
      await owner!.query('UPDATE sessions SET revoked_at = NULL, revoked_reason = NULL WHERE id = $1', [sid]);
      const res2 = await stream(s.base, a, `/api/v1/notifications/stream`); const f2 = frames(res2); await f2.next();
      const res3 = await stream(s.base, a, `/api/v1/chats/${id}/stream`); const f3 = frames(res3); await f3.next();
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [b.id]);
      await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, a.id]); await owner!.query('COMMIT');
      try {
        assert.equal(await f3.ended(2500), true, 'a blocked pair\'s idle thread stream stayed open past the keepalive');
        assert.equal(await f2.ended(1000), false, 'the inbox stream, which a block does not touch, was ended too');
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [b.id]);
        await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [b.id, a.id]); await owner!.query('COMMIT');
      }
    } finally { await s.close(); }
  });
});

describe('K3 — the inbox, live', () => {
  test('unread first, then each row and a fresh badge; somebody else\'s row wakes nothing', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const res = await stream(s.base, a, '/api/v1/notifications/stream'); const f = frames(res);
      assert.deepEqual(await f.next(), { event: 'unread', data: { count: 0, capped: false } });
      await owner!.query("INSERT INTO notifications (account_id, type, title, body) VALUES ($1, 'system', 'لبدر', 'نص')", [b.id]);
      await owner!.query("INSERT INTO notifications (account_id, type, title, body, actor_id) VALUES ($1, 'system', 'لأحمد', 'نص', $2)", [a.id, b.id]);
      const n = await f.next(); assert.equal(n!.event, 'notification'); assert.equal((n!.data as { title: string }).title, 'لأحمد');
      // The stream writes core's row with no schema in the way, so the actor is kept off it in core
      // (a stand-in reviewer's F1, batch J): neither the field nor the actor's id reaches it.
      assert.ok(!('actorId' in (n!.data as object)) && !JSON.stringify(n!.data).includes(b.id), 'the actor reached the stream');
      assert.deepEqual(await f.next(), { event: 'unread', data: { count: 1, capped: false } });
      f.cancel();
    } finally { await s.close(); }
  });

  test('a row whose actor the reader has blocked is not written, only the badge; a row with no actor is (0337)', async (t) => {
    if (needDb(t)) return; const s = await listen();
    const asA = async (sql: string) => {
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [a.id]);
      await owner!.query(sql, [a.id, b.id]); await owner!.query('COMMIT');
    };
    // The block is the setting, not the subject: loaded, so it writes no «تم حظرك» (0467) to wake a stream.
    await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [a.id]);
    await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [a.id, b.id]); await owner!.query('COMMIT');
    try {
      const res = await stream(s.base, a, '/api/v1/notifications/stream'); const f = frames(res);
      // The case above left a's row from b unread; blocked, the badge does not count it.
      assert.deepEqual(await f.next(), { event: 'unread', data: { count: 0, capped: false } });
      await owner!.query("INSERT INTO notifications (account_id, type, title, body, actor_id) VALUES ($1, 'system', 'من محظور', 'نص', $2)", [a.id, b.id]);
      assert.deepEqual(await f.next(), { event: 'unread', data: { count: 0, capped: false } }, 'the blocked actor\'s row was written to the stream');
      await owner!.query("INSERT INTO notifications (account_id, type, title, body) VALUES ($1, 'system', 'من النظام', 'نص')", [a.id]);
      const n = await f.next(); assert.equal(n!.event, 'notification'); assert.equal((n!.data as { title: string }).title, 'من النظام');
      assert.deepEqual(await f.next(), { event: 'unread', data: { count: 1, capped: false } });
      f.cancel();
      // In-process too: the row by its id is none while the block stands.
      const blocked = (await owner!.query("SELECT id FROM notifications WHERE account_id = $1 AND title = 'من محظور'", [a.id])).rows[0].id as string;
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [a.id])).rows[0].id as string;
      assert.equal(await withActor(pool!, { role: 'user', accountId: a.id, sessionId: session }, (tx) => notificationById(tx, blocked)), null);
    } finally {
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','etl',true)", [a.id]);
      await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [a.id, b.id]); await owner!.query('COMMIT');
      await s.close();
    }
  });

  test('W-8i: every `unread` is less the muted types; a row of a muted type is still written; a name outside the enum is a 400', async (t) => {
    if (needDb(t)) return; const s = await listen();
    let row = '';
    try {
      const bad = await stream(s.base, a, '/api/v1/notifications/stream?muted=notAType');
      assert.equal(bad.status, 400); await bad.body?.cancel();
      const plain = frames(await stream(s.base, a, '/api/v1/notifications/stream'));
      const muted = frames(await stream(s.base, a, '/api/v1/notifications/stream?muted=newRating'));
      const p0 = (await plain.next())!.data as { count: number }, m0 = (await muted.next())!.data as { count: number };
      row = (await owner!.query("INSERT INTO notifications (account_id, type, title, body) VALUES ($1, 'newRating', 'تقييم', 'نص') RETURNING id", [a.id])).rows[0].id as string;
      for (const f of [plain, muted]) {
        const n = await f.next(); assert.equal(n!.event, 'notification'); assert.equal((n!.data as { id: string }).id, row, 'the muted type\'s row was not written');
      }
      assert.deepEqual((await plain.next())!.data, { count: p0.count + 1, capped: false }, 'CONTROL: unmuted, it counts');
      assert.deepEqual((await muted.next())!.data, { count: m0.count, capped: false }, 'the muted type was counted');
      plain.cancel(); muted.cancel();
    } finally {
      if (row) await owner!.query('DELETE FROM notifications WHERE id = $1', [row]);
      await s.close();
    }
  });
});

describe('the hub and the clock', () => {
  test('one LISTEN backend however many streams are open', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const before = await backends();
      const opened = await Promise.all([1, 2, 3, 4, 5].map(() => stream(s.base, a, '/api/v1/notifications/stream')));
      const fs = opened.map(frames); for (const f of fs) await f.next();
      assert.equal(realtime!.size(), 5);
      assert.equal(await backends(), before, 'the number of LISTEN backends moved with the number of streams');
      for (const f of fs) f.cancel();
    } finally { await s.close(); }
  });
  test('a stream ends at the token\'s exp with `reauth`', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const token = await new SignJWT({ sid: await session(a) }).setProtectedHeader({ alg: 'RS256', kid: 'k1', typ: 'JWT' })
        .setIssuer(ISSUER).setAudience(AUDIENCE).setSubject(a.id).setIssuedAt().setExpirationTime(Math.floor(Date.now() / 1000) + 2).sign(await importPKCS8(keys.privateKey, 'RS256'));
      const res = await stream(s.base, { id: a.id, headers: { ...APP, authorization: `Bearer ${token}` } }, '/api/v1/notifications/stream');
      const f = frames(res); assert.equal((await f.next())!.event, 'unread');
      assert.deepEqual(await f.next(4000), { event: 'reauth', data: {} });
      assert.equal(await f.ended(), true);
    } finally { await s.close(); }
  });
});

/**
 * W14-1: a pool that, once armed, HOLDS the first transaction to run a query matching `pattern` — before that query
 * (`at: 'query'`) or at its COMMIT (`at: 'commit'`) — until the test lets it go. That is a stream's first read held
 * where the gap between reading the backlog and hearing the topic would be, as wide as the test needs, with no load
 * and no timing. `held()` says the hold caught something: a pattern that no longer matches core's SQL would hold
 * nothing, measure nothing, and pass.
 */
function holding(pattern: RegExp, at: 'query' | 'commit') {
  let armed = false, held = 0;
  let letGo!: () => void; const gate = new Promise<void>((r) => { letGo = r; });
  let caught!: () => void; const reached = new Promise<void>((r) => { caught = r; });
  const tx: TxPool = {
    async connect() {
      const c = await pool!.connect(); let mine = false;
      return {
        async query(sql: string, params?: unknown[]) {
          if (armed && held === 0 && pattern.test(sql)) { mine = true; held = 1; if (at === 'query') { caught(); await gate; } }
          else if (mine && at === 'commit' && sql === 'COMMIT') { caught(); await gate; }
          return c.query(sql, params);
        },
        release: (destroy?: boolean | Error) => c.release(destroy),
      };
    },
  };
  return { tx, reached, arm: () => { armed = true; }, release: () => letGo(), held: () => held };
}
/** Resolves once the hub has broadcast a wake of kind `t` on `topic`: every stream subscribed to it has heard it too. */
function hear(topic: string, t: 'message' | 'notification'): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`the hub broadcast no ${t} on ${topic} within 3 s`)); }, 3000);
    const off = realtime!.subscribe(topic, (w) => { if (w.t === t) { clearTimeout(timer); off(); resolve(); } });
  });
}
const newest = async (conv: string) => (await owner!.query('SELECT id::text FROM messages WHERE conversation_id = $1 ORDER BY id DESC LIMIT 1', [conv])).rows[0].id as string;
const text = (f: Frame | null) => (f?.data as { text?: string } | null)?.text;
async function drained(): Promise<void> {
  const until = Date.now() + 3000; while (realtime!.size() > 0 && Date.now() < until) await new Promise((r) => setTimeout(r, 20));
  assert.equal(realtime!.size(), 0, 'a closed stream left its subscriber in the hub');
}

describe('W14-1 — the first read and the subscription (rev11, the W-14 review)', () => {
  test('J7 replay: a message committed after the replay was read, before the stream could hear it, still arrives', async (t) => {
    if (needDb(t)) return;
    const h = holding(/m\.id > \$2::uuid/, 'commit'); // messagesAfter's own predicate: the replay's read
    const s = await listen(undefined, h.tx);
    try {
      const { id } = await open(s.base, a, b.id);
      await send(s.base, a, id, 'قبل الاتصال');
      h.arm();
      const f = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`, { 'last-event-id': await newest(id) }));
      await h.reached; // the replay is read (nothing after the last id) and its COMMIT waits
      const heard = hear(`conv:${id}`, 'message');
      await send(s.base, b, id, 'في الفجوة');
      await heard; // broadcast while the read's transaction is still open
      h.release();
      const m = await f.next();
      assert.equal(h.held(), 1, 'the hold caught no replay: nothing was measured');
      assert.equal(m!.event, 'message'); assert.equal(text(m), 'في الفجوة', 'the message committed in the gap never arrived');
      f.cancel();
    } finally { await s.close(); await drained(); }
  });
  test('J7 snapshot: the same gap after a fresh connect\'s snapshot', async (t) => {
    if (needDb(t)) return;
    const h = holding(/ORDER BY m\.id DESC LIMIT \$3/, 'commit'); // the snapshot's page of messages
    const s = await listen(undefined, h.tx);
    try {
      const { id } = await open(s.base, a, b.id);
      await send(s.base, a, id, 'قبل اللقطة');
      h.arm();
      const f = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`));
      await h.reached;
      const heard = hear(`conv:${id}`, 'message');
      await send(s.base, b, id, 'بعد اللقطة');
      await heard;
      h.release();
      const snap = await f.next();
      assert.equal(h.held(), 1, 'the hold caught no snapshot: nothing was measured');
      assert.equal(snap!.event, 'snapshot');
      assert.equal((snap!.data as { messages: { text: string }[] }).messages.at(-1)!.text, 'قبل اللقطة');
      const m = await f.next(); assert.equal(m!.event, 'message'); assert.equal(text(m), 'بعد اللقطة', 'the message committed in the gap never arrived');
      f.cancel();
    } finally { await s.close(); await drained(); }
  });
  test('J7: a message heard before the replay was read is written once, by the replay', async (t) => {
    if (needDb(t)) return;
    const h = holding(/m\.id > \$2::uuid/, 'query'); // held BEFORE the replay's read runs: the stream already hears the topic
    const s = await listen(undefined, h.tx);
    try {
      const { id } = await open(s.base, a, b.id);
      await send(s.base, a, id, 'قبل الاتصال');
      h.arm();
      const f = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`, { 'last-event-id': await newest(id) }));
      await h.reached;
      const heard = hear(`conv:${id}`, 'message');
      await send(s.base, b, id, 'قبل القراءة');
      await heard; // its wake waits behind the read, which will carry it too
      h.release();
      const m1 = await f.next(); assert.equal(text(m1), 'قبل القراءة');
      await send(s.base, b, id, 'بعدها');
      const m2 = await f.next(); assert.equal(text(m2), 'بعدها', 'the replayed message was written a second time by its wake');
      assert.equal(h.held(), 1, 'the hold caught no replay: nothing was measured');
      f.cancel();
    } finally { await s.close(); await drained(); }
  });
  test('J7: a message heard before the snapshot was read is written once, in the snapshot', async (t) => {
    if (needDb(t)) return;
    const h = holding(/ORDER BY m\.id DESC LIMIT \$3/, 'query');
    const s = await listen(undefined, h.tx);
    try {
      const { id } = await open(s.base, a, b.id);
      h.arm();
      const f = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`));
      await h.reached;
      const heard = hear(`conv:${id}`, 'message');
      await send(s.base, b, id, 'قبل الصفحة');
      await heard;
      h.release();
      const snap = await f.next(); assert.equal(snap!.event, 'snapshot');
      assert.equal((snap!.data as { messages: { text: string }[] }).messages.at(-1)!.text, 'قبل الصفحة');
      await send(s.base, b, id, 'بعدها');
      const m = await f.next(); assert.equal(text(m), 'بعدها', 'the snapshot\'s message was written a second time by its wake');
      assert.equal(h.held(), 1, 'the hold caught no snapshot: nothing was measured');
      f.cancel();
    } finally { await s.close(); await drained(); }
  });
  test('J7: a replay that fills its 200 ends with `resync` and the stream; asked again from its last, the rest, and no resync', async (t) => {
    if (needDb(t)) return; const s = await listen();
    try {
      const { id } = await open(s.base, a, b.id);
      await send(s.base, a, id, 'قبل الغياب');
      const last = await newest(id);
      await withActor(pool!, { role: 'user', accountId: b.id, sessionId: await session(b) }, async (tx) => {
        for (let i = 0; i < 201; i++) assert.equal((await sendMessage(tx, id, `رقم ${i}`)).outcome, 'sent');
      });
      const f = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`, { 'last-event-id': last }));
      const got: Frame[] = [];
      for (let i = 0; i < 200; i++) { const m = await f.next(); assert.equal(m!.event, 'message', `frame ${i}`); got.push(m!); }
      assert.equal(text(got.at(-1)!), 'رقم 199');
      assert.deepEqual(await f.next(), { event: 'resync', data: {} }, 'a full replay said nothing of what it left out');
      assert.equal(await f.next(), null, 'a full replay left the stream open');
      const f2 = frames(await stream(s.base, a, `/api/v1/chats/${id}/stream`, { 'last-event-id': got.at(-1)!.id! }));
      const rest = await f2.next(); assert.equal(rest!.event, 'message'); assert.equal(text(rest), 'رقم 200');
      await assert.rejects(() => f2.next(500), /no frame within/, 'a replay short of its cap ended with a resync');
      f2.cancel();
    } finally { await s.close(); await drained(); }
  });
  test('K3: a row committed after the badge was read, before the stream could hear it, still arrives, and the badge with it', async (t) => {
    if (needDb(t)) return;
    const h = holding(/notifications_unread_count/, 'commit'); // the first badge's read
    const s = await listen(undefined, h.tx);
    try {
      h.arm();
      const f = frames(await stream(s.base, a, '/api/v1/notifications/stream'));
      await h.reached;
      const heard = hear(`to:${a.id}`, 'notification');
      await owner!.query("INSERT INTO notifications (account_id, type, title, body) VALUES ($1, 'system', 'في الفجوة', 'نص')", [a.id]);
      await heard;
      h.release();
      const first = await f.next();
      assert.equal(h.held(), 1, 'the hold caught no badge: nothing was measured');
      assert.equal(first!.event, 'unread');
      const before = (first!.data as { count: number }).count;
      const n = await f.next(); assert.equal(n!.event, 'notification', 'the row committed in the gap never arrived');
      assert.equal((n!.data as { title: string }).title, 'في الفجوة');
      assert.deepEqual(await f.next(), { event: 'unread', data: { count: before + 1, capped: false } });
      f.cancel();
    } finally { await s.close(); await drained(); }
  });
});
