// منصة مقاولون — G5, without a database.
//
// The spec filter is what these are for. Resolution and the 301 are exercised
// against a real schema in `property-detail.db.test.ts`; here the subject is
// which keys and which VALUES survive `filterSpecs`, because that is the only
// thing standing between a `jsonb` column written verbatim from Firestore and a
// public page.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import {
  filterSpecs, loadSpecCatalogue, resetSpecCatalogue, resolveProperty,
  propertyById, PROPERTY_DETAIL_SCHEMA,
} from '../../core/src/property-detail.ts';

/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';
const ID = '01890a5d-ac96-774b-bcce-b302099c0001';

function fakeDb(rows: Record<string, unknown>[]) {
  const seen: { sql: string; params: readonly unknown[] }[] = [];
  const db: Queryer = {
    query: async (sql, params = []) => { seen.push({ sql, params }); return { rows }; },
  };
  return { db, seen };
}

/** The catalogue as `spec_fields` returns it: one row per (type, key). */
const CATALOGUE = [
  { owner_key: 'villa', key: 'bathrooms', kind: 'integer', options: null,
    min_value: '0', max_value: '100' },
  { owner_key: 'villa', key: 'builtArea', kind: 'decimal', options: null,
    min_value: '1', max_value: '10000000' },
  { owner_key: 'villa', key: 'elevator', kind: 'boolean', options: null },
  { owner_key: 'villa', key: 'finishing', kind: 'choice',
    options: ['superLux', 'lux', 'standard'] },
  { owner_key: 'villa', key: 'amenities', kind: 'multiChoice',
    options: ['pool', 'garden', 'gym'] },
  { owner_key: 'villa', key: 'paymentPlan', kind: 'text', options: null },
  { owner_key: 'shop', key: 'frontageWidth', kind: 'decimal', options: null,
    min_value: '1', max_value: '500' },
  { owner_key: 'plot', key: 'landArea', kind: 'decimal', options: null,
    min_value: '1', max_value: '10000000' },
  // The three pseudo-groups. These are NOT property types, and every key below
  // is declared here and under no real type — which is exactly the population
  // that used to be unreachable.
  { owner_key: 'COMMON', key: 'availableFrom', kind: 'text', options: null },
  { owner_key: 'BUILT', key: 'ageYears', kind: 'integer', options: null,
    min_value: '0', max_value: '200' },
  { owner_key: 'RENT', key: 'deposit', kind: 'decimal', options: null,
    min_value: '0', max_value: '10000000' },
];

/**
 * Two queries now: the spec fields, then `property_types` for the group each
 * type belongs to. The fake answers them in order, because `loadSpecCatalogue`
 * needs to know whether a type is BUILT.
 */
const TYPE_GROUPS = [
  { key: 'villa', group_key: 'residential' },
  { key: 'shop', group_key: 'commercial' },
  { key: 'plot', group_key: 'land' },
];
/**
 * A fake that answers by WHAT A QUERY NAMES, and refuses one nobody declared an
 * answer for.
 *
 * The refusal is the point. The previous fakes answered every query with the
 * same rows, and that is how a real defect hid: once `loadSpecCatalogue` began
 * reading `property_types`, the second query got the spec rows back, `groupOf`
 * filled with the string `'undefined'` for every key, and the composition
 * silently degraded to nothing. A fake that always has an answer can never say
 * "you asked me something I was not set up for".
 *
 * MATCHED ON THE TABLE, NOT ON POSITION. The first version of this answered in
 * call order, which quietly made every test depend on the order of two awaits
 * inside `loadSpecCatalogue` — swap them and each test fails with a message
 * about the wrong table. The fake has no business knowing that order
 * (`mokawlon-2f`), and matching on the statement also lets the throw name the
 * query it did not expect instead of a position.
 */
const answering = (byTable: Record<string, Record<string, unknown>[]>): Queryer => ({
  query: async (sql) => {
    // BY THE STATEMENT'S OUTER TABLE — its last FROM — not by any table it names:
    // G5's statement names `spec_fields` inside the published-count subqueries,
    // and the catalogue is still a different query.
    const outer = [...sql.matchAll(/\bFROM\s+([a-z_]+)/gi)].at(-1)?.[1];
    const hit = Object.keys(byTable).filter((t) => t === outer);
    if (hit.length !== 1) {
      throw new Error(
        `the fake answers for [${Object.keys(byTable)}] and this query matched `
        + `${hit.length} of them: ${sql}`);
    }
    return { rows: byTable[hit[0]] };
  },
});

