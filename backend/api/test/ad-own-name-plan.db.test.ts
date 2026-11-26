// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CALLER'S OWN NAME IS READ ONCE FOR THE PAGE, NEVER ONCE PER ROW (pathwalk M review 2, F7). I8 and I9 answer only the caller's own
// adverts, each with the caller's display name (`publisherName`, the owner, 25 Nov 2026, item 37). The name came from `accounts`, a row read
// through the table's own policy (`accounts_read`, whose first arm is `contractor_is_visible`), and a lookup correlated on the advert's
// `publisher_id` runs that policy once for every row of the page: 1.54 ms a row against 0.90 with the lookup on `app_account_id()`, which is an
// InitPlan, run once. The two answer the same name, because both doors already hold `a.publisher_id = app_account_id()`, so a test of the NAMES
// cannot tell them apart (`ads-publisher-name.db.test.ts` holds those, by value). This holds the PLAN: as the app role with the actor set,
// the node that reads `accounts` is an InitPlan that ran once, for a page of twelve. A CONTROL plans the correlated form on the same data
// and finds a SubPlan that ran twelve times, so the walk is shown to see what it is there to forbid.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { describeRejection } from '../../core/src/errors.ts';
import { myAds, myAd_ } from '../../core/src/ad-write.ts';
import type { Queryer } from '../../core/src/properties.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
const TAG = 'f7-own-name-';
const MINE = 12;
const NAME = 'مؤسسة النور للمقاولات';
let owner: pg.Client | null = null, pool: pg.Pool | null = null, why = '';
let me = '', myFirstAd = '';

async function inEtl(work: () => Promise<unknown>): Promise<void> {
  await owner!.query('BEGIN');
  try { await owner!.query("SELECT set_config('app.role','etl',true)"); await work(); await owner!.query('COMMIT'); }
  catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const clean = () => inEtl(async () => {
  await owner!.query('DELETE FROM sponsored_ads WHERE slug LIKE $1', [`${TAG}%`]);
  await owner!.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
});

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
    await inEtl(async () => {
      me = (await owner!.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}me`, `  ${NAME}  `])).rows[0].id as string;
      const other = (await owner!.query("INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'ناشر آخر', true) RETURNING id", [`${TAG}other`])).rows[0].id as string;
      // Twelve of mine (a page of twelve) and a few of another publisher's, which the door must not answer.
      await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, price_text, status, is_active, owner_visible)
                          SELECT $1, $2 || 'mine-' || g, 'إعلاني ' || g, 'تفاصيل', 'offering', '25', 'pending', true, true FROM generate_series(1, ${MINE}) g`, [me, TAG]);
      await owner!.query(`INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind, price_text, status, is_active, owner_visible)
                          SELECT $1, $2 || 'other-' || g, 'إعلان غيري ' || g, 'تفاصيل', 'offering', '25', 'pending', true, true FROM generate_series(1, 3) g`, [other, TAG]);
      myFirstAd = (await owner!.query('SELECT id FROM sponsored_ads WHERE slug = $1', [`${TAG}mine-1`])).rows[0].id as string;
    });
    await owner.query('ANALYZE accounts; ANALYZE sponsored_ads');
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

type Node = Record<string, unknown> & { Plans?: Node[] };
/** Every node of a plan, SubPlans and InitPlans included. */
const nodes = (n: Node): Node[] => [n, ...(n.Plans ?? []).flatMap(nodes)];

/** The statement core issues for a door, as text and parameters: a Queryer that records it and answers nothing. */
async function issued(door: (tx: Queryer) => Promise<unknown>): Promise<{ sql: string; params: unknown[] }> {
  let got: { sql: string; params: unknown[] } | null = null;
  await door({ query: async (sql: string, params: unknown[] = []) => { got = { sql, params }; return { rows: [] }; } });
  assert.ok(got, 'core issued no statement');
  return got;
}

/** A statement run as the app login with the caller set, in a transaction that is rolled back. */
async function asMe<R>(work: (c: pg.PoolClient) => Promise<R>): Promise<R> {
  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [me]);
    return await work(client);
  } finally { await client.query('ROLLBACK'); client.release(); }
}
const planOf = (sql: string, params: unknown[]): Promise<Node> =>
  asMe(async (c) => (await c.query(`EXPLAIN (ANALYZE, FORMAT JSON, COSTS OFF) ${sql}`, params)).rows[0]['QUERY PLAN'][0].Plan as Node);

