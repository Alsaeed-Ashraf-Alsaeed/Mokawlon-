// منصة مقاولون — G2 and G6, without a database.
//
// The subject here is what these two publish and what they ASK FOR. Both serve
// the same card as the board, so the interesting properties are the ones that
// could differ from the board without anybody noticing: an extra column, a
// bigger fetch, a subject read from the caller instead of the row.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer, PROPERTY_CARD_COLUMNS, CARD_COLUMNS } from '../../core/src/properties.ts';
import {
  propertyStrip, propertySitemap, similarProperties, STRIP_LIMIT, STRIP_MAX, SIMILAR_LIMIT, SITEMAP_MAX,
} from '../../core/src/property-related.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099c0001';
const OTHER = '01890a5d-ac96-774b-bcce-b302099c0002';

/**
 * [checked]: the ids whose ad licence the fake says was checked at REGA. The page's ONE licence-check read (`withLicenceChecks`) is
 * answered from it and recorded in [checks]; [seen] stays the card statements alone, so what these tests say about what the card
 * ASKS FOR keeps its meaning.
 */
function spy(rows: Record<string, unknown>[] = [], checked: readonly string[] = []) {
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
  id: ID, slug: 'villa-sale-riyadh-malqa-7h3k9q', title: 'فيلا للبيع',
  description: 'وصف', property_type: 'villa', offer_type: 'sale',
  offer_group: 'sale', advertiser_role: 'owner', city_id: 3, region_id: 1,
  district_id: 42, district_raw: null, area: '400.00', price: '2500000.00',
  price_negotiable: true, deal_status: 'available', ad_license_number: '7200012345',
  cover_image: 'https://files.mokawlon.com/public/images/a.webp',
  posted_at: new Date('2026-03-04T09:00:00Z'), ...over,
});

describe('the card is one reviewed column list, not three that agree today', () => {
  test('G1, G2 AND G6 SELECT THE SAME COLUMNS, because they share the constant', () => {
    // The property, stated directly: there is one list. If a future endpoint
    // writes its own SELECT against `properties_live`, this says nothing about
    // it — which is why the next assertion is about the VIEW's extra columns
    // rather than about agreement between these three.
    for (const col of PROPERTY_CARD_COLUMNS) {
      assert.ok(CARD_COLUMNS.includes(col),
        `the card's declared key ${col} is not in the SELECT that produces it`);
    }
  });

  test('AND IT NAMES NONE OF THE THREE THINGS THE VIEW CARRIES AND THE CARD WITHHOLDS',
    () => {
      // `properties_live` exposes `contact_phone`, `owner_id` and `location`.
      // No endpoint publishes any of the three: G5 stopped publishing the phone
      // on 10 November 2026 (contact through the app only). A card is a grid
      // tile: it needs none of them, and the way each would arrive is somebody
      // adding a column to this constant.
      for (const gone of ['contact_phone', 'owner_id', 'location', 'legacy_key',
                          'review_note', 'national_address']) {
        assert.ok(!CARD_COLUMNS.includes(gone),
          `the shared card SELECT now carries ${gone}, on three endpoints at once`);
      }
      // The control: the constant was actually read and is not an empty string.
      assert.ok(CARD_COLUMNS.includes('p.price') && CARD_COLUMNS.includes('cover_image'),
        'the card SELECT does not contain its own columns; this check reads nothing');
    });
});

describe('the sitemap read', () => {
  test('reads properties_live, bound limit, clamped to SITEMAP_MAX', async () => {
    const { db, seen } = spy([{ slug: 'villa-1', updated_at: new Date('2026-03-04T09:00:00Z') }]);
    assert.deepEqual(await propertySitemap(db, 10), [{ slug: 'villa-1', updatedAt: '2026-03-04T09:00:00.000Z' }]);
    assert.match(seen[0].sql, /FROM properties_live p/);
    assert.deepEqual(seen[0].params, [10]);
    await propertySitemap(db, 10 ** 9);
    assert.deepEqual(seen[1].params, [SITEMAP_MAX]);
    await propertySitemap(db, -1);
    assert.deepEqual(seen[2].params, [SITEMAP_MAX]);
  });
});

