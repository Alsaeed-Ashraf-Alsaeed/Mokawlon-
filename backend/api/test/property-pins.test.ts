// منصة مقاولون — G3, without a database.
//
// The subject is the bbox parser and the field list. The parser is where a
// caller's input becomes a rectangle the server trusts, and the field list is
// what actually bounds exposure — the cap does not, for the reason argued in
// the module header.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import {
  propertyPins, parseBbox, PIN_LIMIT, KINGDOM, PIN_COLLECTION_SCHEMA,
} from '../../core/src/property-pins.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099c0001';

function spy(rows: Record<string, unknown>[] = []) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

// `property_map_pins`' arguments, in its order (0480). A test names the slot, so a value landing in the wrong one reds.
const SLOTS = ['offerGroup', 'type', 'types', 'city', 'region', 'district', 'priceMin', 'priceMax', 'areaMin',
  'areaMax', 'postedAfter', 'rooms', 'baths', 'west', 'south', 'east', 'north', 'limit',
  // 0490: two arguments at the end, so every one above keeps its number.
  'floors', 'spec'] as const;
const arg = (call: { params: readonly unknown[] }, name: (typeof SLOTS)[number]) => call.params[SLOTS.indexOf(name)];

const pinRow = (over: Record<string, unknown> = {}) => ({
  id: ID, slug: 'villa-sale-riyadh-malqa-7h3k9q', lng: 46.7, lat: 24.7,
  title: 'فيلا للبيع', price: '2500000.00', price_negotiable: true,
  property_type: 'villa', offer_type: 'sale', offer_group: 'sale',
  city_id: 3, district_id: 42, cover_image: 'https://files.mokawlon.com/public/images/a.webp',
  ...over,
});

describe('the bbox parser refuses rather than clamps', () => {
  test('a well-formed box inside the Kingdom parses', () => {
    assert.deepEqual(parseBbox('46.4,24.5,47.0,25.0'),
      { west: 46.4, south: 24.5, east: 47.0, north: 25.0 });
    // The Kingdom's own edges are inside it, not outside.
    assert.ok(parseBbox(`${KINGDOM.west},${KINGDOM.south},${KINGDOM.east},${KINGDOM.north}`));
  });

  test('AN INVERTED OR DEGENERATE BOX IS REFUSED', () => {
    // Postgres normalises an inverted box silently, so `<@` would answer with
    // plausible pins from a rectangle the caller did not ask about.
    assert.equal(parseBbox('47.0,24.5,46.4,25.0'), null, 'west > east was accepted');
    assert.equal(parseBbox('46.4,25.0,47.0,24.5'), null, 'south > north was accepted');
    assert.equal(parseBbox('46.4,24.5,46.4,25.0'), null, 'a zero-width box was accepted');
  });

  test('AND A BOX OUTSIDE THE KINGDOM IS REFUSED, not clamped', () => {
    // Clamping would answer a question about Cairo with pins from Tabuk, and a
    // map draws whatever it is sent.
    assert.equal(parseBbox('30.0,29.0,32.0,31.0'), null, 'Cairo was accepted');
    assert.equal(parseBbox('46.4,24.5,60.0,25.0'), null, 'an east edge past the Kingdom');
    assert.equal(parseBbox('46.4,10.0,47.0,25.0'), null, 'a south edge past the Kingdom');
  });

  test('junk is refused, including the values that Number() forgives', () => {
    for (const bad of ['', 'x', '1,2,3', '1,2,3,4,5', 'a,b,c,d',
                       '46.4,24.5,47.0,', '46.4,,47.0,25.0',
                       '46.4,24.5,47.0,NaN', '46.4,24.5,47.0,Infinity',
                       '46.4,24.5,47.0,25.0e1', '0x2E,24.5,47.0,25.0']) {
      assert.equal(parseBbox(bad), null, `parseBbox(${JSON.stringify(bad)}) was accepted`);
    }
    // The control: an empty string and a lone space both become 0 under
    // Number(), which is inside no Kingdom edge by accident — so the emptiness
    // test has to come first, and this proves it does.
    assert.equal(parseBbox('46.4, ,47.0,25.0'), null);
  });
});

