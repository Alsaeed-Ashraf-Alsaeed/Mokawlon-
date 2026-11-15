// منصة مقاولون — D1, without a database.
//
// These hand the query a fabricated row, so they say nothing about whether the
// SQL is valid against the schema — `requests.db.test.ts` is the only thing that
// does. What they cover is the paging arithmetic, which filters reach SQL, and
// that the columns a public board must not carry do not reach a caller.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/contractors.ts';
import {
  listRequests, encodeCursor, decodeCursor, BadCursorError,
  REQUEST_PAGE_SCHEMA, MAX_LIMIT, requestSitemap, SITEMAP_MAX,
} from '../../core/src/requests.ts';

/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';
const ID = '01890a5d-ac96-774b-bcce-b302099a8057';
const ID2 = '01890a5d-ac96-774b-bcce-b302099a8058';

function fakeDb(rows: Record<string, unknown>[]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: ID, slug: 'sabaka-riyadh-7h3k9q', details: 'ترميم دورة مياه',
  city_id: 3, region_id: 1, district_id: 42,
  project_type_key: 'renovation', contract_scope: 'supplyAndInstall',
  budget_min: '5000', budget_max: '9000', is_urgent: false,
  applications_count: 2, published_at: new Date('2026-03-04T09:00:00Z'),
  trades: [7, 3], photo_count: '2',
  // THE FIXTURE CARRIES BOTH, because the real query returns both and they are
  // deliberately different. `published_at` is what `pg` hands back — a JS Date,
  // millisecond precision — and `sort_key` is the `::text` rendering, which keeps
  // the microseconds a Date cannot hold. The cursor is minted from the second;
  // minting it from the first is the defect that lost rows, and a fake row
  // carrying only the Date would let that defect back in unnoticed.
  sort_key: '2026-03-04 09:00:00.123456+00',
  views: 11, ...over,
});

describe('a request card carries what a contractor needs to decide, and no more', () => {
  test('A STATE THE VIEW MUST NOT HOLD IS PRINTED AS CLOSED (rev, OC-3 LOW 4): a card whose row says `pending` says `closed`; each of the four says itself', async () => {
    for (const [s, want] of [['pending', 'closed'], ['rejected', 'closed'], ['archived', 'closed'],
      ['open', 'open'], ['closed', 'closed'], ['inProgress', 'inProgress'], ['completed', 'completed']]) {
      const { db } = fakeDb([row({ status: s })]);
      assert.equal((await listRequests(db)).items[0].status, want, s);
    }
  });

  test('THE SHAPING DROPS A COLUMN THE ROW HAPPENS TO CARRY', async () => {
    // DEFENCE ONE, with the schema out of the way. The view no longer selects
    // the coordinate, so the first of these is a belt against it coming back;
    // the rest are columns the view really does carry.
    const { db } = fakeDb([row({
      location: '(46.7,24.7)', customer_id: ID2, search: "'ترميم':1",
      specs: { phone: LEAK }, customer_phone: LEAK, location_url: 'https://maps/x',
    })]);
    const page = await listRequests(db);
    const c = page.items[0] as unknown as Record<string, unknown>;
    for (const leaked of ['location', 'customer_id', 'customerId', 'search',
                          'specs', 'customer_phone', 'location_url', 'sort_key']) {
      assert.equal(c[leaked], undefined, `the shaping passed ${leaked} through`);
    }
    // The control: it did not simply return nothing.
    assert.equal(c.details, 'ترميم دورة مياه');
    assert.equal(c.applicationsCount, 2);
  });

  test('DEFENCE TWO: the response schema drops one the shaping let through',
    async () => {
      // With the shaping out of the way — a handler returning them directly —
      // so this asserts the schema and not `card()`.
      const app = Fastify({ logger: false });
      app.get('/x', { schema: { response: { 200: REQUEST_PAGE_SCHEMA } } },
        async () => ({ items: [{ id: 'a', details: 'd', publishedAt: 'p',
                                 customerId: ID2, customerPhone: LEAK,
                                 location: '(46.7,24.7)' }], nextCursor: null }));
      const res = await app.inject({ method: 'GET', url: '/x' });
      for (const leaked of ['9665', ID2, '46.7']) {
        assert.equal(res.body.includes(leaked), false, `the schema kept ${leaked}`);
      }
      assert.equal(res.json().items[0].details, 'd', 'the schema dropped everything');
      await app.close();
    });

  test('THE DESCRIPTION IS A STRING on every card since 0316: a null — which the view cannot send, its column is NOT NULL — reads as a blank description, in the shaping and on the wire', async () => {
    // 0305's gate made `null` mean "withheld", and no client reads that any more (OC-2b, OC-2c):
    // a null that ever came back must not look like the gate returning.
    const { db } = fakeDb([row({ details: null })]);
    assert.equal((await listRequests(db)).items[0].details, '');
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: REQUEST_PAGE_SCHEMA } } },
      async () => ({ items: [{ id: 'a', details: null, publishedAt: 'p' }], nextCursor: null }));
    const res = await app.inject({ method: 'GET', url: '/x' });
    assert.equal(res.json().items[0].details, '', 'the schema let a null through');
    await app.close();
  });

  test('a timestamp is ISO, not the server\'s locale', async () => {
    const { db } = fakeDb([row()]);
    const page = await listRequests(db);
    assert.equal(page.items[0].publishedAt, '2026-03-04T09:00:00.000Z');
  });

  test('numeric money comes back as a number, not a string', async () => {
    // `pg` hands back `numeric` as a STRING to keep the precision it cannot fit
    // in a double. Left alone it would serialise as `"5000"` and every client
    // comparing budgets would compare text — where "9000" < "5000" is false and
    // "10000" < "5000" is TRUE.
    const { db } = fakeDb([row()]);
    const page = await listRequests(db);
    assert.equal(page.items[0].budgetMin, 5000);
    assert.equal(page.items[0].budgetMax, 9000);
  });
});

