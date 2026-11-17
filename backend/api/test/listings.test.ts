// منصة مقاولون — H1, without a database.
//
// These hand the query a fabricated row, so they say nothing about whether the
// SQL is valid against the schema — `listings.db.test.ts` is the only thing that
// does, and the only place the paging is exercised over real rows. What they
// cover is which filters reach SQL, the sentinel that is here and the one that
// is not, and the route's own answers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/contractors.ts';
import {
  listListings, LISTING_PAGE_SCHEMA, MAX_LIMIT, SORTS, type Sort,
  listingStrip, LISTING_CARD_SCHEMA, LISTING_LIST_SCHEMA, STRIP_LIMIT, STRIP_MAX,
  listingSitemap, liveListingCount, SITEMAP_MAX,
  decodeCursor, // the route's own reader, which names the key's kind for its order
} from '../../core/src/listings.ts';
import { encodeCursor, BadCursorError } from '../../core/src/cursor.ts';

/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';
const ID = '01890a5d-ac96-774b-bcce-b302099b0001';
const ID2 = '01890a5d-ac96-774b-bcce-b302099b0002';

function fakeDb(rows: Record<string, unknown>[]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: ID, slug: 'asmant-riyadh-7h3k9q', title: 'أسمنت مقاوم للكبريتات',
  description: 'أسمنت سائب', category_key: 'cement', offer_type: 'sale',
  offer_group: 'sale', condition: 'isNew', brand: 'اليمامة', model: null,
  quantity: '500.000', min_order: '10.000', unit_key: 'ton', unit_raw: null,
  price: '22.00', price_text: '', price_unit: 'perUnit', price_negotiable: false,
  vat_included: true, city_id: 3, region_id: 1, district_id: 42, district_raw: null,
  delivery_scope: 'city', delivery_available: true, deal_status: 'available',
  cover_image: 'https://files.mokawlon.com/public/images/a.webp',
  posted_at: new Date('2026-03-04T09:00:00Z'),
  // BOTH, because the real query returns both and they differ: `posted_at` is a
  // JS Date at millisecond precision, `sort_key` the `::text` rendering that
  // keeps the microseconds. A fake row with only the Date would let the
  // row-dropping cursor defect back in unnoticed.
  sort_key: '2026-03-04 09:00:00.123456+00',
  ...over,
});

describe('a listing card carries the goods and nothing about the seller', () => {
  test('THE SHAPING DROPS WHAT THE VIEW CARRIES FOR THE DETAIL PAGE', async () => {
    const { db } = fakeDb([row({
      contact_phone: LEAK, location: '(46.6,24.7)', location_url: 'https://maps/x',
      owner_id: ID2, specs: { grade: '42.5', callMe: LEAK }, migrated: true,
      legacy_slug: 'x__y', legacy_key: 'x__y', legacy_contact_phone: LEAK,
      status: 'approved', is_active: true, deleted_at: null,
    })]);
    const card = (await listListings(db, {})).items[0] as unknown as Record<string, unknown>;
    for (const gone of ['contact_phone', 'contactPhone', 'location', 'location_url',
                        'locationUrl', 'owner_id', 'ownerId', 'specs', 'migrated',
                        'legacy_slug', 'legacy_key', 'legacy_contact_phone',
                        'status', 'is_active', 'deleted_at']) {
      assert.equal(card[gone], undefined, `the card carries ${gone}`);
    }
    // THE CONTROL: every assertion above is an absence, and an empty object
    // satisfies all of them.
    assert.equal(card.title, 'أسمنت مقاوم للكبريتات');
    assert.equal(card.priceUnit, 'perUnit');
  });

  test('and the response schema drops them again, if the shaping ever stops', () => {
    const declared = Object.keys(
      LISTING_PAGE_SCHEMA.properties.items.items.properties as Record<string, unknown>);
    for (const gone of ['contactPhone', 'location', 'locationUrl', 'ownerId',
                        'specs', 'legacyKey', 'legacySlug', 'migrated', 'status']) {
      assert.ok(!declared.includes(gone), `the response schema names ${gone}`);
    }
    assert.ok(declared.includes('priceText'),
      `the schema was not read, so the absences checked nothing: ${declared}`);
  });

  test('QUANTITY IS A SENTINEL AND PRICE IS NOT, which is the whole difference',
    async () => {
      // `quantity` and `min_order` are `NOT NULL DEFAULT 0`, and the schema's own
      // `CHECK (min_order <= quantity OR quantity = 0)` says zero means
      // unspecified — so zero must not reach a client as a number.
      //
      // `price` is NULLABLE, and since 0216 its CHECK refuses zero: absence is NULL
      // and a price is positive, so the mapper passes the column through with no
      // sentinel handling. The fake '0.00' below is a value the table refuses; it is
      // here to show the mapper does not re-decide absence on its own. (This comment
      // used to call a zero "a real price of zero" — `mokawlon-47`, 6a audit: the
      // loader, parse_loose_price and the website all read it as unpriced.)
      const { db } = fakeDb([row({ quantity: '0.000', min_order: '0.000', price: '0.00' })]);
      const [card] = (await listListings(db, {})).items;
      assert.equal(card.quantity, null);
      assert.equal(card.minOrder, null);
      assert.equal(card.price, 0, 'a real price of zero was read as "no price stated"');

      // The control, so none of the above is a mapper that nulls everything.
      const [real] = (await listListings(fakeDb([row()]).db, {})).items;
      assert.equal(real.quantity, 500);
      assert.equal(real.price, 22);
      assert.equal(real.postedAt, '2026-03-04T09:00:00.000Z');
    });
});

