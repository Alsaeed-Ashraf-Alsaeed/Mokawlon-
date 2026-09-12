// منصة مقاولون — D1's SQL, against a real schema.
//
// Nothing relates this package's column names to the columns that exist, so a
// migration renaming one leaves every unit test green. This runs the real
// statement and lets Postgres be the judge. The split between the app role and
// the owner, and why a database that is NAMED and unreachable is a failure
// rather than a skip, are argued in `contractors.db.test.ts`.
//
// FIXTURE NUMBERS ARE LITERALS AND ARE DECLARED, and they are DIFFERENT from
// every other db test's. `node --test` runs test FILES in parallel, so two
// rolled-back transactions inserting the same phone would meet on the unique
// index and one would fail — an intermittent red with nothing wrong.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { listRequests, decodeCursor } from '../src/requests.ts';
import { describeRejection } from '../src/health.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';

const CUSTOMER_A = '+966590002001';
const CUSTOMER_B = '+966590002002';

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) {
    pool = null;
    why = describeRejection(err);
    throw new Error(
      `DATABASE_URL names a database and it could not be reached (${why}) — `
      + 'the checks below would have skipped and the run would have exited 0. '
      + 'Unset DATABASE_URL to skip them deliberately, or point it at a database '
      + 'that is running.');
  }
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(
      `these tests certify the app role's access and are connected as '${who}'`);
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — D1's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("D1's statement is valid against the schema it describes", () => {
  test('every column it names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    // Zero rows is not the point. The point is that Postgres parsed and planned
    // every column of the statement the route actually issues — a renamed
    // `contract_scope`, a dropped `applications_count`, a `views` that moved
    // again: each is 42703 here and green everywhere else.
    const page = await listRequests(via(pool!), {});
    assert.ok(Array.isArray(page.items));
  });

  test('every filter is valid SQL, including the trade subquery', async (t) => {
    if (needDb(t)) return;
    const page = await listRequests(via(pool!), {
      trade: 1, city: 1, region: 1, postedAfter: '2020-01-01T00:00:00Z' });
    assert.ok(Array.isArray(page.items));
  });

  test('the cursor predicate is valid SQL, with both casts', async (t) => {
    if (needDb(t)) return;
    // The route mints these, so an invalid one here is a defect the unit tests
    // cannot see: they never send it to a database.
    const cursor = Buffer.from(JSON.stringify(
      ['2026-01-01T00:00:00.000Z', '01890a5d-ac96-774b-bcce-ffffffffffff']),
    ).toString('base64url');
    const page = await listRequests(via(pool!), { cursor });
    assert.ok(Array.isArray(page.items));
  });

  test('AND THE BOARD EXPOSES NO CONTACT COLUMN, NOR A COORDINATE', async (t) => {
    if (needDb(t)) return;
    // A schema claim, and it needs no privilege on anything — so it passes as
    // every role, including one that can read nothing else. Correct for what it
    // asserts and NOT evidence about any login; the tests above are what cover
    // the app role's access.
    //
    // `location` is here because the view carried it until this change and a
    // future hand could put it back: the point is that a public board's source
    // has no coordinate in it, enforced rather than remembered.
    const { rows } = await pool!.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'request_board'`);
    const cols = rows.map((r) => String(r.column_name));
    for (const forbidden of ['phone', 'customer_phone', 'email', 'location',
                             'location_url', 'location_raw']) {
      assert.ok(!cols.includes(forbidden),
        `request_board exposes ${forbidden}, which a public board must not carry`);
    }
    // The control: the view was found at all, and is not simply absent.
    assert.ok(cols.includes('details') && cols.includes('published_at'),
      `request_board was not found, so the assertion above checked nothing: ${cols}`);
  });
});

describe('the board is paged by a key that cannot be null', () => {
  test('NO OPEN REQUEST CAN HAVE A NULL published_at', async (t) => {
    if (needDb(t)) return;
    // `listRequests` uses the two-term keyset `(published_at, id) < ($1, $2)`
    // and skips the three-term NULLS LAST machinery the contractors' rating
    // sort needs. That is sound only because of a CHECK on `requests`:
    //
    //   CHECK (status NOT IN ('open','inProgress','completed')
    //          OR published_at IS NOT NULL)
    //
    // and the view being `WHERE status = 'open'`. This asserts the guarantee at
    // its source, so widening the view to include `closed` — which carries no
    // such promise — reds HERE, with a sentence, instead of silently dropping
    // rows from every page.
    const { rows } = await pool!.query(
      'SELECT count(*)::int AS n FROM request_board WHERE published_at IS NULL');
    assert.equal(rows[0].n, 0,
      'a board row has no published_at, so the keyset predicate is dropping rows');

    // AND THE CHECK IS STILL THERE, which the count above cannot tell you on an
    // empty board — zero rows satisfy it vacuously. This is the positive
    // control: the constraint exists in the catalogue whether or not any row
    // has ever exercised it.
    const c = await pool!.query(
      `SELECT count(*)::int AS n FROM pg_constraint
        WHERE conrelid = 'requests'::regclass AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%published_at IS NOT NULL%'`);
    assert.ok(c.rows[0].n >= 1,
      'the CHECK that guarantees a published_at on an open request is gone, so the '
      + 'two-term keyset in listRequests is no longer sound');
  });
});

