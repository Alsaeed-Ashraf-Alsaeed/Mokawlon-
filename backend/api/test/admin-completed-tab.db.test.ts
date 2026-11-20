// منصة مقاولون — «المكتملة» (0425; owner, 12 Nov 2026: «I noticed that the admin gets the closed or sold properties as published,
// you have to fix this», then «add completed section»): over HTTP as the elevated moderator, an approved property whose deal is closed
// and an approved good that was sold are filed under «المكتملة» and no longer under «المنشورة»; the rows say their deal; the queues
// with no deal refuse the tab; and each of the two tabs is read through the index that names its whole condition.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { historyPage, type QueueTable, type HistoryTab } from '../../core/src/queue-history.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
// Declared in backend/etl/fixtures/known-numbers.txt.
const MOD = '+966590014004', POSTER = '+966590014005';
const TAG = 'g5-completed-';
/** Refused adverts the plan test adds so the whole history is much wider than any tab, as in production. */
const PAD = 400;
const keys = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '', auth: AuthDeps;
let me = { id: '', headers: {} as Record<string, string> }, poster = '';

async function etl(work: () => Promise<void>): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = $1) OR key = $1 OR key = '127.0.0.1'", [MOD]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = $1', [MOD]);
  await etl(async () => { await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [[MOD, POSTER]]); });
}
const AT = (i: number) => `'2099-04-01T00:00:00+03:00'::timestamptz + make_interval(mins => ${i})`;
/** One advert of each kind per row, a minute apart (the newest is the last): the review status, and the deal. */
const ROWS: Array<{ status: string; property: string; listing: string }> = [
  { status: 'approved', property: 'available', listing: 'available' },  // 0: on the board
  { status: 'approved', property: 'closed', listing: 'sold' },          // 1: done
  { status: 'approved', property: 'reserved', listing: 'reserved' },    // 2: on the board, reserved
  { status: 'approved', property: 'closed', listing: 'sold' },          // 3: done
  { status: 'rejected', property: 'closed', listing: 'sold' },          // 4: refused (closed by its owner later): «المرفوضة» only
  { status: 'pending', property: 'closed', listing: 'sold' },           // 5: an edit sent it back to review: the queue only
];
async function fixture(): Promise<void> {
  await etl(async () => {
    for (const [i, r] of ROWS.entries()) {
      const reviewed = r.status === 'pending' ? 'NULL' : AT(i);
      await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, deal_status, posted_at, updated_at, reviewed_at)
        VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', $4::moderation_status, $5::property_deal_status, ${AT(i)}, ${AT(i)}, ${reviewed})`,
        [poster, `${TAG}p-${i}`, `${TAG}${i}`, r.status, r.property]);
      await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, deal_status, posted_at, updated_at, reviewed_at)
        VALUES ($1, $2, $3, 'cement', 'wantedBuy', 'wanted', $4::moderation_status, $5::listing_deal_status, ${AT(i)}, ${AT(i)}, ${reviewed})`,
        [poster, `${TAG}l-${i}`, `${TAG}${i}`, r.status, r.listing]);
    }
    // Deleted and done: in no tab.
    await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, deal_status, posted_at, updated_at, reviewed_at, deleted_at)
      VALUES ($1, $2, $3, 'apartment', 'wantedBuy', 'wanted', 'approved', 'closed', ${AT(9)}, ${AT(9)}, ${AT(9)}, ${AT(9)})`, [poster, `${TAG}p-gone`, `${TAG}gone`]);
  });
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code) => { sent.set(phone, code); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await clean();
    const id = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مشرف', true) RETURNING id", [MOD])).rows[0].id as string;
    poster = (await owner.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'معلن', true) RETURNING id", [POSTER])).rows[0].id as string;
    const first = buildServer({ probes: [], keys: [], auth, tx: pool, db: pool });
    await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: MOD }, headers: APP });
    const signed = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: MOD, code: sent.get(MOD) }, headers: APP })).json();
    me = { id, headers: { ...APP, authorization: `Bearer ${signed.accessToken}` } };
    await first.close();
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
    const session = (await owner.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [id])).rows[0].id;
    await owner.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id, session]);
    await fixture();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Row = { id: string; title: string; status: string; dealStatus?: string };