describe('what the response serialiser does to a nested object', () => {
  // NOT A TEST OF THIS ROUTE — D1 serves no `specs` — but of the framework
  // behaviour D2's design is about to rest on. `mokawlon-2f` measured it after
  // I asserted the opposite in a comment: the serialiser drops what a schema
  // does not name at EVERY level, so enumerating the permitted keys of a jsonb
  // column IS a defence. Pinned because "we can enumerate spec keys and the
  // serialiser will drop the rest" is a claim about `fast-json-stringify` that
  // a version bump could quietly falsify, and nothing else here would notice.
  const serve = async (specsSchema: Record<string, unknown>) => {
    const app = Fastify({ logger: false });
    app.get('/x', { schema: { response: { 200: {
      type: 'object', properties: { specs: specsSchema }, required: ['specs'],
    } } } }, async () => ({ specs: { rooms: '3', callMe: LEAK } }));
    const res = await app.inject({ method: 'GET', url: '/x' });
    await app.close();
    return res;
  };

  test('naming the keys drops an undeclared one, with or without additionalProperties',
    async () => {
      for (const schema of [
        { type: 'object', properties: { rooms: { type: 'string' } },
          additionalProperties: false },
        { type: 'object', properties: { rooms: { type: 'string' } } },
      ]) {
        const res = await serve(schema);
        assert.deepEqual(res.json().specs, { rooms: '3' });
        assert.ok(!res.body.includes('9665'), 'a phone survived a naming schema');
      }
    });

  test('a schema that DECLINES to describe the object passes it through whole',
    async () => {
      for (const schema of [{}, { type: 'object', additionalProperties: true },
                            { additionalProperties: { type: 'string' } }]) {
        const res = await serve(schema);
        assert.ok(res.body.includes('9665'),
          `${JSON.stringify(schema)} filtered, so the rule above is not the rule`);
      }
    });

  test('AND A BARE `{ type: object }` DROPS EVERYTHING, SILENTLY', async () => {
    // The trap, and the reason all six spellings were worth measuring: this one
    // looks like the other two that pass everything through and behaves like
    // neither. A reviewer sees `specs` declared; a client gets `{}`; nothing
    // errors. Same shape as a field that looks guarded and is not, with the
    // sign reversed.
    const res = await serve({ type: 'object' });
    assert.deepEqual(res.json().specs, {},
      'a bare object schema no longer empties the object — the trap has moved');
  });
});

