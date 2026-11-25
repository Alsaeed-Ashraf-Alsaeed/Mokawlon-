// منصة مقاولون — G1, without a database.
//
// These hand the query a fabricated row, so they say nothing about whether the
// SQL is valid against the schema — `properties.db.test.ts` is the only thing
// that does, and it is also the only place the paging is exercised over real
// rows. What they cover is which filters reach SQL, that the columns a card must
// not carry cannot reach a caller, and the route's own answers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/contractors.ts';
import {
  listProperties, propertyBoardPage, card, publishedCount, PROPERTY_PAGE_SCHEMA, PROPERTY_CARD_SCHEMA, MAX_LIMIT,
  DEFAULT_LIMIT, SORTS, type Sort,
  decodeCursor, // the route's own reader, which names the key's kind for its order
} from '../../core/src/properties.ts';
import { encodeCursor, BadCursorError } from '../../core/src/cursor.ts';

/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';
const ID = '01890a5d-ac96-774b-bcce-b302099a9001';
const ID2 = '01890a5d-ac96-774b-bcce-b302099a9002';

/**
 * [checked]: the ids whose ad licence the fake database says was checked at REGA. A page's ONE licence-check read
 * (`withLicenceChecks`, which is not the card's statement) is answered from it and recorded in [checks], so [seen] stays the
 * card statements alone and every assertion about them keeps its meaning.
 */
function fakeDb(rows: Record<string, unknown>[], checked: readonly string[] = []) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const checks: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      if (sql.includes('ad_licence_check_id IS NOT NULL')) {
        checks.push({ sql, params });
        return { rows: (params[0] as string[]).filter((id) => checked.includes(id)).map((id) => ({ id })) };
      }
      seen.push({ sql, params });
      return { rows };
    },
  };
  return { db, seen, checks };
}

const row = (over: Record<string, unknown> = {}) => ({
  id: ID, slug: 'villa-sale-riyadh-malqa-7h3k9q', title: 'فيلا للبيع بحي الملقا',
  description: 'فيلا درج داخلي وشقة', property_type: 'villa',
  offer_type: 'sale', offer_group: 'sale', advertiser_role: 'owner',
  city_id: 3, region_id: 1, district_id: 42, district_raw: null,
  area: '400.00', price: '2500000.00', price_negotiable: true,
  deal_status: 'available', ad_license_number: '7200012345',
  cover_image: 'https://files.mokawlon.com/public/images/a.webp',
  posted_at: new Date('2026-03-04T09:00:00Z'),
  // smallint columns, which pg hands back as numbers; `floors` NULL, as a listing
  // that states none has it.
  rooms: 3, bedrooms: 2, bathrooms: 2, floors: null,
  // BOTH, because the real query returns both and they are deliberately
  // different. `posted_at` is what `pg` hands back — a JS Date, millisecond
  // precision — and `sort_key` is the `::text` rendering that keeps the
  // microseconds a Date cannot hold. A fake row carrying only the Date would
  // let the row-dropping cursor defect back in unnoticed.
  sort_key: '2026-03-04 09:00:00.123456+00',
  ...over,
});

