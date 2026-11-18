// منصة مقاولون — the chats page's tabs on the wire (B3a of the closed-chats plan; the owner, 13 Nov 2026: «top two tabs closed and
// opened … each chat is a listing», ~17:20, and «الأشخاص», ~18:38: «if a user chatted another user out of any project good or
// property they have to have a normal chat like any normal chat»).
//
// J1 takes `state` and `kind` (property, listing, request, people); J8 answers a count per tab. Since 14 Nov the page has three
// top tabs (the owner, first-hand: active, completed, closed): «نشطة» 'open', «مكتملة» 'agreed', «مغلقة» 'readOnly', each the
// chat's own mark; and 'closed', both closings, stays for the two-tab build. What this holds:
//  - ONE SET: the three kinds that close are core's and the database CHECK's, read from the catalogue; people is the rest; the
//    page's two closings are the CHECK's two `closed_as` words, read from the catalogue;
//  - THE PARTITION: every thread of the caller is in exactly one kind tab under each state, «الكل» is their union, and each
//    state lists only its own rows; the page's three states partition every chat, and 'closed' is 'agreed' and 'readOnly'
//    together; «الأشخاص» is the general and the sponsored ad's chats, and is empty under every closing;
//  - THE CURSOR: it walks its own tab and no other; another tab's, and the legacy one under a tab, is 400 `bad_cursor`; the
//    legacy call's cursor is what it always was;
//  - THE LEGACY CALL: neither parameter lists what J1 always listed, in its order, closed and people chats included;
//  - J8's TABS: the sums of the caller's per-thread counters by tab, each stopped at 100, a blocked pair in none, `unread` as
//    before (closed chats in it), people 0 under every closing; the page's three add up to the badge's sum.
// The fixture's chats are written straight in, as the loader writes rows, about adverts already in their final state: the
// insert's own trigger (0447's conversations_born_closed) marks the closed ones, as it marks a chat opened through the door.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { CHAT_PAGE_STATES, CHAT_TAB_KINDS, CHAT_TAB_STATES, CLOSABLE_KINDS, CLOSED_AS } from '../../core/src/chat.ts';
import { encodeCursor } from '../../core/src/cursor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// Accounts the way the loader writes them: a legacy tag tells them apart, never a phone.
const TAG = 'b3-tabs-';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let app: ReturnType<typeof buildServer> | null = null;
const who: Record<string, { id: string; headers: Record<string, string> }> = {};
/** The caller C's threads, by name: t<kind><n>. */
const T: Record<string, string> = {};

