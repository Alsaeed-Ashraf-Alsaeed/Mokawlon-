// منصة مقاولون — the chats tab's red number (owner, 10 Nov 2026: "chats tab has to show the numner of the unread
// meesseages in red"). GET /api/v1/chats/unread → { unread }: the caller's unread messages across their open threads.
//
// What this holds:
//  - it is the SUM of the per-thread counters the server maintains, so two threads add up, a message you sent is not
//    unread to you, and reading a thread takes its share off;
//  - it reads the same view the list does: a thread a block has closed is not in the number, as it is not in the list;
//  - it stops at 100 (the badge reads «99+»), so a backlog of thousands costs and says the same as a hundred;
//  - it is yours alone: a stranger's is zero, and signed out is a 401.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const TAG = 'q11-unread-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let app: ReturnType<typeof buildServer> | null = null;
const who: Record<string, { id: string; headers: Record<string, string> }> = {};

async function clean(): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role','etl',true)");
    await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null, sender: { name: 'capture', send: async () => {} }, siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    // Accounts the way the loader writes them (app.role etl): a sign-up insists on a number it can prove, and these
    // four have none, by design — a legacy tag tells them apart, never a phone.
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role','etl',true)");
    for (const k of ['A', 'B', 'C', 'D']) {
      const id = (await owner.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id", [TAG + k, `حساب ${k}`])).rows[0].id as string;
      const sid = (await owner.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
      const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
      who[k] = { id, headers: { ...APP, authorization: `Bearer ${token}` } };
    }
    await owner.query('COMMIT');
    app = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await app?.close(); await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

const unread = async (k: string): Promise<number> => {
  const res = await app!.inject({ method: 'GET', url: '/api/v1/chats/unread', headers: who[k].headers });
  assert.equal(res.statusCode, 200, res.body);
  const body = res.json() as { unread: number };
  // The number, and since the chats page's tabs (13 Nov 2026) the count per tab (chat-tabs.db.test.ts holds those).
  assert.deepEqual(Object.keys(body), ['unread', 'tabs'], 'the answer is the number and the tabs\' numbers, nothing else');
  return body.unread;
};
const open = async (from: string, to: string): Promise<string> => {
  const res = await app!.inject({ method: 'POST', url: '/api/v1/chats', headers: who[from].headers, payload: { otherUserId: who[to].id } });
  assert.equal(res.statusCode, 200, res.body);
  return (res.json() as { id: string }).id;
};
const say = async (from: string, thread: string, text: string): Promise<void> => {
  const res = await app!.inject({ method: 'POST', url: `/api/v1/chats/${thread}/messages`, headers: who[from].headers, payload: { text } });
  assert.equal(res.statusCode, 200, res.body);
};

describe('the chats tab\'s unread total', () => {
  let ab = '', ac = '';

  test('CONTROL: nobody has written yet, so everybody is at zero', async (t) => {
    if (needDb(t)) return;
    for (const k of ['A', 'B', 'C', 'D']) assert.equal(await unread(k), 0, k);
  });

  test('what B writes is A\'s unread, not B\'s; two threads add up', async (t) => {
    if (needDb(t)) return;
    ab = await open('B', 'A');
    for (const m of ['مرحبا', 'هل الإعلان متاح؟', 'أنتظر ردك']) await say('B', ab, m);
    assert.equal(await unread('A'), 3);
    assert.equal(await unread('B'), 0, 'a message you sent is not unread to you');
    ac = await open('C', 'A');
    await say('C', ac, 'السلام عليكم'); await say('C', ac, 'كم السعر؟');
    assert.equal(await unread('A'), 5, '3 from B and 2 from C');
    assert.equal(await unread('D'), 0, 'a stranger to both threads has none');
  });

  test('reading a thread takes its share off, and only its share', async (t) => {
    if (needDb(t)) return;
    const res = await app!.inject({ method: 'POST', url: `/api/v1/chats/${ab}/read`, headers: who.A.headers });
    assert.equal(res.statusCode, 204, res.body);
    assert.equal(await unread('A'), 2, 'the thread with C is still unread');
  });

  test('a reply lands in the other direction', async (t) => {
    if (needDb(t)) return;
    await say('A', ac, 'وعليكم السلام');
    assert.equal(await unread('C'), 1);
    assert.equal(await unread('A'), 2, 'A\'s own reply changes nothing for A');
  });

  test('past a hundred the number stops at a hundred', async (t) => {
    if (needDb(t)) return;
    await owner!.query('UPDATE conversations SET unread_low = 5000, unread_high = 5000 WHERE id = $1', [ac]);
    assert.equal(await unread('A'), 100);
    assert.equal(await unread('C'), 100);
    await owner!.query('UPDATE conversations SET unread_low = 40, unread_high = 40 WHERE id = $1', [ac]);
    assert.equal(await unread('A'), 40, 'under the cap it is exact');
    await owner!.query('UPDATE conversations SET unread_low = 99, unread_high = 99 WHERE id = $1', [ab]);
    assert.equal(await unread('A'), 100, 'the sum is capped, not each thread');
    await owner!.query('UPDATE conversations SET unread_low = 0, unread_high = 0 WHERE id = $1', [ab]);
    await owner!.query('UPDATE conversations SET unread_low = 40, unread_high = 40 WHERE id = $1', [ac]);
  });

  test('a thread a block has closed is not in the number, as it is not in the list', async (t) => {
    if (needDb(t)) return;
    assert.equal(await unread('A'), 40);
    const block = await app!.inject({ method: 'PUT', url: `/api/v1/me/blocked/${who.C.id}`, headers: who.A.headers });
    assert.ok(block.statusCode === 200 || block.statusCode === 204, block.body);
    const list = (await app!.inject({ method: 'GET', url: '/api/v1/chats', headers: who.A.headers })).json() as { items: Array<{ id: string }> };
    assert.ok(!list.items.some((i) => i.id === ac), 'CONTROL: the list no longer shows the closed thread');
    assert.equal(await unread('A'), 0, 'and neither does the number');
    assert.equal(await unread('C'), 0, 'for the blocked side as well');
  });

  test('signed out is a 401', async (t) => {
    if (needDb(t)) return;
    const res = await app!.inject({ method: 'GET', url: '/api/v1/chats/unread', headers: APP });
    assert.equal(res.statusCode, 401);
  });

  test('the total is a SUM of the maintained counters over the open view, capped, never a count of messages', () => {
    // A sum and a count over the messages answer the same on a fixture this small; the cost is the claim. Pinned at
    // its source (README: a comment made falsifiable).
    // Since the tabs, J8's one pass is chatUnreadTabs: the caller's own counter of each thread, summed per tab by a FILTER, over
    // the open view, each number stopped at the cap; chatUnread is that pass's `unread`.
    const src = readFileSync(new URL('../../core/src/chat.ts', import.meta.url), 'utf8');
    const from = src.indexOf('export async function chatUnreadTabs(');
    assert.ok(from > 0, 'CONTROL: chatUnreadTabs is in core');
    const pass = src.slice(from, src.indexOf('\n/**', from));
    assert.match(pass, /SELECT coalesce\(sum\(s\.u\), 0\) AS n,/);
    assert.match(pass, /FROM \(SELECT CASE WHEN t\.party_low = app_account_id\(\) THEN t\.unread_low ELSE t\.unread_high END AS u,/);
    assert.match(pass, /FROM chat_threads_open t\) s`/);
    assert.match(pass, /coalesce\(sum\(s\.u\) FILTER \(WHERE \$\{filter\}\), 0\)/);
    assert.match(src, /export const CHAT_UNREAD_CAP = 100;/);
    assert.match(pass, /const cap = \(v: unknown\): number => Math\.min\(Number\(v \?\? 0\), CHAT_UNREAD_CAP\);/);
    assert.match(src, /export async function chatUnread\(tx: Queryer\): Promise<number> \{\n {2}return \(await chatUnreadTabs\(tx\)\)\.unread;/);
    assert.doesNotMatch(pass, /count\(/, 'a count over messages or threads');
  });
});