describe('a property card carries what a buyer needs, and nothing about the seller', () => {
  test('THE SHAPING DROPS THE COLUMNS THE VIEW CARRIES FOR THE DETAIL PAGE', async () => {
    // Defence one, with the schema out of the way. `properties_live` really does
    // carry all of these — deliberately, because G5 needs the contact number —
    // so this is the layer that keeps them off a CARD.
    const { db } = fakeDb([row({
      contact_phone: LEAK, national_address: 'RRRD2929', location: '(46.6,24.7)',
      location_url: 'https://maps.example/x', owner_id: ID2,
      specs: { rooms: '5', callMe: LEAK }, fal_license_number: '1100',
      rights_notes: 'ملاحظات', review_note: 'مراجعة', reviewed_by: ID2,
      legacy_key: 'anything', legacy_date_text: '2024-01-01',
    })]);
    const page = await listProperties(db, {});
    const card = page.items[0] as unknown as Record<string, unknown>;
    for (const gone of ['contact_phone', 'contactPhone', 'national_address',
                        'nationalAddress', 'location', 'location_url', 'locationUrl',
                        'owner_id', 'ownerId', 'specs', 'fal_license_number',
                        'rights_notes', 'review_note', 'reviewed_by', 'legacy_key']) {
      assert.equal(card[gone], undefined, `the card carries ${gone}`);
    }
    // THE CONTROL. Every assertion above is an absence, and an empty object
    // satisfies all of them.
    assert.equal(card.title, 'فيلا للبيع بحي الملقا');
    assert.equal(card.adLicenseNumber, '7200012345');
  });

  test('and the response schema drops them again, if the shaping ever stops', async () => {
    // Defence two, independent of the first. `fast-json-stringify` serves only
    // what the schema names, at every level — so a field added to `card()`
    // without a decision does not reach a client until it is named here too.
    const declared = Object.keys(
      (PROPERTY_PAGE_SCHEMA.properties.items.items.properties) as Record<string, unknown>);
    for (const gone of ['contactPhone', 'nationalAddress', 'location', 'locationUrl',
                        'ownerId', 'specs', 'legacyKey']) {
      assert.ok(!declared.includes(gone), `the response schema names ${gone}`);
    }
    assert.ok(declared.includes('adLicenseNumber'),
      `the schema was not read, so the absences above checked nothing: ${declared}`);
  });

  test('A ZERO AREA REACHES THE CLIENT AS null, AND A ZERO PRICE DOES NOT', async () => {
    // `price` and `area` are `numeric NOT NULL DEFAULT 0`, so 0 is the sentinel
    // for "not stated" — «السعر بعد المعاينة» lands there. A client cannot tell
    // 0 from free, and `priceNegotiable` is a separate boolean so it cannot
    // infer it. `PropertyCard` already declared `number | null`.
    //
    // THIS IS THE THIRD OF THE SENTINEL'S FIVE READERS. The ordering was fixed
    // first because that is where zero looked wrong; `mokawlon-2f` measured the
    // filters and this one still emitting it. `area` is the same column shape
    // and no sort makes it visible, which is why it went unnoticed twice.
    // `price` USED TO BE THE SAME AND IS NOW NULLABLE — the owner aligned it
    // with `listings.price` and `sponsored_ads.price`. Absence arrives as the null
    // the column stores, and since 0216 the CHECK refuses a zero, so the mapper passes
    // the column straight through; the fake '0.00' shows it does not re-decide absence. Two columns side by side, handled differently on
    // purpose, and this is what stops the next reader tidying that away.
    const { db } = fakeDb([row({ price: '0.00', area: '0.00' })]);
    const [card] = (await listProperties(db, {})).items;
    assert.equal(card.area, null, 'a zero area reached the client as a number');
    assert.equal(card.price, 0, 'a real price of zero was read as "no price stated"');
    assert.equal((await listProperties(fakeDb([row({ price: null })]).db, {}))
      .items[0].price, null, 'a null price did not survive');
    // The control: a real value still arrives as a number, so the mapper is not
    // simply nulling everything.
    const { db: db2 } = fakeDb([row()]);
    const [real] = (await listProperties(db2, {})).items;
    assert.equal(real.price, 2500000);
    assert.equal(real.area, 400);
  });

  test('prices and areas arrive as numbers, not the strings pg hands back', async () => {
    // `numeric` comes back from `pg` as a STRING, because a JS number cannot
    // hold every value a numeric can. A card that passed it through would give
    // clients `"2500000.00"` where the schema promises a number, and
    // `fast-json-stringify` would coerce it silently rather than complain.
    const { db } = fakeDb([row()]);
    const [card] = (await listProperties(db, {})).items;
    assert.equal(typeof card.price, 'number');
    assert.equal(card.price, 2500000);
    assert.equal(typeof card.area, 'number');
    assert.equal(card.postedAt, '2026-03-04T09:00:00.000Z');
  });
});