describe('paging', () => {
  test('a cursor round-trips, and a mangled one is refused rather than ignored',
    async () => {
      const c = encodeCursor('2026-03-04T09:00:00.000Z', ID);
      assert.deepEqual(decodeCursor(c), { publishedAt: '2026-03-04T09:00:00.000Z', id: ID });
      for (const bad of ['', 'not-base64!!', Buffer.from('{}').toString('base64url'),
                         Buffer.from('["only-one"]').toString('base64url'),
                         Buffer.from(JSON.stringify(['2026-03-04', 'not-a-uuid']))
                           .toString('base64url'),
                         Buffer.from(JSON.stringify(['not-a-date', ID]))
                           .toString('base64url')]) {
        assert.equal(decodeCursor(bad), null, `accepted a bad cursor: ${bad}`);
      }
    });

  test('A CURSOR THIS ROUTE DID NOT MINT IS AN ERROR, NOT PAGE ONE', async () => {
    // Answering the first page would silently restart the caller's pagination,
    // which reads to them as the board having changed under them — and it is
    // the shape that hides a cursor bug, because the symptom is a duplicate
    // page rather than a failure.
    const { db, seen } = fakeDb([]);
    await assert.rejects(() => listRequests(db, { cursor: 'rubbish' }),
      (e: unknown) => e instanceof BadCursorError);
    assert.deepEqual(seen, [], 'a query was made for a cursor that never parsed');
  });

  test('a bad uuid in a cursor never reaches a ::uuid cast', async () => {
    const bad = Buffer.from(JSON.stringify(['2026-03-04T09:00:00Z', "'; DROP--"]))
      .toString('base64url');
    const { db, seen } = fakeDb([]);
    await assert.rejects(() => listRequests(db, { cursor: bad }));
    assert.deepEqual(seen, [], 'a malformed cursor reached the database');
  });

  test('the query asks for one more than the limit, and does not return it',
    async () => {
      const { db, seen } = fakeDb(Array.from({ length: 4 }, (_, i) =>
        row({ id: `01890a5d-ac96-774b-bcce-b30209900${10 + i}` })));
      const page = await listRequests(db, { limit: 3 });
      assert.equal(page.items.length, 3, 'the extra row was served');
      assert.equal(seen[0].params[seen[0].params.length - 1], 4,
        'the limit sent to SQL is not limit + 1, so a next page cannot be detected');
      assert.ok(page.nextCursor, 'a fourth row came back and nextCursor is null');
    });

  test('the last page has no cursor', async () => {
    const { db } = fakeDb([row()]);
    const page = await listRequests(db, { limit: 3 });
    assert.equal(page.nextCursor, null);
  });

  test('an empty page has no cursor and does not throw', async () => {
    const { db } = fakeDb([]);
    assert.deepEqual(await listRequests(db, {}), { items: [], nextCursor: null });
  });

  test('THE CURSOR CARRIES THE FULL-PRECISION KEY, NOT THE DISPLAYED ONE',
    async () => {
      // The unit half of the defect `mokawlon-3a` measured against a database.
      // A cursor minted from the response's `publishedAt` loses the microseconds
      // the stored key has, and the next page then asks for rows strictly less
      // than a value BELOW every tied row — so it returns none of them and the
      // list looks finished. Here it is visible as a plain string comparison.
      const { db } = fakeDb([row(), row({ id: ID2 })]);
      const page = await listRequests(db, { limit: 1 });
      const decoded = decodeCursor(page.nextCursor!);
      assert.equal(decoded?.publishedAt, '2026-03-04 09:00:00.123456+00',
        'the cursor was minted from the display value and lost precision');
      assert.notEqual(decoded?.publishedAt, page.items[0].publishedAt,
        'the sort key and the display value are the same string, so this fixture '
        + 'can no longer tell the defect from the fix');
    });

  test('the cursor points at the LAST row served, not the last row fetched',
    async () => {
      // With limit+1 fetched, taking the cursor from `rows` rather than from
      // `items` would skip a row on every page — the classic off-by-one that
      // shows up as "some requests never appear".
      const { db } = fakeDb([row({ id: ID }), row({ id: ID2 })]);
      const page = await listRequests(db, { limit: 1 });
      assert.deepEqual(decodeCursor(page.nextCursor!)?.id, ID);
    });
});

