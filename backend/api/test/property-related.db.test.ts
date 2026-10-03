// منصة مقاولون — G2 and G6 against the schema they describe.
//
// The unit suite proves what the two statements ASK FOR. It cannot prove they
// are valid SQL, that the app role may run them, or that the matching rule does
// what the prose says over rows that exist — `IS NOT DISTINCT FROM` in
// particular is a claim about NULL semantics, and a fake returns whatever it was
// handed regardless.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { propertyStrip, propertySitemap, similarProperties } from '../../core/src/property-related.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';
const OWNER = '+966590006001';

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
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  const who = (await pool.query('SELECT current_user')).rows[0].current_user;
  if (who !== 'mokawlon_app') {
    throw new Error(`these tests certify the app role's access, connected as '${who}'`);
  }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — G2/G6 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe('G2 and G6 are valid against the schema, and the app role may run them', () => {
  test('both statements plan and execute over an empty result', async (t) => {
    if (needDb(t)) return;
    // A property that resolves to nothing still PLANS the statement, which is
    // the point: a renamed column, a dropped `cover_image` source or a view
    // that lost `offer_group` is 42703 here and green everywhere else.
    const strip = await propertyStrip(via(pool!), 3);
    assert.ok(Array.isArray(strip));
    const rail = await similarProperties(via(pool!), '01890a5d-ac96-774b-bcce-ffffffffff01');
    assert.deepEqual(rail, [], 'a subject that does not exist seeded a rail');
    // And the neighbour statement itself, which the line above never reaches
    // because it returns early on an absent subject. Planning it is the point:
    // this is where a renamed column in the second query would show up.
    const live = await pool!.query(
      `SELECT p.id FROM properties_live p
        WHERE p.id <> $1::uuid AND p.property_type = $2 AND p.offer_group = $3
          AND p.city_id IS NOT DISTINCT FROM $4
        ORDER BY p.posted_at DESC, p.id DESC LIMIT $5`,
      ['01890a5d-ac96-774b-bcce-ffffffffff01', 'villa', 'sale', null, 4]);
    assert.deepEqual(live.rows, []);
  });
});

