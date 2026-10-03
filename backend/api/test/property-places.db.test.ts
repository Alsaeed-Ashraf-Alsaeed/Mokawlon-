// منصة مقاولون — G4 against the schema, and the vocabulary it depends on.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { propertyPlaces, OFFER_GROUPS } from '../../core/src/property-places.ts';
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
  console.log(`NO DATABASE — G4's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}
const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("G4's vocabulary is the database's, not a list in a TypeScript file", () => {
  test('OFFER_GROUPS IS EXACTLY property_offer_types.group_key', async (t) => {
    if (needDb(t)) return;
    // The promise the module's comment makes. Each group is counted by its own
    // `FILTER`, so a fifth would land in `total` and in no bucket — present in
    // the sum, absent from the breakdown, noticed a year later by somebody whose
    // numbers do not add up. It must red here instead.
    //
    // The literal list lives in the module and is compared here rather than
    // derived: a test that read its expectation from `OFFER_GROUPS` could not
    // catch `OFFER_GROUPS` being the thing that is wrong.
    const { rows } = await pool!.query(
      'SELECT DISTINCT group_key FROM property_offer_types ORDER BY 1');
    assert.deepEqual(rows.map((r) => String(r.group_key)).sort(),
      ['other', 'rent', 'sale', 'wanted'],
      'the offer-group vocabulary changed; G4 counts four buckets by name');
    // And the module agrees with what was just asserted about the database.
    assert.deepEqual([...OFFER_GROUPS].sort(), rows.map((r) => String(r.group_key)).sort(),
      'OFFER_GROUPS and property_offer_types have diverged');
  });

  test('both statements are valid against the schema', async (t) => {
    if (needDb(t)) return;
    const all = await propertyPlaces(via(pool!));
    assert.ok(Array.isArray(all.items));
    assert.equal(typeof all.unplaced, 'number');
    const one = await propertyPlaces(via(pool!), 1);
    assert.ok(Array.isArray(one.items));
  });
});

describe('G4 counts real rows correctly', () => {
  let client: pg.Client | null = null;

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [own] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مالك','own-g4') RETURNING id`,
      [OWNER]);
    let n = 0;
    const make = async (offer: [string, string], city: number | null) => {
      n += 1;
      const { rows: [p] } = await client!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type,
                                 offer_group, city_id, price, specs, ad_license_number,
                                 ad_license_expiry, contact_phone, expires_at)
         VALUES ($1,$2,'فيلا للبيع بحي الملقا','villa',$3,$4,$5, 2500000,
                 '{}'::jsonb,'7200012345','2027-01-01','+966500000000',
                 now() + interval '60 days') RETURNING id`,
        [own.id, `g4-fixture-${n}`, offer[0], offer[1], city]);
      await client!.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`,
        [p.id]);
      await client!.query(
        `UPDATE properties SET status='approved', reviewed_at=now() WHERE id=$1`, [p.id]);
    };
    // THE FIXTURE HAS TO DISCRIMINATE ON TWO AXES, and it failed both in turn.
    //
    // ORDERING: the first version gave city 1 the most adverts, so "busiest
    // first" and "lowest id first" produced the same list and dropping the
    // ORDER BY entirely left every test green. The busiest city now has the
    // HIGHEST id, so the expected order is satisfied by neither alternative.
    //
    // BUCKETS: the second version left `wanted` and `other` at zero, and zero is
    // what a MISSPELLED filter literal also produces — measured, a typo in the
    // `wanted` FILTER passed both suites. Each of the four groups is now
    // non-zero AND a different count, so a filter that is misspelled (0), or
    // duplicated from another group (wrong number), reds. `mokawlon-2f` found
    // this one; it is the ordering failure one file along.
    //
    // City 9: 4 sale, 3 rent, 2 wanted, 1 other — busiest, highest id, and the
    // row every bucket assertion is made against.
    for (let i = 0; i < 4; i += 1) await make(['sale', 'sale'], 9);
    for (let i = 0; i < 3; i += 1) await make(['yearlyRent', 'rent'], 9);
    for (let i = 0; i < 2; i += 1) await make(['wantedBuy', 'wanted'], 9);
    await make(['partnership', 'other'], 9);
    // City 1: two sales. City 2: one. Two adverts with no city at all.
    await make(['sale', 'sale'], 1);
    await make(['auction', 'sale'], 1);
    await make(['sale', 'sale'], 2);
    await make(['sale', 'sale'], null);
    await make(['wantedBuy', 'wanted'], null);
  });
  after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

  test('THE BREAKDOWN SUMS TO THE TOTAL, over rows that exist', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPlaces(via(client!));
    const one = out.items.find((p) => p.cityId === 9);
    assert.ok(one, `city 9 is absent from ${out.items.map((p) => p.cityId)}`);
    assert.equal(one.total, 10);
    // Four distinct non-zero counts: no bucket's expectation can be satisfied by
    // a filter that matches nothing, and none by another bucket's filter.
    assert.deepEqual(one.byOffer, { sale: 4, rent: 3, wanted: 2, other: 1 });
    // Every row, not just the one inspected: a breakdown that does not sum is
    // the failure mode a FILTER-per-group has, and it is silent.
    for (const p of out.items) {
      const summed = Object.values(p.byOffer).reduce((a, b) => a + b, 0);
      assert.equal(summed, p.total,
        `city ${p.cityId}: buckets sum to ${summed}, total says ${p.total}`);
    }
  });

  test('the unplaced are counted and are NOT in any city row', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPlaces(via(client!));
    assert.equal(out.unplaced, 2, 'the two adverts with no city were not counted');
    // The control: they must also be absent from the placed totals, or they
    // would be counted twice and the endpoint would overstate every city.
    const placed = out.items.reduce((a, p) => a + p.total, 0);
    assert.equal(placed, 13, `the city rows hold ${placed}; the fixture placed 13`);
  });

  test('the city name comes from the catalogue, and busiest sorts first', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPlaces(via(client!));
    // City 9 is busiest and city 1 has the lowest id, so this distinguishes the
    // two orderings rather than being satisfied by either.
    assert.deepEqual(out.items.map((p) => p.cityId), [9, 1, 2],
      'the index is not ordered busiest-first');
    assert.deepEqual(out.items.map((p) => p.total), [10, 2, 1],
      'the totals are not descending; the order above may be coincidental');
    const { rows } = await client!.query('SELECT name_ar FROM cities WHERE id = 9');
    assert.equal(out.items[0].name, String(rows[0].name_ar),
      'the name served is not the catalogue name');
    assert.ok(out.items[0].name.length > 0, 'the catalogue name is empty; this proves nothing');
  });

  test('narrowing to one city returns that city alone', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPlaces(via(client!), 2);
    assert.deepEqual(out.items.map((p) => p.cityId), [2]);
    assert.equal(out.items[0].total, 1);
  });
});
