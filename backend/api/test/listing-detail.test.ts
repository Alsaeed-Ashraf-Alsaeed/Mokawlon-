// منصة مقاولون — H3, without a database.
//
// Two subjects a fake can carry: the two-axis composition, and what the page
// publishes. The address-is-a-phone hazard is a logging question that lives
// outside this process — see the module header — so what is testable here is
// that a legacy address is answered with a redirect and never echoed.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { buildServer } from '../src/server.ts';
import { type Queryer } from '../../core/src/properties.ts';
import { readCatalogue } from '../../core/src/spec-filter.ts';
import {
  filterListingSpecs, resolveListing, listingById, resetListingCatalogue, listingAddressHeld,
  LISTING_DETAIL_SCHEMA,
} from '../../core/src/listing-detail.ts';

const ID = '01890a5d-ac96-774b-bcce-b302099c0001';
/** Phone-SHAPED and deliberately not dialable: the X's are not digits. */
const LEAK = '+9665XXXXXXXX';
/** The legacy address form that embeds a seller's number. Not a real one. */
const LEGACY = '+9665XXXXXXXX__2026-01-02';

const CATALOGUE = [
  { owner_key: 'generatorSet', key: 'kva', kind: 'integer', options: null,
    min_value: '1', max_value: '5000' },
  { owner_key: 'cement', key: 'grade', kind: 'choice', options: ['42.5N', '52.5N'] },
  // The six pseudo-groups, each with one key declared nowhere else.
  { owner_key: 'COMMON', key: 'warranty', kind: 'text', options: null },
  { owner_key: 'MACHINE', key: 'operatingHours', kind: 'integer', options: null,
    min_value: '0', max_value: '100000' },
  { owner_key: 'UNIT', key: 'packSize', kind: 'integer', options: null,
    min_value: '1', max_value: '10000' },
  { owner_key: 'SUPPLY', key: 'leadTimeDays', kind: 'integer', options: null,
    min_value: '0', max_value: '365' },
  { owner_key: 'RENT', key: 'minRentalDays', kind: 'integer', options: null,
    min_value: '1', max_value: '3650' },
  { owner_key: 'WANTED', key: 'neededBy', kind: 'text', options: null },
];
/** `listing_types.key -> group_key`. */
const TYPES = [
  { key: 'generatorSet', group_key: 'powerEquipment' },
  { key: 'cement', group_key: 'binders' },
];
/** `listing_groups.key -> family_key`. The second hop. */
const GROUPS = [
  { key: 'powerEquipment', family_key: 'equipment' },
  { key: 'binders', family_key: 'materials' },
];

const answering = (byTable: Record<string, Record<string, unknown>[]>): Queryer => ({
  query: async (sql) => {
    const hit = Object.keys(byTable).filter((t) => sql.includes(t));
    if (hit.length !== 1) {
      throw new Error(
        `the fake answers for [${Object.keys(byTable)}] and this query matched `
        + `${hit.length} of them: ${sql}`);
    }
    return { rows: byTable[hit[0]] };
  },
});

const load = async () => {
  resetListingCatalogue();
  return readCatalogue(
    answering({ spec_fields: CATALOGUE, listing_types: TYPES }),
    'listing', 'listing_types', 'group_key');
};
const families = new Map(GROUPS.map((g) => [g.key, g.family_key]));

beforeEach(() => { resetListingCatalogue(); });