describe('the filters that reach SQL are the filters that were asked for', () => {
  const asked = async (q: Parameters<typeof listListings>[1]) => {
    const { db, seen } = fakeDb([]);
    await listListings(db, q);
    return seen[0];
  };
  /**
   * The statement's OWN where clause. Not `sql.includes('WHERE')`: the
   * cover-image subquery has one of its own, and its ORDER BY sits BEFORE the
   * outer FROM — both of which produced a wrong answer on the properties board
   * before the helper was written this way.
   */
  const rawWhere = (sql: string) =>
    sql.slice(sql.indexOf('FROM listings_live l'), sql.lastIndexOf('ORDER BY'))
      .replace('FROM listings_live l', '').trim().replace(/\s+/g, ' ');
  /** The one clause every board query carries (W-8a), as G1's (properties.test.ts): the caller's own blocks, with no
   *  parameter, and nothing for a guest. `topLevelWhere` asserts it stands, last, and returns the filter ASKED FOR,
   *  the clauses before it: '' when none was. */
  const BLOCKS = 'NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = l.owner_id)';
  const topLevelWhere = (sql: string) => {
    const where = rawWhere(sql);
    assert.ok(where.endsWith(BLOCKS), `the board lost the caller's blocks: ${where}`);
    return where.slice(0, -BLOCKS.length).replace(/ AND $/, '').trim().replace(/^WHERE$/, '');
  };

  test('an absent filter adds no predicate and no parameter: the caller\'s own blocks are the one clause that stands (W-8a)', async () => {
    const { sql, params } = await asked({});
    assert.equal(topLevelWhere(sql), '');
    assert.equal(params.length, 1, 'one parameter, the LIMIT');
  });

  test('a group of categories is one bound array, and an empty group matches nothing', async () => {
    const { sql, params } = await asked({ categories: ['cement', 'blocks'] });
    assert.equal(topLevelWhere(sql), 'WHERE l.category_key = ANY($1::text[])');
    assert.deepEqual(params[0], ['cement', 'blocks']);
    // `blocks` is also the table the caller's-blocks clause reads (W-8a), so the key is looked for with that clause out.
    assert.ok(sql.replace(/\s+/g, ' ').includes(BLOCKS), 'the clause this looks past is not there to look past');
    assert.ok(!sql.replace(/\s+/g, ' ').replace(BLOCKS, '').includes('blocks'), 'a category key was concatenated');
    assert.equal(topLevelWhere((await asked({ categories: [] })).sql), 'WHERE false');
  });

  test('and one filter adds exactly one', async () => {
    const { sql, params } = await asked({ city: 3 });
    assert.equal(topLevelWhere(sql), 'WHERE l.city_id = $1');
    assert.equal(params.length, 2);
  });

  test('A QUANTITY FLOOR ASKS THE STATED VALUE; A PRICE BOUND ASKS THE COLUMN',
    async () => {
      // One filter at a time, so the conjunct IS the whole WHERE clause and this
      // is a string equality with nothing to parse. `includes` is what let a
      // mutation through on the properties board.
      //
      // THROUGH `topLevelWhere`, and the first draft did not: `/WHERE [^\n]*/`
      // matched the COVER-IMAGE SUBQUERY's where clause, which appears earlier
      // in the statement than the board's own. Third time that subquery has
      // caught a helper written without it in mind, which is the argument for
      // having the helper rather than a regex at each call site.
      assert.equal(topLevelWhere((await asked({ qtyMin: 1 })).sql),
        'WHERE nullif(l.quantity, 0) >= $1');
      // NOT wrapped: `price` is nullable, so a null is already outside every
      // comparison. Wrapping it would take this board off two indexes that
      // already exist — the properties defect run in reverse.
      assert.equal(topLevelWhere((await asked({ priceMin: 1 })).sql), 'WHERE l.price >= $1');
      assert.equal(topLevelWhere((await asked({ priceMax: 1 })).sql), 'WHERE l.price <= $1');
    });

  test('brand is folded on both sides, matched from its first letters, AND carries the index\'s own predicate', async () => {
    const { sql, params } = await asked({ brand: 'سامس' });
    // THE FOLD IS ON THE STORED COLUMN, NOT ON `brand`, and that asymmetry is
    // the whole point. `ar_fold` is not leakproof, so applied to the COLUMN the
    // qual can never sink below the RLS policy and no index is reachable by
    // `mokawlon_app` — measured, 5,111 buffers against the owner's 75. Applied
    // to the PARAMETER it is constant-folded at plan time and harmless, which is
    // why it stays there: the alternative is a second definition of the fold in
    // TypeScript, and a silent mismatch as the failure mode.
    //
    // `^@`, NOT LIKE (0478): textlike is not leakproof either, so a LIKE is never an
    // index condition for the app's role; starts_with is, and SP-GiST serves it.
    //
    // `l.brand <> ''` looks redundant and is not: `listings_brand_prefix` is
    // PARTIAL on `brand <> ''`, and the planner will not infer it from `^@`.
    assert.equal(topLevelWhere(sql),
      "WHERE l.brand <> '' AND l.brand_folded ^@ ar_fold($1)");
    // The column side must NOT be a function call. Asserted separately from the
    // string above so the reason survives a reformatting of the statement.
    assert.ok(!sql.includes('ar_fold(l.brand)'),
      'the fold is back on the column, which puts the index out of RLS reach');
    assert.ok(!/brand\S*\s+(I?LIKE|~~)/i.test(sql), `the brand filter is a LIKE again, off the index for the app role: ${sql}`);
    assert.equal(params[0], 'سامس', 'the value must still be bound, not concatenated');
    // % and _ reach the database as typed: `^@` reads them as letters, so nothing escapes them, nothing strips them.
    assert.equal((await asked({ brand: '50%_off' })).params[0], '50%_off');
  });

  test('a brand of blanks is no filter, not «has any brand»', async () => {
    // `^@ ''` is true of every branded row: a field left with a space in it would hide every unbranded advert.
    for (const blank of ['', ' ', '   ', '\t']) {
      assert.equal(topLevelWhere((await asked({ brand: blank })).sql), '', `brand ${JSON.stringify(blank)} filtered`);
    }
  });

  test('deliveryOnly adds a predicate only when true', async () => {
    assert.equal(topLevelWhere((await asked({ deliveryOnly: true })).sql),
      'WHERE l.delivery_available');
    // FALSE MEANS "DO NOT FILTER", not "only listings without delivery". A
    // checkbox that is off is not a request for the complement.
    assert.equal(topLevelWhere((await asked({ deliveryOnly: false })).sql), '');
  });

  test('every filter value is bound, never concatenated', async () => {
    const { sql, params } = await asked({
      offerGroup: 'sale', category: 'cement', city: 3, region: 1, district: 42,
      condition: 'used', brand: 'كات', deliveryOnly: true, qtyMin: 1,
      priceMin: 1, priceMax: 2, postedAfter: '2026-01-01T00:00:00Z',
    });
    for (const v of ['cement', "'sale'", 'used', 'كات']) {
      assert.ok(!sql.includes(v), `a filter value was concatenated into the SQL: ${v}`);
    }
    assert.equal(params.length, 12, `eleven filters and a limit: ${params.join(', ')}`);
  });

  test('SORT IS CHOSEN FROM A CONSTANT, and an unknown one falls back to newest',
    async () => {
      const { sql } = await asked({ sort: 'price; DROP TABLE listings--' as Sort });
      assert.ok(sql.includes('l.posted_at DESC'), `an unknown sort was not refused: ${sql}`);
      assert.ok(!sql.includes('DROP'), `the sort reached the statement: ${sql}`);
    });

  for (const sort of SORTS) {
    test(`${sort} orders by its own key and nothing else`, async () => {
      const { sql } = await asked({ sort });
      // Literals, the tiebreak included: «الأقدم» is «الأحدث» reversed whole, so its id runs ASC too.
      const expected = {
        newest: /ORDER BY l\.posted_at DESC\s*, l\.id DESC/,
        oldest: /ORDER BY l\.posted_at ASC\s*, l\.id ASC/,
        priceAsc: /ORDER BY l\.price ASC NULLS LAST, l\.id DESC/,
        priceDesc: /ORDER BY l\.price DESC NULLS LAST, l\.id DESC/,
      }[sort];
      assert.match(sql, expected, `${sort} ordered by something else: ${sql}`);
    });
  }

  test('limit is clamped at both ends, and asks for one row more than it returns',
    async () => {
      const { params } = await asked({ limit: 9999 });
      assert.equal(params[params.length - 1], MAX_LIMIT + 1);
      const low = await asked({ limit: 0 });
      assert.equal(low.params[low.params.length - 1], 2);
    });
});