describe('G2, the home strip', () => {
  test('IT ASKS FOR WHAT IT SERVES — no `limit * 3`', async () => {
    // The Firestore version fetched `limit * 3` and filtered liveness in JS,
    // because the query could not express it. `properties_live` runs all seven
    // conditions, so the multiplier is the thing the migration deletes. A test
    // for it, because re-introducing one is invisible in a response.
    const { db, seen } = spy([row()]);
    await propertyStrip(db);
    assert.equal(seen.length, 1, 'the strip made more than one query');
    assert.deepEqual(seen[0].params, [STRIP_LIMIT],
      `the strip over-fetched: asked for ${seen[0].params[0]} to serve ${STRIP_LIMIT}`);
    assert.ok(seen[0].sql.includes('properties_live'),
      'the strip reads the table rather than the liveness view');
  });

  test('the limit is bounded, and a nonsense limit falls back rather than throwing',
    async () => {
      const cases: [unknown, number][] = [
        [undefined, STRIP_LIMIT], [1, 1], [STRIP_MAX, STRIP_MAX],
        [STRIP_MAX + 500, STRIP_MAX],       // clamped, not honoured
        [0, STRIP_LIMIT], [-4, STRIP_LIMIT], [2.5, STRIP_LIMIT],
        [Number.NaN, STRIP_LIMIT], [Number.POSITIVE_INFINITY, STRIP_LIMIT],
      ];
      for (const [given, want] of cases) {
        const { db, seen } = spy();
        await propertyStrip(db, given as number);
        assert.deepEqual(seen[0].params, [want],
          `limit ${String(given)} reached SQL as ${String(seen[0].params[0])}`);
      }
    });

  test('the limit is a PARAMETER, never interpolated', async () => {
    const { db, seen } = spy();
    await propertyStrip(db, 9);
    assert.ok(!seen[0].sql.includes('LIMIT 9'),
      `the limit was interpolated into the statement: ${seen[0].sql}`);
    assert.ok(seen[0].sql.includes('LIMIT $1'));
  });

  test('NO FILTER BUT THE CALLER\'S BLOCKS — the strip is a sample of the board, not a tab of it (W-8a)', async () => {
    // The first version of this asserted `!sql.includes('offer_group')` and went
    // red on its own correct code: `offer_group` is a SELECTED column, so the
    // substring is present whether or not anything filters on it. Reading a
    // token's presence as evidence about a clause is the same instrument error
    // this codebase keeps meeting — measure the WHERE, not the statement.
    const { db, seen } = spy();
    await propertyStrip(db);
    const sql = seen[0].sql;
    // Its one clause is the caller's own blocks, as G1's (W-8a): nothing for a guest, and no offer, city or type.
    const where = sql.slice(sql.indexOf('FROM properties_live'), sql.lastIndexOf('ORDER BY')).replace(/\s+/g, ' ').trim();
    assert.equal(where, 'FROM properties_live p WHERE NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = p.owner_id)',
      `the strip filters, and G1 is where a filter belongs: ${sql}`);
    // The control: the same slice DOES contain the clauses it should, so an
    // absent WHERE is a fact about the query rather than about the slice.
    const tail = sql.slice(sql.indexOf('FROM properties_live'));
    assert.ok(/ORDER BY/i.test(tail) && /LIMIT/i.test(tail),
      `the slice examined holds neither ORDER BY nor LIMIT: ${tail}`);
  });
});

describe('G6, the similar rail', () => {
  test('THE MATCH KEYS REACH SQL AS BOUND VALUES, not as a join to a CTE', async () => {
    // The property this test exists for, and it is about the PLAN. Values from a
    // CTE are not known when the statement is planned, so the match cannot be an
    // index condition and becomes a filter over a date-ordered walk — which
    // stops only when it has found `limit` matches, i.e. never, for a rare
    // combination. Bound values make the same match an index condition on an
    // index that already exists. 40,000 rows examined became 1.
    //
    // Asserted on the PARAMETERS rather than on the absence of the string
    // 'WITH', because what fixes the plan is the values being bound, and a
    // future rewrite could drop the CTE without binding them.
    const { db, seen } = spy([{ property_type: 'villa', offer_group: 'sale', city_id: 3 }]);
    await similarProperties(db, ID);
    assert.equal(seen.length, 2, `the rail issued ${seen.length} queries, expected 2`);
    assert.deepEqual(seen[0].params, [ID], 'the subject is not looked up by id alone');
    assert.deepEqual(seen[1].params, [ID, 'villa', 'sale', 3, SIMILAR_LIMIT],
      'the match keys did not reach the second statement as bound values');
  });

  test('AN ABSENT SUBJECT COSTS ONE QUERY AND RETURNS NOTHING', async () => {
    // Fails closed and fails early: a property that is not live seeds no rail,
    // and the second statement is never issued.
    const { db, seen } = spy([]);
    const got = await similarProperties(db, ID);
    assert.deepEqual(got, []);
    assert.equal(seen.length, 1, 'the neighbours were read for a subject that does not exist');
  });

  test('it excludes itself, and asks for exactly what it serves', async () => {
    const { db, seen } = spy([{ property_type: 'villa', offer_group: 'sale', city_id: 3 }]);
    await similarProperties(db, ID);
    assert.ok(seen[1].sql.includes('p.id <> $1::uuid'),
      'the rail can return the property it is a rail for');
    // No `+1` guess: `id <> $1` is done by the database, so LIMIT n yields n.
    assert.equal(seen[1].params[4], SIMILAR_LIMIT);
  });

  test('MATCHES ON ALL THREE KEYS, and null-to-null on the city', async () => {
    const { db, seen } = spy([{ property_type: 'villa', offer_group: 'sale', city_id: null }]);
    await similarProperties(db, ID);
    for (const key of ['p.property_type = $2', 'p.offer_group   = $3']) {
      assert.ok(seen[1].sql.includes(key), `the rail does not match on ${key}`);
    }
    // `=` would make an advert with no city similar to nothing, including to
    // the other adverts with no city — and `city_id` is null for «الكل» and for
    // any city the ETL could not fold. The null is carried through as a
    // parameter, so the operator is what has to be right.
    assert.ok(seen[1].sql.includes('p.city_id IS NOT DISTINCT FROM $4'),
      'a plain equality on a nullable city empties the rail for every unfolded city');
    assert.equal(seen[1].params[3], null, 'a null city was not passed through');
  });
});