const load = async () => {
  resetSpecCatalogue();
  return loadSpecCatalogue(
    answering({ spec_fields: CATALOGUE, property_types: TYPE_GROUPS }));
};

beforeEach(() => { resetSpecCatalogue(); });

describe('the spec filter keeps what the catalogue declares, and only that', () => {
  test('an undeclared key never reaches the page, whatever it holds', async () => {
    const cat = await load();
    const out = filterSpecs(cat, 'villa', 'sale', {
      bathrooms: 3, callMe: LEAK, whatsapp: LEAK, __proto__: 'x', notes: 'anything',
    });
    assert.deepEqual(Object.keys(out).sort(), ['bathrooms']);
    assert.equal(out.callMe, undefined);
  });

  test("A KEY FROM ANOTHER PROPERTY TYPE IS UNDECLARED HERE", async () => {
    // The catalogue is per TYPE, not one list of 139. `frontageWidth` is a
    // shop's field, and a villa carrying one is a villa carrying something
    // nobody asked it for — which is exactly the shape an injected key has.
    const cat = await load();
    assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { frontageWidth: 12 }), {});
    assert.deepEqual(filterSpecs(cat, 'shop', 'sale', { frontageWidth: 12 }), { frontageWidth: 12 });
  });

  test('AN UNKNOWN PROPERTY TYPE PUBLISHES NOTHING, rather than everything', async () => {
    // Failing closed costs a page some rows; failing open publishes whatever a
    // client managed to store. A type absent from the catalogue has no declared
    // key set, so there is no basis on which any of its specs is permitted.
    const cat = await load();
    assert.deepEqual(filterSpecs(cat, 'spaceStation', 'sale', { bathrooms: 3, callMe: LEAK }), {});
    assert.deepEqual(filterSpecs(cat, null, 'sale', { bathrooms: 3 }), {});
  });

  test('A VALUE THAT IS NOT ITS DECLARED KIND IS DROPPED, NOT COERCED', async () => {
    // The half that hardens. Filtering by key alone would let a phone sit in
    // `bathrooms`; 118 of the catalogue's 139 keys are integer, decimal, boolean
    // or choice, and a phone is none of those. Dropping is the honest answer —
    // a `bathrooms` of "٠٥٥١٢٣٤٥٦٧" is not a number needing parsing, it is a
    // field somebody misused.
    const cat = await load();
    const out = filterSpecs(cat, 'villa', 'sale', {
      bathrooms: LEAK,
      builtArea: '٠٥٥١٢٣٤٥٦٧',
      elevator: LEAK,
      amenities: [LEAK, 3],
    });
    assert.deepEqual(out, {});
  });

  test('and a loader-shaped numeric string is admitted, but only when it is all number',
    async () => {
      // `specs` is written verbatim from Firestore, so a numeric field may hold
      // the STRING "3". That is a real value badly typed, unlike "3 or call me".
      const cat = await load();
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { bathrooms: '3' }), { bathrooms: 3 });
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { builtArea: ' 420.5 ' }), { builtArea: 420.5 });
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { bathrooms: '3 ' + LEAK }), {});
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { elevator: 'true' }), { elevator: true });
    });

  test("A TYPE'S SPECS ARE COMPOSED, NOT READ FROM ONE OWNER", async () => {
    // `spec_fields` is seeded from the same generated schema the form uses, and
    // that schema composes four sources: the type's own fields, BUILT unless the
    // type is land or space, COMMON always, and RENT when the offer is a rental.
    // Reading by `owner_key` alone missed every shared field — `mokawlon-fa`
    // measured 8 keys declared only under the pseudo-groups, so a rent advert
    // could never show its deposit. It failed CLOSED, which is why nothing
    // caught it.
    const cat = await load();
    const villaSale = filterSpecs(cat, 'villa', 'sale', {
      bathrooms: 4, availableFrom: 'فورًا', ageYears: 3, deposit: 5000,
    });
    assert.deepEqual(villaSale,
      { bathrooms: 4, availableFrom: 'فورًا', ageYears: 3 },
      'COMMON and BUILT must reach a residential sale; RENT must not');

    const villaRent = filterSpecs(cat, 'villa', 'rent', { deposit: 5000 });
    assert.deepEqual(villaRent, { deposit: 5000 }, 'a rental cannot show its deposit');

    // AND `land` IS NOT BUILT, which is the one conditional that is about the
    // TYPE rather than the offer. A plot has no age because it has no structure.
    assert.deepEqual(filterSpecs(cat, 'plot', 'sale', { ageYears: 3, landArea: 900 }),
      { landArea: 900 }, 'a plot was given a building\'s age');

    // The control: the pseudo-groups are not themselves addressable as types, or
    // an advert could claim to be a COMMON and collect every shared key.
    assert.deepEqual(filterSpecs(cat, 'COMMON', 'sale', { availableFrom: 'x' }), {},
      'a pseudo-group was reachable as a property type');
  });

  test('A TEN-DIGIT PHONE IS A VALID NUMBER, SO THE KIND CHECK ALONE LETS IT THROUGH',
    async () => {
      // The finding that this test exists for. `"0500000789"` matches the
      // numeric test, so it took the Number() branch and published as
      // 500000789 — the leading zero stripped, which is the only thing that had
      // distinguished it from the number it now claims to be. `mokawlon-3a`
      // planted one in a key of each kind: integer, decimal, choice and text all
      // carried it, and only boolean refused.
      //
      // `spec_fields` declares a range on all 253 numeric rows, so `bathrooms`
      // is 0..100 and a phone is not in it.
      const cat = await load();
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { bathrooms: '0500000789' }), {});
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { bathrooms: 500000789 }), {});
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { builtArea: 500000789 }), {},
        'an area of 500 million square metres is inside no declared range');

      // THE CONTROL: a real value in range still arrives, so the three above are
      // about the RANGE and not about a numeric arm that stopped working.
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { bathrooms: 4 }), { bathrooms: 4 });
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { builtArea: '420.5' }), { builtArea: 420.5 });
      // And the boundaries are inclusive, since the catalogue states them as the
      // permitted extremes rather than as exclusive bounds.
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { bathrooms: 100 }), { bathrooms: 100 });
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { bathrooms: 101 }), {});
    });

  test('A CHOICE IS CHECKED AGAINST ITS DECLARED OPTIONS, not merely "is a string"',
    async () => {
      // This arm was byte-for-byte identical to `text` and therefore no check at
      // all, which silently put 12 keys in the pass-anything set while the header
      // counted them as typed. `mokawlon-2f` measured that all 69 `choice` rows
      // carry a non-empty `options` array, so the declaration needed to close it
      // was already loaded.
      const cat = await load();
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { finishing: 'lux' }), { finishing: 'lux' });
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { finishing: LEAK }), {});
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { finishing: 'notAnOption' }), {});
    });

  test('and a multiChoice is checked element by element', async () => {
    // The same hole one container deeper: an array of arbitrary strings.
    const cat = await load();
    assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { amenities: ['pool', 'gym'] }),
      { amenities: ['pool', 'gym'] });
    // ONE BAD ELEMENT DROPS THE WHOLE FIELD. Serving the good half would publish
    // a list the seller never chose, and there is no way to say "and something
    // else" in a fixed vocabulary.
    assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { amenities: ['pool', LEAK] }), {});
    assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { amenities: [] }), {});
  });

  test('FREE TEXT PASSES, AND THE COMMENT SAYS SO RATHER THAN PRETENDING', async () => {
    // 18 of 139 keys are text — `paymentPlan`, `trafficNotes`, the licence
    // numbers. A phone in one of those reaches the page, exactly as one in
    // `description` does. Pinned so the boundary is a decision somebody made
    // rather than a gap somebody later discovers, and so that moving a key from
    // `text` to `choice` in the catalogue visibly changes this.
    const cat = await load();
    assert.deepEqual(filterSpecs(cat, 'villa', 'sale', { paymentPlan: `تقسيط — ${LEAK}` }),
      { paymentPlan: `تقسيط — ${LEAK}` });
  });

  test('a non-object specs column cannot crash the page', async () => {
    const cat = await load();
    for (const junk of [null, undefined, 'a string', 42, [1, 2, 3]]) {
      assert.deepEqual(filterSpecs(cat, 'villa', 'sale', junk), {});
    }
  });

  test('the catalogue is read once, not once per property', async () => {
    resetSpecCatalogue();
    const seen: string[] = [];
    let call = 0;
    const db: Queryer = {
      query: async (sql) => {
        seen.push(sql);
        return { rows: call++ === 0 ? CATALOGUE : TYPE_GROUPS };
      },
    };

    const first = await loadSpecCatalogue(db);
    const afterOne = seen.length;
    await loadSpecCatalogue(db);
    await loadSpecCatalogue(db);

    // COUNTED AGAINST THE FIRST LOAD, not against the literal 1. The subject is
    // that loads two and three read nothing; how many statements ONE load costs
    // is an implementation detail, and pinning it made this test fail the day
    // `property_types` was added — a red that said "the cache broke" about a
    // change that did not touch the cache.
    //
    // The two assertions above it are the positive control, and they are not
    // decoration: an equal count is exactly what a `loadSpecCatalogue` that
    // queried nothing at all would produce, so the first read has to be shown to
    // have happened AND to have arrived somewhere.
    assert.ok(afterOne > 0, 'the first load read nothing; this counter watches no load');
    assert.equal(first.groupOf.get('villa'), 'residential',
      'the first load did not populate the catalogue it is meant to cache');
    assert.equal(seen.length, afterOne, 'the catalogue was re-read; it is reference data');
  });
});