describe('the pin query', () => {
  test('THE BBOX REACHES SQL AS FOUR PARAMETERS, never interpolated', async () => {
    const { db, seen } = spy([pinRow()]);
    await propertyPins(db, { bbox: { west: 46.4, south: 24.5, east: 47, north: 25 } });
    assert.ok(seen[0].sql.includes('FROM property_map_pins($1::text'), `not the 0480 read: ${seen[0].sql}`);
    assert.equal(seen[0].params.length, SLOTS.length, 'the call does not bind every argument of the function');
    assert.deepEqual(['west', 'south', 'east', 'north'].map((k) => arg(seen[0], k as 'west')), [46.4, 24.5, 47, 25]);
    for (const literal of ['46.4', '24.5']) {
      assert.ok(!seen[0].sql.includes(literal),
        `a coordinate was interpolated into the statement: ${literal}`);
    }
  });

  test('no bbox means no containment clause at all', async () => {
    const { db, seen } = spy([pinRow()]);
    await propertyPins(db);
    // A NULL corner is no viewport in the function (0480); the coordinate test is the gate's, there, always.
    assert.deepEqual(['west', 'south', 'east', 'north'].map((k) => arg(seen[0], k as 'west')), [null, null, null, null]);
  });

  test('THE CAP IS ASKED FOR AS LIMIT n+1, and truncated is read from it', async () => {
    // n+1 is how "there are more" is known without a second COUNT over the same
    // predicate. The extra row must not be served.
    const many = Array.from({ length: 4 }, (_, i) => pinRow({ id: `${ID}${i}` }));
    const { db, seen } = spy(many);
    const out = await propertyPins(db, { limit: 3 });
    assert.equal(arg(seen[0], 'limit'), 4, 'the cap was not asked as n+1');
    assert.equal(out.features.length, 3, 'the probe row was served');
    assert.equal(out.truncated, true);

    const { db: db2 } = spy(many.slice(0, 2));
    const few = await propertyPins(db2, { limit: 3 });
    assert.equal(few.truncated, false, 'a short page reported itself truncated');
  });

  test('the cap is bounded by PIN_LIMIT and nonsense falls back', async () => {
    for (const [given, want] of [[undefined, PIN_LIMIT], [10, 10],
                                 [PIN_LIMIT + 900, PIN_LIMIT], [0, PIN_LIMIT],
                                 [-1, PIN_LIMIT], [2.5, PIN_LIMIT]] as const) {
      const { db, seen } = spy();
      await propertyPins(db, { limit: given as number });
      assert.equal(arg(seen[0], 'limit'), (want as number) + 1,
        `limit ${String(given)} became ${String(arg(seen[0], 'limit'))}`);
    }
  });

  test('GEOJSON COORDINATES ARE [LNG, LAT], in that order', async () => {
    // The one axis mistake that produces a plausible map: every pin in Saudi
    // Arabia transposed lands in the Indian Ocean or in Sudan, and nothing
    // errors. `location[0]` is longitude per the column's CHECK.
    const { db } = spy([pinRow({ lng: 46.7, lat: 24.7 })]);
    const out = await propertyPins(db);
    assert.deepEqual(out.features[0].geometry.coordinates, [46.7, 24.7]);
    const [lng, lat] = out.features[0].geometry.coordinates;
    assert.ok(lng >= KINGDOM.west && lng <= KINGDOM.east, `longitude ${lng} is not a Saudi longitude`);
    assert.ok(lat >= KINGDOM.south && lat <= KINGDOM.north, `latitude ${lat} is not a Saudi latitude`);
  });

  test('the response schema says two coordinates — the tuple type is erased at runtime (53d, c8)', () => {
    // Strip-only TypeScript erases `[number, number]`; the only guarantee that survives to the
    // wire is the schema, and until 53d it had no minItems/maxItems. What makes a malformed pin
    // impossible today is `WHERE location IS NOT NULL` in the query; this pins the second layer.
    const point = PIN_COLLECTION_SCHEMA.properties.features.items.properties.geometry.properties.coordinates as { minItems?: number; maxItems?: number };
    assert.deepEqual([point.minItems, point.maxItems], [2, 2]);
  });

  test('A PIN CARRIES NOTHING THE VIEW HOLDS AND A POPUP DOES NOT NEED', async () => {
    // What actually bounds exposure here — the cap does not, since anyone who
    // can pass a bbox can tile the Kingdom.
    const { db } = spy([pinRow({
      contact_phone: '+966500000000', owner_id: ID, national_address: 'RRRD2929',
      ad_license_number: '7200012345', location_url: 'https://maps.example/x',
      description: 'وصف طويل',
    })]);
    const out = await propertyPins(db);
    const props = out.features[0].properties as unknown as Record<string, unknown>;
    for (const gone of ['contactPhone', 'contact_phone', 'ownerId', 'owner_id',
                        'nationalAddress', 'adLicenseNumber', 'locationUrl', 'description']) {
      assert.equal(props[gone], undefined, `a pin published ${gone}`);
    }
    assert.equal(props.title, 'فيلا للبيع', 'the pin is empty; the checks above prove nothing');
    assert.equal(props.slug, 'villa-sale-riyadh-malqa-7h3k9q', 'a pin cannot link to its page');
  });
});

