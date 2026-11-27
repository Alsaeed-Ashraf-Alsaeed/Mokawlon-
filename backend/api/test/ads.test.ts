// منصة مقاولون — I1 and I2, without a database.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import {
  adStrip, resolveAd, adById, STRIP_LIMIT, STRIP_MAX, STRIP_SLOT_SECONDS,
  AD_CARD_SCHEMA, AD_LIST_SCHEMA, AD_DETAIL_SCHEMA,
} from '../../core/src/ads.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099d0001';
/** Phone-SHAPED and not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';

function spy(...results: Record<string, unknown>[][]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => {
      seen.push({ sql, params });
      return { rows: results.length === 1 ? results[0] : (results[seen.length - 1] ?? []) };
    },
  };
  return { db, seen };
}

const ad = (over: Record<string, unknown> = {}) => ({
  id: ID, slug: 'maadd-riyadh-4k2p', title: 'مواد بناء', details: 'توريد',
  kind: 'offering', city_id: 3, region_id: 1, district_id: 42, district_raw: '',
  price: '5000.00', price_text: '', posted_at: new Date('2026-03-04T09:00:00Z'),
  expires_at: new Date('2026-06-04T09:00:00Z'),
  cover_image: 'https://files.mokawlon.com/public/images/a.webp',
  trade_ids: [7, 3], ...over,
});

describe('I1 shows every live advert in turn (AD-STRIP, 0372)', () => {
  test('THE SET IS NUMBERED BY ID, the window moves by the strip\'s size each hour, and priority decides nothing', async () => {
    // The owner, 6 Nov: "Rotate all live ads", "Shift every hour". id ascending, as 0372's sponsored_ads_strip is built,
    // so the numbering walks the index rather than sorting the set; and the window by its place, never by priority.
    const { db, seen } = spy([]);
    await adStrip(db);
    const sql = seen[0].sql;
    assert.ok(sql.includes('row_number() OVER (ORDER BY a.id) - 1 AS k'), 'the set is not numbered in id order');
    assert.ok(sql.includes(`floor(extract(epoch FROM now()) / ${STRIP_SLOT_SECONDS})`), 'the hour is not the database clock\'s');
    assert.ok(/WHERE shown\.pos < \$1::bigint\s+ORDER BY shown\.pos/.test(sql), 'the window is not the limit\'s size, in its order');
    assert.ok(!/priority/.test(sql), 'priority still reaches the strip\'s statement');
    assert.ok(!/a\.id DESC/.test(sql), 'the numbering is reversed against the index, which costs a sort');
    // `at` stands in for now(), as a parameter.
    const t = spy([]);
    await adStrip(t.db, { at: 7200 });
    assert.ok(t.seen[0].sql.includes(`floor($2::bigint / ${STRIP_SLOT_SECONDS})`));
    assert.deepEqual(t.seen[0].params, [STRIP_LIMIT, 7200]);
  });

  test('PRIORITY IS NOT PUBLISHED, on either endpoint', async () => {
    // It is what an advertiser paid for. The ORDER is the answer a reader needs;
    // the number would let anyone read the rate card off the API.
    const { db } = spy([ad({ priority: 9 })]);
    const item = (await adStrip(db))[0] as unknown as Record<string, unknown>;
    assert.equal(item.priority, undefined, 'the strip published the ranking');
    const cardProps = AD_CARD_SCHEMA.properties as Record<string, unknown>;
    assert.equal(cardProps.priority, undefined);
    assert.equal((AD_DETAIL_SCHEMA.properties as Record<string, unknown>).priority, undefined);
  });

  test('THE STRIP CARRIES NO PHONE (nor does the detail page, since 10 Nov)', async () => {
    const { db, seen } = spy([ad({ contact_phone: LEAK, legacy_contact_phone: LEAK })]);
    const item = (await adStrip(db))[0] as unknown as Record<string, unknown>;
    for (const gone of ['contactPhone', 'contact_phone', 'legacyContactPhone', 'locationUrl']) {
      assert.equal(item[gone], undefined, `the strip published ${gone}`);
    }
    assert.ok(!JSON.stringify(item).includes('XXXX'), 'a phone reached a strip card');

    // AND THE STATEMENT DOES NOT ASK FOR IT. Added because the mutant that puts
    // `a.contact_phone` into `CARD_COLUMNS` SURVIVED every assertion above:
    // `cardOf` does not map it and the schema does not name it, so it would be
    // fetched, cross the wire into this process, and be dropped twice — invisible
    // until someone writes `...r` in the mapper or adds the key to the schema.
    // Three layers deep is not the same as absent, and the comment in `ads.ts`
    // claims absent.
    assert.ok(!seen[0].sql.includes('contact_phone'),
      'the strip selects the phone even though it does not publish it');
    assert.ok(!seen[0].sql.includes('location_url'),
      'the strip selects the maps link even though it does not publish it');
  });

  test('the advertiser is not identified by account', async () => {
    // The view carries `publisher_id` and nothing here needs it. Publishing it
    // would let anyone group every advert one account ever paid for — C3's
    // argument about `rater_id`, applied to a commercial relationship.
    // Since W-8f the strip READS it, in the caller's blocks clause, and still selects it nowhere: as G1 and G2 read
    // owner_id (W-8a).
    const { db, seen } = spy([ad({ publisher_id: ID })]);
    const item = (await adStrip(db))[0] as unknown as Record<string, unknown>;
    assert.equal(item.publisherId, undefined);
    const sql = seen[0].sql;
    const selected = sql.slice(0, sql.indexOf('FROM sponsored_ads_live a'));
    assert.ok(!selected.includes('publisher_id'), 'the column is selected');
    assert.equal(sql.split('publisher_id').length - 1, 1, 'read anywhere but the blocks clause');
    assert.ok(sql.includes('bl.blocked_id = a.publisher_id'));
  });
});

describe('THE ADVERTISER\'S DISPLAY NAME IS PUBLISHED, AND ONLY IT (owner, 25 Nov 2026, pathwalk item 37 «1-a»; 0518)', () => {
  // The card and the page say who is advertising by the name the account set. This overrides the owner's answer BC («no publisher
  // card») for the NAME; the account id, the phone and the picture stay out, and the cheapest way to hold "nothing else" is to hold
  // the whole key set, so a field added next month is a red test here before it is a disclosure.
  const CARD_KEYS = ['id', 'slug', 'title', 'details', 'kind', 'cityId', 'regionId', 'districtId', 'districtRaw', 'price', 'priceText',
    'postedAt', 'expiresAt', 'coverImage', 'tradeIds', 'publisherName'].sort();
  const DETAIL_KEYS = [...CARD_KEYS, 'locationUrl', 'images'].sort();
  // A row that carries EVERYTHING the database could hand over about the publisher, so a mapper that copies a row by `...r` fails.
  const ACCOUNT = '01890a5d-ac96-774b-bcce-b302099d0099';
  const loaded = ad({
    publisher_name: 'مؤسسة النور', publisher_id: ACCOUNT, publisher_phone: LEAK, publisher_image: 'https://files.mokawlon.com/public/images/p.webp',
    contact_phone: LEAK, email: 'x@example.invalid', account_id: ACCOUNT, location_url: 'https://maps.example/x', images: [],
  });

  test('THE STRIP AND THE PAGE CARRY publisherName, and exactly the keys they carried plus that one', async () => {
    const card = (await adStrip(spy([loaded]).db))[0] as unknown as Record<string, unknown>;
    assert.equal(card.publisherName, 'مؤسسة النور');
    assert.deepEqual(Object.keys(card).sort(), CARD_KEYS, 'the strip card publishes a key it did not before the name');
    const detail = await adById(spy([loaded]).db, ID) as unknown as Record<string, unknown>;
    assert.equal(detail.publisherName, 'مؤسسة النور');
    assert.deepEqual(Object.keys(detail).sort(), DETAIL_KEYS, 'the page publishes a key it did not before the name');
    for (const body of [card, detail]) {
      const wire = JSON.stringify(body);
      assert.ok(!wire.includes('XXXX'), 'a phone reached the wire');
      assert.ok(!wire.includes(ACCOUNT), 'an account id reached the wire');
      assert.ok(!wire.includes('p.webp'), 'the publisher\'s picture reached the wire');
      assert.ok(!wire.includes('example.invalid'), 'an email reached the wire');
    }
  });

  test('an account with no name is the empty string, never null or a placeholder: the app says «أحد المستخدمين» for it', async () => {
    const card = (await adStrip(spy([ad({ publisher_name: '' })]).db))[0];
    assert.equal(card.publisherName, '');
    const absent = (await adStrip(spy([ad()]).db))[0];
    assert.equal(absent.publisherName, '', 'a row with no publisher_name column is the empty string');
  });

  test('THE NAME COMES THROUGH THE DEFINER BY THE ADVERT\'S ID: no account id is selected, no accounts table is joined', async () => {
    for (const run of [(db: Queryer) => adStrip(db), (db: Queryer) => adById(db, ID)]) {
      const { db, seen } = spy([loaded]);
      await run(db);
      const sql = seen[0].sql;
      assert.ok(sql.includes("coalesce(ad_publisher_name(a.id), '') AS publisher_name"), 'the name is not asked of the 0518 definer by the advert');
      assert.ok(!/\baccounts\b/.test(sql.replace(/--[^\n]*/g, '')), 'the statement reads accounts itself');
      const selected = sql.slice(0, sql.lastIndexOf('FROM sponsored_ads_live a')).replace(/--[^\n]*/g, '');
      assert.ok(!/a\.publisher_id|publisher_image|contact_phone/.test(selected.slice(selected.lastIndexOf('SELECT'))),
        'the card\'s columns select the publisher\'s id, picture or phone');
    }
  });

  test('the schemas name publisherName, on the card and on the page, and not as a required field', () => {
    assert.deepEqual(Object.keys(AD_CARD_SCHEMA.properties).sort(), CARD_KEYS);
    assert.deepEqual(Object.keys(AD_DETAIL_SCHEMA.properties).sort(), DETAIL_KEYS);
    assert.deepEqual([...AD_CARD_SCHEMA.required], ['id', 'title', 'postedAt']);
  });

  test('THE ROUTES SERVE THE NAME and drop the rest of a row that carries everything', async () => {
    const strip = await buildServer({ probes: [], keys: [], db: spy([loaded]).db });
    const s = await strip.inject({ method: 'GET', url: '/api/v1/ads/strip' });
    assert.equal(s.json()[0].publisherName, 'مؤسسة النور');
    assert.deepEqual(Object.keys(s.json()[0]).sort(), CARD_KEYS);
    assert.ok(!s.body.includes('XXXX') && !s.body.includes('p.webp') && !s.body.includes('example.invalid') && !s.body.includes(ACCOUNT));
    await strip.close();
    const page = await buildServer({ probes: [], keys: [], db: spy([loaded]).db });
    const p = await page.inject({ method: 'GET', url: `/api/v1/ads/${ID}` });
    assert.equal(p.json().publisherName, 'مؤسسة النور');
    assert.deepEqual(Object.keys(p.json()).sort(), DETAIL_KEYS);
    assert.ok(!p.body.includes('XXXX') && !p.body.includes('p.webp') && !p.body.includes('example.invalid') && !p.body.includes(ACCOUNT));
    await page.close();
  });
});

