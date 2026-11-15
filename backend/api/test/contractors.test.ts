// منصة مقاولون — the directory, and the two defences that keep a phone out.
//
// These are INDEPENDENT and each is tested by defeating the other. A test that
// asserts "no phone in the response" passes whether the phone was removed or
// never present, which is the same green-for-nothing this package opened on.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { buildServer } from '../src/server.ts';
import {
  listContractors, encodeCursor, decodeCursor, CONTRACTOR_PAGE_SCHEMA, anyRatedContractor,
  CONTRACTOR_QUERY_SCHEMA, CONTRACTOR_FILTERS, type Queryer, contractorSitemap, SITEMAP_MAX,
} from '../../core/src/contractors.ts';
import { BadCursorError } from '../../core/src/cursor.ts';

/** A database that returns whatever it is handed, and records the SQL. */
function fakeDb(rows: Record<string, unknown>[]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: '00000000-0000-7000-8000-000000000001', slug: 'abu-ahmad-x7k2m9',
  name: 'مؤسسة البناء', image_url: '', about_me: 'مقاولات عامة',
  city_id: 3, region_id: 1, verification_status: 'verified',
  is_available: true, rating_count: 4, rating_avg: '4.5',
  sort_key: '2026-01-01T00:00:00.000Z', ...over,
});

describe('a phone cannot reach the caller, by two separate routes', () => {
  test('the shaping drops a column the row happens to carry', async () => {
    // DEFENCE ONE, tested with the schema out of the way. The view has no phone
    // column today; this is what holds if somebody adds one, or swaps the view
    // for a `SELECT *`.
    const { db } = fakeDb([row({ phone: '+9665XXXXXXXX', email: 'x@y.z',
                                 suspension_reason: 'fraud' })]);
    const page = await listContractors(db);
    const card = page.items[0] as unknown as Record<string, unknown>;
    for (const leaked of ['phone', 'email', 'suspension_reason', 'sort_key']) {
      assert.equal(card[leaked], undefined, `the shaping passed ${leaked} through`);
    }
    // The control: it did not simply return nothing.
    assert.equal(card.name, 'مؤسسة البناء');
    assert.equal(card.verified, true);
  });

  test('the response schema drops one the shaping let through', async () => {
    // DEFENCE TWO, tested with the shaping out of the way — a handler that
    // returns the phone directly. Without this the schema is asserted about a
    // value that was never there.
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: CONTRACTOR_PAGE_SCHEMA } } },
      async () => ({ items: [{ id: 'a', name: 'n', verified: false,
                               phone: '+9665XXXXXXXX' }], nextCursor: null }));
    const res = await app.inject({ method: 'GET', url: '/x' });
    assert.equal(res.body.includes('9665'), false, 'the response schema kept a phone');
    assert.equal(res.json().items[0].name, 'n', 'the schema dropped everything');
    await app.close();
  });
});