async function etl<R>(work: () => Promise<R>): Promise<R> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); const out = await work(); await owner!.query('COMMIT'); return out; }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await etl(async () => {
    await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}

// Activity, newest first: AT(0) is the newest minute of the fixture, AT(11) the oldest.
const AT = (n: number): string => `2026-11-01 12:${String(59 - n * 3).padStart(2, '0')}:00+03`;
/** A property in its final state: «مطلوب» (no licence, no photo floor), approved, live unless its deal status says otherwise. */
const property = (by: string, key: string, deal: string): Promise<string> => one(
  `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active, reviewed_at, deal_status, expires_at)
   VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', 'approved', true, now(), $4, now() + interval '60 days') RETURNING id`,
  [by, `${TAG}${process.pid}-${key}`, `عقار ${key}`, deal]);
/** A good, migrated (the photo floor skips those), approved. */
const listing = (by: string, key: string, deal: string): Promise<string> => one(
  `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, is_active, reviewed_at, migrated, deal_status, expires_at)
   VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 'approved', true, now(), true, $4, now() + interval '90 days') RETURNING id`,
  [by, `${TAG}${process.pid}-${key}`, `سلعة ${key}`, deal]);
const request = (by: string, key: string, status: string): Promise<string> => one(
  `INSERT INTO requests (customer_id, slug, details, status, posted_at, published_at, updated_at, reviewed_at)
   VALUES ($1, $2, $3, $4::request_status, now(), now(), now(), now()) RETURNING id`,
  [by, `${TAG}${process.pid}-${key}`, `مشروع ${key}`, status]);
const sponsored = (by: string, key: string): Promise<string> => one(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, price_text, priority, status, reviewed_at, is_active, owner_visible, expires_at)
   VALUES ($1, $2, $3, 'تفاصيل', 'offering', 3, '1000 ريال', 100, 'approved', now(), true, true, now() + interval '30 days') RETURNING id`,
  [by, `${TAG}${process.pid}-${key}`, `إعلان ${key}`]);
/** A thread of `a` and `b` about (kind, advert), its activity at `at`, `unread` on both sides (the caller's is the one read). */
const thread = (a: string, b: string, kind: string | null, advert: string | null, at: string, unread: number): Promise<string> => one(
  `INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, request_id, created_at, last_message_at, unread_low, unread_high)
   VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3, $4, CASE WHEN $3 = 'request' THEN $4::uuid END, $5, $5, $6, $6)
   RETURNING id`, [a, b, kind, advert, at, unread]);
async function one(sql: string, params: unknown[]): Promise<string> { return (await owner!.query(sql, params)).rows[0].id as string; }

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
    await etl(async () => {
      for (const k of ['C', 'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'K', 'S', 'G', 'B']) {
        const id = (await owner!.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + k, `حساب ${k}`])).rows[0].id as string;
        const sid = (await owner!.query(
          `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
           VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`, [id, Buffer.from(TAG + k)])).rows[0].id as string;
        const { token } = await auth.signer.sign({ accountId: id, sessionId: sid });
        who[k] = { id, headers: { ...APP, authorization: `Bearer ${token}` } };
      }
      const c = who.C.id;
      const p1 = await property(who.O1.id, 'p1', 'available');
      const p2 = await property(c, 'p2', 'available');
      const p3 = await property(who.O3.id, 'p3', 'closed');
      const p4 = await property(who.O4.id, 'p4', 'closed');
      // The deal that closed P4, with C: their chat about it is the pair's who agreed.
      await owner!.query(`INSERT INTO property_deals (property_id, owner_id, taker_id, property_title, state, answered_at)
                          VALUES ($1, $2, $3, 'عقار p4', 'confirmed', now())`, [p4, who.O4.id, c]);
      const p5 = await property(who.O5.id, 'p5', 'reserved');
      const l1 = await listing(who.O1.id, 'l1', 'available');
      const l2 = await listing(who.O6.id, 'l2', 'sold');
      const r1 = await request(c, 'r1', 'open');
      const r2 = await request(c, 'r2', 'closed');
      const s1 = await sponsored(who.S.id, 's1');
      T.p1 = await thread(c, who.O1.id, 'property', p1, AT(1), 150);
      T.l1 = await thread(c, who.O1.id, 'listing', l1, AT(2), 1);
      T.p2 = await thread(c, who.O2.id, 'property', p2, AT(3), 2);
      T.r1 = await thread(c, who.K.id, 'request', r1, AT(4), 6);
      T.p3 = await thread(c, who.O3.id, 'property', p3, AT(5), 4);
      T.l2 = await thread(c, who.O6.id, 'listing', l2, AT(6), 5);
      T.p4 = await thread(c, who.O4.id, 'property', p4, AT(7), 3);
      T.r2 = await thread(c, who.K.id, 'request', r2, AT(8), 7);
      T.p5 = await thread(c, who.O5.id, 'property', p5, AT(9), 0);
      T.s1 = await thread(c, who.S.id, 'sponsoredAd', s1, AT(10), 8);
      T.g = await thread(c, who.G.id, null, null, AT(11), 9);
      // The newest of all, and closed by a block: in no tab and no count.
      T.b = await thread(c, who.B.id, null, null, AT(0), 10);
    });
    // B blocks C, as B (blocks takes only the blocker's own row).
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [who.B.id]);
    await owner.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [who.B.id, who.C.id]);
    await owner.query('COMMIT');
    app = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await app?.close(); await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Row = { id: string; advertKind: string | null; closedAt: string | null; closedAs: string | null; unread: number };
type Page = { items: Row[]; nextCursor: string | null };
const qs = (q: Record<string, string | number | undefined>): string => {
  const p = Object.entries(q).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`);
  return p.length > 0 ? `?${p.join('&')}` : '';
};
const get = (k: string, q: Record<string, string | number | undefined> = {}) =>
  app!.inject({ method: 'GET', url: `/api/v1/chats${qs(q)}`, headers: who[k].headers });