describe('I1 narrows by city, and this strip is right to', () => {
  test('A NATIONAL ADVERT IS SERVED TO EVERY CITY', async () => {
    // An advertiser who bought the Kingdom has `city_id IS NULL`. Dropping those
    // from a city strip would make them appear nowhere at all.
    const { db, seen } = spy([]);
    await adStrip(db, { city: 3 });
    assert.ok(seen[0].sql.includes('a.city_id IS NULL'),
      'a national placement is dropped from every city strip');
    assert.ok(seen[0].params.includes(3));
  });

  // W-8f: the strip leaves out the ads of a publisher the caller blocked, so its one standing clause is the caller's
  // blocks — no parameter, since app_account_id() is the session's — and a city is AND-ed after it in brackets: it is an
  // OR, and unbracketed a national advert of a blocked publisher would pass on its second arm.
  const where = (sql: string) => {
    const body = sql.slice(sql.indexOf('FROM sponsored_ads_live a'));
    // The window's set ends where its subquery closes (`),` before `shown`).
    return body.slice(body.indexOf('WHERE'), body.indexOf('),')).replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
  };
  const BLOCKS = 'NOT EXISTS (SELECT 1 FROM blocks bl WHERE bl.blocker_id = app_account_id() AND bl.blocked_id = a.publisher_id)';
  test('with no city the one clause is the caller\'s blocks, and nothing else narrows it', async () => {
    const { db, seen } = spy([]);
    await adStrip(db);
    assert.equal(where(seen[0].sql), `WHERE ${BLOCKS}`);
    assert.equal(seen[0].params.length, 1, 'only the limit is a parameter');
  });

  test('with a city, the blocks and then the city IN BRACKETS, so a national advert of a blocked publisher stays out', async () => {
    const { db, seen } = spy([]);
    await adStrip(db, { city: 3 });
    assert.equal(where(seen[0].sql), `WHERE ${BLOCKS} AND (a.city_id = $1::smallint OR a.city_id IS NULL)`);
  });

  test('a non-integer city is ignored rather than half-applied', async () => {
    const { db, seen } = spy([]);
    await adStrip(db, { city: Number.NaN });
    assert.equal(seen[0].params.length, 1, 'a bad city reached the statement');
  });

  test('the limit is defaulted, capped, and never zero', async () => {
    for (const [given, want] of [[undefined, STRIP_LIMIT], [2, 2],
                                 [STRIP_MAX + 9, STRIP_MAX], [0, STRIP_LIMIT],
                                 [-3, STRIP_LIMIT]] as const) {
      const { db, seen } = spy([]);
      await adStrip(db, { limit: given as number | undefined });
      assert.equal(seen[0].params[seen[0].params.length - 1], want,
        `limit ${String(given)} became ${seen[0].params[seen[0].params.length - 1]}`);
    }
  });

  test('it reads the live view, not the base table', async () => {
    const { db, seen } = spy([]);
    await adStrip(db);
    assert.ok(seen[0].sql.includes('FROM sponsored_ads_live'));
    assert.ok(!/FROM sponsored_ads\b(?!_live)/.test(seen[0].sql),
      'the strip re-decides liveness instead of leaving it to the view');
  });
});