describe('a listing composes on TWO axes, the type s family and the offer s group', () => {
  test('THE FAMILY PICKS MACHINE OR UNIT, and it is two hops from the type', async () => {
    // `listing_types.group_key` then `listing_groups.family_key`. Every other
    // conditional in this codebase is one hop, which is what makes this the one
    // to get wrong.
    const cat = await load();
    const both = { operatingHours: 900, packSize: 50 };
    assert.deepEqual(filterListingSpecs(cat, families, 'generatorSet', 'sale', both),
      { operatingHours: 900 }, 'an equipment listing did not get MACHINE alone');
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'sale', both),
      { packSize: 50 }, 'a materials listing did not get UNIT alone');
  });

  test('SUPPLY AND WANTED PARTITION, AND RENT IS ON TOP OF SUPPLY', async () => {
    // Reading the generated function as "one of three" is the trap: a rental
    // gets SUPPLY *and* RENT, because the first test is `group !== 'wanted'`.
    const cat = await load();
    const all = { leadTimeDays: 7, minRentalDays: 30, neededBy: 'قريباً' };
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'sale', all),
      { leadTimeDays: 7 }, 'a sale did not get SUPPLY alone');
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'rent', all),
      { leadTimeDays: 7, minRentalDays: 30 }, 'a rental must get SUPPLY *and* RENT');
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'wanted', all),
      { neededBy: 'قريباً' }, 'a wanted listing got a supply block');
  });

  test('COMMON reaches every combination', async () => {
    const cat = await load();
    for (const [type, group] of [['generatorSet', 'sale'], ['cement', 'rent'],
                                 ['cement', 'wanted']] as const) {
      assert.deepEqual(filterListingSpecs(cat, families, type, group, { warranty: 'سنة' }),
        { warranty: 'سنة' }, `COMMON did not reach ${type}/${group}`);
    }
  });

  test('AN UNKNOWN FAMILY FALLS TO UNIT rather than dropping both', async () => {
    // Mirrors `groupInfo(spec.group)?.family ?? "materials"`. Dropping both would
    // lose the quantity questions every non-equipment listing answers.
    const cat = await load();
    const orphan = new Map<string, string>();   // the group resolves to nothing
    assert.deepEqual(filterListingSpecs(cat, orphan, 'cement', 'sale', { packSize: 50 }),
      { packSize: 50 }, 'an unresolvable family lost UNIT');
    assert.deepEqual(filterListingSpecs(cat, orphan, 'cement', 'sale', { operatingHours: 9 }),
      {}, 'an unresolvable family was treated as equipment');
  });

  test('AN UNKNOWN TYPE AND A PSEUDO-GROUP POSING AS ONE PUBLISH NOTHING', async () => {
    const cat = await load();
    assert.deepEqual(filterListingSpecs(cat, families, 'teleporter', 'sale', { warranty: 'x' }), {});
    assert.deepEqual(filterListingSpecs(cat, families, null, 'sale', { warranty: 'x' }), {});
    for (const p of ['COMMON', 'MACHINE', 'UNIT', 'SUPPLY', 'RENT', 'WANTED']) {
      assert.deepEqual(filterListingSpecs(cat, families, p, 'sale', { warranty: 'x' }), {},
        `${p} was addressable as a listing type`);
    }
  });

  test('and the shared value checks apply', async () => {
    const cat = await load();
    // A phone is a valid integer; the declared range refuses it.
    assert.deepEqual(filterListingSpecs(cat, families, 'generatorSet', 'sale',
      { kva: '0500000789' }), {});
    assert.deepEqual(filterListingSpecs(cat, families, 'generatorSet', 'sale',
      { kva: '250' }), { kva: 250 });
    assert.deepEqual(filterListingSpecs(cat, families, 'cement', 'sale',
      { grade: LEAK }), {});
  });
});

describe('the listing page publishes the seller s number and no handle on them', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: ID, slug: 'cement-sale-riyadh-7h3k9q', title: 'أسمنت للبيع',
    description: 'أسمنت مقاوم', category_key: 'cement', offer_type: 'sale',
    offer_group: 'sale', condition: 'new', brand: 'براند', model: 'م1',
    quantity: 0, min_order: 0, unit_key: 'ton', unit_raw: null,
    price: '1200.00', price_text: '', price_unit: 'perTon',
    price_negotiable: true, vat_included: true, city_id: 3, region_id: 1,
    district_id: 42, district_raw: null, delivery_scope: 'city',
    delivery_available: true, deal_status: 'available',
    contact_phone: '+966500000000', location_url: 'https://maps.example/x',
    specs: { grade: '42.5N', packSize: 50, callMe: LEAK },
    images: ['https://x/1.webp', 'https://x/2.webp'],
    posted_at: new Date('2026-03-04T09:00:00Z'), ...over,
  });
  const serve = () => answering({
    listings_live: [row()], spec_fields: CATALOGUE,
    listing_types: TYPES, listing_groups: GROUPS,
  });

  test('NO CONTACT NUMBER IS PUBLISHED (owner, 10 Nov), and neither is owner_id', async () => {
    resetListingCatalogue();
    const db = answering({
      listings_live: [row({ owner_id: ID, location: '(46,24)', legacy_slug: LEGACY,
                            brand_folded: 'براند', status: 'approved' })],
      spec_fields: CATALOGUE, listing_types: TYPES, listing_groups: GROUPS,
    });
    const body = (await listingById(db, ID))!;
    assert.equal(body.locationUrl, 'https://maps.example/x');
    const shape = body as unknown as Record<string, unknown>;
    for (const gone of ['contactPhone', 'contact_phone', 'ownerId', 'owner_id', 'location', 'legacySlug', 'legacy_slug',
                        'brandFolded', 'brand_folded', 'status', 'isActive', 'expiresAt']) {
      assert.equal(shape[gone], undefined, `the listing page carries ${gone}`);
    }
  });

  test('THE QUERY DOES NOT SELECT THE NUMBER AT ALL, so no schema is the only defence', async () => {
    // A column that is never read cannot be published by a schema that forgot to drop it.
    resetListingCatalogue();
    const seen: string[] = [];
    const inner = serve();
    const db = { query: async (sql: string, p?: unknown[]) => { seen.push(sql); return inner.query(sql, p); } };
    await listingById(db, ID);
    assert.ok(seen.some((q) => q.includes('FROM listings_live')), 'the detail read did not run');
    assert.ok(!seen.some((q) => q.includes('contact_phone')), 'the detail query selects the number');
  });

  test('zero quantity and zero min order are absence, not a value', async () => {
    resetListingCatalogue();
    const body = (await listingById(serve(), ID))!;
    assert.equal(body.quantity, null, 'a zero quantity was served as 0');
    assert.equal(body.minOrder, null, 'a zero minimum order was served as 0');
  });

  test('the specs are filtered on the way through', async () => {
    resetListingCatalogue();
    const body = (await listingById(serve(), ID))!;
    // cement is materials -> UNIT, sale -> SUPPLY. `callMe` is undeclared.
    assert.deepEqual(body.specs, { grade: '42.5N', packSize: 50 });
    assert.deepEqual(body.images, ['https://x/1.webp', 'https://x/2.webp']);
  });
});

