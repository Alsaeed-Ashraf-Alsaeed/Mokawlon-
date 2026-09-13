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
import { type Queryer } from '../src/properties.ts';
import {
  filterSpecs, loadSpecCatalogue, resetSpecCatalogue, resolveProperty,
  propertyById, PROPERTY_DETAIL_SCHEMA,
} from '../src/property-detail.ts';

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
  { owner_key: 'villa', key: 'bathrooms', kind: 'integer' },
  { owner_key: 'villa', key: 'builtArea', kind: 'decimal' },
  { owner_key: 'villa', key: 'elevator', kind: 'boolean' },
  { owner_key: 'villa', key: 'finishing', kind: 'choice' },
  { owner_key: 'villa', key: 'amenities', kind: 'multiChoice' },
  { owner_key: 'villa', key: 'paymentPlan', kind: 'text' },
  { owner_key: 'shop', key: 'frontageWidth', kind: 'decimal' },
];

const load = async () => {
  resetSpecCatalogue();
  return loadSpecCatalogue(fakeDb(CATALOGUE).db);
};

beforeEach(() => { resetSpecCatalogue(); });

describe('the spec filter keeps what the catalogue declares, and only that', () => {
  test('an undeclared key never reaches the page, whatever it holds', async () => {
    const cat = await load();
    const out = filterSpecs(cat, 'villa', {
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
    assert.deepEqual(filterSpecs(cat, 'villa', { frontageWidth: 12 }), {});
    assert.deepEqual(filterSpecs(cat, 'shop', { frontageWidth: 12 }), { frontageWidth: 12 });
  });

  test('AN UNKNOWN PROPERTY TYPE PUBLISHES NOTHING, rather than everything', async () => {
    // Failing closed costs a page some rows; failing open publishes whatever a
    // client managed to store. A type absent from the catalogue has no declared
    // key set, so there is no basis on which any of its specs is permitted.
    const cat = await load();
    assert.deepEqual(filterSpecs(cat, 'spaceStation', { bathrooms: 3, callMe: LEAK }), {});
    assert.deepEqual(filterSpecs(cat, null, { bathrooms: 3 }), {});
  });

  test('A VALUE THAT IS NOT ITS DECLARED KIND IS DROPPED, NOT COERCED', async () => {
    // The half that hardens. Filtering by key alone would let a phone sit in
    // `bathrooms`; 118 of the catalogue's 139 keys are integer, decimal, boolean
    // or choice, and a phone is none of those. Dropping is the honest answer —
    // a `bathrooms` of "٠٥٥١٢٣٤٥٦٧" is not a number needing parsing, it is a
    // field somebody misused.
    const cat = await load();
    const out = filterSpecs(cat, 'villa', {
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
      assert.deepEqual(filterSpecs(cat, 'villa', { bathrooms: '3' }), { bathrooms: 3 });
      assert.deepEqual(filterSpecs(cat, 'villa', { builtArea: ' 420.5 ' }), { builtArea: 420.5 });
      assert.deepEqual(filterSpecs(cat, 'villa', { bathrooms: '3 ' + LEAK }), {});
      assert.deepEqual(filterSpecs(cat, 'villa', { elevator: 'true' }), { elevator: true });
    });

  test('FREE TEXT PASSES, AND THE COMMENT SAYS SO RATHER THAN PRETENDING', async () => {
    // 18 of 139 keys are text — `paymentPlan`, `trafficNotes`, the licence
    // numbers. A phone in one of those reaches the page, exactly as one in
    // `description` does. Pinned so the boundary is a decision somebody made
    // rather than a gap somebody later discovers, and so that moving a key from
    // `text` to `choice` in the catalogue visibly changes this.
    const cat = await load();
    assert.deepEqual(filterSpecs(cat, 'villa', { paymentPlan: `تقسيط — ${LEAK}` }),
      { paymentPlan: `تقسيط — ${LEAK}` });
  });

  test('a non-object specs column cannot crash the page', async () => {
    const cat = await load();
    for (const junk of [null, undefined, 'a string', 42, [1, 2, 3]]) {
      assert.deepEqual(filterSpecs(cat, 'villa', junk), {});
    }
  });

  test('the catalogue is read once, not once per property', async () => {
    resetSpecCatalogue();
    const { db, seen } = fakeDb(CATALOGUE);
    await loadSpecCatalogue(db);
    await loadSpecCatalogue(db);
    await loadSpecCatalogue(db);
    assert.equal(seen.length, 1, 'the catalogue was re-read; it is reference data');
  });
});

describe('the detail body carries what a buyer needs and no handle on the seller', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: ID, slug: 'villa-sale-riyadh-malqa-7h3k9q', title: 'فيلا للبيع بحي الملقا',
    description: 'فيلا درج داخلي', property_type: 'villa', offer_type: 'sale',
    offer_group: 'sale', advertiser_role: 'owner', contact_phone: '+966500000000',
    city_id: 3, region_id: 1, district_id: 42, district_raw: null,
    national_address: 'RRRD2929', location_url: 'https://maps.example/x',
    area: '400.00', price: '2500000.00', price_negotiable: true,
    deal_status: 'available', ad_license_number: '7200012345',
    ad_license_expiry: new Date('2027-01-01T00:00:00Z'),
    fal_license_number: '1100', extra_license_number: '', has_disputes: false,
    rights_notes: 'ملاحظات', specs: { bathrooms: 4, callMe: LEAK },
    images: ['https://files.mokawlon.com/public/images/a.webp'],
    posted_at: new Date('2026-03-04T09:00:00Z'), ...over,
  });

  test('it carries the contact number the board drops, and drops what neither shows',
    async () => {
      // The other half of the split argued in `properties.ts`. `contact_phone`
      // is the reason this endpoint exists; `owner_id` and `location` are not
      // carried by either, for reasons that do not change between them.
      resetSpecCatalogue();
      let call = 0;
      const db: Queryer = {
        query: async () => ({ rows: call++ === 0 ? [row({ owner_id: ID, location: '(46,24)' })] : CATALOGUE }),
      };
      const body = (await propertyById(db, ID))!;
      assert.equal(body.contactPhone, '+966500000000');
      assert.equal(body.nationalAddress, 'RRRD2929');
      assert.equal(body.adLicenseExpiry, '2027-01-01');
      const shape = body as unknown as Record<string, unknown>;
      for (const gone of ['ownerId', 'owner_id', 'location', 'legacyKey', 'reviewNote']) {
        assert.equal(shape[gone], undefined, `the detail page carries ${gone}`);
      }
      // The filter ran on the way through, so an injected key does not reach a
      // caller even on the endpoint that publishes specs.
      assert.deepEqual(body.specs, { bathrooms: 4 });
    });

  test('and the response schema names the coordinate nowhere', () => {
    const declared = Object.keys(PROPERTY_DETAIL_SCHEMA.properties as Record<string, unknown>);
    for (const gone of ['location', 'ownerId', 'legacyKey', 'reviewNote', 'reviewedBy']) {
      assert.ok(!declared.includes(gone), `the schema names ${gone}`);
    }
    // The control, and the one field whose presence is a regulatory requirement.
    assert.ok(declared.includes('contactPhone') && declared.includes('adLicenseNumber'),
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