describe('filters reach SQL as parameters', () => {
  const paramsFor = async (q: Record<string, unknown>) => {
    const { db, seen } = fakeDb([]);
    await listRequests(db, q);
    return seen[0];
  };

  test('a trade is an EXISTS, not a join', async () => {
    // A request may want up to five trades. A join would return the row once
    // per match, so a page would carry duplicates AND the keyset would step
    // past rows it had already shown — a filter that silently loses requests.
    const s = await paramsFor({ trade: 7 });
    assert.ok(/EXISTS\s*\(SELECT 1 FROM request_trades/.test(s.sql),
      'the trade filter is not an EXISTS');
    assert.ok(!/JOIN\s+request_trades/i.test(s.sql), 'the trade filter joins');
    assert.equal(s.params[0], 7);
  });

  test('every filter is a parameter and none is interpolated', async () => {
    const s = await paramsFor({ trade: 7, city: 3, region: 1,
                                postedAfter: '2026-01-01T00:00:00Z' });
    assert.deepEqual(s.params.slice(0, 4), [7, 3, 1, '2026-01-01T00:00:00Z']);
    for (const v of ['7', '3', '2026-01-01']) {
      assert.ok(!s.sql.includes(`'${v}'`), `${v} was interpolated into the SQL`);
    }
  });

  test('no filters means only the VIEWER\'S OWN BLOCKS, which names no parameter (H5-0b-1)', async () => {
    const s = await paramsFor({});
    // THE BOARD'S OWN WHERE, between the view and the ORDER BY. The card's trade and photo
    // aggregates are subqueries with WHERE clauses of their own (7a), and a bare /WHERE/
    // over the whole statement reads those as a filter — the same trap the properties and
    // listings suites hit with their cover-image subquery.
    const board = s.sql.slice(s.sql.indexOf('FROM request_board b'), s.sql.lastIndexOf('ORDER BY'));
    // The one clause every board carries: the caller's own blocks, keyed on the caller the
    // transaction names — NULL for a guest, whose board it leaves untouched.
    const where = board.slice(board.search(/\bWHERE\b/));
    assert.match(where, /^WHERE NOT EXISTS \(SELECT 1 FROM blocks bl\s+WHERE bl\.blocker_id = app_account_id\(\) AND bl\.blocked_id = b\.customer_id\)\s*$/,
      `an unfiltered board built more than the block clause: ${where}`);
    // No parameter: the only value is the limit, one more than the page.
    assert.deepEqual(s.params, [16]);
  });

  test('THE CONTRACTOR\'S TRADES: any of them as ONE array parameter, OR no services at all — not a project whose every label was unknown (H5-0b-1, 0310)', async () => {
    const s = await paramsFor({ trades: [3, 17] });
    assert.deepEqual(s.params[0], [3, 17]);
    assert.match(s.sql, /t\.trade_id = ANY\(\$1::smallint\[\]\)\)\s+OR \(NOT EXISTS \(SELECT 1 FROM request_trades t WHERE t\.request_id = b\.id\)\s+AND NOT b\.services_unmapped\)\)/,
      'the trades filter is not "any of these, or none named"');
    // `trade` stays exact: no untraded arm beside it.
    const one = await paramsFor({ trade: 7 });
    assert.ok(!/OR NOT EXISTS \(SELECT 1 FROM request_trades/.test(one.sql), 'the exact trade lets the uncategorised in');
  });
});

