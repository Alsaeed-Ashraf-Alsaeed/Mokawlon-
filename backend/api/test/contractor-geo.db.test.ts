// منصة مقاولون — C6 against the schema, and against rows that exist.
//
// THE UNIT SUITE CANNOT SEE AN AGGREGATE. Its fake answers each statement with a
// fixed row list, so every count there is a number I typed; what it checks is
// which tables are named and which clauses are present. Whether `GROUP BY` puts
// the right contractors in the right city, and whether one contractor is counted
// once per pair, are questions only a real table answers.
//
// Three of `geoIndex.ts`'s loop-body guards are absent from the new query because
// the schema forbids what they guarded. That is the claim most worth testing,
// because "the old code checked this and the new code does not" is otherwise the
// shape of a regression — so each is asserted here against the constraint that
// replaced it, not against the query.
//
// Single connection, owner with `app.role='etl'`, and it ROLLS BACK. Nothing here
// commits, so nothing here is visible to another file — see the header of
// `contractor-reviews.db.test.ts` for why the one arm that must commit pays a
// price this file does not.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { contractorGeo, MIN_FOR_PAGE } from '../../core/src/contractor-geo.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let client: pg.Client | null = null, why = '';

const via = (c: pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

// Declared in `backend/etl/fixtures/known-numbers.txt`, written out rather than
// interpolated so the scanner that reads that file can see them.
const PHONES = ['+966590008010', '+966590008011', '+966590008012',
                '+966590008013', '+966590008014', '+966590008015'];

// Two cities and three trades, chosen from the seed so the FKs hold.
let CITY_A = 0, CITY_B = 0, T1 = 0, T2 = 0, T3 = 0;
const ids: string[] = [];
let base = { cityA: 0, cityB: 0, unplaced: 0, pairA1: 0 };

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('SELECT 1');
  } catch (err) {
    client = null; why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  await client.query('BEGIN');
  await client.query("SET LOCAL app.role = 'etl'");

  const cities = (await client.query('SELECT id FROM cities ORDER BY id LIMIT 2')).rows;
  const trades = (await client.query('SELECT id FROM trades ORDER BY id LIMIT 3')).rows;
  [CITY_A, CITY_B] = cities.map((c) => Number(c.id));
  [T1, T2, T3] = trades.map((t) => Number(t.id));

  // THE BASELINE IS READ, NOT ASSUMED. The dev database is not guaranteed empty,
  // and an assertion written as an absolute count would pass or fail on what
  // somebody else's fixture left behind. Every number below is a DELTA.
  const before0 = await contractorGeo(via(client));
  base = {
    cityA: before0.cities.find((c) => c.cityId === CITY_A)?.count ?? 0,
    cityB: before0.cities.find((c) => c.cityId === CITY_B)?.count ?? 0,
    unplaced: before0.unplaced,
    pairA1: before0.pairs.find((p) => p.cityId === CITY_A && p.tradeId === T1)?.count ?? 0,
  };

  const make = async (phone: string, slug: string, city: number | null, tradeIds: number[]) => {
    const { rows: [a] } = await client!.query(
      `INSERT INTO accounts (phone, name, slug, city_id) VALUES ($1,$2,$3,$4) RETURNING id`,
      [phone, `مقاول ${slug}`, slug, city]);
    await client!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [a.id]);
    for (let k = 0; k < tradeIds.length; k += 1) {
      await client!.query(
        `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
         VALUES ($1,$2,$3,$4)`, [a.id, tradeIds[k], k + 1, k === 0]);
    }
    ids.push(a.id as string);
    return a.id as string;
  };

  await make(PHONES[0], 'c6-a1', CITY_A, [T1, T2]);   // city A, trades 1 and 2
  await make(PHONES[1], 'c6-a2', CITY_A, [T1]);       // city A, trade 1
  await make(PHONES[2], 'c6-b1', CITY_B, [T2]);       // city B, trade 2
  await make(PHONES[3], 'c6-none', null, [T1]);       // NO city — the unplaced case
  const susp = await make(PHONES[4], 'c6-susp', CITY_A, [T1]);
  const gone = await make(PHONES[5], 'c6-gone', CITY_A, [T1]);
  // Two the directory declines, for its two reasons. Both keep their rows, so
  // only the view's predicate removes them.
  await client.query(
    `UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '30 days'
      WHERE id = $1`, [susp]);
  await client.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
});
after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

