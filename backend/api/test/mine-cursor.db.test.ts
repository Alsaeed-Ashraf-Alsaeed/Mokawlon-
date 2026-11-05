// منصة مقاولون — MINE-CURSOR: the owner's own lists, G12, H9, I8 and D9, paged by cursor.ts's keyset cursor.
//
// Each list had a ceiling of fifty and no cursor, so an owner's rows past the fiftieth were reachable nowhere, on
// either front end. This pages each route's own SQL over HTTP, as the owner, and asserts a PARTITION: every one of
// the owner's rows once, in the list's order, and nobody else's — through a tie of equal stored keys and a pair of
// keys one microsecond apart, which a JS Date reads as one (cursor.ts's header: a cursor minted from the display
// value asks for rows below a value under the pair, and the pair's second row is never read).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import type { ObjectStore } from '../src/object-store.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { encodeCursor } from '../../core/src/cursor.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const OWNER = '+966552190101';
const STRANGER = '+966552190102';
const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
const sent = new Map<string, string>();
let auth: AuthDeps;
const who: Record<'owner' | 'stranger', { id: string; headers: Record<string, string> }> = {} as never;
let city = 0, region = 0;
const store: ObjectStore = {
  name: 'fake',
  async delete() {}, async move() {}, async settle() {}, async head() { return null; },
  async signPut(key, contentType, bytes) {
    return { url: `https://store.test/${key}`, headers: { 'content-type': contentType, 'content-length': String(bytes) }, expiresInSeconds: 600 };
  },
  publicUrl: (key) => `https://files.mokawlon.com/${key}`,
};

// Seven rows each: three at one stored instant, two one microsecond apart, two plain. Pages of two put a boundary
// inside the tie and another between the pair. The stranger has a row at each of the same instants, and the owner a
// deleted one inside the tie, so neither may appear.
const AT = [
  '2026-10-01 10:00:00.123456+00', '2026-10-01 10:00:00.123456+00', '2026-10-01 10:00:00.123456+00',
  '2026-09-30 08:00:00.500002+00', '2026-09-30 08:00:00.500001+00',
  '2026-09-29 07:00:00+00', '2026-09-28 06:00:00+00',
];

/** The four lists: the route, its table and owner column, and how the loader writes one of its rows. */
const LISTS = [
  { name: 'G12', url: '/api/v1/me/properties', table: 'properties', by: 'owner_id',
    insert: `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, is_active,
                                     reviewed_at, posted_at, price, city_id, region_id, ad_license_number, ad_license_expiry, deleted_at)
             VALUES ($1, $2, 'عقار للاختبار', 'apartment', 'wantedBuy', 'wanted', 'approved', true, now(), $3, 100, $4, $5, '', NULL, $6)` },
  { name: 'H9', url: '/api/v1/me/listings', table: 'listings', by: 'owner_id',
    insert: `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, is_active,
                                   reviewed_at, migrated, posted_at, price, city_id, region_id, deleted_at)
             VALUES ($1, $2, 'عرض للاختبار', 'excavator', 'sale', 'sale', 'approved', true, now(), true, $3, 100, $4, $5, $6)` },
  { name: 'I8', url: '/api/v1/me/ads', table: 'sponsored_ads', by: 'publisher_id',
    insert: `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, city_id, posted_at, deleted_at)
             SELECT $1, $2, 'إعلان للاختبار', 'تفاصيل', 'offering', $4, $3, $6 WHERE $5::int IS NOT NULL` },
  { name: 'D9', url: '/api/v1/me/requests', table: 'requests', by: 'customer_id',
    insert: `INSERT INTO requests (customer_id, slug, details, status, city_id, posted_at, published_at, reviewed_at, deleted_at)
             SELECT $1, $2, 'مشروع للاختبار', CASE WHEN right($2, 1)::int % 2 = 0 THEN 'open' ELSE 'closed' END::request_status,
                    $4, $3, $3, now(), $6 WHERE $5::int IS NOT NULL` },
] as const;