describe('the detail body carries what a buyer needs and no handle on the seller', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: ID, slug: 'villa-sale-riyadh-malqa-7h3k9q', title: 'فيلا للبيع بحي الملقا',
    description: 'فيلا درج داخلي', property_type: 'villa', offer_type: 'sale',
    offer_group: 'sale', advertiser_role: 'owner', contact_phone: '+966500000000',
    city_id: 3, region_id: 1, district_id: 42, district_raw: null,
    national_address: 'RRRD2929', location_url: 'https://maps.example/x',
    // The pin, as the query selects it (`(p.location)[1] AS lat, (p.location)[0] AS lng`): a point is (lng, lat).
    lat: 24.8075, lng: 46.6355,
    area: '400.00', price: '2500000.00', price_negotiable: true,
    deal_status: 'available', ad_license_number: '7200012345',
    // What the driver returns for `ad_license_expiry::text`. This was a Date at UTC
    // midnight, which the driver never produces — it gives LOCAL midnight — so the
    // fixture could not express the day-early bug it now sits beside.
    ad_license_expiry: '2027-01-01',
    fal_license_number: '1100', extra_license_number: '', has_disputes: false,
    rights_notes: 'ملاحظات', specs: { bathrooms: 4, callMe: LEAK },
    // The published counts the real query selects beside `specs`: bathrooms as an
    // apartment-like type declares it, the rest stated by nobody.
    rooms: null, bedrooms: null, bathrooms: 4, floors: null,
    images: ['https://files.mokawlon.com/public/images/a.webp'],
    posted_at: new Date('2026-03-04T09:00:00Z'), ...over,
  });

  test('it carries the address and licence the board drops, and no number at all',
    async () => {
      // The other half of the split argued in `properties.ts`. Since 10 November the
      // contact number is on NEITHER (owner: contact through the app only), and
      // `owner_id` never was, for reasons that do not change. The coordinate is on the detail since 23 Nov 2026 (the
      // owner: a saved location is shown to viewers): as `lat` and `lng`, never as the raw `location` point.
      const seen: string[] = [];
      resetSpecCatalogue();
      const inner = answering({
        properties_live: [row({ owner_id: ID, location: '(46,24)' })],
        spec_fields: CATALOGUE,
        property_types: TYPE_GROUPS,
      });
      const db = { query: async (sql: string, p?: unknown[]) => { seen.push(sql); return inner.query(sql, p); } };
      const body = (await propertyById(db, ID))!;
      assert.ok(!seen.some((q) => q.includes('contact_phone')), 'the detail query selects the number');
      assert.equal(body.nationalAddress, 'RRRD2929');
      assert.equal(body.adLicenseExpiry, '2027-01-01');
      assert.equal(body.lat, 24.8075);
      assert.equal(body.lng, 46.6355);
      const shape = body as unknown as Record<string, unknown>;
      for (const gone of ['contactPhone', 'contact_phone', 'ownerId', 'owner_id', 'location',
                          'legacyKey', 'reviewNote']) {
        assert.equal(shape[gone], undefined, `the detail page carries ${gone}`);
      }
      // The filter ran on the way through, so an injected key does not reach a
      // caller even on the endpoint that publishes specs.
      assert.deepEqual(body.specs, { bathrooms: 4 });
    });

  test('no pin is null and null, and half a pin is none', async () => {
    resetSpecCatalogue();
    const read = async (over: Record<string, unknown>) => {
      const inner = answering({ properties_live: [row(over)], spec_fields: CATALOGUE, property_types: TYPE_GROUPS });
      return (await propertyById(inner, ID))!;
    };
    const bare = await read({ lat: null, lng: null });
    assert.equal(bare.lat, null);
    assert.equal(bare.lng, null);
    const half = await read({ lat: 24.8, lng: null });
    assert.equal(half.lat, null, 'a half pin reached the page');
    assert.equal(half.lng, null);
  });

  test('the response schema names the coordinate as lat and lng, and never as the raw location', () => {
    const declared = Object.keys(PROPERTY_DETAIL_SCHEMA.properties as Record<string, unknown>);
    assert.ok(declared.includes('lat') && declared.includes('lng'), `the pin is not on the wire: ${declared}`);
    for (const gone of ['contactPhone', 'phone', 'whatsapp', 'location', 'ownerId', 'legacyKey',
                        'reviewNote', 'reviewedBy']) {
      assert.ok(!declared.includes(gone), `the schema names ${gone}`);
    }
    // The control, and the one field whose presence is a regulatory requirement.
    assert.ok(declared.includes('nationalAddress') && declared.includes('adLicenseNumber'),
      `the schema was not read: ${declared}`);
  });
});

