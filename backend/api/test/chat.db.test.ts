// منصة مقاولون — J1–J6 over HTTP, against the database (batch 40, migration 0273).
//
// What the doors DO is proved in `backend/db/test/0273_a_message_is_sent.test.mjs`. This file
// proves the ROUTES: the party-only reads and their one answer, opening and finding a thread
// either way round, sending and the counters, marking read, the cursors, and the block's open
// refusal on the wire.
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
import { myThreads, threadWithMessages } from '../../core/src/chat.ts';
import { encodeCursor } from '../../core/src/cursor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const A = '+966552180093', B = '+966552180094', STRANGER = '+966552180095';
const PHONES = [A, B, STRANGER];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let a: Who, b: Who, stranger: Who;
const objects = new Map<string, StoredObject>();
const store: ObjectStore = {
  name: 'fake', async delete(k) { objects.delete(k); },
  async move(x, y) { const o = objects.get(x); if (o) { objects.set(y, o); objects.delete(x); } },
  async settle(k) { if (!objects.has(k)) throw new Error('NoSuchKey'); },
  async signPut(key, contentType, bytes) { return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 }; },
  async head(k) { return objects.get(k) ?? null; }, publicUrl: (k) => `https://files.mokawlon.com/${k}`,
};
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role', 'etl', true)"); await owner!.query("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]); await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); await owner!.query('COMMIT'); }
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
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string; issues?: string[] } } }) => ({ status: res.statusCode, ...res.json().error });
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const open = (app: Server, who: Who, other: string, extra: object = {}) => app.inject({ method: 'POST', url: '/api/v1/chats', headers: who.headers, payload: { otherUserId: other, ...extra } });
const list = (app: Server, who: Who, qs = '') => app.inject({ method: 'GET', url: `/api/v1/chats${qs}`, headers: who.headers });
const read = (app: Server, who: Who, id: string) => app.inject({ method: 'GET', url: `/api/v1/chats/${id}`, headers: who.headers });
const older = (app: Server, who: Who, id: string, qs = '') => app.inject({ method: 'GET', url: `/api/v1/chats/${id}/messages${qs}`, headers: who.headers });
const send = (app: Server, who: Who, id: string, text: string) => app.inject({ method: 'POST', url: `/api/v1/chats/${id}/messages`, headers: who.headers, payload: { text } });
const markRead = (app: Server, who: Who, id: string) => app.inject({ method: 'POST', url: `/api/v1/chats/${id}/read`, headers: who.headers, payload: {} });

describe('a thread is opened and read (J1, J2, J3)', () => {
  test('opening either way round finds one thread; each side reads the OTHER\'s name; a stranger reads nothing', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const o = await open(app, a, b.id, { projectSummary: 'ترميم المطبخ' });
      assert.equal(o.statusCode, 200, o.body); assert.equal(o.json().created, true);
      const id = o.json().id as string;
      // J2 names the other party, as J3 names them to the same caller (below); each side the OTHER.
      assert.equal(o.json().otherId, b.id);
      const again = await open(app, b, a.id);
      assert.deepEqual(again.json(), { id, created: false, otherId: a.id });
      assert.deepEqual(refusal(await open(app, a, a.id)), { status: 409, code: 'conflict', reason: 'self' });
      assert.deepEqual(refusal(await open(app, a, NOWHERE)), { status: 404, code: 'not_found' });
      const mineA = (await read(app, a, id)).json();
      assert.deepEqual([mineA.thread.otherId, mineA.thread.otherName, mineA.thread.projectSummary, mineA.thread.unread, mineA.messages], [b.id, 'بدر', 'ترميم المطبخ', 0, []]);
      assert.equal((await read(app, b, id)).json().thread.otherName, 'أحمد');
      assert.deepEqual(refusal(await read(app, stranger, id)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await read(app, a, NOWHERE)), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await older(app, stranger, id)), { status: 404, code: 'not_found' });
      const l = (await list(app, a)).json();
      assert.ok(l.items.some((x: { id: string }) => x.id === id), 'the thread is not in my list');
      assert.equal((await list(app, stranger)).json().items.length, 0);
    } finally { await app.close(); }
  });
});