describe('the directory route', () => {
  test('refuses rather than serving an empty directory with no database', async () => {
    // "No contractors" and "no database" must not look the same to a caller.
    const app = buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'not_configured');
    await app.close();
  });

  test('a malformed query is a 400, not a NaN in the SQL', async () => {
    const { db, seen } = fakeDb([]);
    const app = buildServer({ probes: [], keys: [], db });
    for (const bad of ['limit=abc', 'limit=0', `limit=${1000}`, 'sort=sideways',
                       'minRating=9', 'city=-1', 'region=0',
                       // 54a: an instant, never a bare date — a bare date resolves by the
                       // session's TimeZone and means a different moment per connection.
                       'joinedAfter=notadate', 'joinedAfter=2026-01-01',
                       // A RAW `+` in a query is a space: `…T00:00:00 03:00` is not an instant. The
                       // offset must travel as `%2B03:00` (Dart's Uri does; a hand-built URL does not).
                       'joinedAfter=2026-01-01T00:00:00+03:00']) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/contractors?${bad}` });
      assert.equal(res.statusCode, 400, `${bad} was accepted`);
    }
    assert.deepEqual(seen, [], 'a rejected query still reached the database');
    await app.close();
  });

  test('an unknown parameter is REFUSED, and never reaches the database',
    async () => {
      // I asserted this first, measured a 200, and corrected the test — which
      // was the wrong end to correct. ajv's `removeAdditional` defaults on, so
      // `additionalProperties: false` was deleting the key rather than
      // refusing it; `buildServer` turns that off now.
      //
      // A dropped filter widens rather than narrows: a typo'd `?city=` returns
      // every city and the caller cannot tell. (`mokawlon-2f`.)
      const { db, seen } = fakeDb([]);
      const app = buildServer({ probes: [], keys: [], db });
      for (const stray of ['nonsense=1', 'utm_source=x', 'citty=3', 'verifed=true']) {
        const res = await app.inject({ method: 'GET', url: `/api/v1/contractors?${stray}` });
        assert.equal(res.statusCode, 400, `${stray} was accepted`);
      }
      assert.deepEqual(seen, [], 'a refused query still reached the database');
      await app.close();
    });

  test('and refusing them costs no type coercion', async () => {
    // The control on the fix. `removeAdditional: false` could plausibly have
    // disabled ajv's coercion with it, which would turn `?limit=5` into the
    // STRING '5' and hand that to SQL. It does not.
    const { db, seen } = fakeDb([]);
    const app = buildServer({ probes: [], keys: [], db });
    const res = await app.inject({
      method: 'GET', url: '/api/v1/contractors?city=3&limit=5&verified=true' });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(seen[0].params, [3, 6], 'a parameter arrived as text, not a number');
    await app.close();
  });

  test('every value reaches SQL as a parameter, never as text', async () => {
    // The filters are the only caller-controlled part of this query. A value
    // interpolated instead of bound is the whole of SQL injection.
    const { db, seen } = fakeDb([]);
    const app = buildServer({ probes: [], keys: [], db });
    await app.inject({ method: 'GET',
      url: '/api/v1/contractors?trade=7&city=3&verified=true&minRating=4&limit=5' });
    const { sql, params } = seen[0];
    // The PROPERTY, not the text: comments are stripped first (a comment naming a
    // session tripped the old `sql.includes('7')`), and a placeholder like `$7` is not
    // the value. What must not appear is the value as a literal of its own.
    const code = sql.replace(/--[^\n]*/g, '');
    assert.equal(/(^|[^$\w])7(?![\w.])/.test(code), false, 'a filter value was written into the SQL');
    assert.deepEqual(params, [7, 3, 4, 6]);
    // The floor is on the STARS THE CARD SHOWS, the overall rating (owner, 15 Nov 2026: «use the
    // starts on hte cards and this should be the over all rating»): not the fair score the order
    // sorts by, which it read before (mokawlon-47, 8b), and not the project-only average.
    assert.match(code, /d\.rating_overall >= \$3/);
    assert.ok(!/rating_(avg|score|fair) >=/.test(code), 'the floor compares a number the card does not show');
    await app.close();
  });
});

describe('paging', () => {
  test('a cursor minted for one sort is refused by the other', () => {
    // Replayed across sorts it would compare a score to a timestamp: an error
    // at best, a silently empty page at worst.
    // A REAL UUID, because that is what the code mints. This read `'id-1'`, and
    // when the shared cursor started requiring a uuid the test failed — third
    // instance tonight of a fixture built from a value the code never produces,
    // after D1's hand-written whole seconds and its fake row with no sort_key.
    const ROW = '01890a5d-ac96-774b-bcce-b302099a8057';
    const c = encodeCursor('rating', '4.5', ROW);
    assert.deepEqual(decodeCursor(c, 'rating'), { key: '4.5', id: ROW });
    assert.equal(decodeCursor(c, 'newest'), null);
  });

  test('AND AN ID THAT IS NOT A UUID IS REFUSED, which this route needed',
    () => {
      // Latent here until the cursor moved to a shared module. This route's
      // predicate casts the id, so a cursor carrying anything else reached
      // `::uuid` and Postgres answered 22P02 — measured against a real database,
      // and since the error handler landed that is a 500 saying only `internal`
      // for what is a caller's malformed input. D1 had the check and C1 did not;
      // one module means one answer.
      for (const bad of ["'; DROP--", 'id-1', '', '01890a5d-ac96-774b-bcce']) {
        const c = encodeCursor('newest', '2026-01-01T00:00:00Z', bad);
        assert.equal(decodeCursor(c, 'newest'), null, `accepted id ${JSON.stringify(bad)}`);
      }
  });

  test('an unreadable cursor decodes to nothing, and C1 refuses it before any query (NIT-2b)', async () => {
    // It started again at page one, which the app appends under the rows it already shows.
    for (const bad of ['', 'not-base64!!', Buffer.from('{}').toString('base64url'),
                       Buffer.from('[1,2]').toString('base64url'),
                       Buffer.from('["newest",null,3]').toString('base64url')]) {
      assert.equal(decodeCursor(bad, 'newest'), null, `${bad} was accepted`);
      if (bad === '') continue;   // an empty cursor is no cursor: the route's schema takes none shorter than one
      const { db, seen } = fakeDb([row()]);
      await assert.rejects(listContractors(db, { cursor: bad }), BadCursorError, `${bad} answered a page`);
      assert.equal(seen.length, 0, `${bad} reached the database`);
    }
  });

  test('a full page offers a cursor and a short one does not', async () => {
    const many = Array.from({ length: 16 }, (_, i) =>
      row({ id: `00000000-0000-7000-8000-00000000000${i.toString(16)}` }));
    const full = await listContractors(fakeDb(many).db, { limit: 15 });
    assert.equal(full.items.length, 15, 'the extra row was returned to the caller');
    assert.ok(full.nextCursor, 'a full page offered no way to continue');

    const short = await listContractors(fakeDb([row()]).db, { limit: 15 });
    assert.equal(short.nextCursor, null, 'a short page offered a cursor to nowhere');
  });

  test('THE NEWEST CURSOR CARRIES NO KEY: the creation instant never leaves the server', async () => {
    // The key would be the account's exact creation instant, which the card rounds to a
    // day; with limit=1 a cursor would hand it out per contractor (mokawlon-47).
    const many = Array.from({ length: 3 }, (_, i) =>
      row({ id: `00000000-0000-7000-8000-00000000000${i}`, sort_key: null }));
    const { db, seen } = fakeDb(many);
    const page = await listContractors(db, { limit: 2 });
    assert.ok(/NULL::text AS sort_key/.test(seen[0].sql), seen[0].sql);
    assert.ok(!/created_at::text AS sort_key/.test(seen[0].sql), 'the instant is minted into the cursor');
    const decoded = decodeCursor(page.nextCursor!, 'newest');
    assert.deepEqual(decoded, { key: null, id: '00000000-0000-7000-8000-000000000001' });
  });

  test('and following it reads the key back by id, before the page query', async () => {
    const { db, seen } = fakeDb([]);
    const id = '00000000-0000-7000-8000-000000000001';
    // No row comes back, so the contractor left the directory: refused (NIT-2b), and no page is read — where the page
    // started again with no keyset predicate at all, and the app appended page one under the list.
    await assert.rejects(listContractors(db, { cursor: encodeCursor('newest', null, id) }), BadCursorError);
    assert.match(seen[0].sql, /SELECT created_at::text AS k FROM contractor_directory WHERE id = \$1/);
    assert.deepEqual(seen[0].params, [id]);
    assert.equal(seen.length, 1, 'a page was read for a cursor whose contractor left');
  });
});

describe("the card carries what the website's card shows (8a)", () => {
  test('trades, the portfolio COUNT, the response time and the join date, off the row', async () => {
    const { db } = fakeDb([row({
      trades: [7, 3], portfolio_count: '3', avg_response_minutes: '42.50',
      joined_on: '2025-01-02',
    })]);
    const [c] = (await listContractors(db, {})).items;
    assert.deepEqual(c.trades, [7, 3]);
    assert.equal(c.portfolioCount, 3);
    assert.equal(c.responseMinutes, 42.5);
    assert.equal(c.joinedAt, '2025-01-02');
    // Absent is empty, zero and null, never undefined.
    const [none] = (await listContractors(fakeDb([row({ trades: null, portfolio_count: null,
      avg_response_minutes: null, joined_on: null })]).db, {})).items;
    assert.deepEqual([none.trades, none.portfolioCount, none.responseMinutes, none.joinedAt], [[], 0, null, '']);
  });

  test('the statement aggregates per row, primary trade first, and selects no portfolio photo', async () => {
    const { db, seen } = fakeDb([]);
    await listContractors(db, {});
    const sql = seen[0].sql;
    assert.ok(/array_agg\(t\.trade_id ORDER BY t\.is_primary DESC, t\.ordinal\)/.test(sql), sql);
    assert.ok(/count\(\*\) FROM contractor_portfolio p WHERE p\.account_id = d\.id/.test(sql), sql);
    assert.ok(!/JOIN contractor_(trades|portfolio)/.test(sql), 'a child table is joined, so a page can carry duplicates');
    assert.ok(!/p\.image_url/.test(sql), 'a portfolio photo is selected for a card');
    // THE JOIN DATE IS A DAY, NOT AN INSTANT: the exact creation time is a near-unique key.
    assert.ok(/to_char\(d\.created_at AT TIME ZONE 'Asia\/Riyadh', 'YYYY-MM-DD'\) AS joined_on/.test(sql), sql);
    assert.ok(!/d\.created_at,/.test(sql), 'the exact creation instant is selected for the card');
  });

  test('a region is its own bound filter, on the querystring and in the invariant list (54a)', async () => {
    const { db, seen } = fakeDb([]);
    await listContractors(db, { region: 4 });
    assert.ok(/WHERE d\.region_id = \$1/.test(seen[0].sql), seen[0].sql);
    assert.equal(seen[0].params[0], 4);
    // Inverted in 54a (Elsaid, 23 Sep): the phone is a caller that cannot ask core in process.
    // C6's GROUPED_BY is unchanged — the geo test holds GROUPED_BY ⊆ CONTRACTOR_FILTERS.
    assert.ok('region' in CONTRACTOR_QUERY_SCHEMA.properties, 'region left the public querystring');
    assert.ok((CONTRACTOR_FILTERS as readonly string[]).includes('region'), "C6's invariant list lost region");
  });

  test('joinedAfter is a bound filter on the account\'s creation, declared as an INSTANT (54a)', async () => {
    const { db, seen } = fakeDb([]);
    await listContractors(db, { joinedAfter: '2026-01-01T00:00:00+03:00' });
    // The comparison is against the Riyadh DAY of the instant, never the instant (54a fix):
    // the published field is a day, and a finer WHERE would leak the rest by bisection.
    assert.ok(/WHERE d\.created_at > \(date_trunc\('day', \$1::timestamptz AT TIME ZONE 'Asia\/Riyadh'\) AT TIME ZONE 'Asia\/Riyadh'\)/.test(seen[0].sql), seen[0].sql);
    assert.equal(seen[0].params[0], '2026-01-01T00:00:00+03:00');
    // And over the route, encoded, the instant reaches core intact.
    const app = buildServer({ probes: [], keys: [], db });
    const res = await app.inject({ method: 'GET', url: `/api/v1/contractors?joinedAfter=${encodeURIComponent('2026-01-01T00:00:00+03:00')}` });
    assert.notEqual(res.statusCode, 400, res.body);
    assert.ok(seen.some((s) => s.params.includes('2026-01-01T00:00:00+03:00')), 'the encoded instant did not reach the query as itself');
    await app.close();
    const declared = (CONTRACTOR_QUERY_SCHEMA.properties as Record<string, { format?: string }>).joinedAfter;
    assert.equal(declared?.format, 'date-time', 'a bare date would resolve by the session TimeZone');
    assert.ok((CONTRACTOR_FILTERS as readonly string[]).includes('joinedAfter'), 'it narrows the population');
  });

  test('and the response schema names the four fields, so the serialiser keeps them', () => {
    const props = CONTRACTOR_PAGE_SCHEMA.properties.items.items.properties as Record<string, unknown>;
    for (const k of ['trades', 'portfolioCount', 'responseMinutes', 'joinedAt']) assert.ok(k in props, k);
  });

  test('the card carries its stars: the overall and every rating it is made of, beside the project figures (0456)', async () => {
    // From the row the query returns, as the view sends numerics: text.
    const { db } = fakeDb([row({ rating_overall: '4.8', rating_overall_count: 12 }), row({ id: '00000000-0000-7000-8000-000000000002' })]);
    const app = buildServer({ probes: [], keys: [], db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/contractors?sort=rating' });
    assert.equal(res.statusCode, 200, res.body);
    const items = (JSON.parse(res.body) as { items: Record<string, unknown>[] }).items;
    // Over the ROUTE, so the serialiser is in the path: a field its schema does not name is dropped there.
    assert.deepEqual(items[0].overall, { count: 12, avg: 4.8 });
    assert.deepEqual([items[0].ratingCount, items[0].ratingAvg], [4, 4.5], 'the project figures are not the card stars, and stay');
    assert.deepEqual(items[1].overall, { count: 0, avg: null }, 'an unrated contractor: no stars, never 0.0');
    await app.close();
  });
});

describe('whether the rating sort is offered (8a)', () => {
  test('one EXISTS over the directory view, answered as a boolean', async () => {
    const seen: string[] = [];
    const answer = (rated: unknown): Queryer => ({ query: async (sql) => { seen.push(sql); return { rows: [{ rated }] }; } });
    assert.equal(await anyRatedContractor(answer(true)), true);
    assert.equal(await anyRatedContractor(answer(false)), false);
    assert.equal(await anyRatedContractor(answer(null)), false);
    // Rated of ANY kind (0456): the order is the overall's, so a contractor rated only on a property is in its rated region.
    assert.ok(/EXISTS \(SELECT 1 FROM contractor_directory WHERE rating_fair IS NOT NULL\)/.test(seen[0]), seen[0]);
  });
});

describe("the website's sitemap (8d)", () => {
  test('name slugs from the directory, newest first, the limit capped, and no phone asked for', async () => {
    const { db, seen } = fakeDb([{ slug: 'abu-ahmad-x7k2m9' }]);
    assert.deepEqual(await contractorSitemap(db, 10), { items: [{ slug: 'abu-ahmad-x7k2m9' }], truncated: false });
    const sql = seen[0].sql;
    assert.ok(/FROM contractor_directory d/.test(sql), sql);
    assert.ok(/WHERE d.slug IS NOT NULL/.test(sql), sql);
    // EXACTLY this order: the ascending tiebreak halved the buffers (the query's comment),
    // and no behaviour would change if it flipped back (mokawlon-47, 8d verification).
    assert.ok(/ORDER BY d\.created_at DESC, d\.id\s+LIMIT/.test(sql), sql);
    // The comment beside the query names the index it matches; the statement itself must
    // not read the table behind the view, nor any phone.
    const code = sql.replace(/--[^\n]*/g, '');
    assert.ok(!/phone|accounts/.test(code), 'the sitemap reads past the directory view');
    // One row past the limit, so a full page can be told from a cut one.
    assert.deepEqual(seen[0].params, [11]);
    await contractorSitemap(db, 10 ** 9);
    await contractorSitemap(db, -1);
    assert.deepEqual([seen[1].params, seen[2].params], [[SITEMAP_MAX + 1], [SITEMAP_MAX + 1]]);
    assert.equal(SITEMAP_MAX, 5000);
  });

  test('truncated only when a row past the limit came back: exactly the limit is complete', async () => {
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ slug: `c-${i}` }));
    const exactly = await contractorSitemap(fakeDb(rows(3)).db, 3);
    assert.deepEqual([exactly.items.length, exactly.truncated], [3, false]);
    const over = await contractorSitemap(fakeDb(rows(4)).db, 3);
    assert.deepEqual([over.items.length, over.truncated], [3, true]);
    assert.ok(!over.items.some((e) => e.slug === 'c-3'), 'the extra row was published');
  });
});