async function clean(): Promise<void> {
  await owner!.query(
    "DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'",
    [[OWNER, STRANGER]]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [[OWNER, STRANGER]]);
  await owner!.query('BEGIN');
  await owner!.query("SELECT set_config('app.role','etl',true)");
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[OWNER, STRANGER]]);
  await owner!.query('COMMIT');
}

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    ({ id: city, region_id: region } = (await owner.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    for (const [k, phone] of [['owner', OWNER], ['stranger', STRANGER]] as const) {
      const id = (await owner.query(
        `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مالك', true) RETURNING id`, [phone])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      who[k] = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    }
    await first.close();
    // As the loader writes them, so `posted_at` is kept as given.
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.role','etl',true)");
    for (const l of LISTS) {
      for (const [k, i, at, gone] of [
        ...AT.map((at, i) => ['owner', i, at, null] as const),
        ...AT.map((at, i) => ['stranger', i, at, null] as const),
        ['owner', 7, AT[0], new Date().toISOString()] as const,
      ]) {
        await owner.query(l.insert, [who[k].id, `mine-cursor-${process.pid}-${k}-${i}`, at, city, region, gone]);
      }
    }
    await owner.query('COMMIT');
  } catch (err) {
    await owner?.query('ROLLBACK').catch(() => {});
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

type Page = { items: { id: string; status: string }[]; nextCursor: string | null };
const get = (app: ReturnType<typeof buildServer>, url: string, k: 'owner' | 'stranger' = 'owner') =>
  app.inject({ method: 'GET', url, headers: who[k].headers });
const withQuery = (url: string, q: Record<string, string | number>) =>
  `${url}?${new URLSearchParams(Object.entries(q).map(([a, b]): [string, string] => [a, String(b)])).toString()}`;

/** Every page of a list, from the first, by its own cursor: the ids in order, and the size of each page. */
async function walk(app: ReturnType<typeof buildServer>, url: string, q: Record<string, string | number>, k: 'owner' | 'stranger' = 'owner') {
  const ids: string[] = [], sizes: number[] = [];
  let cursor: string | null = null;
  for (let n = 0; n < 20; n++) {
    const res = await get(app, withQuery(url, cursor === null ? q : { ...q, cursor }), k);
    assert.equal(res.statusCode, 200, `${url}: ${res.body}`);
    const page = res.json() as Page;
    ids.push(...page.items.map((r) => r.id)); sizes.push(page.items.length);
    cursor = page.nextCursor;
    if (cursor === null) return { ids, sizes };
  }
  throw new Error(`${url}: more than twenty pages`);
}

/** The owner's live rows of a list in its order, read as the owner of the database, not through the route. */
async function expected(l: (typeof LISTS)[number], k: 'owner' | 'stranger', where = 'true'): Promise<string[]> {
  return (await owner!.query(
    `SELECT id FROM ${l.table} WHERE ${l.by} = $1 AND deleted_at IS NULL AND ${where} ORDER BY posted_at DESC, id DESC`,
    [who[k].id])).rows.map((r) => String(r.id));
}

describe('MINE-CURSOR: the owner\'s own lists are paged', () => {
  for (const l of LISTS) {
    test(`${l.name} ${l.url}: pages of two are a partition of the owner's rows, in order, through the tie and the microsecond pair`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      const want = await expected(l, 'owner');
      // THE CONTROL: seven live rows, among them the tie of three and the pair a JS Date reads as one instant.
      const { rows: [shape] } = await owner!.query(
        `SELECT count(*)::int AS n, count(DISTINCT posted_at)::int AS at,
                count(DISTINCT date_trunc('milliseconds', posted_at))::int AS at_ms
           FROM ${l.table} WHERE ${l.by} = $1 AND deleted_at IS NULL`, [who.owner.id]);
      assert.deepEqual([shape.n, shape.at, shape.at_ms], [7, 5, 4], 'the fixture is not the shape this test reads');
      const { ids, sizes } = await walk(app, l.url, { limit: 2 });
      assert.deepEqual(ids, want, 'the pages are not the owner\'s rows, each once, in the list\'s order');
      assert.deepEqual(sizes, [2, 2, 2, 1]);
      await app.close();
    });

    test(`${l.name}: a last page that ends the list exactly says so, with no empty page after it; one asked for whole is one page`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      assert.deepEqual((await walk(app, l.url, { limit: 7 })).sizes, [7]);
      assert.deepEqual((await walk(app, l.url, { limit: 6 })).sizes, [6, 1]);
      // No limit: fifty, so the owner's seven are one page with no cursor, as the front ends' first read asks.
      const whole = (await get(app, l.url)).json() as Page;
      assert.deepEqual([whole.items.length, whole.nextCursor], [7, null]);
      await app.close();
    });

    test(`${l.name}: a cursor the list did not mint is 400 bad_cursor, never a 500 or a page`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      const id = '00000000-0000-4000-8000-000000000001';
      // A cursor a sibling list really minted, from the owner's own first page there (rev11's MC-a): the same three
      // fields, and only the name in the sort slot says which list. Before, each list named none and took all six.
      const sibling = LISTS[(LISTS.indexOf(l) + 1) % LISTS.length];
      const theirs = ((await get(app, withQuery(sibling.url, { limit: 2 }))).json() as Page).nextCursor;
      assert.ok(theirs, `${sibling.name} minted no cursor to send`);
      for (const [name, cursor] of [
        ['not base64 JSON', 'not-a-cursor'],
        ['a board\'s cursor, which names its sort', encodeCursor('newest', '2026-10-01 10:00:00.123456+00', id)],
        [`${sibling.name}'s own, a sibling list's`, theirs],
        ['the shape /chats, the moderators\' queues and the requests board\'s open tab mint, naming no list', encodeCursor(null, '2026-10-01 10:00:00.123456+00', id)],
        ['a null key', encodeCursor(l.name, null, id)],
        ['a day the month does not have', encodeCursor(l.name, '2026-02-30 10:00:00+00', id)],
        ['an id that is not a uuid', encodeCursor(l.name, '2026-10-01 10:00:00+00', "'; DROP--")],
      ]) {
        const res = await get(app, withQuery(l.url, { cursor }));
        assert.deepEqual([res.statusCode, res.json().error?.code], [400, 'bad_cursor'], `${name}: ${res.body}`);
      }
      await app.close();
    });

    test(`${l.name}: the owner's cursor, sent by another account, reads only that account's own rows after it`, async (t) => {
      if (needDb(t)) return;
      const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
      const first = (await get(app, withQuery(l.url, { limit: 2 }))).json() as Page;
      assert.ok(first.nextCursor, 'the owner\'s first page has no cursor to send');
      const theirs = (await get(app, withQuery(l.url, { limit: 50, cursor: first.nextCursor }), 'stranger')).json() as Page;
      const mine = new Set(await expected(l, 'owner'));
      // The stranger's own rows after the owner's second row, by the list's order: at least the pair and the two plain.
      const want = await expected(l, 'stranger',
        `(posted_at, id) < (SELECT posted_at, id FROM ${l.table} WHERE id = '${first.items[1].id}')`);
      assert.ok(want.length >= 4, `only ${want.length} of the stranger's rows after the cursor`);
      assert.deepEqual(theirs.items.map((r) => r.id), want);
      assert.ok(theirs.items.every((r) => !mine.has(r.id)), 'another account\'s cursor read the owner\'s rows');
      await app.close();
    });
  }

  test('D9 with a status: pages of one are a partition of the owner\'s projects in that status', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    const d9 = LISTS.find((l) => l.name === 'D9')!;
    for (const status of ['open', 'closed']) {
      const want = await expected(d9, 'owner', `status = '${status}'`);
      assert.ok(want.length >= 3, `the fixture has ${want.length} ${status} projects`);
      const { ids, sizes } = await walk(app, d9.url, { status, limit: 1 });
      assert.deepEqual(ids, want, `${status}: not the owner's ${status} projects, each once, in order`);
      assert.ok(sizes.every((n) => n === 1));
    }
    await app.close();
  });

  test('the four routes still answer a guest 401', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, store });
    for (const l of LISTS) {
      assert.equal((await app.inject({ method: 'GET', url: withQuery(l.url, { cursor: 'x' }), headers: APP })).statusCode, 401, l.name);
    }
    await app.close();
  });
});