describe('the cursor names its sort, and a mismatch is refused', () => {
  test('a cursor minted under one sort is not accepted under another', async () => {
    const { db } = fakeDb([]);
    const minted = encodeCursor('priceAsc', '22.00', ID);
    await listListings(db, { sort: 'priceAsc', cursor: minted });
    await assert.rejects(() => listListings(db, { sort: 'newest', cursor: minted }),
      (e: unknown) => e instanceof BadCursorError);
  });

  test('a cursor the route did not mint is refused, not ignored', async () => {
    const { db } = fakeDb([]);
    for (const bad of ['', 'nonsense', Buffer.from('[1,2,3]').toString('base64url'),
                       encodeCursor('newest', 'x', "'; DROP--")]) {
      await assert.rejects(() => listListings(db, { cursor: bad }),
        (e: unknown) => e instanceof BadCursorError, `accepted ${bad}`);
    }
  });

  test('the null key addresses the unpriced tail, and it is a real column null here',
    async () => {
      const c = encodeCursor('priceAsc', null, ID);
      assert.deepEqual(decodeCursor(c, 'priceAsc'), { key: null, id: ID });
      const { db, seen } = fakeDb([]);
      await listListings(db, { sort: 'priceAsc', cursor: c });
      // `l.price IS NULL`, not `l.price = 0`: the tail on this board is made of
      // genuine nulls, which is why the board needs no `nullif` anywhere.
      assert.ok(seen[0].sql.includes('l.price IS NULL AND l.id <'),
        `the tail arm was not used: ${seen[0].sql}`);
    });

  test('nextCursor is minted from sort_key, and is null on the last page', async () => {
    const { db } = fakeDb([row(), row({ id: ID2 })]);
    const page = await listListings(db, { limit: 1 });
    assert.equal(page.items.length, 1);
    assert.deepEqual(decodeCursor(page.nextCursor!, 'newest'),
      // The microseconds, not the millisecond Date: minting from the display
      // value is the defect that silently loses every tied row.
      { key: '2026-03-04 09:00:00.123456+00', id: ID });
    assert.equal((await listListings(fakeDb([row()]).db, { limit: 1 })).nextCursor, null);
  });
});