/** Every page of a tab, `limit` a page: the rows in order, and the cursors it was walked by. */
async function walk(q: { state?: string; kind?: string }, limit = 2): Promise<{ rows: Row[]; cursors: string[] }> {
  const rows: Row[] = [], cursors: string[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < 40; n++) {
    const res = await get('C', { ...q, limit, cursor });
    assert.equal(res.statusCode, 200, res.body);
    const page = res.json() as Page;
    rows.push(...page.items);
    if (!page.nextCursor) return { rows, cursors };
    cursors.push(page.nextCursor); cursor = page.nextCursor;
  }
  throw new Error('a walk did not end');
}
const ids = (rows: Row[]): string[] => rows.map((r) => r.id);
/** The test's own reading of a kind tab, written out: the three that close are their own, anything else is people. */
const bucket = (advertKind: string | null): string =>
  advertKind === 'property' || advertKind === 'listing' || advertKind === 'request' ? advertKind : 'people';
/** What each tab lists, written from the fixture (never from the code under test): one list, the newest first (the owner,
 *  18 Nov 2026: «everything as it but sort the latest first»). p5, the one with nothing unread for C (its count is 0), sits at
 *  its time among the others: the unread-first order of 14 Nov would have put it last. */
const WANT = (): Record<string, string[]> => {
  const all = ['p1', 'l1', 'p2', 'r1', 'p3', 'l2', 'p4', 'r2', 'p5', 's1', 'g'];
  // How each closed: p4 by the deal with C (the pair who agreed), the other three read-only.
  const agreed = new Set(['p4']), readOnly = new Set(['p3', 'l2', 'r2']);
  const under: Record<string, (n: string) => boolean> = {
    all: () => true,
    open: (n) => !agreed.has(n) && !readOnly.has(n),
    agreed: (n) => agreed.has(n),
    readOnly: (n) => readOnly.has(n),
    closed: (n) => agreed.has(n) || readOnly.has(n),
  };
  const kindOf = (n: string): string => (n[0] === 'p' ? 'property' : n[0] === 'l' ? 'listing' : n[0] === 'r' ? 'request' : 'people');
  const out: Record<string, string[]> = {};
  for (const state of Object.keys(under)) {
    for (const kind of ['all', 'property', 'listing', 'request', 'people']) {
      out[`${state}:${kind}`] = all.filter((n) => under[state](n) && (kind === 'all' || kindOf(n) === kind)).map((n) => T[n]);
    }
  }
  return out;
};
/** A row's own mark, as the test reads the tab it must be under: none is 'open', else its `closedAs`. */
const markOf = (r: Row): string => (r.closedAt === null && r.closedAs === null ? 'open' : String(r.closedAs));