describe('THE PUBLISHED CARD IS A LITERAL LIST, and both the mapper and the schema equal it', () => {
  // EDITING THIS LIST CHANGES WHAT THE PRODUCT PUBLISHES on three endpoints — G1,
  // the strip and the similar rail — so it is a product decision, not a test fix.
  // It is written out rather than read from `card()` or the schema, because a
  // guard reading its expectation from the declaration it guards cannot see that
  // declaration change; and the two are held to it separately, because a mapper
  // and a schema dropping a field TOGETHER agree with each other and nothing else
  // (`mokawlon-3a`, `mokawlon-e6`). Room counts joined in 5b-iii.
  const PUBLISHED = [
    'id', 'slug', 'title', 'description', 'propertyType', 'offerType', 'offerGroup',
    'advertiserRole', 'cityId', 'regionId', 'districtId', 'districtRaw', 'area', 'price',
    'priceNegotiable', 'dealStatus', 'adLicenseExpiry', 'adLicenseNumber', 'adLicenceChecked', 'coverImage', 'postedAt',
    'rooms', 'bedrooms', 'bathrooms', 'floors',
  ].sort();

  test('card() builds exactly the published keys, from a row the real query returns', () => {
    assert.deepEqual(Object.keys(card(row())).sort(), PUBLISHED);
  });

  test('the one card schema names exactly the published keys', () => {
    assert.deepEqual(Object.keys(PROPERTY_CARD_SCHEMA.properties).sort(), PUBLISHED);
    // And G1's page uses that schema rather than a copy of it — the strip and the
    // similar rail had one that would have dropped the room counts.
    assert.equal(PROPERTY_PAGE_SCHEMA.properties.items.items, PROPERTY_CARD_SCHEMA);
  });

  test('the counts arrive as the numbers stored, and a count nobody stated as null', () => {
    const c = card(row());
    assert.deepEqual([c.rooms, c.bedrooms, c.bathrooms, c.floors], [3, 2, 2, null]);
    assert.deepEqual([card(row({ rooms: null })).rooms], [null], 'a NULL count became something else');
  });
});