describe('the route answers', () => {
  const serve = async (deps: Partial<Parameters<typeof buildServer>[0]> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('503 when there is no database, rather than a 500', async () => {
    const app = await serve();
    const res = await app.inject({ method: 'GET', url: '/api/v1/listings' });
    await app.close();
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'not_configured');
  });

  test('200, and the querystring reaches the query typed', async () => {
    const { db, seen } = fakeDb([row()]);
    const app = await serve({ db });
    const res = await app.inject({
      method: 'GET', url: '/api/v1/listings?city=3&priceMax=500&deliveryOnly=true' });
    await app.close();
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().items.length, 1);
    // COERCED: ajv turns `city=3` into the integer 3 and `deliveryOnly=true`
    // into a boolean; strings there would compare against the wrong types.
    assert.deepEqual(seen[0].params.slice(0, 2), [3, 500]);
  });

  test('AN UNKNOWN FILTER IS A 400, NOT A SILENTLY WIDER BOARD', async () => {
    // ajv's default is `removeAdditional`, which DELETES an unknown key and
    // answers 200 — so a typo'd filter WIDENS: the caller asked for one category
    // and gets every one, rendered as the answer.
    const { db } = fakeDb([row()]);
    const app = await serve({ db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/listings?categorie=cement' });
    await app.close();
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'validation_failed');
  });

  test('a bad cursor and a bad condition are both 400s, with different codes', async () => {
    const { db } = fakeDb([row()]);
    const app = await serve({ db });
    const bad = await app.inject({ method: 'GET', url: '/api/v1/listings?cursor=nonsense' });
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error.code, 'bad_cursor');
    // The enum refuses a condition the catalogue does not have, before the
    // module has to.
    const cond = await app.inject({ method: 'GET', url: '/api/v1/listings?condition=brandnew' });
    await app.close();
    assert.equal(cond.statusCode, 400);
    assert.equal(cond.json().error.code, 'validation_failed');
  });
});