describe('resolution refuses what it cannot serve', () => {
  test('a malformed uuid never reaches a ::uuid cast', async () => {
    // Postgres answers 22P02 for a bad cast, and the route would turn a typo
    // into a 500. Checked in JS so the round trip is never made.
    const { db, seen } = fakeDb([]);
    await resolveProperty(db, "'; DROP TABLE properties--");
    assert.ok(!seen[0].sql.includes('id = $1::uuid'),
      `a malformed address reached the uuid cast: ${seen[0].sql}`);
    assert.ok(seen[0].sql.includes('slug = $1'));
  });

  test('a legacy hit is checked against the view AGAIN before it is honoured', async () => {
    // `slug_resolve` records where an address WENT; whether the destination may
    // be shown is the view's question. A property since rejected, expired, sold
    // or whose owner was suspended resolves to an id the view declines, and the
    // answer must be 404 rather than a redirect to a page that would 404.
    let call = 0;
    const db: Queryer = {
      query: async () => {
        call += 1;
        if (call === 1) return { rows: [] };                    // not a canonical slug
        if (call === 2) return { rows: [{ id: ID }] };           // slug_resolve finds it
        return { rows: [] };                                     // the view declines
      },
    };
    assert.equal(await resolveProperty(db, 'some-old-address'), null);
    assert.equal(call, 3, 'the second look at the view was skipped');
  });
});