describe('the board serves what it is given, newest first', () => {
  test('filters, ordering and the cursor, over rows that exist', async (t) => {
    if (needDb(t)) return;
    // OWNER, IN A TRANSACTION THAT IS ALWAYS ROLLED BACK: these rows are
    // uncommitted and no other connection can see them, so this is about the
    // statement's arithmetic and not about permissions.
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      const asWho = (await owner.query('SELECT current_user')).rows[0].current_user;
      assert.equal(asWho, 'mokawlon_owner',
        `this fixture inserts rows and is connected as '${asWho}'`);
      await owner.query('BEGIN');

      const cities = (await owner.query('SELECT id, region_id FROM cities ORDER BY id LIMIT 2')).rows;
      const trades = (await owner.query('SELECT id FROM trades ORDER BY id LIMIT 2')).rows;
      assert.equal(cities.length, 2, 'the city catalogue is not seeded');
      assert.equal(trades.length, 2, 'the trade catalogue is not seeded');

      const { rows: [cust] } = await owner.query(
        'INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id',
        [CUSTOMER_A, 'عميل الاختبار']);

      // Five requests, deliberately sharing one `published_at` in the middle:
      // the importer wraps a loader in ONE transaction so `now()` is identical
      // for every row it writes, which is exactly the tie the keyset has to
      // break on `id` rather than skip over.
      const stamps = ['2026-05-01T10:00:00Z', '2026-05-02T10:00:00Z',
                      '2026-05-02T10:00:00Z', '2026-05-02T10:00:00Z',
                      '2026-05-03T10:00:00Z'];
      const made: string[] = [];
      for (const [i, at] of stamps.entries()) {
        // `slug` IS NOT NULL WITH NO DEFAULT. Minting one is the write path's
        // job — D3, which does not exist yet — so a read-side fixture supplies
        // it explicitly, the same way `packages/db`'s own suite does. My first
        // version omitted it and the INSERT was refused, which is the fixture
        // gate working: a request without a public address cannot exist.
        const { rows: [r] } = await owner.query(
          `INSERT INTO requests (customer_id, slug, details, city_id, region_id,
                                 status, published_at)
           VALUES ($1, $2, $3, $4, $5, 'open', $6) RETURNING id`,
          [cust.id, `d1-fixture-${i}`, `طلب رقم ${i}`,
           cities[i % 2].id, cities[i % 2].region_id, at]);
        made.push(r.id as string);
        await owner.query(
          'INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1)',
          [r.id, trades[i % 2].id]);
      }

      // A request that is NOT open, to prove the view filters rather than the
      // route. Without it, "only open rows come back" would be satisfied by a
      // fixture in which nothing else exists.
      const { rows: [hidden] } = await owner.query(
        `INSERT INTO requests (customer_id, slug, details, city_id, region_id, status)
         VALUES ($1, 'd1-fixture-hidden', 'مسودة', $2, $3, 'pending') RETURNING id`,
        [cust.id, cities[0].id, cities[0].region_id]);

      const db = via(owner);
      const all = await listRequests(db, { limit: 50 });
      const ids = all.items.map((r) => r.id);
      for (const id of made) {
        assert.ok(ids.includes(id), `an open request never came back: ${id}`);
      }
      assert.ok(!ids.includes(hidden.id as string),
        'a request that is not open reached the public board');

      // NEWEST FIRST, and the tie broken rather than dropped.
      const mine = all.items.filter((r) => made.includes(r.id));
      const stampsBack = mine.map((r) => r.publishedAt);
      assert.deepEqual(stampsBack, [...stampsBack].sort().reverse(),
        'the board is not ordered newest first');
      assert.equal(new Set(mine.map((r) => r.id)).size, 5, 'a row came back twice');

      // PAGING IS A PARTITION over the fixture: follow the cursor the CODE
      // returns and every row appears exactly once, including across the tie.
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 10; page++) {
        const p: Awaited<ReturnType<typeof listRequests>> =
          await listRequests(db, { limit: 2, ...(cursor ? { cursor } : {}) });
        seen.push(...p.items.map((r) => r.id));
        cursor = p.nextCursor;
        if (!cursor) break;
      }
      assert.equal(cursor, null, 'the cursor never ran out — paging does not terminate');
      const missing = made.filter((id) => !seen.includes(id));
      assert.deepEqual(missing, [], `${missing.length} of the 5 rows were skipped by paging`);
      assert.equal(new Set(seen).size, seen.length, 'paging returned a row twice');

      // A CURSOR THE CODE MINTED IS ACCEPTED BY THE DATABASE, which the unit
      // tests cannot show: they never send one to Postgres.
      const first = await listRequests(db, { limit: 2 });
      assert.ok(first.nextCursor, 'no cursor was minted for a full page');
      assert.ok(decodeCursor(first.nextCursor), 'the minted cursor does not decode');

      // FILTERS, each with a control that they narrowed rather than emptied.
      const byCity = await listRequests(db, { city: Number(cities[0].id), limit: 50 });
      assert.ok(byCity.items.length > 0, 'the city filter returned nothing at all');
      assert.ok(byCity.items.every((r) => r.cityId === Number(cities[0].id)),
        'the city filter let another city through');
      assert.ok(byCity.items.length < mine.length + 1,
        'the city filter did not narrow anything');

      // THE FIXTURE ALTERNATES TRADES, so the expected set is known exactly and
      // the assertion can be an identity rather than a count. It was a count —
      // "returned something" and "no duplicates" — and a mutant that made the
      // filter match EVERYTHING passed it, because neither clause asks whether
      // the rows that came back have the trade. The same gap the city filter
      // did not have, three lines below, which is how it was spotted.
      const wantTrade = Number(trades[0].id);
      const expected = made.filter((_, i) => i % 2 === 0);
      const byTrade = await listRequests(db, { trade: wantTrade, limit: 50 });
      const got = byTrade.items.filter((r) => made.includes(r.id)).map((r) => r.id);
      assert.deepEqual([...got].sort(), [...expected].sort(),
        'the trade filter did not select exactly the rows that want that trade');
      assert.equal(new Set(byTrade.items.map((r) => r.id)).size, byTrade.items.length,
        'the trade filter returned a row more than once — it is joining, not EXISTS');
      assert.ok(got.length < made.length, 'the trade filter did not narrow anything');

      const after = await listRequests(db, { postedAfter: '2026-05-02T12:00:00Z', limit: 50 });
      assert.ok(after.items.every((r) => r.publishedAt > '2026-05-02T12:00:00Z'),
        'postedAfter let an older row through');
      assert.ok(after.items.length < mine.length, 'postedAfter did not narrow anything');
    } finally {
      await owner.query('ROLLBACK').catch(() => {});
      await owner.end();
    }
  });
});