describe('the H3 route answers', () => {
  const serve = async (deps: Record<string, unknown> = {}) =>
    buildServer({ probes: [], keys: [], ...deps } as Parameters<typeof buildServer>[0]);

  test('503 without a database', async () => {
    const bare = await serve();
    const res = await bare.inject({ method: 'GET', url: '/api/v1/listings/anything' });
    await bare.close();
    assert.equal(res.statusCode, 503);
  });

  test('A LEGACY PHONE ADDRESS GETS A 301 AND THE REPLY DOES NOT REPEAT IT', async () => {
    // The address that arrived may contain the seller's number. The body must
    // not echo it back — a 301 body that quoted the request would put the phone
    // somewhere new.
    let call = 0;
    const db: Queryer = {
      query: async () => {
        call += 1;
        if (call === 1) return { rows: [] };                          // not a slug
        if (call === 2) return { rows: [{ id: ID }] };                 // slug_resolve
        return { rows: [{ id: ID, slug: 'cement-sale-riyadh-7h3k9q' }] };
      },
    };
    const app = await serve({ db });
    const res = await app.inject({
      method: 'GET', url: `/api/v1/listings/${encodeURIComponent(LEGACY)}` });
    await app.close();
    assert.equal(res.statusCode, 301);
    assert.equal(res.headers.location, '/api/v1/listings/cement-sale-riyadh-7h3k9q');
    assert.ok(!res.payload.includes('XXXXXXXX'),
      `the 301 body repeated the address it was given: ${res.payload}`);
    assert.ok(!String(res.headers.location).includes('XXXXXXXX'),
      'the redirect target carried the phone-bearing address forward');
  });

  test('listingAddressHeld asks slug_resolve with the address bound, and answers only true or false', async () => {
    const seen: { sql: string; params: readonly unknown[] }[] = [];
    const answer = (held: unknown): Queryer => ({
      query: async (sql, params = []) => { seen.push({ sql, params }); return { rows: [{ held }] }; },
    });
    assert.equal(await listingAddressHeld(answer(true), LEGACY), true);
    assert.equal(await listingAddressHeld(answer(false), LEGACY), false);
    assert.equal(await listingAddressHeld(answer(null), LEGACY), false);
    assert.equal(await listingAddressHeld({ query: async () => ({ rows: [] }) }, LEGACY), false);
    assert.ok(seen[0].sql.includes("slug_resolve('listing'::notification_target, $1)"), seen[0].sql);
    assert.deepEqual(seen[0].params, [LEGACY]);
    assert.ok(!seen[0].sql.includes('XXXXXXXX'), 'the address was concatenated');
  });

  test('a malformed uuid never reaches a ::uuid cast', async () => {
    const seen: string[] = [];
    const db: Queryer = { query: async (sql) => { seen.push(sql); return { rows: [] }; } };
    await resolveListing(db, "'; DROP TABLE listings--");
    assert.ok(!seen[0].includes('id = $1::uuid'), `a malformed address reached the cast: ${seen[0]}`);
    assert.ok(seen[0].includes('slug = $1'));
  });

  test('a legacy hit is checked against the view again before it is honoured', async () => {
    let call = 0;
    const db: Queryer = {
      query: async () => {
        call += 1;
        if (call === 1) return { rows: [] };
        if (call === 2) return { rows: [{ id: ID }] };
        return { rows: [] };                                  // the view declines
      },
    };
    assert.equal(await resolveListing(db, LEGACY), null);
    assert.equal(call, 3, 'the second look at the view was skipped');
  });

  // The seller's name and picture ARE named since S-C3 (owner, 12 Nov: the publisher's avatar opens their profile): the values
  // the profile shows through this listing (0427). A handle on the seller — an id, a number — is still named nowhere.
  test('the schema names no phone and no handle on the seller', () => {
    const declared = Object.keys(LISTING_DETAIL_SCHEMA.properties as Record<string, unknown>);
    assert.ok(declared.includes('locationUrl') && declared.includes('title') && declared.includes('sellerImageUrl'),
      `the schema was not read: ${declared}`);
    for (const gone of ['contactPhone', 'phone', 'whatsapp', 'ownerId', 'location', 'legacySlug', 'brandFolded', 'status',
                        'isActive', 'expiresAt', 'reviewNote']) {
      assert.ok(!declared.includes(gone), `the schema names ${gone}`);
    }
  });
});
