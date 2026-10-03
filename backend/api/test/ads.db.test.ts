// منصة مقاولون — I1 and I2 against rows that exist.
//
// The unit suite reads statement text: which columns are named, which clauses
// are present. It cannot see an ORDER BY run, and for a PAID PLACEMENT the order
// IS the product — an implementation that ignores `priority` sells position and
// does not deliver it. That is what this file is for.
//
// Single connection, owner with `app.role='etl'`, ROLLS BACK.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { adStrip, resolveAd, adById } from '../../core/src/ads.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let client: pg.Client | null = null, why = '';

const via = (c: pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

// Declared in `backend/etl/fixtures/known-numbers.txt`.
const PUBLISHER = '+966590006002';
const CONTACT = '+966590006003';

let CITY_A = 0, CITY_B = 0;
const ads: Record<string, string> = {};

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

  const { rows: [pub] } = await client.query(
    `INSERT INTO accounts (phone, name, slug) VALUES ($1,'معلن','i1-publisher') RETURNING id`,
    [PUBLISHER]);
  const { rows: cities } = await client.query('SELECT id FROM cities ORDER BY id LIMIT 2');
  CITY_A = Number(cities[0].id); CITY_B = Number(cities[1].id);

  // ANTI-CORRELATED ON BOTH KEYS AT ONCE, which is what makes this fixture able
  // to fail. `low` is posted NEWEST and has the LOWEST priority; `high` is
  // posted OLDEST and has the HIGHEST. So priority-first and posted_at-first
  // produce opposite lists, and an implementation that drops either term is
  // visible. A fixture agreeing on both orders would pass whichever ran.
  const make = async (
    slug: string, priority: number, daysOld: number, city: number | null,
  ) => {
    const { rows: [a] } = await client!.query(
      // NO `price`: it is GENERATED from `price_text` through
      // `parse_loose_price`, so writing it is 428C9. The text is what an
      // advertiser types and the number is what the schema derives — which is
      // also why `priceText` and `price` are both published.
      `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind,
                                  contact_phone, city_id, price_text,
                                  posted_at, priority)
       VALUES ($1,$2,$3,'تفاصيل','offering',$4,$5,'1000 ريال',
               now() - ($6::int * interval '1 day'), $7) RETURNING id`,
      [pub.id, slug, `إعلان ${slug}`, CONTACT, city, daysOld, priority]);
    await client!.query(
      `UPDATE sponsored_ads SET status='approved', reviewed_at=now(), is_active=true,
         expires_at = now() + interval '30 days' WHERE id=$1`, [a.id]);
    await client!.query(
      `INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1,1,$2),($1,2,$3)`,
      [a.id, `https://files.mokawlon.com/public/images/${slug}-1.webp`,
       `https://files.mokawlon.com/public/images/${slug}-2.webp`]);
    ads[slug] = a.id as string;
    return a.id as string;
  };

  await make('i1-high', 9, 30, CITY_A);   // oldest, highest priority
  await make('i1-mid', 5, 10, CITY_A);
  await make('i1-low', 1, 0, CITY_A);     // newest, lowest priority
  await make('i1-other', 7, 5, CITY_B);   // another city
  await make('i1-national', 6, 5, null);  // no city at all

  // One the view must exclude, so "served" is a choice rather than everything.
  const expired = await make('i1-expired', 9, 1, CITY_A);
  await client.query(
    `UPDATE sponsored_ads SET expires_at = now() - interval '1 day' WHERE id=$1`, [expired]);
});
after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