/** The way core read the name before: correlated on the advert's publisher, once per row. */
const PER_PAGE = 'p.id = app_account_id()';
const PER_ROW = 'p.id = a.publisher_id';
const perRow = (sql: string): string => {
  assert.ok(sql.includes(PER_PAGE), 'the door no longer looks the name up on app_account_id(): this test has nothing to compare');
  return sql.replace(PER_PAGE, PER_ROW);
};
/** The nodes that read `accounts`: the name's lookup is the only read of it in these statements. */
const accountsNodes = (plan: Node): Node[] => nodes(plan).filter((n) => n['Relation Name'] === 'accounts');

test('CONTROL: the fixture is a page of twelve of mine, answered as mine, with the name trimmed', async (t) => {
  if (needDb(t)) return;
  const { sql, params } = await issued((tx) => myAds(tx, { limit: 50 }));
  const rows = await asMe(async (c) => (await c.query(sql, params)).rows as { publisher_name: string }[]);
  assert.equal(rows.length, MINE, 'the other publisher\'s three are not answered');
  assert.deepEqual([...new Set(rows.map((r) => r.publisher_name.trim()))], [NAME]);
});

test('I8: the caller\'s own name is read once for the page, as an InitPlan, not once per row', async (t) => {
  if (needDb(t)) return;
  const { sql, params } = await issued((tx) => myAds(tx, { limit: 50 }));
  const plan = await planOf(sql, params);
  assert.equal(Number(plan['Actual Rows']), MINE, 'a page of twelve');
  const reads = accountsNodes(plan);
  assert.ok(reads.length > 0, 'CONTROL: the name is read from accounts');
  for (const n of reads) {
    assert.equal(n['Parent Relationship'], 'InitPlan', `accounts is read as a ${String(n['Parent Relationship'])} (${String(n['Subplan Name'])}), per row`);
    assert.ok(Number(n['Actual Loops']) <= 1, `accounts ran ${String(n['Actual Loops'])} times for a page of ${MINE}`);
  }
});

test('I9: the caller\'s own name is an InitPlan too', async (t) => {
  if (needDb(t)) return;
  const { sql, params } = await issued((tx) => myAd_(tx, myFirstAd));
  const plan = await planOf(sql, params);
  assert.equal(Number(plan['Actual Rows']), 1);
  const reads = accountsNodes(plan);
  assert.ok(reads.length > 0, 'CONTROL: the name is read from accounts');
  for (const n of reads) assert.equal(n['Parent Relationship'], 'InitPlan', `accounts is read as a ${String(n['Parent Relationship'])}`);
});

test('CONTROL: the lookup correlated on the advert\'s publisher is a SubPlan that runs once per row, so the walk sees what it forbids', async (t) => {
  if (needDb(t)) return;
  const { sql, params } = await issued((tx) => myAds(tx, { limit: 50 }));
  const plan = await planOf(perRow(sql), params);
  const reads = accountsNodes(plan);
  assert.ok(reads.some((n) => n['Parent Relationship'] === 'SubPlan' && Number(n['Actual Loops']) === MINE),
    `a SubPlan on accounts that ran ${MINE} times, found: ${JSON.stringify(reads.map((n) => [n['Parent Relationship'], n['Actual Loops']]))}`);
});

test('the two forms answer the same names, in the same rows (so the change is the plan\'s alone)', async (t) => {
  if (needDb(t)) return;
  for (const door of [(tx: Queryer) => myAds(tx, { limit: 50 }), (tx: Queryer) => myAd_(tx, myFirstAd)]) {
    const { sql, params } = await issued(door);
    const [page, row] = await asMe(async (c) => [
      (await c.query(sql, params)).rows.map((r) => [r.id, r.publisher_name]),
      (await c.query(perRow(sql), params)).rows.map((r) => [r.id, r.publisher_name]),
    ]);
    assert.ok(page.length > 0);
    assert.deepEqual(page, row);
  }
});
