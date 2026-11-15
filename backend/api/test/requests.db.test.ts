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
import { listRequests, decodeCursor, requestSitemap } from '../../core/src/requests.ts';
import { encodeCursor } from '../../core/src/cursor.ts';
import { describeRejection } from '../../core/src/errors.ts';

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
    // THE CURSOR COMES FROM A REAL PAGE, never built by hand here.
    //
    // It used to be assembled inline, and when the cursor moved to a shared
    // module the payload gained a third element and this test went RED against a
    // route that was working. `mokawlon-2f`'s reading is the one to keep: that
    // is the SAME anti-pattern as C1's hand-built cursors, wearing its other
    // face. There, a manufactured cursor was a shape the code never minted and
    // the test stayed GREEN while page two was a 500. Here it was a shape the
    // code no longer mints and the test went red while the route was fine. Both
    // are a test asserting about an artefact it made up rather than one the
    // system produced; the red is the lucky face, because it announces itself.
    //
    // Taking it from `nextCursor` makes the test independent of the format
    // altogether — it cannot drift from the encoder, because it never sees one.
    // Taking it from a live `nextCursor` was the first attempt and it SKIPPED on
    // an empty board — a test that quietly checks nothing whenever a database
    // happens to be thin, which is the condition this suite exists to refuse.
    // The encoder needs no rows, and using it means the shape cannot drift:
    // this test and the route mint through the same function. What is exercised
    // here is the SQL — that both casts parse and plan against the real schema —
    // and the partition test above covers the paging behaviour over real rows.
    const cursor = encodeCursor(null, '2026-01-01 00:00:00.123456+00',
                                '01890a5d-ac96-774b-bcce-ffffffffffff');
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

      // FIVE REQUESTS SHARING ONE `now()`, WRITTEN BY THE DATABASE.
      //
      // The first version of this fixture passed a hand-written list of whole
      // seconds — '2026-05-02T10:00:00Z' and siblings — which has no ties AND no
      // sub-millisecond component, and those are the only two conditions under
      // which the keyset can fail. `mokawlon-3a` measured what that hid: five
      // rows genuinely sharing one `now()` page back as TWO, with three lost in
      // silence.
      //
      // It is the exact critique `mokawlon-2f` made of C1's cursor tests —
      // hand-built values of a shape the code never mints — recreated one route
      // later, in the test written to prevent it. And the distribution it models
      // is the one production will NOT have: the importer wraps each loader in
      // ONE transaction, so every request it writes shares a single `now()` to
      // the microsecond.
      //
      // `now()` inside a transaction is the same instant for every row, which is
      // both the tie and the microseconds in one fixture.
      const made: string[] = [];
      for (let i = 0; i < 5; i++) {
        const at = i === 0 ? "now() - interval '2 days'"
          : i === 4 ? "now() - interval '1 day'"
          : 'now()';
        // `slug` IS NOT NULL WITH NO DEFAULT. Minting one is the write path's
        // job — D3, which does not exist yet — so a read-side fixture supplies
        // it explicitly, the same way `backend/db`'s own suite does. My first
        // version omitted it and the INSERT was refused, which is the fixture
        // gate working: a request without a public address cannot exist.
        const { rows: [r] } = await owner.query(
          `INSERT INTO requests (customer_id, slug, details, city_id, region_id,
                                 status, published_at)
           VALUES ($1, $2, $3, $4, $5, 'open', ${at}) RETURNING id`,
          [cust.id, `d1-fixture-${i}`, `طلب رقم ${i}`,
           cities[i % 2].id, cities[i % 2].region_id]);
        made.push(r.id as string);
        await owner.query(
          'INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1)',
          [r.id, trades[i % 2].id]);
        // The first fixture also carries a SECOND trade and two photos, so the card's
        // heading list and its photo count are read over rows that have more than one
        // (7a). The second trade is at ordinal 2: the aggregate is ordered by it.
        if (i === 0) {
          await owner.query(
            'INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 2)',
            [r.id, trades[1].id]);
          await owner.query(
            `INSERT INTO request_photos (request_id, kind, ordinal, url) VALUES
               ($1, 'site', 1, 'https://x/PHOTO-SENTINEL-1.webp'),
               ($1, 'inspiration', 2, 'https://x/PHOTO-SENTINEL-2.webp')`, [r.id]);
        }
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
      // THE FIXTURE'S OWN CONTROL: without a genuine tie at sub-millisecond
      // precision this test is back to measuring the easy distribution.
      const { rows: [tie] } = await owner.query(
        `SELECT count(*)::int AS n, count(DISTINCT published_at)::int AS distinct_at
           FROM requests WHERE id = ANY($1::uuid[])`, [made]);
      assert.equal(tie.n, 5, 'the fixture did not insert five rows');
      assert.equal(tie.distinct_at, 3,
        'the three middle rows no longer share one timestamp, so the tie this '
        + 'test exists for is not being exercised');
      const { rows: [micro] } = await owner.query(
        `SELECT count(*)::int AS n FROM requests
          WHERE id = ANY($1::uuid[])
            AND date_part('microseconds', published_at)::int % 1000 <> 0`, [made]);
      assert.ok(micro.n > 0,
        'no fixture row carries sub-millisecond precision, so a cursor minted '
        + 'from a millisecond ISO string would round-trip and prove nothing');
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

      // THE CARD'S TRADES AND PHOTO COUNT, over rows that have more than one (7a).
      // The expected trades are read back from `request_trades` rather than written down,
      // and their ORDER is the customer's, which is what the card's heading prints.
      const withBoth = all.items.find((r) => r.slug === 'd1-fixture-0');
      assert.ok(withBoth, 'the fixture request is not on the board');
      const wantTrades = (await owner.query(
        `SELECT trade_id FROM request_trades t JOIN requests r ON r.id = t.request_id
          WHERE r.slug = 'd1-fixture-0' ORDER BY t.ordinal`)).rows.map((r) => Number(r.trade_id));
      assert.equal(wantTrades.length, 2, `CONTROL: the fixture has ${wantTrades.length} trades`);
      assert.deepEqual(withBoth.trades, wantTrades, 'the card lost the order the customer chose');
      // ONE: the fixture holds a site photo and an inspiration picture, and the card counts the
      // SITE's — what a Firestore card and the project's page count (rev, H5-0b-2b).
      assert.equal(withBoth.photoCount, 1);
      const noPhotos = all.items.find((r) => r.slug === 'd1-fixture-1');
      assert.equal(noPhotos?.photoCount, 0, 'a request with no photos counted some');
      assert.equal(noPhotos?.trades.length, 1);
      // The SITE photo is the card's cover since the owner's «yes is should» (15 Nov 2026); the inspiration picture,
      // and any other photo, never reaches the board, and the one URL is on the card that owns it alone.
      assert.equal(withBoth.coverPhoto, 'https://x/PHOTO-SENTINEL-1.webp', 'the site photo is not the cover');
      assert.equal(noPhotos?.coverPhoto, null, 'a request with no photos has a cover');
      assert.ok(!JSON.stringify(all.items).includes('PHOTO-SENTINEL-2'), 'an inspiration picture reached the board');
      assert.equal(JSON.stringify(all.items).split('PHOTO-SENTINEL').length - 1, 1, 'a photo URL is on the board more than once');

      // THE SITEMAP (7c): the open fixtures by slug, never the one that is not open, and
      // the last change rather than the posting date.
      const map = await requestSitemap(db, 5000);
      const mineInMap = map.filter((e) => e.slug.startsWith('d1-fixture-')).map((e) => e.slug);
      assert.equal(mineInMap.length, 5, `the sitemap holds ${mineInMap.join(', ')}`);
      assert.ok(!mineInMap.includes('d1-fixture-hidden'), 'a request that is not open is in the sitemap');
      const stamps = (await owner.query(
        `SELECT slug, updated_at, published_at FROM requests WHERE slug LIKE 'd1-fixture-%'`)).rows;
      const told = new Map(map.map((e) => [e.slug, e.updatedAt]));
      const older = stamps.find((r) => r.slug === 'd1-fixture-0');
      assert.ok(older && older.updated_at.getTime() !== older.published_at.getTime(),
        'CONTROL: the fixture was posted before it was written, so the two columns differ');
      for (const r of stamps.filter((x) => x.slug !== 'd1-fixture-hidden')) {
        assert.equal(told.get(r.slug), r.updated_at.toISOString(), `${r.slug}: the sitemap's date`);
      }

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

      // THE BOUNDARY IS DERIVED FROM THE FIXTURE, not written down. The rows are
      // now(), now() - 1 day and now() - 2 days, so a hard-coded date is either
      // before all of them or after all of them — which is how the first version
      // of this assertion passed while narrowing nothing, once the fixture moved
      // from fixed stamps to now().
      // AND IT SITS BETWEEN THE GROUPS, never ON a row. A row's `publishedAt` is
      // the millisecond display value while the stored key carries microseconds,
      // so a boundary equal to a row's displayed time is BELOW that row's real
      // value and the filter keeps it — my first attempt asserted three rows and
      // got four. Same truncation as the cursor defect, arriving in the test's
      // expectation instead of in the code. An hour past the second-oldest is
      // unambiguous, since the groups are a day apart.
      const byAge = [...mine].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
      const boundary = new Date(Date.parse(byAge[1].publishedAt) + 3600_000).toISOString();
      const expectedAfter = mine.filter((r) => r.publishedAt > boundary).map((r) => r.id);
      assert.ok(expectedAfter.length > 0 && expectedAfter.length < mine.length,
        'the boundary does not split the fixture, so this asserts nothing');
      const after = await listRequests(db, { postedAfter: boundary, limit: 50 });
      const gotAfter = after.items.filter((r) => made.includes(r.id)).map((r) => r.id);
      assert.deepEqual([...gotAfter].sort(), [...expectedAfter].sort(),
        'postedAfter did not select exactly the rows newer than the boundary');
    } finally {
      await owner.query('ROLLBACK').catch(() => {});
      await owner.end();
    }
  });
});