describe('the chats page\'s tabs (J1 state and kind)', () => {
  test('ONE SET: core\'s three kinds that close are the database CHECK\'s three, read from the catalogue; the kind tabs are those and people', async (t) => {
    if (needDb(t)) return;
    const def = (await owner!.query(
      "SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'conversations_people_never_close' AND conrelid = 'conversations'::regclass")).rows[0]?.d as string;
    assert.ok(def, 'the CHECK is not in the catalogue');
    const named = [...def.matchAll(/'([a-zA-Z]+)'::text/g)].map((m) => m[1]);
    assert.ok(named.length > 0, `CONTROL: the definition names no kind: ${def}`);
    assert.deepEqual([...new Set(named)].sort(), [...CLOSABLE_KINDS].sort(), def);
    assert.deepEqual([...CHAT_TAB_KINDS], [...CLOSABLE_KINDS, 'people']);
    assert.deepEqual([...CHAT_TAB_STATES], ['open', 'agreed', 'readOnly', 'closed']);
  });

  test('ONE SET: the page\'s two closings, «مكتملة» and «مغلقة», are the two words the database\'s CHECK lets closed_as hold, read from the catalogue', async (t) => {
    if (needDb(t)) return;
    const def = (await owner!.query(
      "SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'conversations_closed_as' AND conrelid = 'conversations'::regclass")).rows[0]?.d as string;
    assert.ok(def, 'the CHECK is not in the catalogue');
    const named = [...def.matchAll(/'([a-zA-Z]+)'::text/g)].map((m) => m[1]);
    assert.ok(named.length > 0, `CONTROL: the definition names no word: ${def}`);
    assert.deepEqual([...new Set(named)].sort(), [...CLOSED_AS].sort(), def);
    assert.deepEqual([...CHAT_PAGE_STATES], ['open', ...CLOSED_AS]);
  });

  test('CONTROL: the fixture is what the tabs are read against: four of the caller\'s chats closed (one by agreement), seven open, a blocked pair\'s hidden', async (t) => {
    if (needDb(t)) return;
    const marks = (await owner!.query('SELECT id, closed_as FROM conversations WHERE id = ANY($1)', [Object.values(T)])).rows;
    const as = Object.fromEntries(marks.map((r) => [r.id as string, r.closed_as as string | null]));
    assert.deepEqual(Object.fromEntries(Object.entries(T).map(([n, id]) => [n, as[id]])), {
      p1: null, l1: null, p2: null, r1: null, p3: 'readOnly', l2: 'readOnly', p4: 'agreed', r2: 'readOnly', p5: null, s1: null, g: null, b: null,
    });
  });

  test('THE PARTITION: under each state, every chat is in exactly one kind tab, «الكل» is their union, and each row belongs where it is listed', async (t) => {
    if (needDb(t)) return;
    const want = WANT();
    for (const state of [undefined, ...CHAT_TAB_STATES]) {
      const all = ids((await walk({ state })).rows);
      assert.deepEqual(all, want[`${state ?? 'all'}:all`], `«الكل» under ${state ?? 'both states'}`);
      const seen = new Map<string, string>();
      for (const kind of CHAT_TAB_KINDS) {
        const { rows } = await walk({ state, kind });
        assert.deepEqual(ids(rows), want[`${state ?? 'all'}:${kind}`], `${state ?? 'both'}/${kind}`);
        for (const r of rows) {
          assert.equal(bucket(r.advertKind), kind, `a ${r.advertKind} chat listed under ${kind}`);
          if (state === 'closed') assert.notEqual(markOf(r), 'open', `${r.id}: an open chat under closed`);
          else if (state !== undefined) assert.equal(markOf(r), state, `${r.id}: a ${markOf(r)} chat under ${state}`);
          assert.ok(!seen.has(r.id), `${r.id} is under ${seen.get(r.id)} and ${kind}`);
          seen.set(r.id, kind);
        }
      }
      assert.deepEqual([...seen.keys()].sort(), [...all].sort(), `the kind tabs under ${state ?? 'both'} are not «الكل»`);
    }
  });

  test('THE TWO-TAB BUILD\'S STATES list only their own rows: \'open\' the chats not closed, \'closed\' both closings, with how each is closed; together, every chat', async (t) => {
    if (needDb(t)) return;
    const open = (await walk({ state: 'open' })).rows, closed = (await walk({ state: 'closed' })).rows;
    assert.ok(open.length > 0 && closed.length > 0, 'CONTROL: both states hold chats');
    for (const r of open) assert.deepEqual([r.closedAt, r.closedAs], [null, null], r.id);
    for (const r of closed) assert.ok(r.closedAt !== null && (r.closedAs === 'agreed' || r.closedAs === 'readOnly'), JSON.stringify(r));
    assert.equal(closed.find((r) => r.id === T.p4)?.closedAs, 'agreed', 'the pair who agreed');
    assert.equal(closed.find((r) => r.id === T.p3)?.closedAs, 'readOnly');
    const both = ids((await walk({})).rows);
    assert.deepEqual([...ids(open), ...ids(closed)].sort(), [...both].sort());
  });

  test('THE THREE TABS: «نشطة» the chats not closed, «مكتملة» the pair who agreed, «مغلقة» everyone else\'s; no chat in two, every chat in one; «مغلقة» of the two-tab build is the last two together', async (t) => {
    if (needDb(t)) return;
    const page: Record<string, Row[]> = {};
    for (const state of CHAT_PAGE_STATES) page[state] = (await walk({ state })).rows;
    // Written from the fixture: the deal with C closed p4; p3, l2 and r2 closed for C as someone else's.
    assert.deepEqual(ids(page.agreed), [T.p4]);
    assert.deepEqual(ids(page.readOnly), [T.p3, T.l2, T.r2]);
    assert.deepEqual(ids(page.open), [T.p1, T.l1, T.p2, T.r1, T.p5, T.s1, T.g], 'newest first: p5, read, at its time');
    for (const r of page.agreed) assert.equal(r.closedAs, 'agreed', r.id);
    for (const r of page.readOnly) assert.equal(r.closedAs, 'readOnly', r.id);
    const every = [...ids(page.open), ...ids(page.agreed), ...ids(page.readOnly)];
    assert.equal(new Set(every).size, every.length, 'a chat under two of the three');
    assert.deepEqual([...every].sort(), [...ids((await walk({})).rows)].sort(), 'the three are not every chat');
    // The two-tab build's «مغلقة»: both closings, in the list's own order.
    assert.deepEqual(ids((await walk({ state: 'closed' })).rows), [T.p3, T.l2, T.p4, T.r2]);
    // And by kind: the agreed property under «مكتملة» «العقارات», none of its other chips.
    assert.deepEqual(ids((await walk({ state: 'agreed', kind: 'property' })).rows), [T.p4]);
    for (const kind of ['listing', 'request', 'people']) assert.deepEqual(ids((await walk({ state: 'agreed', kind })).rows), [], kind);
    assert.deepEqual(ids((await walk({ state: 'readOnly', kind: 'property' })).rows), [T.p3]);
  });

  test('«الأشخاص» is exactly the general chat and the sponsored ad\'s, and under every closing it is empty, as a page', async (t) => {
    if (needDb(t)) return;
    assert.deepEqual(ids((await walk({ kind: 'people' })).rows), [T.s1, T.g]);
    assert.deepEqual(ids((await walk({ state: 'open', kind: 'people' })).rows), [T.s1, T.g]);
    for (const state of ['closed', 'agreed', 'readOnly']) {
      const res = await get('C', { state, kind: 'people' });
      assert.equal(res.statusCode, 200, res.body);
      assert.deepEqual(res.json(), { items: [], nextCursor: null }, state);
    }
  });

  test('THE CURSOR walks its own tab: pages of two through five property chats, each once, in order, and nothing of another tab', async (t) => {
    if (needDb(t)) return;
    const { rows, cursors } = await walk({ kind: 'property' }, 2);
    assert.deepEqual(ids(rows), [T.p1, T.p2, T.p3, T.p4, T.p5]);
    assert.equal(cursors.length, 2, 'five rows by two is three pages');
    // The tab is in the cursor's own sort slot, so it is the cursor that says where it came from: the tab's name alone (one
    // list, newest first: no «~u» group is minted any more).
    for (const c of cursors) assert.equal(JSON.parse(Buffer.from(c, 'base64url').toString('utf8'))[0], 'j1:all:property');
    const closed = await walk({ state: 'closed', kind: 'property' }, 1);
    assert.deepEqual(ids(closed.rows), [T.p3, T.p4]);
    assert.equal(JSON.parse(Buffer.from(closed.cursors[0], 'base64url').toString('utf8'))[0], 'j1:closed:property');
    // «مغلقة» of the three tabs pages by its own name, one row a page.
    const readOnly = await walk({ state: 'readOnly' }, 1);
    assert.deepEqual(ids(readOnly.rows), [T.p3, T.l2, T.r2]);
    assert.equal(readOnly.cursors.length, 2, 'three rows by one is three pages');
    for (const c of readOnly.cursors) assert.equal(JSON.parse(Buffer.from(c, 'base64url').toString('utf8'))[0], 'j1:readOnly:all');
  });

  test('ANOTHER TAB\'S CURSOR is 400 `bad_cursor`, the legacy one under a tab too; the legacy cursor still reads with no tab', async (t) => {
    if (needDb(t)) return;
    const refused = async (q: Record<string, string | number | undefined>, why: string) => {
      const res = await get('C', q);
      assert.equal(res.statusCode, 400, `${why}: ${res.body}`);
      assert.equal(res.json().error.code, 'bad_cursor', why);
    };
    const property = (await walk({ kind: 'property' })).cursors[0];
    const legacy = (await walk({})).cursors[0];
    const openPeople = (await walk({ state: 'open', kind: 'people' }, 1)).cursors[0];
    await refused({ kind: 'listing', cursor: property }, 'a property cursor under listing');
    await refused({ state: 'open', kind: 'property', cursor: property }, 'a cursor of property in both states under open property');
    await refused({ cursor: property }, 'a tab\'s cursor with no tab');
    await refused({ kind: 'property', cursor: legacy }, 'the legacy cursor under a tab');
    await refused({ state: 'closed', kind: 'people', cursor: openPeople }, 'open people\'s cursor under closed people');
    // The three tabs' cursors are each their own, and the two-tab build's «مغلقة» is not «مغلقة» of the three.
    const readOnly = (await walk({ state: 'readOnly' }, 1)).cursors[0];
    const closedAll = (await walk({ state: 'closed' }, 1)).cursors[0];
    await refused({ state: 'agreed', cursor: readOnly }, 'a readOnly cursor under agreed');
    await refused({ state: 'closed', cursor: readOnly }, 'a readOnly cursor under the two-tab closed');
    await refused({ state: 'readOnly', cursor: closedAll }, 'the two-tab closed cursor under readOnly');
    const next = await get('C', { state: 'readOnly', limit: 1, cursor: readOnly });
    assert.equal(next.statusCode, 200, next.body);
    assert.deepEqual(ids(next.json().items), [T.l2], 'CONTROL: the readOnly cursor reads in its own tab');
    // A cursor no route mints, of every tab's shape, under its own tab's name but the key of no instant: refused before the
    // database (cursor-instant.test.ts holds every key; this is the route's answer).
    await refused({ kind: 'people', cursor: encodeCursor('j1:all:people', '2026-02-30 00:00:00+03', T.g) }, 'no instant');
    // The call with no tab mints the name it always had, none, read by the call with no tab.
    assert.equal(JSON.parse(Buffer.from(legacy, 'base64url').toString('utf8'))[0], null);
    const res = await get('C', { limit: 2, cursor: legacy });
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(ids(res.json().items), [T.p2, T.r1]);
    // And a cursor of that name minted by hand after p1 reads on from p1, in the one list.
    const key = (await owner!.query('SELECT coalesce(last_message_at, created_at)::text AS k FROM conversations WHERE id = $1', [T.p1])).rows[0].k as string;
    const old = await get('C', { limit: 5, cursor: encodeCursor(null, key, T.p1) });
    assert.equal(old.statusCode, 200, old.body);
    assert.deepEqual(ids(old.json().items), [T.l1, T.p2, T.r1, T.p3, T.l2]);
    // And a «j1~u» cursor, minted under the unread-first order of 14 Nov from an unread row (r1), still reads: after r1.
    const rKey = (await owner!.query('SELECT coalesce(last_message_at, created_at)::text AS k FROM conversations WHERE id = $1', [T.r1])).rows[0].k as string;
    const oldU = await get('C', { limit: 2, cursor: encodeCursor('j1~u', rKey, T.r1) });
    assert.equal(oldU.statusCode, 200, oldU.body);
    assert.deepEqual(ids(oldU.json().items), [T.p3, T.l2]);
    // And its own tab's cursor reads in that tab.
    const again = await get('C', { kind: 'property', limit: 2, cursor: property });
    assert.deepEqual(ids(again.json().items), [T.p3, T.p4]);
  });

  test('THE LEGACY CALL (no state, no kind) lists what J1 listed before the tabs: every chat, closed and people ones too, in its order, newest first', async (t) => {
    if (needDb(t)) return;
    // The query J1 ran before the tabs (core/src/chat.ts at 4dcf5014), as the caller: the order and the set to hold the call to.
    const client = await pool!.connect();
    let before: string[] = [];
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who.C.id]);
      before = (await client.query(
        `SELECT t.id FROM chat_threads_open t
          WHERE ($1::uuid IS NULL OR (coalesce(t.last_message_at, t.created_at), t.id) < ($2::timestamptz, $1::uuid))
          ORDER BY coalesce(t.last_message_at, t.created_at) DESC, t.id DESC
          LIMIT $3`, [null, null, 100])).rows.map((r) => r.id as string);
    } finally { await client.query('ROLLBACK'); client.release(); }
    assert.equal(before.length, 11, 'CONTROL: the caller\'s eleven chats, the blocked pair\'s not among them');
    const { rows } = await walk({}, 3);
    // That set, in that order: newest first (the owner, 18 Nov 2026), so the unread-first order's lift of 14 Nov is gone.
    assert.deepEqual(ids(rows), before);
    assert.ok(rows.some((r) => r.closedAt !== null) && rows.some((r) => bucket(r.advertKind) === 'people'),
      'the call with no tab must list closed and people chats');
    // The fields it always sent, and the four the closed-chats batches add (closedAt, closedAs; the card's about and person).
    const first = (await get('C', { limit: 1 })).json().items[0] as Record<string, unknown>;
    assert.deepEqual(Object.keys(first).sort(), ['about', 'advertId', 'advertKind', 'closedAs', 'closedAt', 'createdAt', 'id', 'lastMessageAt',
      'lastMessageMine', 'lastMessageText', 'otherGone', 'otherId', 'otherImageUrl', 'otherName', 'person', 'projectSummary', 'requestId', 'unread']);
  });

  test('a state or a kind the route does not know is 400, and so is any other field: the querystring is closed', async (t) => {
    if (needDb(t)) return;
    const asked: Record<string, string>[] = [{ state: 'all' }, { state: 'readonly' }, { state: 'completed' }, { state: 'active' },
      { kind: 'sponsoredAd' }, { kind: 'general' }, { kind: 'PEOPLE' }, { tab: 'open' }];
    for (const q of asked) {
      const res = await get('C', q);
      assert.equal(res.statusCode, 400, `${JSON.stringify(q)}: ${res.body}`);
    }
  });
});