describe('the routes answer', () => {
  const serve = async (deps: Record<string, unknown> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('A STATIC PATH BEATS THE PARAMETER — /properties/strip is not a slug', async () => {
    // `/properties/strip` also matches `/properties/:slugOrId`. Fastify resolves
    // that by segment specificity, not declaration order — a claim about a
    // dependency, so it is measured. If it ever stopped holding, `strip` would
    // be looked up as a slug and 404, which is a silently wrong answer rather
    // than an error.
    const { db, seen } = spy([row()]);
    const app = await serve({ db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/properties/strip' });
    await app.close();
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.json().items), 'the strip route did not answer');
    // The discriminator: the detail route resolves a slug first, so it would
    // have issued a `slug = $1` lookup with the literal 'strip'.
    assert.ok(!seen.some((q) => q.params.includes('strip')),
      'the request was routed to the detail handler and `strip` was read as a slug');
  });

  test('no database is 503 on both, not an empty list', async () => {
    const bare = await serve();
    for (const url of ['/api/v1/properties/strip', `/api/v1/properties/${ID}/similar`]) {
      const res = await bare.inject({ method: 'GET', url });
      assert.equal(res.statusCode, 503, `${url} answered ${res.statusCode}`);
      assert.equal(res.json().error.code, 'not_configured');
    }
    await bare.close();
  });

  test('AN UNKNOWN QUERY KEY IS REFUSED, NOT DROPPED', async () => {
    // A stripped key widens silently. `removeAdditional:false` makes it a 400.
    const { db } = spy([row()]);
    const app = await serve({ db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/properties/strip?offer=sale' });
    await app.close();
    assert.equal(res.statusCode, 400);
  });

  test('the strip limit is bounded by the schema, not only by the handler', async () => {
    const { db } = spy([row()]);
    const app = await serve({ db });
    const over = await app.inject({ method: 'GET', url: `/api/v1/properties/strip?limit=${STRIP_MAX + 1}` });
    const zero = await app.inject({ method: 'GET', url: '/api/v1/properties/strip?limit=0' });
    await app.close();
    assert.equal(over.statusCode, 400, 'the schema accepted a limit above the cap');
    assert.equal(zero.statusCode, 400, 'the schema accepted a limit of zero');
  });

  test('an unresolvable subject is 404, and the served rail carries no phone', async () => {
    const miss = await serve({ db: spy([]).db });
    const res = await miss.inject({ method: 'GET', url: '/api/v1/properties/nothing-here/similar' });
    await miss.close();
    assert.equal(res.statusCode, 404);

    // And a served one: the row carries fields the card does not declare, so
    // this is the serialiser being asked to drop them.
    const { db } = spy([row({ contact_phone: '+966500000000', owner_id: ID,
                              location: '(46,24)' })]);
    const app = await serve({ db });
    const ok = await app.inject({ method: 'GET', url: `/api/v1/properties/${ID}/similar` });
    await app.close();
    assert.equal(ok.statusCode, 200);
    const item = ok.json().items[0] as Record<string, unknown>;
    for (const gone of ['contactPhone', 'contact_phone', 'ownerId', 'owner_id', 'location']) {
      assert.equal(item[gone], undefined, `the rail published ${gone}`);
    }
    assert.equal(item.title, 'فيلا للبيع', 'the rail served nothing; the check above is vacuous');
  });
});
