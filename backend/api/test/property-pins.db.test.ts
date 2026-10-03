// منصة مقاولون — G3 against the schema and against real coordinates.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { propertyPins, KINGDOM } from '../../core/src/property-pins.ts';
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
  console.log(`NO DATABASE — G3's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}
const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("G3's statements are valid against the schema", () => {
  test('both shapes plan and execute', async (t) => {
    if (needDb(t)) return;
    const all = await propertyPins(via(pool!));
    assert.equal(all.type, 'FeatureCollection');
    const boxed = await propertyPins(via(pool!),
      { bbox: { west: 46.4, south: 24.5, east: 47, north: 25 }, offerGroup: 'sale' });
    assert.ok(Array.isArray(boxed.features));
  });

  test('THE GIST INDEX IS UNREACHABLE UNDER RLS, and this pins WHY', async (t) => {
    if (needDb(t)) return;
    // Measured, not assumed: as `mokawlon_app` a bbox query does NOT use
    // `properties_geo` — 44,265 buffers against the owner's 2,072 at 40,000
    // live pins, and forcing `enable_seqscan = off` picks an unrelated btree
    // rather than the GiST, so it cannot use it at all.
    //
    // The cause is that under RLS a user qual is only pushed beneath the
    // security qual when it is LEAKPROOF, and `point <@ box` is `on_pb`, which
    // is not. So the pin is on that premise rather than on a plan: asserting
    // "the index is unused" would pin a defect and go red the day somebody FIXES
    // it, which is backwards. This reds when the reason stops holding — a
    // Postgres release marking the operator leakproof, or somebody marking it
    // here — and that is the moment to re-measure and delete the paragraph in
    // the module header.
    const { rows } = await pool!.query(
      `SELECT p.proleakproof FROM pg_operator o JOIN pg_proc p ON p.oid = o.oprcode
        WHERE o.oprname = '<@'
          AND o.oprleft = 'point'::regtype AND o.oprright = 'box'::regtype`);
    assert.equal(rows.length, 1, 'the point <@ box operator was not found at all');
    assert.equal(rows[0].proleakproof, false,
      'point <@ box is now leakproof — the bbox may reach properties_geo under RLS. '
      + 'Re-measure as mokawlon_app and update the header in property-pins.ts.');

    // The control, so this is about the OPERATOR and not about every function
    // being non-leakproof: a plainly leakproof comparison exists and reads true.
    const { rows: control } = await pool!.query(
      `SELECT p.proleakproof FROM pg_operator o JOIN pg_proc p ON p.oid = o.oprcode
        WHERE o.oprname = '=' AND o.oprleft = 'int4'::regtype AND o.oprright = 'int4'::regtype`);
    assert.equal(control[0].proleakproof, true,
      'int4 equality reads as non-leakproof; this query is not measuring leakproofness');
  });

  // NO PLAN ASSERTION LIVES IN THIS SUITE, and the attempt is worth the note.
  // I wrote one here — "the unbounded query reaches properties_strip" — and it
  // failed against an EMPTY table, where the planner picked `properties_geo` for
  // `location IS NOT NULL` because with no rows every index costs the same. A
  // plan read off a degenerate fixture is not a measurement in either direction;
  // it would have been just as worthless had it passed.
  //
  // The plans for this endpoint are in the module header, measured at 40,000
  // live pins against both roles. What belongs HERE is what a catalogue can
  // answer without data — the leakproof premise above — because that is true of
  // an empty database and of a full one.
});

describe('G3 over real coordinates', () => {
  let client: pg.Client | null = null;
  const RIYADH: [number, number] = [46.7, 24.7];
  const JEDDAH: [number, number] = [39.2, 21.5];
  let inBox = '', outOfBox = '', noPin = '', rentInBox = '';

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [own] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مالك','own-g3') RETURNING id`,
      [OWNER]);
    let n = 0;
    const make = async (at: [number, number] | null, offer: [string, string] = ['sale', 'sale'],
                        districtRaw: string | null = null) => {
      n += 1;
      const { rows: [p] } = await client!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type,
                                 offer_group, city_id, price, specs, ad_license_number,
                                 ad_license_expiry, contact_phone, expires_at, location, district_raw)
         VALUES ($1,$2,'فيلا للبيع بحي الملقا','villa',$3,$4,1, 2500000,
                 '{}'::jsonb,'7200012345','2027-01-01','+966500000000',
                 now() + interval '60 days',
                 CASE WHEN $5::float8 IS NULL THEN NULL ELSE point($5::float8,$6::float8) END, $7)
         RETURNING id`,
        [own.id, `g3-fixture-${n}`, offer[0], offer[1], at?.[0] ?? null, at?.[1] ?? null, districtRaw]);
      await client!.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`,
        [p.id]);
      await client!.query(
        `UPDATE properties SET status='approved', reviewed_at=now() WHERE id=$1`, [p.id]);
      return p.id as string;
    };
    inBox     = await make(RIYADH);
    rentInBox = await make(RIYADH, ['yearlyRent', 'rent']);
    // A typed district and no catalogue one — the only way to know the SELECT reads
    // district_raw on a real row (`mokawlon-47`: dropping it passed every test).
    outOfBox  = await make(JEDDAH, ['sale', 'sale'], 'حي النرجس');
    noPin     = await make(null);
  });
  after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

  test('THE VIEWPORT EXCLUDES WHAT IS OUTSIDE IT, and includes what is in', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPins(via(client!),
      { bbox: { west: 46.4, south: 24.5, east: 47, north: 25 } });
    const ids = out.features.map((f) => f.id);
    // Positive first: an empty collection satisfies every exclusion below, and
    // "the map draws nothing" is the failure this endpoint exists to avoid.
    assert.deepEqual(ids.sort(), [inBox, rentInBox].sort(),
      `the Riyadh viewport returned ${ids.length} pins`);
    assert.ok(!ids.includes(outOfBox), 'a Jeddah pin came back in a Riyadh viewport');
    assert.ok(!ids.includes(noPin), 'an advert with no coordinate was drawn');
  });

  test('and the coordinate survives the round trip in the right order', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPins(via(client!),
      { bbox: { west: 46.4, south: 24.5, east: 47, north: 25 } });
    const f = out.features.find((x) => x.id === inBox)!;
    assert.deepEqual(f.geometry.coordinates, RIYADH,
      'the pin moved; [lng, lat] may be transposed');
    // Transposing 46.7/24.7 gives a point that is still a number pair, so the
    // ordering is checked against the Kingdom's bounds too — 24.7 is not a
    // Saudi longitude and 46.7 is not a Saudi latitude.
    const [lng, lat] = f.geometry.coordinates;
    assert.ok(lng > KINGDOM.west && lng < KINGDOM.east);
    assert.ok(lat > KINGDOM.south && lat < KINGDOM.north);
  });

  test('the offer filter narrows within the viewport', async (t) => {
    if (needDb(t)) return;
    const box = { west: 46.4, south: 24.5, east: 47, north: 25 };
    const sale = await propertyPins(via(client!), { bbox: box, offerGroup: 'sale' });
    const rent = await propertyPins(via(client!), { bbox: box, offerGroup: 'rent' });
    assert.deepEqual(sale.features.map((f) => f.id), [inBox]);
    assert.deepEqual(rent.features.map((f) => f.id), [rentInBox]);
  });

  test('NO BBOX RETURNS EVERY PINNED ADVERT — today s behaviour, unchanged', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPins(via(client!));
    const ids = out.features.map((f) => f.id);
    assert.ok(ids.includes(inBox) && ids.includes(outOfBox),
      'the unbounded query lost a pin the site serves today');
    assert.ok(!ids.includes(noPin), 'an advert with no coordinate was drawn');
    assert.equal(out.truncated, false);
  });

  test('a pin carries the district as typed, from the real row', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPins(via(client!));
    const typed = out.features.find((f) => f.id === outOfBox)!;
    const plain = out.features.find((f) => f.id === inBox)!;
    assert.equal(typed.properties.districtRaw, 'حي النرجس');
    assert.equal(plain.properties.districtRaw, null, 'CONTROL: a pin with none says null');
  });

  test('a pin carries no contact number, over a real row', async (t) => {
    if (needDb(t)) return;
    const out = await propertyPins(via(client!));
    const props = out.features[0].properties as unknown as Record<string, unknown>;
    for (const gone of ['contactPhone', 'ownerId', 'nationalAddress', 'adLicenseNumber']) {
      assert.equal(props[gone], undefined, `a pin published ${gone}`);
    }
    assert.ok(String(props.title).length > 0, 'the pin is empty; this proves nothing');
  });
});