describe('the route answers', () => {
  const serve = async (deps: Partial<Parameters<typeof buildServer>[0]> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('503 without a database, 404 for anything unresolvable', async () => {
    const bare = await serve();
    const res = await bare.inject({ method: 'GET', url: '/api/v1/properties/anything' });
    await bare.close();
    assert.equal(res.statusCode, 503);

    const { db } = fakeDb([]);
    const app = await serve({ db });
    const miss = await app.inject({ method: 'GET', url: '/api/v1/properties/nothing-here' });
    await app.close();
    assert.equal(miss.statusCode, 404);
    assert.equal(miss.json().error.code, 'not_found');
  });

  test('A LEGACY ADDRESS GETS A 301 AND NO BODY', async () => {
    // The body is never the answer to an old address — whoever follows the link
    // is told where it went and the canonical page serves the content.
    let call = 0;
    const db: Queryer = {
      query: async () => {
        call += 1;
        if (call === 1) return { rows: [] };
        if (call === 2) return { rows: [{ id: ID }] };
        return { rows: [{ id: ID, slug: 'villa-sale-riyadh-malqa-7h3k9q' }] };
      },
    };
    const app = await serve({ db });
    const res = await app.inject({ method: 'GET', url: '/api/v1/properties/old-firestore-id' });
    await app.close();
    assert.equal(res.statusCode, 301);
    assert.equal(res.headers.location,
      '/api/v1/properties/villa-sale-riyadh-malqa-7h3k9q');
    assert.equal(res.json().error.code, 'moved');
    assert.equal(res.json().contactPhone, undefined, 'the redirect carried a body');
  });
});