describe('I2 serves the advert the advertiser paid to have answered', () => {
  test('THE MAPS LINK IS PUBLISHED, THE PHONE IS NOT (owner, 10 Nov: contact through the app only)', async () => {
    // G5 and H3 once published the number typed into the advertisement so people would ring it; the owner's decision of
    // 10 Nov supersedes that: a reader opens a chat through { sponsoredAdId } and the server finds the advertiser.
    const { db, seen } = spy([ad({ contact_phone: LEAK, location_url: 'https://maps.example/x',
                                   images: ['https://files.mokawlon.com/public/images/a.webp'] })]);
    const body = await adById(db, ID) as unknown as Record<string, unknown>;
    assert.equal(body.locationUrl, 'https://maps.example/x');
    assert.deepEqual(body.images, ['https://files.mokawlon.com/public/images/a.webp']);
    // The row CARRIES the number (the spy returns it), so this fails if the mapper copies it under any key we can name,
    // and by value if it is copied under one we cannot.
    for (const gone of ['contactPhone', 'contact_phone', 'phone', 'whatsapp']) {
      assert.equal(body[gone], undefined, `the detail published ${gone}`);
    }
    assert.ok(!JSON.stringify(body).includes('XXXX'), 'a phone reached the advert detail');
    // AND THE STATEMENT DOES NOT ASK FOR IT: fetched-then-dropped is not absent (the strip's test says why).
    assert.ok(!seen[0].sql.includes('contact_phone'), 'the detail selects the phone even though it does not publish it');
    // The schema is the third place: no property, and not required.
    assert.equal((AD_DETAIL_SCHEMA.properties as Record<string, unknown>).contactPhone, undefined);
    assert.ok(!(AD_DETAIL_SCHEMA.required as readonly string[]).includes('contactPhone'),
      'the schema still requires the phone, so a body without it is a 500');
  });

  test('LEGACY_CONTACT_PHONE IS UNREACHABLE, and the view is what makes it so', async () => {
    // The base table has both columns and only one is a decision anybody made.
    // `sponsored_ads_live` omits the legacy one, so this file could not publish
    // it even by mistake — asserted here so a future edit that reads the base
    // table instead has something to break.
    const { db, seen } = spy([ad({ legacy_contact_phone: LEAK })]);
    const body = await adById(db, ID) as unknown as Record<string, unknown>;
    assert.equal(body.legacyContactPhone, undefined);
    assert.ok(!seen[0].sql.includes('legacy_contact_phone'));
    assert.ok(seen[0].sql.includes('FROM sponsored_ads_live'),
      'the detail read the base table, where the legacy phone is reachable');
  });

  test('a uuid, a slug and a legacy address each say how they matched', async () => {
    const byId = spy([ad()]);
    assert.equal((await resolveAd(byId.db, ID))?.matchedBy, 'id');
    assert.ok(byId.seen[0].sql.includes('id = $1::uuid'));

    const bySlug = spy([ad()]);
    assert.equal((await resolveAd(bySlug.db, 'maadd-riyadh-4k2p'))?.matchedBy, 'slug');

    const byLegacy = spy([], [{ id: ID }], [ad()]);
    const hit = await resolveAd(byLegacy.db, 'aBcD1234legacyFirestoreId');
    assert.equal(hit?.matchedBy, 'legacy');
    assert.ok(byLegacy.seen[1].sql.includes("slug_resolve('sponsoredAd'"),
      'the legacy arm does not go through the resolver');
  });

  test('A LEGACY ADDRESS IS RE-CHECKED AGAINST THE LIVE VIEW', async () => {
    // `legacy_slugs` outlives the advert it names — that is what it is for — so a
    // row there says an address once existed, never that it still resolves to
    // something a reader may see. Third statement returns nothing: expired.
    const { db, seen } = spy([], [{ id: ID }], []);
    assert.equal(await resolveAd(db, 'aBcD1234legacyFirestoreId'), null,
      'an expired advert is still reachable by its old address');
    assert.equal(seen.length, 3, 'the live view was not consulted after the resolver');
    assert.ok(seen[2].sql.includes('FROM sponsored_ads_live'));
  });

  test('an address nobody minted is null', async () => {
    const { db } = spy([], [{ id: null }]);
    assert.equal(await resolveAd(db, 'nothing-here'), null);
  });

  test('the detail is null when the advert went between the two statements', async () => {
    const { db } = spy([]);
    assert.equal(await adById(db, ID), null);
  });
});