describe('J8\'s tabs: the number on each tab of the chats page', () => {
  const tabs = async (k = 'C') => {
    const res = await app!.inject({ method: 'GET', url: '/api/v1/chats/unread', headers: who[k].headers });
    assert.equal(res.statusCode, 200, res.body);
    return res.json() as { unread: number; tabs: Record<string, Record<string, number>> };
  };
  /** A tab's sum, from J1's own rows: what the tab lists, and each row's unread. */
  const listed = async (state: string, kind?: string) => (await walk({ state, kind }, 50)).rows.reduce((n, r) => n + r.unread, 0);

  test('each tab is the sum of its chats\' unread, stopped at 100; «الكل» sums its four kinds; «مغلقة» has no people; the badge is as before', async (t) => {
    if (needDb(t)) return;
    // From the fixture: open property 150 + 2 + 0 (stopped at 100), listing 1, request 6, people 8 + 9; agreed property 3 (p4);
    // read-only property 4, listing 5, request 7; closed, both closings, property 4 + 3, listing 5, request 7; the blocked pair's
    // 10 in none. Every number written out, none read from the code.
    assert.deepEqual(await tabs(), {
      unread: 100,
      tabs: { open: { all: 100, property: 100, listing: 1, request: 6, people: 17 },
              agreed: { all: 3, property: 3, listing: 0, request: 0, people: 0 },
              readOnly: { all: 16, property: 4, listing: 5, request: 7, people: 0 },
              closed: { all: 19, property: 7, listing: 5, request: 7, people: 0 } },
    });
    // The same sums from the list itself, tab by tab, under the cap.
    for (const state of CHAT_TAB_STATES) {
      const got = (await tabs()).tabs[state];
      assert.equal(got.all, Math.min(100, await listed(state)), `${state}/all`);
      for (const kind of CHAT_TAB_KINDS) assert.equal(got[kind], Math.min(100, await listed(state, kind)), `${state}/${kind}`);
    }
  });

  test('under the cap every number is exact, and the badge still counts the closed chats (the pair who agreed write there)', async (t) => {
    if (needDb(t)) return;
    await owner!.query('UPDATE conversations SET unread_low = 50, unread_high = 50 WHERE id = $1', [T.p1]);
    try {
      const got = await tabs();
      assert.deepEqual(got, {
        unread: 95,
        tabs: { open: { all: 76, property: 52, listing: 1, request: 6, people: 17 },
                agreed: { all: 3, property: 3, listing: 0, request: 0, people: 0 },
                readOnly: { all: 16, property: 4, listing: 5, request: 7, people: 0 },
                closed: { all: 19, property: 7, listing: 5, request: 7, people: 0 } },
      });
      // The page's three tabs share the badge's messages out, none twice: 76 + 3 + 16 = 95; and the two-tab «مغلقة» is the
      // last two: 3 + 16 = 19.
      assert.equal(got.tabs.open.all + got.tabs.agreed.all + got.tabs.readOnly.all, got.unread);
      assert.equal(got.tabs.agreed.all + got.tabs.readOnly.all, got.tabs.closed.all);
    } finally { await owner!.query('UPDATE conversations SET unread_low = 150, unread_high = 150 WHERE id = $1', [T.p1]); }
  });

  test('another account\'s counts are its own: the other side of the same chats reads its own counters, and a stranger reads zeros', async (t) => {
    if (needDb(t)) return;
    // K is the other side of C's two project chats (6 and 7 on K's side too: the fixture writes both counters).
    assert.deepEqual(await tabs('K'), {
      unread: 13,
      tabs: { open: { all: 6, property: 0, listing: 0, request: 6, people: 0 },
              agreed: { all: 0, property: 0, listing: 0, request: 0, people: 0 },
              readOnly: { all: 7, property: 0, listing: 0, request: 7, people: 0 },
              closed: { all: 7, property: 0, listing: 0, request: 7, people: 0 } },
    });
    const zero = { all: 0, property: 0, listing: 0, request: 0, people: 0 };
    assert.deepEqual(await tabs('O2'), { unread: 2, tabs: { open: { ...zero, all: 2, property: 2 }, agreed: zero, readOnly: zero, closed: zero } });
    // O4, the other half of the deal that closed p4: the same chat is «مكتملة» on their side too.
    assert.deepEqual((await tabs('O4')).tabs.agreed, { ...zero, all: 3, property: 3 });
  });

  test('the blocked pair is in no tab and no count; lifted, it is in «الأشخاص» and in the numbers (the CONTROL that it was hidden, not absent)', async (t) => {
    if (needDb(t)) return;
    assert.ok(!(await walk({})).rows.some((r) => r.id === T.b), 'the blocked pair\'s chat is listed');
    await owner!.query('BEGIN');
    await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [who.B.id]);
    await owner!.query('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [who.B.id, who.C.id]);
    await owner!.query('COMMIT');
    await owner!.query('UPDATE conversations SET unread_low = 50, unread_high = 50 WHERE id = $1', [T.p1]);
    try {
      assert.deepEqual(ids((await walk({ kind: 'people' })).rows), [T.b, T.s1, T.g], 'lifted, the chat is a people chat again');
      const got = await tabs();
      assert.deepEqual([got.unread, got.tabs.open.people, got.tabs.open.all], [100, 27, 86]);
    } finally {
      await owner!.query('UPDATE conversations SET unread_low = 150, unread_high = 150 WHERE id = $1', [T.p1]);
      await owner!.query('BEGIN');
      await owner!.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [who.B.id]);
      await owner!.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [who.B.id, who.C.id]);
      await owner!.query('COMMIT');
    }
  });
});