describe('the requests route', () => {
  const serve = (rows: Record<string, unknown>[]) =>
    buildServer({ probes: [], keys: [], db: fakeDb(rows).db });

  test('no database is 503, not an empty board', async () => {
    // An empty board reads as "no work available", which is a lie a contractor
    // would act on by closing the app.
    const app = buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/requests' });
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'not_configured');
    await app.close();
  });

  test('a bad cursor is 400 and names itself', async () => {
    const app = serve([]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/requests?cursor=rubbish' });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'bad_cursor');
    await app.close();
  });

  test('AN UNKNOWN PARAMETER IS REFUSED, NOT DROPPED — and `status` names a tab, not a state', async () => {
    // Silently ignoring a parameter would answer a narrowed query with a WIDER list and look like a
    // working filter. This server sets `removeAdditional: false` precisely so it 400s instead.
    // `status` was the reason this test existed, refused while the board was open-only; since 0317
    // it names the TAB — `open` or `closed` — and any other value, a state among them, is refused
    // rather than read as a filter it is not.
    const app = serve([]);
    for (const qs of ['customerId=x', 'sort=oldest', 'status=inProgress', 'status=completed', 'status=pending']) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/requests?${qs}` });
      assert.equal(res.statusCode, 400, `${qs} was accepted or ignored`);
    }
    await app.close();
  });

  test('`trades` arrives as an array — one value or several — and is bounded; with `trade` it is refused', async () => {
    const { db, seen } = fakeDb([]);
    const app = buildServer({ probes: [], keys: [], db });
    try {
      const one = await app.inject({ method: 'GET', url: '/api/v1/requests?trades=3' });
      assert.equal(one.statusCode, 200, one.body);
      assert.deepEqual(seen.at(-1)!.params[0], [3], 'a single value did not become a one-trade list');
      const two = await app.inject({ method: 'GET', url: '/api/v1/requests?trades=3&trades=17' });
      assert.equal(two.statusCode, 200, two.body);
      assert.deepEqual(seen.at(-1)!.params[0], [3, 17]);
      const many = Array.from({ length: 21 }, (_, i) => `trades=${i + 1}`).join('&');
      for (const [qs, why] of [['trades=0', 'a trade id below one'], ['trades=3&trades=3', 'the same trade twice'],
        [many, 'twenty-one trades'], ['trade=3&trades=17', '`trade` and `trades` together'], ['trades=x', 'not a number']]) {
        const res = await app.inject({ method: 'GET', url: `/api/v1/requests?${qs}` });
        assert.equal(res.statusCode, 400, `${why} was accepted`);
        assert.equal(res.json().error.code, 'validation_failed');
      }
    } finally { await app.close(); }
  });

  test('limit is bounded by the schema, not by the handler alone', async () => {
    const app = serve([]);
    const over = await app.inject({
      method: 'GET', url: `/api/v1/requests?limit=${MAX_LIMIT + 1}` });
    assert.equal(over.statusCode, 400, 'a limit past the maximum was accepted');
    const under = await app.inject({ method: 'GET', url: '/api/v1/requests?limit=0' });
    assert.equal(under.statusCode, 400, 'a zero limit was accepted');
    await app.close();
  });

  test('a served board is 200 and carries no contact column', async () => {
    const app = serve([row({ customer_phone: LEAK, customer_id: ID2 })]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/requests' });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().items.length, 1);
    assert.ok(!res.body.includes('9665'), 'a phone reached the board');
    assert.ok(!res.body.includes(ID2), 'the customer id reached the board');
    await app.close();
  });
});

describe("the card carries the heading's trades and the photo COUNT (7a)", () => {
  test('both are read off the row, as numbers', async () => {
    const { db } = fakeDb([row()]);
    const [c] = (await listRequests(db, {})).items;
    assert.deepEqual(c.trades, [7, 3]);
    assert.equal(c.photoCount, 2);
    // A row without them is an empty list and a zero, never undefined.
    const [none] = (await listRequests(fakeDb([row({ trades: null, photo_count: null })]).db, {})).items;
    assert.deepEqual([none.trades, none.photoCount], [[], 0]);
  });

  // The gallery is the page's; the card carries how many and, since the owner's «yes is should» (15 Nov 2026), ONE of
  // them as its cover (coverPhoto, read by its own column). A row's other photos never reach it.
  test('THE GALLERY IS NOT ON THE CARD, only how many and its cover', async () => {
    const { db } = fakeDb([row({ photos: ['https://x/PHOTO-SENTINEL.webp'] })]);
    const [c] = (await listRequests(db, {})).items;
    assert.ok(!JSON.stringify(c).includes('PHOTO-SENTINEL'), `a photo reached the card: ${JSON.stringify(c)}`);
  });

  test('the statement aggregates both per row rather than joining', async () => {
    const { db, seen } = fakeDb([]);
    await listRequests(db, {});
    const sql = seen[0].sql;
    assert.ok(/array_agg\(t\.trade_id ORDER BY t\.ordinal\)[\s\S]*FROM request_trades t WHERE t\.request_id = b\.id/.test(sql), sql);
    // The SITE's photos, not the inspiration pictures too: the card's number on every path (rev, H5-0b-2b).
    assert.ok(/count\(\*\) FROM request_photos p\s+WHERE p\.request_id = b\.id AND p\.kind = 'site'/.test(sql), sql);
    assert.ok(!/JOIN request_trades/.test(sql), 'the trades are joined, so a page can carry duplicates');
    // ONE photo address a card, never the gallery: the first SITE photo by ordinal, and no list of URLs.
    assert.equal((sql.match(/p\.url/g) ?? []).length, 1, `the statement selects photo URLs more than once: ${sql}`);
    assert.ok(/SELECT p\.url FROM request_photos p\s+WHERE p\.request_id = b\.id AND p\.kind = 'site'\s+ORDER BY p\.ordinal LIMIT 1\) AS cover_photo/.test(sql), sql);
    assert.ok(!/array_agg\(p\.url/.test(sql), 'the statement gathers the gallery');
  });

  test('and the response schema names them, so the serialiser keeps them', () => {
    const props = (REQUEST_PAGE_SCHEMA.properties.items.items.properties) as Record<string, unknown>;
    assert.ok('trades' in props && 'photoCount' in props);
    assert.ok(!('photos' in props), 'the card schema names a photos field');
  });
});

describe("the website's sitemap (7c)", () => {
  test('slugs and their last change, from the board, newest first, with the limit capped', async () => {
    const { db, seen } = fakeDb([{ slug: 'sabaka-1', updated_at: new Date('2026-03-04T09:00:00Z') }]);
    assert.deepEqual(await requestSitemap(db, 10), [{ slug: 'sabaka-1', updatedAt: '2026-03-04T09:00:00.000Z' }]);
    const sql = seen[0].sql;
    assert.ok(/FROM request_board b/.test(sql), sql);
    assert.ok(/JOIN requests r ON r.id = b.id/.test(sql), 'the last change is not read');
    assert.ok(/WHERE b.slug IS NOT NULL/.test(sql), sql);
    assert.ok(/ORDER BY b.published_at DESC, b.id DESC/.test(sql), sql);
    assert.deepEqual(seen[0].params, [10]);
    await requestSitemap(db, 10 ** 9);
    await requestSitemap(db, -1);
    assert.deepEqual([seen[1].params, seen[2].params], [[SITEMAP_MAX], [SITEMAP_MAX]]);
  });

  test('it reads the board, so a closed request cannot be in it, and no legacy address is built', async () => {
    const { db, seen } = fakeDb([]);
    await requestSitemap(db);
    // The date form was the old identity; a sitemap of those is a sitemap of redirects.
    assert.ok(!/legacy|slug_resolve|published_at::text/.test(seen[0].sql), seen[0].sql);
    assert.ok(!/FROM requests\b(?!\s+r\s+ON)/.test(seen[0].sql.replace('JOIN requests r ON r.id = b.id', '')),
      'the sitemap reads the table rather than the board');
  });
});