describe('the routes serve the schemas and nothing else', () => {
  const boot = async (...r: Record<string, unknown>[][]) =>
    buildServer({ probes: [], keys: [], db: spy(...r).db });

  test('THE SERIALISER DROPS WHAT THE SCHEMA DOES NOT NAME, on the strip', async () => {
    const app = await boot([ad({ contact_phone: LEAK, priority: 9, publisher_id: ID })]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ads/strip' });
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.json()), 'a strip came back wrapped');
    const body = JSON.stringify(res.json());
    assert.ok(!body.includes('XXXX'), 'the route served a phone on the strip');
    assert.ok(!body.includes('priority'), 'the route served the ranking');
    await app.close();
  });

  test('strip is not read as an advert slug', async () => {
    const app = await boot([ad()]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ads/strip' });
    assert.equal(res.statusCode, 200);
    assert.ok(Array.isArray(res.json()), 'the detail route answered instead');
    await app.close();
  });

  test('the detail route serves the page and no phone', async () => {
    const app = await boot([ad({ contact_phone: LEAK, images: [] })]);
    const res = await app.inject({ method: 'GET', url: `/api/v1/ads/${ID}` });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().title, 'مواد بناء', 'the page itself was not served');
    assert.equal(res.json().contactPhone, undefined);
    assert.ok(!res.body.includes('XXXX'), 'the route served a phone on the detail page');
    await app.close();
  });

  test('a legacy address is a 301 with no body', async () => {
    const app = await boot([], [{ id: ID }], [ad()]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ads/aBcD1234legacyId' });
    assert.equal(res.statusCode, 301);
    assert.equal(res.headers.location, '/api/v1/ads/maadd-riyadh-4k2p');
    assert.equal(res.json().error.code, 'moved');
    assert.equal(res.json().contactPhone, undefined, 'a redirect carried the advert');
    await app.close();
  });

  test('an unknown advert is 404', async () => {
    const app = await boot([], [{ id: null }]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ads/nothing' });
    assert.equal(res.statusCode, 404);
    await app.close();
  });

  test('an unknown filter is refused', async () => {
    const app = await boot([]);
    const res = await app.inject({ method: 'GET', url: '/api/v1/ads/strip?trade=7' });
    assert.equal(res.statusCode, 400, 'a filter was accepted that the endpoint does not apply');
    await app.close();
  });

  test('THE BOARDS ASK FOR THIRTY: thirty is served and thirty-one refused (owner, 27 Nov 2026)', async () => {
    // By value, not by the constant: a STRIP_MAX put back to twelve passes every test that reads the constant.
    assert.equal(STRIP_MAX, 30, 'the boards\' group of adverts is thirty');
    const ok = await boot([]);
    const res = await ok.inject({ method: 'GET', url: '/api/v1/ads/strip?limit=30' });
    assert.equal(res.statusCode, 200, 'the boards\' group was refused');
    await ok.close();
    const { db, seen } = spy([]);
    const app = await buildServer({ probes: [], keys: [], db });
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/ads/strip?limit=30' })).statusCode, 200);
    assert.ok(seen.some((q) => q.params.includes(30)), 'thirty did not reach the statement');
    assert.equal((await app.inject({ method: 'GET', url: '/api/v1/ads/strip?limit=31' })).statusCode, 400,
      'a group past the cap was accepted');
    await app.close();
  });

  test('without a database both are 503', async () => {
    const app = await buildServer({ probes: [], keys: [] });
    for (const url of ['/api/v1/ads/strip', `/api/v1/ads/${ID}`]) {
      assert.equal((await app.inject({ method: 'GET', url })).statusCode, 503, url);
    }
    await app.close();
  });

  test('the card schema is shared, and the detail extends it', async () => {
    assert.strictEqual(AD_LIST_SCHEMA.items, AD_CARD_SCHEMA,
      'the strip and the card schema can drift apart');
    for (const k of Object.keys(AD_CARD_SCHEMA.properties)) {
      assert.ok(k in AD_DETAIL_SCHEMA.properties,
        `the detail page drops ${k}, which the strip publishes`);
    }
  });
});