describe('the rail matches on three keys over rows that exist', () => {
  let client: pg.Client | null = null;
  let subject = '', sameEverything = '', otherType = '', otherOffer = '', otherCity = '';
  let nullCityA = '', nullCityB = '';

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [own] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مالك','own-g6') RETURNING id`,
      [OWNER]);

    // OFFER TYPE AND OFFER GROUP ARE NOT THE SAME VOCABULARY, and a fixture that
    // assumes they are is refused. `properties` carries a composite FK to
    // `property_offer_types(key, group_key)`, and the rent GROUP holds five
    // distinct TYPES — dailyRent, monthlyRent, yearlyRent, investment, keyMoney
    // — so there is no `offer_type` called 'rent'. Passing the group as both
    // columns raises 23503, the `before` hook dies, and every test in this
    // describe reports "did not finish before its parent", which names none of
    // that. Writing the pair out is what makes the fixture legible.
    let n = 0;
    const make = async (o: { type?: string; offer?: [string, string]; city?: number | null }) => {
      n += 1;
      const [offerType, offerGroup] = o.offer ?? ['sale', 'sale'];
      const { rows: [p] } = await client!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type,
                                 offer_group, city_id, price, specs, ad_license_number,
                                 ad_license_expiry, contact_phone, expires_at)
         VALUES ($1,$2,'فيلا للبيع بحي الملقا',$3,$4,$5,$6, 2500000,
                 '{}'::jsonb, '7200012345', '2027-01-01', '+966500000000',
                 now() + interval '60 days') RETURNING id`,
        [own.id, `g6-fixture-${n}`, o.type ?? 'villa', offerType, offerGroup,
         o.city === undefined ? 3 : o.city]);
      await client!.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`,
        [p.id]);
      await client!.query(
        `UPDATE properties SET status='approved', reviewed_at=now() WHERE id=$1`, [p.id]);
      return p.id as string;
    };

    subject       = await make({});
    sameEverything = await make({});
    otherType     = await make({ type: 'shop' });
    otherOffer    = await make({ offer: ['yearlyRent', 'rent'] });
    otherCity     = await make({ city: 7 });
    nullCityA     = await make({ city: null });
    nullCityB     = await make({ city: null });
  });
  after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

  test('IT RETURNS THE MATCH AND NOTHING ELSE, over real rows', async (t) => {
    if (needDb(t)) return;
    const got = (await similarProperties(via(client!), subject)).map((p) => p.id);

    // The positive half FIRST: a rail that returned nothing would satisfy every
    // exclusion below, and "no neighbours" is exactly the bug this replaces.
    assert.deepEqual(got, [sameEverything],
      `the rail should hold only the matching advert; it held ${got.length}`);
    for (const [name, id] of [['itself', subject], ['another type', otherType],
                              ['another offer', otherOffer], ['another city', otherCity]] as const) {
      assert.ok(!got.includes(id), `the rail included ${name}`);
    }
  });

  test('AND NULL CITY MATCHES NULL CITY, which a plain equality cannot', async (t) => {
    if (needDb(t)) return;
    // `city_id` is null for «الكل» and for any city the ETL could not fold —
    // 451 accounts and 189 listings by the ETL's own estimate. Under `=` these
    // adverts are similar to nothing at all, including to each other, and the
    // rail is permanently empty for the whole class.
    const got = (await similarProperties(via(client!), nullCityA)).map((p) => p.id);
    assert.deepEqual(got, [nullCityB],
      'an advert with no city found no neighbour; NULL = NULL is not true in SQL');

    // The control that makes this about NULL rather than about the fixture: a
    // null-city subject must NOT collect the city-3 adverts, or the rule would
    // be "no city matches everything", which is worse than matching nothing.
    assert.ok(!got.includes(sameEverything) && !got.includes(subject),
      'a null city matched a real city; the rail is now unrelated adverts');
  });

  test('the strip is newest first and holds the fixtures', async (t) => {
    if (needDb(t)) return;
    const got = await propertyStrip(via(client!), 50);
    assert.ok(got.length >= 7, `the strip returned ${got.length} of 7 live fixtures`);
    const dates = got.map((p) => p.postedAt);
    assert.deepEqual([...dates].sort().reverse(), dates, 'the strip is not newest-first');
    // And the card withholds what the view carries, measured on a real row
    // rather than on a fake that was never handed the column.
    const first = got[0] as unknown as Record<string, unknown>;
    for (const gone of ['contactPhone', 'ownerId', 'location', 'nationalAddress']) {
      assert.equal(first[gone], undefined, `the strip published ${gone}`);
    }
  });

  test('the sitemap names live adverts by slug only, newest first, and not one that is off the board', async (t) => {
    if (needDb(t)) return;
    // 5f. A paused advert is off properties_live and must not be listed: a sitemap
    // URL that answers 404 is worse than a short sitemap.
    await client!.query(`UPDATE properties SET is_active = false WHERE id = $1`, [nullCityB]);
    const got = await propertySitemap(via(client!), 50);
    const slugs = got.map((e) => e.slug);
    assert.ok(slugs.includes('g6-fixture-1') && slugs.length >= 6, `the sitemap holds ${slugs.join(', ')}`);
    assert.ok(!slugs.includes('g6-fixture-7'), 'a paused advert is in the sitemap');
    assert.ok(slugs.every((s) => !/^[0-9a-f]{8}-/.test(s)), 'a uuid is in the sitemap');
    assert.ok(got.every((e) => !Number.isNaN(Date.parse(e.updatedAt))), 'an entry has no date');
    assert.equal((await propertySitemap(via(client!), 2)).length, 2);
  });

  test('the strip honours its limit against real rows', async (t) => {
    if (needDb(t)) return;
    const two = await propertyStrip(via(client!), 2);
    assert.equal(two.length, 2, `asked for 2, got ${two.length}`);
  });
});