describe('messages are sent, counted, paged and read (J4, J5, J6)', () => {
  test('a send lands and moves the other side\'s counter; reading clears it; older pages walk back; a stranger is 404; empty is 400', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = (await open(app, a, b.id)).json().id as string;
      const s = await send(app, a, id, ' السلام عليكم ');
      assert.equal(s.statusCode, 200, s.body); assert.ok(s.json().id && s.json().sentAt);
      assert.deepEqual(refusal(await send(app, stranger, id, 'x')), { status: 404, code: 'not_found' });
      assert.deepEqual(refusal(await send(app, a, NOWHERE, 'x')), { status: 404, code: 'not_found' });
      assert.equal((await send(app, a, id, '   ')).statusCode, 400);
      for (let i = 1; i <= 30; i++) assert.equal((await send(app, i % 2 ? b : a, id, `رسالة ${i}`)).statusCode, 200);
      const forB = (await read(app, b, id)).json();
      assert.equal(forB.thread.unread, 16, 'b\'s unread is the sixteen a sent'); assert.equal(forB.thread.lastMessageText, 'رسالة 30'); assert.equal(forB.thread.lastMessageMine, false);
      assert.equal(forB.messages.length, 25); assert.equal(forB.messages[24].text, 'رسالة 30'); assert.equal(forB.messages[0].text, 'رسالة 6');
      assert.equal(forB.messages[24].mine, false, 'message 30 is a\'s'); assert.equal(forB.messages[23].mine, true, 'message 29 is b\'s');
      // Older, before the oldest of that page: the six before it, oldest first, then nothing.
      const page = (await older(app, b, id, `?before=${forB.messages[0].id}&limit=10`)).json();
      assert.deepEqual(page.items.map((m: { text: string }) => m.text), ['السلام عليكم', 'رسالة 1', 'رسالة 2', 'رسالة 3', 'رسالة 4', 'رسالة 5']);
      assert.equal(page.nextCursor, null);
      assert.equal((await older(app, b, id, '?before=not-a-uuid')).statusCode, 400);
      // Read: b's counter to zero, a's untouched.
      assert.equal((await markRead(app, b, id)).statusCode, 204);
      assert.equal((await read(app, b, id)).json().thread.unread, 0);
      assert.equal((await read(app, a, id)).json().thread.unread, 15);
      assert.deepEqual(refusal(await markRead(app, stranger, id)), { status: 404, code: 'not_found' });
      // The list puts a thread with a message the caller has not read first (the owner, 14 Nov 2026: «chats that has unread
      // messages should be on top»), then orders by last activity, and pages by cursor: a's thread with b, fifteen unread,
      // before the one a has just written in, newer and read.
      const id2 = (await open(app, a, stranger.id)).json().id as string;
      await send(app, a, id2, 'مرحبا');
      const l1 = (await list(app, a, '?limit=1')).json();
      assert.equal(l1.items[0].id, id); assert.ok(l1.nextCursor);
      const l2 = (await list(app, a, `?limit=1&cursor=${encodeURIComponent(l1.nextCursor)}`)).json();
      assert.equal(l2.items[0].id, id2); assert.equal(l2.nextCursor, null);
      assert.equal((await list(app, a, '?cursor=garbage')).statusCode, 400);
    } finally { await app.close(); }
  });
  test('a block refuses the send openly on the wire, both directions, and the thread is closed on every surface', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = (await open(app, a, b.id)).json().id as string;
      assert.equal((await send(app, a, id, 'قبل الحجب')).statusCode, 200);
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [b.id]);
      await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, a.id]); await owner!.query('COMMIT');
      try {
        assert.deepEqual(refusal(await send(app, a, id, 'بعد الحجب')), { status: 403, code: 'blocked' });
        assert.deepEqual(refusal(await send(app, b, id, 'بعد الحجب')), { status: 403, code: 'blocked' });
        // Closed on both surfaces (Elsaid, on c8's batch-40 measurement): the list drops it AND the
        // read by id, the older page and the read-mark answer as for no thread — for BOTH parties.
        for (const who of [a, b]) {
          assert.ok(!(await list(app, who)).json().items.some((x: { id: string }) => x.id === id), 'a blocked pair\'s thread is still listed');
          assert.deepEqual(refusal(await read(app, who, id)), { status: 404, code: 'not_found' }, 'a blocked pair\'s thread still opens by id');
          assert.deepEqual(refusal(await older(app, who, id)), { status: 404, code: 'not_found' }, 'a blocked pair\'s older page still serves');
          assert.deepEqual(refusal(await markRead(app, who, id)), { status: 404, code: 'not_found' }, 'a blocked pair\'s thread still marks read');
          // J2 finds the pair's thread (a block is checked on creation only) and names nobody: J3 answers 404 on it.
          assert.deepEqual((await open(app, who, who === a ? b.id : a.id)).json(), { id, created: false, otherId: null },
            'J2 names the other party of a thread the block has closed');
        }
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [b.id]);
        await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [b.id, a.id]); await owner!.query('COMMIT');
      }
      // And the block lifted, the thread and its history are back: nothing was erased.
      assert.ok((await read(app, a, id)).json().messages.some((m: { text: string }) => m.text === 'قبل الحجب'), 'the history did not come back with the block lifted');
    } finally { await app.close(); }
  });
  test('six threads whose last messages sit inside one millisecond, pages of two: all six exactly once, newest first (c8\'s arm, 46b)', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      // Six threads from a to six fresh accounts, one message each, then the six last_message_at
      // set one microsecond apart inside one millisecond — a burst, as messages arrive.
      // Declared in backend/etl/fixtures/known-numbers.txt.
      const BURST = ['+966552180120', '+966552180121', '+966552180122', '+966552180123', '+966552180124', '+966552180125'];
      const ids: string[] = [];
      for (let i = 0; i < 6; i++) {
        const other = (await owner!.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id", [BURST[i], `طرف ${i}`])).rows[0].id as string;
        const id = (await open(app, a, other)).json().id as string; ids.push(id);
        assert.equal((await send(app, a, id, `رسالة ${i}`)).statusCode, 200);
      }
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
      for (let i = 0; i < 6; i++) await owner!.query(`UPDATE conversations SET last_message_at = timestamptz '2026-09-20 07:00:00.123000+00' + ($2::int * interval '1 microsecond') WHERE id = $1`, [ids[i], i + 1]);
      await owner!.query('COMMIT');
      try {
        const seen: string[] = []; let cursor: string | null = null;
        for (let page = 0; page < 20; page++) {
          const res: { items: { id: string }[]; nextCursor: string | null } = (await list(app, a, `?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json();
          for (const x of res.items) if (ids.includes(x.id)) seen.push(x.id);
          cursor = res.nextCursor; if (!cursor) break;
        }
        assert.deepEqual(seen, [...ids].reverse(), 'the walk did not return the six exactly once, newest first');
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.role','etl',true)");
        await owner!.query("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid = $1", [a.id]);
        await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [BURST]); await owner!.query('COMMIT');
      }
    } finally { await app.close(); }
  });
  test('a thread opened and never written is placed by when it was opened, as on Firebase, and a tie with a written one pages once (rev22\'s E5, 0348)', async (t) => {
    if (needDb(t)) return; const app = serve();
    // Five threads of a's, written straight in as the loader writes them, so every time is the test's: the opening,
    // and for two of them a last message. The other parties carry no phone number.
    const AT = (hm: string) => `2026-09-01 ${hm}:00+03`;
    const SHAPE: [opened: string, last: string | null][] = [
      ['10:00', '12:00'],   // 0, written
      ['11:00', null],      // 1, opened as 2's last message came: a tie
      ['09:00', '11:00'],   // 2, written
      ['08:00', null],      // 3, opened before everything
      ['13:00', null],      // 4, opened after everything
    ];
    const ids: string[] = [];
    const etl = async (work: () => Promise<void>) => {
      await owner!.query('BEGIN');
      try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
      catch (e) { await owner!.query('ROLLBACK'); throw e; }
    };
    await etl(async () => {
      await owner!.query("DELETE FROM accounts WHERE legacy_phone LIKE 'j1-e5-%'");
      for (const [i, [opened, last]] of SHAPE.entries()) {
        const other = (await owner!.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`j1-e5-${i}`, `طرف ${i}`])).rows[0].id as string;
        ids.push((await owner!.query(`INSERT INTO conversations (party_low, party_high, created_at, last_message_at)
            VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3, $4) RETURNING id`,
          [a.id, other, AT(opened), last && AT(last)])).rows[0].id as string);
      }
    });
    try {
      // 4 (13:00), 0 (12:00), then 2 and 1 tied at 11:00 — the newer id first, so 2 — and 3 (08:00). Under the old
      // order the three never written came after both written ones, 4 among them: [0, 2, 4, 3, 1].
      const want = [ids[4], ids[0], ids[2], ids[1], ids[3]];
      const whole = (await list(app, a, '?limit=50')).json();
      assert.deepEqual(whole.items.map((x: { id: string }) => x.id).filter((id: string) => ids.includes(id)), want,
        'a never-written thread is not placed by when it was opened');
      const four = whole.items.find((x: { id: string }) => x.id === ids[4]);
      assert.deepEqual([four.lastMessageAt, four.createdAt], [null, '2026-09-01T10:00:00.000Z'], 'J1 serves a never-written thread as before');
      // Pages of one: each exactly once, in that order, across the tie at 11:00.
      const seen: string[] = []; let cursor: string | null = null;
      for (let page = 0; page < 30; page++) {
        const res: { items: { id: string }[]; nextCursor: string | null } = (await list(app, a, `?limit=1${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json();
        for (const x of res.items) if (ids.includes(x.id)) seen.push(x.id);
        cursor = res.nextCursor; if (!cursor) break;
      }
      assert.deepEqual(seen, want, 'the walk did not return the five exactly once, in order');
      // A cursor with no time addressed the NULLS LAST tail, which is gone: refused, not a page of nothing — and refused
      // as every paged route refuses a cursor it did not mint (NIT-2, bad-cursor.db.test.ts), where it was
      // `validation_failed`.
      const tail = refusal(await list(app, a, `?cursor=${encodeCursor(null, null, ids[3])}`));
      assert.deepEqual([tail.status, tail.code], [400, 'bad_cursor']);
    } finally {
      await etl(async () => { await owner!.query("DELETE FROM accounts WHERE legacy_phone LIKE 'j1-e5-%'"); });
      await app.close();
    }
  });
  test('UNREAD FIRST (the owner, 14 Nov 2026: «chats that has unread messages should be on top»): the threads with a message the caller has not read, newest first, then the rest, newest first, whatever their times; pages walk both groups exactly once; a read row\'s cursor minted before the order still reads; a tab keeps the order', async (t) => {
    if (needDb(t)) return; const app = serve();
    // Six threads of a's, written straight in as the loader writes them, so every time and every count is the test's. Their
    // times interleave the two groups, so the order cannot come from the time alone. The other parties carry no phone number.
    const AT = (hm: string) => `2026-09-02 ${hm}:00+03`;
    const SHAPE: [last: string, unread: number][] = [
      ['12:00', 0],   // 0, read, the newest of all
      ['11:00', 2],   // 1, unread
      ['10:00', 0],   // 2, read
      ['09:00', 1],   // 3, unread
      ['08:00', 0],   // 4, read
      ['07:00', 5],   // 5, unread, the oldest of all
    ];
    const ids: string[] = [];
    const etl = async (work: () => Promise<void>) => {
      await owner!.query('BEGIN');
      try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
      catch (e) { await owner!.query('ROLLBACK'); throw e; }
    };
    await etl(async () => {
      await owner!.query("DELETE FROM accounts WHERE legacy_phone LIKE 'j1-unread-%'");
      for (const [i, [last, unread]] of SHAPE.entries()) {
        const other = (await owner!.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`j1-unread-${i}`, `طرف ${i}`])).rows[0].id as string;
        // a's count on a's side of the pair, and the other side's count left at none: the caller's own count decides.
        ids.push((await owner!.query(`INSERT INTO conversations (party_low, party_high, created_at, last_message_at, unread_low, unread_high)
            VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3, $3,
                    CASE WHEN $1::uuid < $2::uuid THEN $4::int ELSE 0 END, CASE WHEN $1::uuid < $2::uuid THEN 0 ELSE $4::int END)
            RETURNING id`, [a.id, other, AT(last), unread])).rows[0].id as string);
      }
    });
    try {
      const want = [ids[1], ids[3], ids[5], ids[0], ids[2], ids[4]];
      const mine = (items: { id: string }[]) => items.map((x) => x.id).filter((id) => ids.includes(id));
      const whole = (await list(app, a, '?limit=50')).json();
      assert.deepEqual(mine(whole.items), want, 'the unread three, newest first, then the read three, newest first');
      assert.deepEqual(whole.items.filter((x: { id: string }) => ids.includes(x.id)).map((x: { unread: number }) => x.unread), [2, 1, 5, 0, 0, 0],
        'CONTROL: J1 sends each thread\'s count as the test wrote it');
      // Pages of one, of two and of three: every thread exactly once, in that order, across the turn from one group to the other.
      for (const size of [1, 2, 3]) {
        const seen: string[] = []; let cursor: string | null = null;
        for (let page = 0; page < 40; page++) {
          const res: { items: { id: string }[]; nextCursor: string | null } = (await list(app, a, `?limit=${size}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)).json();
          seen.push(...mine(res.items));
          cursor = res.nextCursor; if (!cursor) break;
        }
        assert.deepEqual(seen, want, `pages of ${size}`);
      }
      // A read row's cursor as every J1 cursor was minted before the order (its tab's name alone, null for no tab) resumes the
      // read group after that row; an unread row's carries the tab's name and '~u', and an unread row's minted under the old
      // name is a read row's (the group it now names is the read one): it can only skip, never repeat.
      const keyOf = async (id: string) => (await owner!.query('SELECT coalesce(last_message_at, created_at)::text AS k FROM conversations WHERE id = $1', [id])).rows[0].k as string;
      const fromRead = (await list(app, a, `?limit=50&cursor=${encodeURIComponent(encodeCursor(null, await keyOf(ids[0]), ids[0]))}`)).json();
      assert.deepEqual(mine(fromRead.items), [ids[2], ids[4]], 'after the newest read thread: the two older read ones, and no unread one again');
      const fromUnread = (await list(app, a, `?limit=50&cursor=${encodeURIComponent(encodeCursor('j1~u', await keyOf(ids[3]), ids[3]))}`)).json();
      assert.deepEqual(mine(fromUnread.items), [ids[5], ids[0], ids[2], ids[4]], 'after the middle unread thread: the oldest unread, then every read one');
      // A tab keeps the order: «نشطة» (none of these is closed) and «الأشخاص» (none is about a listing).
      for (const qs of ['?state=open&limit=50', '?kind=people&limit=50', '?state=open&kind=people&limit=50']) {
        assert.deepEqual(mine((await list(app, a, qs)).json().items), want, qs);
      }
      // Read, a thread leaves the unread group for its place among the read: a's oldest unread, read, is now the oldest of all.
      assert.equal((await markRead(app, a, ids[5])).statusCode, 204);
      assert.deepEqual(mine((await list(app, a, '?limit=50')).json().items), [ids[1], ids[3], ids[0], ids[2], ids[4], ids[5]]);
    } finally {
      await etl(async () => { await owner!.query("DELETE FROM accounts WHERE legacy_phone LIKE 'j1-unread-%'"); });
      await app.close();
    }
  });
  test('core: the list and the read are empty for a stranger', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = (await open(app, a, b.id)).json().id as string;
      const session = async (who: Who) => (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [who.id])).rows[0].id as string;
      const asStranger = { role: 'user' as const, accountId: stranger.id, sessionId: await session(stranger) };
      assert.ok(!(await withActor(pool!, asStranger, (tx) => myThreads(tx, {}))).items.some((x) => x.id === id), 'a stranger listed somebody else\'s thread');
      assert.equal(await withActor(pool!, asStranger, (tx) => threadWithMessages(tx, id)), null);
    } finally { await app.close(); }
  });
});

describe('a photograph in a message (J5 with an upload, 0364): checked, private, served to a party by a signed GET', () => {
  /** A `kind` upload by `who` through U1, and through U2 unless `finish` is false, with the fake store. */
  async function upload(app: Server, who: Who, kind = 'chat_image', finish = true): Promise<string> {
    const signed = await app.inject({ method: 'POST', url: '/api/v1/uploads/sign', payload: { kind, contentType: 'image/webp', bytes: 64 }, headers: who.headers });
    assert.equal(signed.statusCode, 200, JSON.stringify(signed.json()));
    const id = signed.json().id as string;
    if (!finish) return id;
    const row = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [id])).rows[0];
    objects.set(row.object_key, { bytes: 64, contentType: 'image/webp' });
    const done = await app.inject({ method: 'POST', url: `/api/v1/uploads/${id}/complete`, headers: who.headers });
    assert.equal(done.statusCode, 200, done.body);
    return id;
  }
  const sendPhoto = (app: Server, who: Who, id: string, payload: object) =>
    app.inject({ method: 'POST', url: `/api/v1/chats/${id}/messages`, headers: who.headers, payload });
  const photo = (app: Server, who: Who, path: string) => app.inject({ method: 'GET', url: path, headers: who.headers });
  const SIGNER: ObjectStore = { ...store, async signGet(key, seconds) { return { url: `https://store.test/signed/${key}?ttl=${seconds}`, expiresInSeconds: seconds }; } };

  test('a photo alone and a photo with words land; each side reads the API\'s address, never the key; the address answers a party with a signed GET, a stranger 404, and 503 without a signer', async (t) => {
    if (needDb(t)) return; const app = serve();
    const signing = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store: SIGNER });
    try {
      const id = (await open(app, a, b.id)).json().id as string;
      const [u1, u2] = [await upload(app, a), await upload(app, a)];
      const alone = await sendPhoto(app, a, id, { uploadId: u1 });
      assert.equal(alone.statusCode, 200, alone.body);
      const both = await sendPhoto(app, a, id, { text: 'المطبخ بعد التركيب', uploadId: u2 });
      assert.equal(both.statusCode, 200, both.body);
      const [m1, m2] = [alone.json().id as string, both.json().id as string];
      // The row holds the KEY and the upload; the upload is held (0296), so the sweep never reaches it.
      const rows = (await owner!.query(
        `SELECT m.id, m.image_url = u.object_key AS is_key, m.upload_id, u.held_by FROM messages m JOIN uploads u ON u.id = m.upload_id
          WHERE m.id = ANY($1) ORDER BY m.id`, [[m1, m2]])).rows;
      assert.deepEqual(rows.map((r) => [r.id, r.is_key, r.upload_id, Number(r.held_by)]), [[m1, true, u1, 1], [m2, true, u2, 1]]);
      for (const who of [a, b]) {
        const shown = (await read(app, who, id)).json().messages as Array<{ id: string; text: string; imageUrl: string | null }>;
        const byId = new Map(shown.map((m) => [m.id, m]));
        assert.deepEqual([byId.get(m1)?.text, byId.get(m1)?.imageUrl], ['', `/api/v1/chats/${id}/messages/${m1}/photo`]);
        assert.deepEqual([byId.get(m2)?.text, byId.get(m2)?.imageUrl], ['المطبخ بعد التركيب', `/api/v1/chats/${id}/messages/${m2}/photo`]);
        // GUARD: the store's key is in no answer (`chat/<account>/…`).
        assert.ok(!JSON.stringify(shown).includes('chat/'), 'a read carries the object key');
      }
      // The thread list says a picture was sent, as the app's preview does.
      assert.equal((await read(app, b, id)).json().thread.lastMessageText, 'المطبخ بعد التركيب');
      const key = (await owner!.query('SELECT object_key FROM uploads WHERE id = $1', [u1])).rows[0].object_key as string;
      for (const who of [a, b]) {
        const r = await photo(signing, who, `/api/v1/chats/${id}/messages/${m1}/photo`);
        assert.equal(r.statusCode, 302, r.body);
        assert.equal(r.headers.location, `https://store.test/signed/${key}?ttl=300`);
        assert.equal(r.headers['cache-control'], 'private, no-store');
      }
      assert.deepEqual(refusal(await photo(signing, stranger, `/api/v1/chats/${id}/messages/${m1}/photo`)), { status: 404, code: 'not_found' });
      // A message with no picture has no photo; a message of another thread is not this one's.
      const words = (await send(app, a, id, 'كلام فقط')).json().id as string;
      assert.deepEqual(refusal(await photo(signing, a, `/api/v1/chats/${id}/messages/${words}/photo`)), { status: 404, code: 'not_found' });
      const other = (await open(app, a, stranger.id)).json().id as string;
      assert.deepEqual(refusal(await photo(signing, a, `/api/v1/chats/${other}/messages/${m1}/photo`)), { status: 404, code: 'not_found' });
      // No signer: not a guess.
      assert.deepEqual(refusal(await photo(app, b, `/api/v1/chats/${id}/messages/${m1}/photo`)), { status: 503, code: 'not_configured' });

      // REVIEW-CP, finding 3: A BLOCKED PAIR fetches no photo, either party, and gets them back when it is lifted. Row
      // security already answers a stranger; the open-thread join is what answers a blocked pair, and this is its test.
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [b.id]);
      await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, a.id]); await owner!.query('COMMIT');
      try {
        for (const who of [a, b]) {
          assert.deepEqual(refusal(await photo(signing, who, `/api/v1/chats/${id}/messages/${m1}/photo`)), { status: 404, code: 'not_found' }, 'a blocked pair fetched a photo');
        }
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [b.id]);
        await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [b.id, a.id]); await owner!.query('COMMIT');
      }
      assert.equal((await photo(signing, b, `/api/v1/chats/${id}/messages/${m1}/photo`)).statusCode, 302, 'CONTROL: the block lifted, the photo is back');

      // A MIGRATED picture: no upload, any string a Firestore client wrote. The reads answer it as kept; the photo
      // address is 404 for it, never a redirect to that string (finding 1, the open redirect).
      await owner!.query('BEGIN');
      let migrated = '';
      try {
        await owner!.query("SELECT set_config('app.role','etl',true)");
        migrated = (await owner!.query(
          "INSERT INTO messages (conversation_id, sender_id, text, image_url) VALUES ($1, $2, '', 'https://elsewhere.example/x.webp') RETURNING id",
          [id, a.id])).rows[0].id;
        await owner!.query('COMMIT');
      } catch (e) { await owner!.query('ROLLBACK'); throw e; }
      assert.deepEqual(refusal(await photo(signing, b, `/api/v1/chats/${id}/messages/${migrated}/photo`)), { status: 404, code: 'not_found' }, 'the photo address redirected to a migrated string');
      const kept = ((await read(app, b, id)).json().messages as Array<{ id: string; imageUrl: string | null }>).find((m) => m.id === migrated);
      assert.equal(kept?.imageUrl, 'https://elsewhere.example/x.webp', 'a migrated picture lost the address it kept');

      // A WITHDRAWN message's photo is gone with it (a moderator's takedown sets deleted_at).
      await owner!.query('UPDATE messages SET deleted_at = now() WHERE id = $1', [m2]);
      assert.deepEqual(refusal(await photo(signing, a, `/api/v1/chats/${id}/messages/${m2}/photo`)), { status: 404, code: 'not_found' }, 'a withdrawn message\'s photo is still served');
      assert.equal((await photo(signing, a, `/api/v1/chats/${id}/messages/${m1}/photo`)).statusCode, 302, 'CONTROL: the other photo still is');
    } finally { await signing.close(); await app.close(); }
  });

  test('refused by name: another\'s upload, a public image, an unfinished one, one already sent; a stranger\'s thread is 404 first; a block is 403; nothing is written by a refusal', async (t) => {
    if (needDb(t)) return; const app = serve();
    try {
      const id = (await open(app, a, b.id)).json().id as string;
      const count = async () => Number((await owner!.query('SELECT count(*) FROM messages WHERE conversation_id = $1', [id])).rows[0].count);
      const before = await count();
      const conflict = (reason: string) => ({ status: 409, code: 'conflict', reason });
      assert.deepEqual(refusal(await sendPhoto(app, a, id, { uploadId: await upload(app, b) })), conflict('unknown_photo'), 'b\'s picture, sent by a');
      assert.deepEqual(refusal(await sendPhoto(app, a, id, { uploadId: await upload(app, a, 'public_image') })), conflict('unknown_photo'), 'a public image');
      assert.deepEqual(refusal(await sendPhoto(app, a, id, { uploadId: await upload(app, a, 'chat_image', false) })), conflict('unknown_photo'), 'never finished');
      assert.deepEqual(refusal(await sendPhoto(app, a, id, { uploadId: NOWHERE })), conflict('unknown_photo'), 'no such upload');
      const once = await upload(app, a);
      assert.equal((await sendPhoto(app, a, id, { uploadId: once })).statusCode, 200);
      assert.deepEqual(refusal(await sendPhoto(app, a, id, { uploadId: once })), conflict('already_used'), 'the same picture twice');
      assert.equal(await count(), before + 1, 'a refusal wrote a message');
      // The thread is checked before the picture: a stranger's own good picture on a's thread is 404.
      assert.deepEqual(refusal(await sendPhoto(app, stranger, id, { uploadId: await upload(app, stranger) })), { status: 404, code: 'not_found' });
      // Neither words nor a picture; an id that is not one.
      assert.equal((await sendPhoto(app, a, id, {})).statusCode, 400);
      assert.equal((await sendPhoto(app, a, id, { uploadId: 'not-a-uuid' })).statusCode, 400);
      const fresh = await upload(app, a);
      await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [b.id]);
      await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, a.id]); await owner!.query('COMMIT');
      try {
        assert.deepEqual(refusal(await sendPhoto(app, a, id, { uploadId: fresh })), { status: 403, code: 'blocked' });
        // A bad picture in a blocked thread is still `blocked`, the block asked first (0366; REVIEW-CP, finding 6).
        assert.deepEqual(refusal(await sendPhoto(app, a, id, { uploadId: await upload(app, a, 'public_image') })), { status: 403, code: 'blocked' });
      } finally {
        await owner!.query('BEGIN'); await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [b.id]);
        await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [b.id, a.id]); await owner!.query('COMMIT');
      }
      assert.equal(await count(), before + 1, 'a refused send wrote a message');
      // The block lifted, the picture refused under it is still the sender's to send.
      assert.equal((await sendPhoto(app, a, id, { uploadId: fresh })).statusCode, 200);
    } finally { await app.close(); }
  });
});