describe('the filters that reach SQL are the filters that were asked for', () => {
  const asked = async (q: Parameters<typeof listProperties>[1]) => {
    const { db, seen } = fakeDb([]);
    await listProperties(db, q);
    return seen[0];
  };

  /**
   * The statement's OWN where clause, which is not the same as "the text
   * contains WHERE" — the cover-image subquery has both a WHERE and an ORDER BY
   * of its own, and always will.
   *
   * TWICE, in the same helper. First `sql.includes('WHERE')` was true with no
   * filters at all; then `indexOf('ORDER BY')` found the SUBQUERY's, which sits
   * BEFORE `FROM properties_live`, so the slice ran backwards and came back
   * empty — and an empty string satisfies every absence you can assert about it.
   * `lastIndexOf` is the outer one. Both were the same mistake: measuring a
   * projection of the thing rather than the thing, in a helper written to stop
   * exactly that.
   */
  const topLevelWhere = (sql: string) =>
    sql.slice(sql.indexOf('FROM properties_live p'), sql.lastIndexOf('ORDER BY'));
  /** The one clause every board query carries (W-8a): the caller's own blocks, with no parameter, and nothing for a
   *  guest. A filter asked for is the clause before it. */
  const BLOCKS = 'NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = p.owner_id)';
  const filterOf = (sql: string): string => {
    const where = topLevelWhere(sql).replace('FROM properties_live p', '').trim().replace(/\s+/g, ' ');
    assert.ok(where.endsWith(BLOCKS), `the board lost the caller's blocks: ${where}`);
    return where.slice(0, -BLOCKS.length).replace(/ AND $/, '').trim();
  };

  test('an absent filter adds no predicate and no parameter: the caller\'s own blocks are the one clause that stands (W-8a)', async () => {
    const { sql, params } = await asked({});
    assert.equal(filterOf(sql), 'WHERE',
      `an empty query still filtered: ${topLevelWhere(sql)}`);
    // One parameter, the LIMIT. A stray parameter here means a filter defaulted
    // to something rather than being absent.
    assert.equal(params.length, 1);
  });

  test('and one filter adds exactly one', async () => {
    // The control for the test above: it asserts an absence, and a
    // `topLevelWhere` that always came back empty — a renamed view, a reordered
    // statement — would satisfy it for ever.
    const { sql, params } = await asked({ city: 3 });
    assert.ok(topLevelWhere(sql).includes('WHERE p.city_id = $1'),
      `the filter did not reach the statement: ${topLevelWhere(sql)}`);
    assert.equal(params.length, 2);
  });

  test('a group of types is one bound array, and an empty group matches nothing', async () => {
    const { sql, params } = await asked({ types: ['villa', 'apartment'] });
    assert.ok(topLevelWhere(sql).includes('WHERE p.property_type = ANY($1::text[])'), topLevelWhere(sql));
    assert.deepEqual(params[0], ['villa', 'apartment']);
    assert.ok(!sql.includes('villa'), 'a type key was concatenated');
    const none = await asked({ types: [] });
    assert.ok(topLevelWhere(none.sql).includes('WHERE false'), topLevelWhere(none.sql));
  });

  test('every filter is bound, never concatenated', async () => {
    const { sql, params } = await asked({
      offerGroup: 'sale', type: 'villa', city: 3, region: 1, district: 42,
      priceMin: 1, priceMax: 2, areaMin: 3, areaMax: 4,
      postedAfter: '2026-01-01T00:00:00Z',
    });
    // The VALUES must not appear in the statement text. A filter concatenated
    // instead of bound is the one that turns a catalogue key into an injection
    // point, and `offerGroup`/`type` are the two that are strings.
    assert.ok(!sql.includes('villa') && !sql.includes("'sale'"),
      `a filter value was concatenated into the SQL: ${sql}`);
    assert.equal(params.length, 11, `ten filters and a limit: ${params.join(', ')}`);
  });

  test('a price or area range asks about the STATED value, not the sentinel', async () => {
    // Measured by `mokawlon-2f` on real rows before this changed:
    //   priceMax=100                 -> returned the unpriced advert, alone
    //   priceMin=1 AND priceMax=100  -> returned nothing
    // So a ceiling admitted an advert priced «بعد المعاينة» and a floor of 1
    // silently removed every unpriced advert from every filtered search — which
    // made a UI slider's minimum decide whether that whole class existed.
    // `nullif` makes a floor and a ceiling agree: neither matches an unstated
    // value, because a NULL comparison is not true.
    // ONE FILTER AT A TIME, AND AN EXACT MATCH, because `includes` is what let a
    // mutation through. `coalesce(nullif(p.price, 0), NULL)` CONTAINS
    // `nullif(p.price, 0)` and no index covers it — so the substring check
    // passed on the precise drift the index pairing exists to catch. With a
    // single filter the conjunct is the whole WHERE clause, so this is a string
    // equality with nothing to parse.
    for (const [q, clause] of [
      // PRICE THROUGH THE COLUMN, AREA THROUGH `nullif`. `price` is nullable
      // now, so a null is already outside every comparison and wrapping it would
      // take the board off two indexes; `area` is still NOT NULL DEFAULT 0 and
      // still needs the expression.
      [{ priceMin: 1 }, 'WHERE p.price >= $1'],
      [{ priceMax: 100 }, 'WHERE p.price <= $1'],
      [{ areaMin: 1 }, 'WHERE nullif(p.area, 0) >= $1'],
      [{ areaMax: 100 }, 'WHERE nullif(p.area, 0) <= $1'],
    ] as const) {
      const { sql } = await asked(q);
      assert.equal(filterOf(sql), clause,
        `${Object.keys(q)[0]} does not compare the stated value — and an index `
        + 'covers only the exact expression, so any wrapping is a silent seq scan');
    }
  });

  test('rooms reads the greater of the PUBLISHED rooms and bedrooms, baths the published bathrooms, both bound', async () => {
    // ONE FILTER AT A TIME, AN EXACT MATCH, for the reason the price test gives. The
    // semantics are held to the shared cases in `properties.db.test.ts`; this pins
    // that the value is a parameter and the expression is the same `publishedCount`
    // the card selects, so the filter cannot admit on a count the card withholds.
    const one = (s: string) => s.replace(/\s+/g, ' ');
    for (const [q, clause] of [
      // The raw half first, for cost only: it cannot change a result, so no shared case
      // can see it go missing — this exact clause is what holds it (3e's measurement).
      [{ rooms: 3 }, one(`WHERE greatest(p.rooms, p.bedrooms) >= $1 AND greatest(${publishedCount('rooms')}, ${publishedCount('bedrooms')}) >= $1`)],
      [{ baths: 2 }, one(`WHERE p.bathrooms >= $1 AND ${publishedCount('bathrooms')} >= $1`)],
    ] as const) {
      const { sql, params } = await asked(q);
      assert.equal(filterOf(sql), clause);
      assert.equal(params[0], Object.values(q)[0]);
    }
  });

  test('SORT IS CHOSEN FROM A CONSTANT, and an unknown one falls back to newest',
    async () => {
      // `sort` is the one input that becomes a COLUMN NAME, so it can never be
      // interpolated from the query. The route's schema constrains it with an
      // enum and this is the second gate, in the module that does the
      // concatenating — because a caller reaching `listProperties` directly (the
      // webapp's server components will) never passes through that schema.
      const { sql } = await asked({ sort: 'price; DROP TABLE properties--' as Sort });
      assert.ok(sql.includes('p.posted_at DESC'), `an unknown sort was not refused: ${sql}`);
      assert.ok(!sql.includes('DROP'), `the sort reached the statement: ${sql}`);
    });

  for (const sort of SORTS) {
    test(`${sort} orders by its own key and nothing else`, async () => {
      const { sql } = await asked({ sort });
      // Literals, the tiebreak included: «الأقدم» is «الأحدث» reversed whole, so its id runs ASC too.
      const expected = {
        newest: /ORDER BY p\.posted_at DESC\s*, p\.id DESC/,
        oldest: /ORDER BY p\.posted_at ASC\s*, p\.id ASC/,
        priceAsc: /ORDER BY p\.price ASC NULLS LAST, p\.id DESC/,
        priceDesc: /ORDER BY p\.price DESC NULLS LAST, p\.id DESC/,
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
    const minted = encodeCursor('priceAsc', '2500000.00', ID);
    // Under its own sort it is fine.
    await listProperties(db, { sort: 'priceAsc', cursor: minted });
    // Under another it is refused, rather than comparing a price to a timestamp.
    await assert.rejects(() => listProperties(db, { sort: 'newest', cursor: minted }),
      (e: unknown) => e instanceof BadCursorError);
  });

  test('a cursor the route did not mint is refused, not ignored', async () => {
    const { db } = fakeDb([]);
    for (const bad of ['', 'nonsense', Buffer.from('[1,2,3]').toString('base64url'),
                       encodeCursor('newest', 'x', "'; DROP--")]) {
      await assert.rejects(() => listProperties(db, { cursor: bad }),
        (e: unknown) => e instanceof BadCursorError, `accepted ${bad}`);
    }
    // Answering page one instead would silently restart a caller's pagination,
    // which reads to them as the board having changed under them.
    assert.equal(decodeCursor('nonsense', 'newest'), null);
  });

  test('the null key is a legitimate cursor: it addresses the unpriced tail', async () => {
    // `price` is nullable, so the tail is made of real nulls. A decoder that
    // refused a null key would make the tail unreachable after the first page.
    const c = encodeCursor('priceAsc', null, ID);
    assert.deepEqual(decodeCursor(c, 'priceAsc'), { key: null, id: ID });
    const { db, seen } = fakeDb([]);
    await listProperties(db, { sort: 'priceAsc', cursor: c });
    assert.ok(seen[0].sql.includes('p.price IS NULL AND p.id <'),
      `the tail arm was not used: ${seen[0].sql}`);
  });

  test('nextCursor is minted from sort_key, and is null on the last page', async () => {
    // Two rows returned for a limit of one: one to serve, one that proves a next
    // page exists.
    const { db } = fakeDb([row(), row({ id: ID2 })]);
    const page = await listProperties(db, { limit: 1 });
    assert.equal(page.items.length, 1);
    assert.ok(page.nextCursor);
    assert.deepEqual(decodeCursor(page.nextCursor!, 'newest'),
      // THE MICROSECONDS, not the millisecond Date. This is the whole paging fix:
      // a cursor minted from the display value asks for rows below every tied
      // row and page two comes back empty.
      { key: '2026-03-04 09:00:00.123456+00', id: ID });
    const last = await listProperties(fakeDb([row()]).db, { limit: 1 });
    assert.equal(last.nextCursor, null);
  });
});

/** The named arguments a call binds, read from the call's own text: `p_city => $4`, and the value bound at $4. */
function argsOf(call: { sql: string; params: readonly unknown[] }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const m of call.sql.matchAll(/\b(p_[a-z_]+) => \$(\d+)/g)) out[m[1]] = call.params[Number(m[2]) - 1];
  return out;
}

describe('G1 through property_board_page (0493): values only, each at its own name', () => {
  // What the function does with them is `property-board-page.db.test.ts`'s: it plans and walks the real statement
  // against `listProperties`'. This is what reaches the call.
  const asked = async (q: Parameters<typeof propertyBoardPage>[1], rows: Record<string, unknown>[] = []) => {
    const { db, seen } = fakeDb(rows);
    const page = await propertyBoardPage(db, q);
    assert.equal(seen.length, 1, 'one statement per page');
    return { page, call: seen[0], args: argsOf(seen[0]) };
  };
  const NAMES = ['p_offer_group', 'p_type', 'p_types', 'p_city', 'p_region', 'p_district', 'p_price_min',
    'p_price_max', 'p_area_min', 'p_area_max', 'p_posted_after', 'p_rooms', 'p_baths', 'p_floors', 'p_spec',
    'p_sort', 'p_cursor_key', 'p_cursor_id', 'p_limit'];
  const EVERY = {
    offerGroup: 'sale', type: 'villa', types: ['villa', 'apartment'], city: 3, region: 1, district: 42,
    priceMin: 1, priceMax: 2, areaMin: 3, areaMax: 4, postedAfter: '2026-01-01T00:00:00Z', rooms: 5, baths: 6,
    floors: 7, specFilters: [{ key: 'pool', op: 'yes' as const }, { key: 'streetWidth', op: 'between' as const, lo: 30, hi: 60 }],
  };

  test('the statement is ONE text whatever is asked, naming each argument once, so no value can be in it', async () => {
    const empty = await asked({});
    const full = await asked({ ...EVERY, sort: 'priceAsc', cursor: encodeCursor('priceAsc', '10.00', ID), limit: 9 });
    assert.equal(full.call.sql, empty.call.sql, 'the text changed with the query');
    assert.deepEqual(Object.keys(empty.args).sort(), [...NAMES].sort());
    assert.equal(empty.call.params.length, NAMES.length, 'a value is bound that no argument names');
    assert.match(empty.call.sql, /FROM property_board_page\(/);
  });

  test('an absent filter is NULL in its argument, which the function reads as no such filter', async () => {
    const { args } = await asked({});
    for (const n of NAMES.filter((x) => x !== 'p_sort' && x !== 'p_limit')) assert.equal(args[n], null, `${n} was given`);
    // The newest first, and one more than the board's fifteen, as listProperties asks.
    assert.deepEqual([args.p_sort, args.p_limit], ['newest', DEFAULT_LIMIT + 1]);
  });

  test('and each filter given reaches its own argument, as given', async () => {
    const { args } = await asked(EVERY);
    assert.deepEqual(args, {
      p_offer_group: 'sale', p_type: 'villa', p_types: ['villa', 'apartment'], p_city: 3, p_region: 1,
      p_district: 42, p_price_min: 1, p_price_max: 2, p_area_min: 3, p_area_max: 4,
      p_posted_after: '2026-01-01T00:00:00Z', p_rooms: 5, p_baths: 6, p_floors: 7,
      // The list parseSpecFilter built, as the map sends it (0490): the function reads filter i of it.
      p_spec: JSON.stringify(EVERY.specFilters),
      p_sort: 'newest', p_cursor_key: null, p_cursor_id: null, p_limit: DEFAULT_LIMIT + 1,
    });
  });

  test('an empty group of types is the empty array, which matches nothing; no spec filter is NULL, never []', async () => {
    // `[]` and NULL mean opposite things there: a group whose types all left the catalogue is not every type.
    assert.deepEqual((await asked({ types: [] })).args.p_types, []);
    assert.equal((await asked({ specFilters: [] })).args.p_spec, null, 'an empty spec list reached the function');
  });

  test('the order comes from the closed set, and the limit is clamped and asked for +1', async () => {
    assert.equal((await asked({ sort: 'price; DROP TABLE properties--' as Sort })).args.p_sort, 'newest');
    for (const sort of SORTS) assert.equal((await asked({ sort })).args.p_sort, sort);
    assert.equal((await asked({ limit: 9999 })).args.p_limit, MAX_LIMIT + 1);
    assert.equal((await asked({ limit: 0 })).args.p_limit, 2);
  });

  test('a cursor reaches it decoded, the unpriced tail as a NULL key; one it did not mint is refused before any query', async () => {
    const dated = await asked({ cursor: encodeCursor('newest', '2026-03-04 09:00:00.123456+00', ID) });
    assert.deepEqual([dated.args.p_cursor_key, dated.args.p_cursor_id], ['2026-03-04 09:00:00.123456+00', ID]);
    const tail = await asked({ sort: 'priceDesc', cursor: encodeCursor('priceDesc', null, ID) });
    assert.deepEqual([tail.args.p_cursor_key, tail.args.p_cursor_id], [null, ID]);
    for (const [sort, cursor] of [['newest', 'nonsense'], ['newest', encodeCursor('priceAsc', '10.00', ID)]] as const) {
      const { db, seen } = fakeDb([]);
      await assert.rejects(() => propertyBoardPage(db, { sort, cursor }), (e: unknown) => e instanceof BadCursorError);
      assert.equal(seen.length, 0, 'a refused cursor still asked the database');
    }
  });

  test("the page is the function's rows in the function's order, shaped as cards, the next cursor from sort_key", async () => {
    // Read back by WITH ORDINALITY: the order is the statement's, never re-sorted on this side.
    const { page, call } = await asked({ limit: 1 }, [row({ id: ID2 }), row()]);
    assert.match(call.sql, /WITH ORDINALITY AS b\s+(--[^\n]*\n\s*)?ORDER BY b\.ordinality/);
    assert.deepEqual(page.items.map((i) => i.id), [ID2]);
    assert.deepEqual(decodeCursor(page.nextCursor!, 'newest'), { key: '2026-03-04 09:00:00.123456+00', id: ID2 });
    assert.equal((await asked({ limit: 1 }, [row()])).page.nextCursor, null);
    // The card's own shaping, so the two paths cannot publish different cards.
    assert.deepEqual(page.items[0], card(row({ id: ID2 })));
  });
});

describe('the route answers', () => {
  const serve = async (deps: Partial<Parameters<typeof buildServer>[0]> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('503 when there is no database, rather than a 500', async () => {
    const app = await serve();
    const res = await app.inject({ method: 'GET', url: '/api/v1/properties' });
    await app.close();
    assert.equal(res.statusCode, 503);
    assert.equal(res.json().error.code, 'not_configured');
  });

  test('200 with the page, and the querystring reaches the query typed', async () => {
    const { db, seen } = fakeDb([row()]);
    const app = await serve({ db });
    const res = await app.inject({
      method: 'GET', url: '/api/v1/properties?city=3&priceMax=3000000&sort=priceDesc' });
    await app.close();
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().items.length, 1);
    // THROUGH THE DEFINER (0493): the route reads property_board_page, not listProperties' statement.
    assert.match(seen[0].sql, /FROM property_board_page\(/);
    // COERCED, not left as strings: ajv turns `city=3` into the integer 3, and a
    // string there would compare against a smallint column as text.
    const args = argsOf(seen[0]);
    assert.deepEqual([args.p_city, args.p_price_max, args.p_sort], [3, 3000000, 'priceDesc']);
  });

  test('AN UNKNOWN FILTER IS A 400, NOT A SILENTLY WIDER BOARD', async () => {
    // ajv's default is `removeAdditional`, which DELETES an unknown key and
    // answers 200 — so a typo'd filter does not fail closed, it WIDENS: the
    // caller asked for one city and gets every one, rendered as the answer. This
    // server sets `removeAdditional: false` for that reason, and this is the
    // assertion that keeps it set.
    const { db } = fakeDb([row()]);
    const app = await serve({ db });
    const res = await app.inject({
      method: 'GET', url: '/api/v1/properties?propertyTyp=villa' });
    await app.close();
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, 'validation_failed');
  });

  test('rooms and baths are thresholds from 1: zero, a fraction and text are 400', async () => {
    // A stated zero is stored as no count, so a threshold of 0 would pass listings
    // that state none. The route refuses it rather than answering something else.
    const { db, seen } = fakeDb([row()]);
    const app = await serve({ db });
    for (const url of ['rooms=0', 'baths=0', 'rooms=2.5', 'rooms=three', 'rooms=51']) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/properties?${url}` });
      assert.equal(res.statusCode, 400, `${url} was not refused`);
    }
    // CONTROL: a valid threshold reaches the query, coerced to a number.
    const ok = await app.inject({ method: 'GET', url: '/api/v1/properties?rooms=3&baths=2' });
    await app.close();
    assert.equal(ok.statusCode, 200);
    const args = argsOf(seen[seen.length - 1]);
    assert.deepEqual([args.p_rooms, args.p_baths], [3, 2]);
    assert.equal(ok.json().items[0].rooms, 3, 'the response schema dropped the room count');
  });

  test('a bad cursor is a 400 with its own code, and a bad sort is a 400 too', async () => {
    const { db } = fakeDb([row()]);
    const app = await serve({ db });
    const bad = await app.inject({
      method: 'GET', url: '/api/v1/properties?cursor=nonsense' });
    assert.equal(bad.statusCode, 400);
    assert.equal(bad.json().error.code, 'bad_cursor');
    // The enum refuses a sort before the module has to.
    const sort = await app.inject({ method: 'GET', url: '/api/v1/properties?sort=cheapest' });
    await app.close();
    assert.equal(sort.statusCode, 400);
    assert.equal(sort.json().error.code, 'validation_failed');
  });
});