function needDb(t: { skip(reason: string): void }): boolean {
  if (client) return false;
  console.log(`NO DATABASE — I1/I2 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

const mine = (items: { slug: string | null }[]) =>
  items.map((i) => i.slug).filter((s): s is string => !!s?.startsWith('i1-'));

describe('I1 delivers the position the platform sold', () => {
  test('PRIORITY BEATS RECENCY, and the fixture disagrees on the two orders', async (t) => {
    if (needDb(t)) return;
    const items = await adStrip(via(client!), { limit: 12, city: CITY_A });
    const got = mine(items);
    // By priority: high(9) other(7)? — no, city A only: high(9) national(6) mid(5) low(1).
    // `i1-other` is city B and excluded; `i1-national` has no city and is served
    // to every city; `i1-expired` is not live.
    assert.deepEqual(got, ['i1-high', 'i1-national', 'i1-mid', 'i1-low'],
      `served ${got.join(' ')} — by posted_at alone it would be low, national/other, mid, high`);
  });

  test('an expired advert is not served, and its row is still there', async (t) => {
    if (needDb(t)) return;
    const { rows } = await client!.query(
      `SELECT count(*)::int AS n FROM sponsored_ads WHERE slug = 'i1-expired'`);
    assert.equal(rows[0].n, 1, 'the fixture row is gone, so this proves nothing');
    assert.ok(!mine(await adStrip(via(client!), { limit: 12 })).includes('i1-expired'),
      'an expired placement is still on the strip');
  });

  test('A NATIONAL ADVERT APPEARS IN EVERY CITY, and a city one does not', async (t) => {
    if (needDb(t)) return;
    const inB = mine(await adStrip(via(client!), { limit: 12, city: CITY_B }));
    assert.ok(inB.includes('i1-national'), 'the advertiser who bought the Kingdom appears nowhere');
    assert.ok(inB.includes('i1-other'), 'the city B advertiser is missing from city B');
    assert.ok(!inB.includes('i1-high'), 'a city A advertiser was served to city B');
  });

  test('the limit is a real limit, and it cuts the tail not the head', async (t) => {
    if (needDb(t)) return;
    const two = mine(await adStrip(via(client!), { limit: 2, city: CITY_A }));
    assert.equal(two.length, 2);
    assert.equal(two[0], 'i1-high', 'the limit dropped the highest-priority advert');
  });

  test('THE SHARED COLUMN LIST IS VALID SQL, and the card comes back whole', async (t) => {
    if (needDb(t)) return;
    const items = await adStrip(via(client!), { limit: 12, city: CITY_A });
    const high = items.find((i) => i.slug === 'i1-high')!;
    assert.equal(high.title, 'إعلان i1-high');
    assert.equal(high.kind, 'offering');
    assert.equal(high.cityId, CITY_A);
    assert.deepEqual(high.tradeIds, [], 'the trade aggregate did not come back as an array');
    assert.match(high.coverImage ?? '', /i1-high-1\.webp$/, 'the cover is not the first image');
    // TWO IMAGES AND ONE CARD: the subquery, not a join.
    assert.equal(items.filter((i) => i.slug === 'i1-high').length, 1,
      'a second image produced a second card');
  });

  test('and no strip card carries a phone', async (t) => {
    if (needDb(t)) return;
    const body = JSON.stringify(await adStrip(via(client!), { limit: 12 }));
    assert.ok(!body.includes('96659'), 'a phone reached the strip from a real row');
  });
});

describe('I2 resolves and serves one advert', () => {
  test('by id and by slug, and the phone is published', async (t) => {
    if (needDb(t)) return;
    const byId = await resolveAd(via(client!), ads['i1-high']);
    assert.equal(byId?.matchedBy, 'id');
    const bySlug = await resolveAd(via(client!), 'i1-high');
    assert.equal(bySlug?.matchedBy, 'slug');
    assert.equal(bySlug?.id, ads['i1-high']);

    const body = await adById(via(client!), ads['i1-high']);
    assert.equal(body?.contactPhone, CONTACT, 'the advert nobody can answer');
    assert.equal(body?.images.length, 2, 'the images did not come back in full');
    assert.match(body!.images[0], /i1-high-1\.webp$/, 'the images lost their order');
  });

  test('AN EXPIRED ADVERT IS NOT REACHABLE BY ANY ADDRESS', async (t) => {
    if (needDb(t)) return;
    assert.equal(await resolveAd(via(client!), 'i1-expired'), null, 'by slug');
    assert.equal(await resolveAd(via(client!), ads['i1-expired']), null, 'by id');
    assert.equal(await adById(via(client!), ads['i1-expired']), null, 'by direct read');
  });

  test('the legacy arm reaches slug_resolve without error', async (t) => {
    if (needDb(t)) return;
    // No legacy row exists for this fixture, so the assertion is that the call
    // is well-formed against the real function and enum — a wrong target label
    // is 22P02 and a fake could never show it.
    assert.equal(await resolveAd(via(client!), 'no-such-legacy-address'), null);
  });

  test('the publisher is not identified', async (t) => {
    if (needDb(t)) return;
    const body = JSON.stringify(await adById(via(client!), ads['i1-high']));
    assert.ok(!body.includes('i1-publisher'), "the publisher's slug reached the advert");
    assert.ok(!body.includes('590006002'), "the publisher's own number reached the advert");
  });
});