/** Every page of a tab, two at a time, as the fixture's titles in order, with each row's deal. */
async function walk(app: ReturnType<typeof buildServer>, url: string, tab: string): Promise<string[]> {
  const out: string[] = [];
  let cursor: string | null = null;
  // Bounded by the tab, not by this file: the database is shared with every other suite running beside it, whose sold
  // and closed adverts sit in these tabs too (older than the fixture's 2099 rows, so after them). 20 pages was enough only
  // while the tab held little else.
  for (let n = 0; n < 2000; n++) {
    const res: { statusCode: number; body: string; json(): unknown } = await app.inject({
      method: 'GET', url: `${url}?status=${tab}&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, headers: me.headers });
    assert.equal(res.statusCode, 200, `${url}?status=${tab}: ${res.body}`);
    const page = res.json() as { items: Row[]; nextCursor: string | null };
    out.push(...page.items.filter((i) => i.title.startsWith(TAG)).map((i) => `${i.title.slice(TAG.length)}:${i.dealStatus}`));
    if (page.nextCursor === null) return out;
    cursor = page.nextCursor;
  }
  throw new Error('the pages did not end');
}

describe('«المكتملة»: sold and rented adverts leave «المنشورة»', () => {
  test('properties: done under «المكتملة», newest first; «المنشورة» holds only what is still on the board; the others unchanged', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    try {
      const url = '/api/v1/admin/properties';
      assert.deepEqual(await walk(app, url, 'completed'), ['3:closed', '1:closed']);
      assert.deepEqual(await walk(app, url, 'published'), ['2:reserved', '0:available'], 'the owner\'s complaint: no closed advert here');
      assert.deepEqual(await walk(app, url, 'rejected'), ['4:closed']);
      assert.deepEqual(await walk(app, url, 'all'), ['5:closed', '4:closed', '3:closed', '2:reserved', '1:closed', '0:available']);
    } finally { await app.close(); }
  });

  test('goods: a sold good likewise', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    try {
      const url = '/api/v1/admin/listings';
      assert.deepEqual(await walk(app, url, 'completed'), ['3:sold', '1:sold']);
      assert.deepEqual(await walk(app, url, 'published'), ['2:reserved', '0:available']);
      assert.deepEqual(await walk(app, url, 'all'), ['5:sold', '4:sold', '3:sold', '2:reserved', '1:sold', '0:available']);
    } finally { await app.close(); }
  });

  test('a cursor belongs to its tab; the queues with no deal refuse the tab by their schema', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    try {
      const first = (await app.inject({ method: 'GET', url: '/api/v1/admin/properties?status=completed&limit=1', headers: me.headers })).json();
      assert.ok(first.nextCursor, 'CONTROL: «المكتملة» has a second page');
      const cross = await app.inject({ method: 'GET', url: `/api/v1/admin/properties?status=published&cursor=${encodeURIComponent(first.nextCursor)}`, headers: me.headers });
      assert.equal(cross.statusCode, 400);
      assert.equal(cross.json().error.code, 'bad_cursor');
      for (const url of ['/api/v1/admin/ads', '/api/v1/admin/requests']) {
        assert.equal((await app.inject({ method: 'GET', url: `${url}?status=completed`, headers: me.headers })).statusCode, 400, url);
      }
      // A filter of the pending queue is still refused on the new tab, by name.
      const narrowed = await app.inject({ method: 'GET', url: '/api/v1/admin/properties?status=completed&propertyType=apartment', headers: me.headers });
      assert.equal(narrowed.statusCode, 400);
      assert.equal(narrowed.json().error.code, 'pending_only');
    } finally { await app.close(); }
  });

  test('each tab is read through the index that names its whole condition, as the elevated moderator, with no sort', async (t) => {
    if (needDb(t)) return;
    const session = (await owner!.query('SELECT session_id FROM moderator_elevations WHERE account_id = $1 ORDER BY expires_at DESC LIMIT 1', [me.id])).rows[0].session_id;
    const plan = async (table: QueueTable, tab: HistoryTab): Promise<string> => {
      const c = await pool!.connect();
      try {
        await c.query('BEGIN');
        await c.query("SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [me.id, session]);
        assert.equal((await c.query('SELECT app_is_moderator() AS v')).rows[0].v, true, 'CONTROL: planned as an elevated moderator');
        for (const off of ['enable_seqscan', 'enable_bitmapscan', 'enable_sort', 'enable_incremental_sort']) await c.query(`SET LOCAL ${off} = off`);
        let found = '';
        await historyPage({ query: async (sql: string, params?: unknown[]) => {
          const p = (await c.query(`EXPLAIN (FORMAT JSON) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan;
          const names: string[] = [];
          const walkPlan = (n: Record<string, unknown> & { Plans?: Record<string, unknown>[] }): void => {
            if (/Sort/.test(String(n['Node Type']))) names.push('SORT');
            if (n['Relation Name'] === table && n['Index Name']) names.push(String(n['Index Name']));
            (n.Plans ?? []).forEach((x) => walkPlan(x as never));
          };
          walkPlan(p);
          found = names.join(',');
          return { rows: [] };
        } } as never, table, tab);
        return found;
      } finally { await c.query('ROLLBACK'); c.release(); }
    };
    // The planner chooses by cost, and on a near-empty table the tab's own index and the whole history's
    // (`*_history`, every live advert, filtered) cost about the same, so which one won followed whatever the
    // suites running beside this one had left in the table and when autovacuum last analyzed it: green in
    // one pre-push run, `listings_history` in the next on the same tree. So the planner is given the
    // shape it will meet in production — the history much wider than any one tab — by adverts that sit in
    // `*_history` and in no tab index here (refused, dated 2000, the poster's), and fresh statistics.
    await etl(async () => {
      await owner!.query(`INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, status, deal_status, posted_at, updated_at, reviewed_at)
        SELECT $1, 'g5-pad-p-' || g, 'g5-pad-' || g, 'apartment', 'wantedBuy', 'wanted', 'rejected', 'available', d, d, d
          FROM generate_series(1, ${PAD}) g, LATERAL (SELECT '2000-01-01T00:00:00Z'::timestamptz + make_interval(mins => g) AS d) t`, [poster]);
      await owner!.query(`INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, status, deal_status, posted_at, updated_at, reviewed_at)
        SELECT $1, 'g5-pad-l-' || g, 'g5-pad-' || g, 'cement', 'wantedBuy', 'wanted', 'rejected', 'available', d, d, d
          FROM generate_series(1, ${PAD}) g, LATERAL (SELECT '2000-01-01T00:00:00Z'::timestamptz + make_interval(mins => g) AS d) t`, [poster]);
    });
    try {
      await owner!.query('ANALYZE properties, listings');
      const tuples = async (name: string) => Number((await owner!.query('SELECT reltuples FROM pg_class WHERE relname = $1', [name])).rows[0].reltuples);
      for (const t of ['properties', 'listings'] as const) {
        const wide = await tuples(`${t}_history`);
        for (const tab of ['completed', 'published'] as const) {
          const narrow = await tuples(`${t}_history_${tab}`);
          assert.ok(wide >= 2 * narrow, `CONTROL: ${t}_history (${wide}) is at least twice ${t}_history_${tab} (${narrow}); if not, the database is busier than this fixture assumes`);
        }
      }
      assert.equal(await plan('properties', 'completed'), 'properties_history_completed');
      assert.equal(await plan('properties', 'published'), 'properties_history_published');
      assert.equal(await plan('listings', 'completed'), 'listings_history_completed');
      assert.equal(await plan('listings', 'published'), 'listings_history_published');
    } finally {
      await etl(async () => {
        await owner!.query("DELETE FROM properties WHERE owner_id = $1 AND slug LIKE 'g5-pad-%'", [poster]);
        await owner!.query("DELETE FROM listings WHERE owner_id = $1 AND slug LIKE 'g5-pad-%'", [poster]);
      });
    }
    const pred = async (name: string) => String((await owner!.query(
      'SELECT pg_get_expr(i.indpred, i.indrelid) AS p FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname = $1', [name])).rows[0].p);
    // «المنشورة» names the deals still open (0492), as the boards' views do (0207), never «not the done one».
    assert.match(await pred('properties_history_published'),
      /deal_status = ANY \(ARRAY\['available'::property_deal_status, 'reserved'::property_deal_status\]\)/);
    assert.match(await pred('properties_history_completed'), /deal_status = 'closed'/);
    assert.match(await pred('listings_history_published'),
      /deal_status = ANY \(ARRAY\['available'::listing_deal_status, 'reserved'::listing_deal_status\]\)/);
    assert.match(await pred('listings_history_completed'), /deal_status = 'sold'/);
    for (const name of ['properties_history_published', 'listings_history_published']) {
      assert.doesNotMatch(await pred(name), /<>/, `${name} excludes a value again: under row security a \`<>\` on a column with one `
        + 'distinct value is estimated at no rows, and the boards walked this index (0492)');
    }
  });

  test('every deal state is filed by exactly one of «المنشورة» and «المكتملة»: the open ones the first names, the done one the second', async (t) => {
    if (needDb(t)) return;
    // «المنشورة» names the open states and «المكتملة» the done one (0492), so the two tabs cover the deal between them only
    // while the enum holds exactly these, and only for a deal that is never NULL. A fourth state would be filed by neither
    // until somebody decides which tab it belongs to: this is where that reds.
    const { rows } = await owner!.query(`
      SELECT enum_range(NULL::property_deal_status)::text[] AS property, enum_range(NULL::listing_deal_status)::text[] AS listing,
             (SELECT array_agg(c.relname || '.' || a.attname ORDER BY c.relname) FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
               WHERE c.relname IN ('properties', 'listings') AND a.attname = 'deal_status' AND a.attnotnull) AS not_null`);
    assert.deepEqual(rows[0].property, ['available', 'reserved', 'closed']);
    assert.deepEqual(rows[0].listing, ['available', 'reserved', 'sold']);
    assert.deepEqual(rows[0].not_null, ['listings.deal_status', 'properties.deal_status']);
  });
});