describe('H2 is the same card as the board, from the same columns', () => {
  test('THE TWO SCHEMAS ARE THE SAME OBJECT, not merely alike', () => {
    // `fast-json-stringify` drops what a schema does not name, so two schemas
    // for one card is two chances for a field to be published on the board and
    // silently dropped from the strip — 200 either way, nothing to read.
    assert.strictEqual(LISTING_PAGE_SCHEMA.properties.items.items, LISTING_CARD_SCHEMA,
      'the board and the strip carry separate schemas and can drift apart');
    assert.strictEqual(LISTING_LIST_SCHEMA.items, LISTING_CARD_SCHEMA);
  });

  test('AND THE SAME COLUMNS, so the shared mapper is never handed a short row', () => {
    // A strip selecting its own subset would hand `card()` a row with columns
    // missing, and every absent one arrives as null or '' rather than as an
    // error — a listing with no condition and no delivery scope, and nothing to
    // say why.
    const { db, seen } = fakeDb([]);
    return (async () => {
      await listListings(db);
      await listingStrip(db);
      // TO `FROM listings_live`, not to the first `FROM`: the cover-image
      // subquery contains one, so slicing at `indexOf('FROM')` cuts the column
      // list in half and the assertion below reds on the instrument. It did.
      const cols = (sql: string) =>
        sql.slice(sql.indexOf('SELECT'), sql.indexOf('FROM listings_live'));
      for (const c of ['l.condition', 'l.delivery_scope', 'l.vat_included',
                       'l.price_negotiable', 'cover_image']) {
        assert.ok(cols(seen[0].sql).includes(c), `the board lost ${c}`);
        assert.ok(cols(seen[1].sql).includes(c), `the strip lost ${c}`);
      }
    })();
  });

  test('newest first, no cursor, no filter but the caller\'s blocks (W-8a)', async () => {
    const { db, seen } = fakeDb([]);
    await listingStrip(db);
    const { sql } = seen[0];
    assert.ok(sql.includes('ORDER BY l.posted_at DESC, l.id DESC'));
    // Its one clause is the caller's own blocks, as H1's and G2's: nothing for a guest, and no liveness of its own.
    const where = sql.slice(sql.indexOf('FROM listings_live'), sql.lastIndexOf('ORDER BY')).replace(/\s+/g, ' ').trim();
    assert.equal(where, 'FROM listings_live l WHERE NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = l.owner_id)',
      `the strip re-decides liveness instead of leaving it to the view, or lost the caller's blocks: ${sql}`);
    assert.ok(!sql.includes('sort_key'), 'the strip mints a cursor it cannot page with');
  });

  test('THE LIVE VIEW IS THE ONLY DEFINITION OF WHAT THE MARKET SHOWS', async () => {
    // A strip with its own WHERE would be a second definition, and the two would
    // drift in the direction nobody watches: the strip is on the homepage and
    // the board is not.
    const { db, seen } = fakeDb([]);
    await listingStrip(db);
    assert.ok(seen[0].sql.includes('FROM listings_live'), 'the strip reads the base table');
  });

  test('the limit is defaulted, capped, and never zero', async () => {
    for (const [given, want] of [[undefined, STRIP_LIMIT], [3, 3], [STRIP_MAX + 50, STRIP_MAX],
                                 [0, STRIP_LIMIT], [-4, STRIP_LIMIT], [2.5, STRIP_LIMIT]] as const) {
      const { db, seen } = fakeDb([]);
      await listingStrip(db, given as number | undefined);
      assert.equal(seen[0].params[0], want, `limit ${String(given)} became ${seen[0].params[0]}`);
    }
  });
});