describe("the map's pins take the board's filters (owner, 17 Nov 2026: «does the exact same as the listings properties»)", () => {
  const ALL = {
    offerGroup: 'sale', type: 'villa', types: ['apartment', 'villa'], city: 7, region: 2, district: 42,
    priceMin: 1000, priceMax: 900000, areaMin: 120, areaMax: 900,
    postedAfter: '2026-10-01T00:00:00+03:00', rooms: 3, baths: 2,
  };

  test('EVERY FILTER REACHES ITS OWN ARGUMENT, a bound value, never SQL', async () => {
    const { db, seen } = spy([pinRow()]);
    await propertyPins(db, ALL);
    // The clauses themselves are 0480's text, held to G1's by `api/test/property-pins.db.test.ts`; this side owes the slot.
    for (const k of ['offerGroup', 'type', 'types', 'city', 'region', 'district', 'priceMin', 'priceMax', 'areaMin',
      'areaMax', 'postedAfter', 'rooms', 'baths'] as const) {
      assert.deepEqual(arg(seen[0], k), ALL[k], `${k} reached ${JSON.stringify(arg(seen[0], k))}`);
    }
    assert.ok(!seen[0].sql.includes('900000') && !seen[0].sql.includes('2026-10-01'), 'a value was interpolated');
    assert.equal(seen[0].sql.replace(/\$\d+::\w+(\[\])?/g, '').includes('$'), false, 'a bare placeholder: its type is guessed');
  });

  test('an empty types set is passed as empty — matching nothing there — never as no filter', async () => {
    const { db, seen } = spy([]);
    await propertyPins(db, { types: [] });
    assert.deepEqual(arg(seen[0], 'types'), []);
  });

  test('no filter passes nothing: the map with nothing set is the map as it was', async () => {
    const { db, seen } = spy([]);
    await propertyPins(db, {});
    assert.deepEqual(seen[0].params, SLOTS.map((s) => (s === 'limit' ? PIN_LIMIT + 1 : null)));
  });

  const serve = async (deps: Record<string, unknown> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('the route hands every filter on, and a repeated types is a list', async () => {
    const { db, seen } = spy([pinRow()]);
    const app = await serve({ db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/properties/pins?offerGroup=rent&types=apartment&types=villa'
      + '&city=7&district=42&priceMin=1000&priceMax=900000&areaMin=120&areaMax=900'
      + `&postedAfter=${encodeURIComponent('2026-10-01T00:00:00+03:00')}&rooms=3&baths=2&floors=4&bbox=46.4,24.5,47.0,25.0` });
    await app.close();
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(arg(seen[0], 'types'), ['apartment', 'villa'], 'a repeated types is not a list');
    for (const [k, v] of [['offerGroup', 'rent'], ['city', 7], ['district', 42], ['priceMin', 1000], ['priceMax', 900000],
      ['areaMin', 120], ['areaMax', 900], ['postedAfter', '2026-10-01T00:00:00+03:00'], ['rooms', 3], ['baths', 2], ['floors', 4],
      ['west', 46.4], ['north', 25]] as const) {
      assert.equal(arg(seen[0], k), v, `${k} did not reach its argument`);
    }
    // `region` is G1's too: on its own, since the app sends a region OR a city.
    const r = spy([]);
    const app2 = await serve({ db: r.db });
    assert.equal((await app2.inject({ method: 'GET', url: '/api/v1/properties/pins?region=2' })).statusCode, 200);
    await app2.close();
    assert.equal(arg(r.seen[0], 'region'), 2);
  });

  test("G1's bounds hold here too, and the pins take no order and no cursor", async () => {
    const { db, seen } = spy([pinRow()]);
    const app = await serve({ db });
    for (const bad of ['types=apartment,villa', 'type=a,b', 'types=', 'rooms=0', 'baths=51', 'city=0', 'priceMin=-1',
      'areaMax=x', 'postedAfter=yesterday', 'district=1.5', 'sort=newest', 'cursor=abc']) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/properties/pins?${bad}` });
      assert.equal(res.statusCode, 400, `${bad} answered ${res.statusCode}`);
    }
    await app.close();
    assert.equal(seen.length, 0, 'a refused query still reached the database');
  });
});

describe('the G3 route answers', () => {
  const serve = async (deps: Record<string, unknown> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('no database is 503', async () => {
    const bare = await serve();
    const res = await bare.inject({ method: 'GET', url: '/api/v1/properties/pins' });
    await bare.close();
    assert.equal(res.statusCode, 503);
  });

  test('A BAD BBOX IS 400, NOT AN IGNORED FILTER', async () => {
    // The failure that matters: dropping the filter answers a question about one
    // rectangle with pins from the whole Kingdom, and the caller cannot tell.
    const { db, seen } = spy([pinRow()]);
    const app = await serve({ db });
    for (const bad of ['nonsense', '1,2,3', '47.0,24.5,46.4,25.0', '30,29,32,31']) {
      const res = await app.inject({ method: 'GET', url: `/api/v1/properties/pins?bbox=${bad}` });
      assert.equal(res.statusCode, 400, `bbox=${bad} answered ${res.statusCode}`);
      assert.equal(res.json().error.code, 'invalid_bbox');
    }
    await app.close();
    assert.equal(seen.length, 0, 'a refused bbox still reached the database');
  });

  test('a valid bbox is served, and pins is not read as a slug', async () => {
    const { db, seen } = spy([pinRow()]);
    const app = await serve({ db });
    const res = await app.inject({
      method: 'GET', url: '/api/v1/properties/pins?bbox=46.4,24.5,47.0,25.0&offerGroup=sale' });
    await app.close();
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().type, 'FeatureCollection');
    assert.ok(!seen.some((q) => q.params.includes('pins')),
      'the request reached the detail handler and `pins` was read as a slug');
  });

  test('an unknown offer group and an unknown key are both 400', async () => {
    const { db } = spy([pinRow()]);
    const app = await serve({ db });
    const bad = await app.inject({ method: 'GET', url: '/api/v1/properties/pins?offerGroup=lease' });
    const unknown = await app.inject({ method: 'GET', url: '/api/v1/properties/pins?zoom=12' });
    await app.close();
    assert.equal(bad.statusCode, 400, 'an offer group outside the enum was accepted');
    assert.equal(unknown.statusCode, 400, 'an unknown key was dropped rather than refused');
  });

  test('the response schema names exactly the pin\'s published keys, written out', () => {
    // AN ALLOWLIST, as G1's card is held: a list of forbidden names let districtRaw
    // in with no test change, and would let any field not among them (`mokawlon-47`).
    // EDITING THIS LIST CHANGES WHAT EVERY MAP PUBLISHES.
    const declared = Object.keys(
      (PIN_COLLECTION_SCHEMA.properties.features.items.properties.properties
        .properties) as Record<string, unknown>).sort();
    assert.deepEqual(declared, [
      'cityId', 'coverImage', 'districtId', 'districtRaw', 'id', 'offerGroup', 'offerType',
      'price', 'priceNegotiable', 'propertyType', 'slug', 'title',
    ]);
  });
});