function needDb(t: { skip(reason: string): void }): boolean {
  if (client) return false;
  console.log(`NO DATABASE — C6 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}
/**
 * Run a statement that MUST be refused, without poisoning the transaction.
 *
 * A failed statement aborts the whole transaction, so every test after a
 * rejection probe fails on "current transaction is aborted" rather than on
 * anything it asserts. A savepoint scopes the damage. The first draft of this
 * file had the comment saying so and not the savepoint.
 *
 * It also asserts the SQLSTATE, because the first draft's duplicate probe was
 * refused by `contractor_trades_ordinal_check` (ordinal must be 1..20) rather
 * than by the primary key — the right red for the wrong reason, which would have
 * read as proof that duplicates are impossible while proving only that 99 is not
 * a valid ordinal.
 *
 * `mokawlon-2f` named the setup that makes it likely here rather than unlucky:
 * this table carries TWO uniqueness rules — `contractor_trades_pkey
 * (account_id, trade_id)` and `contractor_trades_account_id_ordinal_key UNIQUE
 * (account_id, ordinal) DEFERRABLE` — plus the range CHECK. Any duplicate probe
 * on a table with more than one uniqueness rule can be refused by the one it is
 * not testing, and the more constraints a table has the more convincing the
 * wrong red looks.
 */
const refused = async (code: string, sql: string, params: unknown[], why: string) => {
  await client!.query('SAVEPOINT probe');
  let got: string | undefined;
  try {
    await client!.query(sql, params);
  } catch (err) {
    got = (err as { code?: string }).code;
  } finally {
    await client!.query('ROLLBACK TO SAVEPOINT probe');
    await client!.query('RELEASE SAVEPOINT probe');
  }
  assert.equal(got, code, `${why} (expected SQLSTATE ${code}, got ${got ?? 'no error'})`);
};

const geo = () => contractorGeo(via(client!));
const cityOf = (g: Awaited<ReturnType<typeof geo>>, id: number) =>
  g.cities.find((c) => c.cityId === id)?.count ?? 0;
const pairOf = (g: Awaited<ReturnType<typeof geo>>, c: number, t: number) =>
  g.pairs.find((p) => p.cityId === c && p.tradeId === t)?.count ?? 0;

describe('C6 counts the contractors a city actually has', () => {
  test('THE CITY COUNTS ARE THE DELTA THE FIXTURE ADDED', async (t) => {
    if (needDb(t)) return;
    const g = await geo();
    // Two live contractors in city A (a1, a2); the suspended and deleted ones
    // are not counted. One in city B. The unplaced one is in neither.
    assert.equal(cityOf(g, CITY_A) - base.cityA, 2,
      'city A did not gain exactly its two live contractors');
    assert.equal(cityOf(g, CITY_B) - base.cityB, 1, 'city B did not gain its one');
  });

  test('A SUSPENDED OR DELETED CONTRACTOR IS NOT COUNTED, and the rows are still there', async (t) => {
    if (needDb(t)) return;
    // The delta above is 2 out of four accounts in city A, so this is already
    // asserted — but only implicitly, and an implicit assertion names nothing
    // when it fails. The rows must exist for the exclusion to be the view's.
    const { rows } = await client!.query(
      `SELECT count(*)::int AS n FROM accounts WHERE slug IN ('c6-susp','c6-gone')`);
    assert.equal(rows[0].n, 2, 'the fixture rows are gone, so this proves nothing');
    const g = await geo();
    assert.equal(cityOf(g, CITY_A) - base.cityA, 2,
      'a suspended or deleted contractor is counted toward a city page');
  });

  test('the unplaced are reported, not dropped', async (t) => {
    if (needDb(t)) return;
    const g = await geo();
    assert.equal(g.unplaced - base.unplaced, 1, 'the contractor with no city vanished');
    assert.ok(!g.cities.some((c) => c.cityId === 0), 'a null city became a city row');
  });
});

describe('C6 counts one contractor once per pair, by the primary key', () => {
  test('THE DUPLICATE THE SWEEP GUARDED AGAINST CANNOT BE STORED', async (t) => {
    if (needDb(t)) return;
    // `geoIndex.ts` kept a `seen` Set per document because a contractor could
    // list the same trade twice. This is the constraint that replaced it — so
    // the guard's absence is safe, and this is where that is established.
    // Ordinal 5 is inside the CHECK's 1..20, so the only thing that can refuse
    // this is the primary key on `(account_id, trade_id)` — which is the point.
    await refused('23505',
      `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
       VALUES ($1,$2,5,false)`, [ids[0], T1],
      'a contractor can hold the same trade twice, so count(*) overcounts a pair');
  });

  test('and count(*) therefore equals count(DISTINCT account_id)', async (t) => {
    if (needDb(t)) return;
    // PER PAIR, which is the only scope in which the claim is true. A first
    // draft compared the two over the whole join and they disagreed — correctly:
    // one contractor holding two trades is two rows and one distinct id there.
    // The query's `count(*)` sits under `GROUP BY city_id, trade_id`, so that is
    // where the equality has to be asserted. The test was right and its
    // instrument was measuring a different thing.
    const { rows } = await client!.query(
      `SELECT count(*) FILTER (WHERE plain <> distinct_ids)::int AS disagreeing,
              count(*)::int AS groups, coalesce(sum(plain), 0)::int AS rows_counted
         FROM (SELECT count(*) AS plain, count(DISTINCT d.id) AS distinct_ids
                 FROM contractor_directory d
                 JOIN contractor_trades ct ON ct.account_id = d.id
                 JOIN cities c ON c.id = d.city_id
                GROUP BY d.city_id, ct.trade_id) g`);
    assert.equal(rows[0].disagreeing, 0,
      'a city/trade group counts a contractor more than once, so count(*) overcounts');
    assert.ok(rows[0].groups > 0, 'no groups exist, so they agree vacuously');
    assert.ok(rows[0].rows_counted > 0, 'no rows were counted, so they agree vacuously');
  });

  test('THE PAIR COUNTS ARE RIGHT', async (t) => {
    if (needDb(t)) return;
    const g = await geo();
    // a1 and a2 both hold trade 1 in city A; only a1 holds trade 2 there.
    assert.equal(pairOf(g, CITY_A, T1) - base.pairA1, 2, 'city A / trade 1 is wrong');
    assert.ok(pairOf(g, CITY_A, T2) >= 1, 'city A / trade 2 lost its contractor');
    // Nobody in the fixture holds trade 3 in city B.
    const b3 = g.pairs.find((p) => p.cityId === CITY_B && p.tradeId === T3);
    assert.equal(b3, undefined, 'a pair nobody holds was invented');
    // And the unplaced contractor's trade makes no pair, because a pair needs a
    // city to be a page.
    assert.ok(g.pairs.every((p) => p.cityId !== 0), 'a pair was built for no city');
  });

  test('the pair carries the taxonomy label, and freetext cannot become one', async (t) => {
    if (needDb(t)) return;
    const g = await geo();
    const p = g.pairs.find((x) => x.cityId === CITY_A && x.tradeId === T1);
    const { rows } = await client!.query('SELECT label FROM trades WHERE id = $1', [T1]);
    assert.equal(p?.tradeName, rows[0].label, 'the pair name is not the trade label');
    // The FK is what makes the KNOWN_TRADES filter unnecessary: a trade id that
    // is not in the taxonomy cannot be stored, so no pair page can exist for a
    // company bio typed into `services`.
    await refused('23503',
      `INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
       VALUES ($1, 32767, 6, false)`, [ids[0]],
      'a trade outside the taxonomy can be stored, so freetext can reach a page');
  });
});

describe('C6 narrows to one city without changing what it means', () => {
  test('ONE CITY RETURNS THAT CITY, and its pairs', async (t) => {
    if (needDb(t)) return;
    const one = await contractorGeo(via(client!), CITY_A);
    assert.deepEqual(one.cities.map((c) => c.cityId), [CITY_A],
      'narrowing to one city returned others');
    assert.ok(one.pairs.every((p) => p.cityId === CITY_A), 'a pair from another city came back');
    assert.equal(one.unplaced, 0, 'the global unplaced figure was served beside one city');
  });

  test('and the narrowed counts equal the wide ones', async (t) => {
    if (needDb(t)) return;
    const wide = await geo();
    const one = await contractorGeo(via(client!), CITY_A);
    assert.equal(one.cities[0].count, cityOf(wide, CITY_A),
      'narrowing changed the count, so one of the two is wrong');
    assert.equal(one.pairs.find((p) => p.tradeId === T1)?.count, pairOf(wide, CITY_A, T1));
  });

  test('a city nobody is in comes back empty rather than erroring', async (t) => {
    if (needDb(t)) return;
    const { rows } = await client!.query(
      `SELECT id FROM cities WHERE id NOT IN (
         SELECT DISTINCT city_id FROM contractor_directory WHERE city_id IS NOT NULL)
       LIMIT 1`);
    if (rows.length === 0) { t.skip('every city holds a contractor'); return; }
    const empty = await contractorGeo(via(client!), Number(rows[0].id));
    assert.deepEqual(empty.cities, []);
    assert.deepEqual(empty.pairs, []);
  });
});

describe('the floor is the caller s, and it is a real number', () => {
  test('pairs below MIN_FOR_PAGE are returned', async (t) => {
    if (needDb(t)) return;
    const g = await geo();
    // city B / trade 2 has exactly one contractor — below the floor, and served.
    assert.equal(pairOf(g, CITY_B, T2) >= 1, true);
    assert.ok(g.pairs.some((p) => p.count < MIN_FOR_PAGE),
      'no pair below the floor exists, so this test cannot tell the two behaviours apart');
  });
});