describe('the H2 route', () => {
  test('strip is not read as a listing slug', async () => {
    const app = await buildServer({ probes: [], keys: [], db: fakeDb([]).db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/listings/strip' });
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.json()), 'the detail route answered instead');
    await app.close();
  });

  test('it serves a bare array, not a page', async () => {
    const app = await buildServer({ probes: [], keys: [], db: fakeDb([row()]).db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/listings/strip?limit=1' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(Array.isArray(body), 'a strip came back wrapped in a page');
    assert.equal(body[0].id, ID);
    await app.close();
  });

  test('a limit past the cap is refused by the schema, not silently clamped', async () => {
    // The clamp in `listingStrip` is the floor; the route bound is what tells a
    // caller they asked for something the endpoint does not do.
    const app = await buildServer({ probes: [], keys: [], db: fakeDb([]).db });
    const res = await app.inject({
      method: 'GET', url: `/api/v1/listings/strip?limit=${STRIP_MAX + 1}` });
    assert.equal(res.statusCode, 400);
    await app.close();
  });

  test('an unknown filter is refused', async () => {
    const app = await buildServer({ probes: [], keys: [], db: fakeDb([]).db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/listings/strip?city=3' });
    assert.equal(res.statusCode, 400, 'a filter was accepted on an endpoint that has none');
    await app.close();
  });

  test('without a database it is 503', async () => {
    const app = await buildServer({ probes: [], keys: [] });
    const res = await app.inject({ method: 'GET', url: '/api/v1/listings/strip' });
    assert.equal(res.statusCode, 503);
    await app.close();
  });
});

describe("the website's sitemap and count (6c)", () => {
  test('the sitemap reads slugs from the live view, newest first, and caps its limit', async () => {
    const { db, seen } = fakeDb([{ slug: 'asmant-1', updated_at: new Date('2026-03-04T09:00:00Z') }]);
    assert.deepEqual(await listingSitemap(db, 10), [{ slug: 'asmant-1', updatedAt: '2026-03-04T09:00:00.000Z' }]);
    assert.ok(/FROM listings_live l\s+WHERE l.slug IS NOT NULL\s+ORDER BY l.posted_at DESC, l.id DESC/.test(seen[0].sql), seen[0].sql);
    assert.deepEqual(seen[0].params, [10]);
    await listingSitemap(db, 10 ** 9);
    await listingSitemap(db, -1);
    assert.deepEqual([seen[1].params, seen[2].params], [[SITEMAP_MAX], [SITEMAP_MAX]]);
  });

  test('the count is of the live view, as a number, and zero when nothing answers', async () => {
    const { db, seen } = fakeDb([{ n: '42' }]);
    assert.equal(await liveListingCount(db), 42);
    assert.ok(seen[0].sql.includes('FROM listings_live'), seen[0].sql);
    assert.equal(await liveListingCount(fakeDb([]).db), 0);
  });
});
