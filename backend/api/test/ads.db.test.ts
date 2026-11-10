// منصة مقاولون — I1 and I2 against rows that exist.
//
// The unit suite reads statement text: which columns are named, which clauses
// are present. It cannot see a window run, and for the strip the turn IS the
// product — since 0372 (AD-STRIP) every live advert in turn, an hour's window at
// a time; an implementation still ordered by `priority` shows a few adverts
// forever and the rest never. That is what this file is for.
//
// Single connection, owner with `app.role='etl'`, ROLLS BACK.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { adStrip, resolveAd, adById, STRIP_MAX, STRIP_SLOT_SECONDS } from '../../core/src/ads.ts';
import { stripPass } from './strip-pass.ts';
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

describe('I1 shows every live advert in turn (AD-STRIP, 0372)', () => {
  // The owner, 6 Nov: "Rotate all live ads", "Shift every hour". The set the caller may see, numbered by id; each clock
  // hour a window of the strip's size, moving on by that size and wrapping. `priority` decides nothing: the fixture's
  // priorities and ages disagree with id order on purpose, so a strip still ordered by either is visible.
  const H = STRIP_SLOT_SECONDS;
  const byId = (slugs: string[]) => [...slugs].sort((a, b) => (ads[a] < ads[b] ? -1 : ads[a] > ads[b] ? 1 : 0));
  const slugOf = (id: string) => Object.keys(ads).find((k) => ads[k] === id);
  const mineOf = (ids: string[]) => ids.map(slugOf).filter((s): s is string => !!s);

  test('A CITY\'S PASS IS EVERY LIVE ADVERT OF THE CITY AND THE NATION, IN ID ORDER — not by priority, not by age', async (t) => {
    if (needDb(t)) return;
    const got = mineOf(await stripPass(via(client!), { city: CITY_A }));
    assert.deepEqual(got, byId(['i1-high', 'i1-mid', 'i1-low', 'i1-national']),
      `served ${got.join(' ')}; by priority it would be high national mid low, by age low national mid high`);
    // CONTROL: the fixture can tell the orders apart — id order is neither of them.
    assert.notDeepEqual(byId(['i1-high', 'i1-mid', 'i1-low', 'i1-national']), ['i1-high', 'i1-national', 'i1-mid', 'i1-low']);
  });

  test('an expired advert is in no window, and its row is still there', async (t) => {
    if (needDb(t)) return;
    const { rows } = await client!.query(`SELECT count(*)::int AS n FROM sponsored_ads WHERE slug = 'i1-expired'`);
    assert.equal(rows[0].n, 1, 'the fixture row is gone, so this proves nothing');
    assert.ok(!mineOf(await stripPass(via(client!))).includes('i1-expired'), 'an expired placement is on the strip');
  });

  test('A NATIONAL ADVERT IS IN EVERY CITY\'S TURN, and a city one only in its own', async (t) => {
    if (needDb(t)) return;
    const inB = mineOf(await stripPass(via(client!), { city: CITY_B }));
    assert.ok(inB.includes('i1-national'), 'the advertiser who bought the Kingdom appears nowhere');
    assert.ok(inB.includes('i1-other'), 'the city B advertiser is missing from city B');
    assert.ok(!inB.includes('i1-high'), 'a city A advertiser was served to city B');
  });

  test('EVERY HOUR THE WINDOW MOVES ON BY ITS SIZE, the same within the hour, wrapping round the set', async (t) => {
    if (needDb(t)) return;
    const pass = await stripPass(via(client!), { city: CITY_A, limit: 2 });
    assert.ok(pass.length >= 4, `the set is too small to show a shift: ${pass.length}`);
    const at = async (sec: number) => (await adStrip(via(client!), { city: CITY_A, limit: 2, at: sec })).map((c) => c.id);
    const total = pass.length;
    for (const s of [0, 1, 2, 7]) {
      const want = [pass[(s * 2) % total], pass[(s * 2 + 1) % total]];
      assert.deepEqual(await at(s * H), want, `hour ${s}: not the window at ${s * 2}`);
      assert.deepEqual(await at(s * H + H - 1), want, `hour ${s}: the window changed within the hour`);
    }
  });

  test('without `at`, the hour is the database clock\'s', async (t) => {
    if (needDb(t)) return;
    const now = Number((await client!.query('SELECT floor(extract(epoch FROM now()))::bigint AS s')).rows[0].s);
    const ids = (cards: { id: string }[]) => cards.map((c) => c.id);
    assert.deepEqual(ids(await adStrip(via(client!), { limit: 3 })), ids(await adStrip(via(client!), { limit: 3, at: now })));
  });

  test('the limit is a real limit, one card per advert', async (t) => {
    if (needDb(t)) return;
    for (const limit of [1, 2, 12]) {
      const cards = await adStrip(via(client!), { limit, city: CITY_A, at: 5 * H });
      assert.equal(cards.length, Math.min(limit, (await stripPass(via(client!), { city: CITY_A })).length));
      assert.equal(new Set(cards.map((c) => c.id)).size, cards.length, 'an advert twice in one window');
    }
  });

  test('THE SHARED COLUMN LIST IS VALID SQL, and the card comes back whole', async (t) => {
    if (needDb(t)) return;
    // The window that holds i1-high: its place in the pass, divided by the strip's size.
    const pass = await stripPass(via(client!), { city: CITY_A });
    const items = await adStrip(via(client!), { limit: STRIP_MAX, city: CITY_A, at: Math.floor(pass.indexOf(ads['i1-high']) / STRIP_MAX) * H });
    const high = items.find((i) => i.slug === 'i1-high')!;
    assert.ok(high, 'i1-high is not in the window its place names');
    assert.equal(high.title, 'إعلان i1-high');
    assert.equal(high.kind, 'offering');
    assert.equal(high.cityId, CITY_A);
    assert.deepEqual(high.tradeIds, [], 'the trade aggregate did not come back as an array');
    assert.match(high.coverImage ?? '', /i1-high-1\.webp$/, 'the cover is not the first image');
    // TWO IMAGES AND ONE CARD: the subquery, not a join.
    assert.equal(items.filter((i) => i.slug === 'i1-high').length, 1, 'a second image produced a second card');
  });

  test('and no strip card carries a phone', async (t) => {
    if (needDb(t)) return;
    for (let s = 0; s < 3; s++) {
      const body = JSON.stringify(await adStrip(via(client!), { limit: STRIP_MAX, at: s * H }));
      assert.ok(!body.includes('96659'), 'a phone reached the strip from a real row');
    }
  });
});

describe('I2 resolves and serves one advert', () => {
  test('by id and by slug, and the phone is NOT published (owner, 10 Nov: contact through the app only)', async (t) => {
    if (needDb(t)) return;
    const byId = await resolveAd(via(client!), ads['i1-high']);
    assert.equal(byId?.matchedBy, 'id');
    const bySlug = await resolveAd(via(client!), 'i1-high');
    assert.equal(bySlug?.matchedBy, 'slug');
    assert.equal(bySlug?.id, ads['i1-high']);

    const body = await adById(via(client!), ads['i1-high']);
    // The row carries CONTACT (the fixture typed it in); the page answers by chat, so it is searched BY VALUE, the nine
    // national digits, not by the key it used to travel under.
    assert.ok(!JSON.stringify(body).includes(CONTACT.slice(-9)), 'the advert detail published the typed number');
    assert.equal((body as unknown as Record<string, unknown>).contactPhone, undefined);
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
