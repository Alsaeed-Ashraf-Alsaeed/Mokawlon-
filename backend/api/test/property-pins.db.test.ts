// منصة مقاولون — G3 against the schema and against real coordinates.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { propertyPins, KINGDOM } from '../../core/src/property-pins.ts';
import { boardFilterWhere } from '../../core/src/properties.ts';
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

// The map's «الفلاتر» is the board's drawer (owner, 17 Nov 2026: «does the exact same as the listings properties»),
// so each filter is checked here over REAL rows, as G1's are: a pin the filter leaves out is gone, one it keeps
// stays, and each case has a row on the wrong side of it. Places: city 1 (region 1) with its district 1; city 2
// (region 2).
describe("G3 takes the board's filters, over real rows", () => {
  let client: pg.Client | null = null;
  const at: [number, number] = [46.7, 24.7];
  const ids: Record<string, string> = {};

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [own] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مالك','own-g3f') RETURNING id`, [OWNER]);
    const make = async (name: string, o: {
      type: string; offer?: [string, string]; city: number; region: number; district?: number;
      price: number | null; area: number; specs: Record<string, unknown>; daysAgo: number;
    }) => {
      const { rows: [p] } = await client!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, region_id,
                                 district_id, price, area, specs, ad_license_number, ad_license_expiry,
                                 contact_phone, expires_at, location, posted_at)
         VALUES ($1,$2,'عقار على الخريطة',$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,'7200012345','2027-01-01',
                 '+966500000000', now() + interval '60 days', point($12::float8,$13::float8),
                 now() - make_interval(days => $14::int))
         RETURNING id`,
        [own.id, `g3f-${name}`, o.type, (o.offer ?? ['sale', 'sale'])[0], (o.offer ?? ['sale', 'sale'])[1],
         o.city, o.region, o.district ?? null, o.price, o.area, JSON.stringify(o.specs), at[0], at[1], o.daysAgo]);
      await client!.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [p.id]);
      await client!.query(`UPDATE properties SET status='approved', reviewed_at=now() WHERE id=$1`, [p.id]);
      ids[name] = p.id as string;
    };
    await make('flat', { type: 'apartment', city: 1, region: 1, district: 1, price: 900000, area: 150,
      specs: { rooms: 3, bathrooms: 2 }, daysAgo: 2 });
    // Area 0 is the «not stated» sentinel: in no area window, floor or ceiling.
    await make('far', { type: 'apartment', city: 2, region: 2, price: 2000000, area: 0,
      specs: { rooms: 2, bathrooms: 1 }, daysAgo: 40 });
    // No price: in no price window, floor or ceiling.
    await make('villa', { type: 'villa', city: 1, region: 1, price: null, area: 400, specs: {}, daysAgo: 10 });
    // Land declares no rooms, so its stated 3 is not published and meets no threshold.
    await make('land', { type: 'residentialLand', city: 1, region: 1, district: 1, price: 500000, area: 600,
      specs: { rooms: 3 }, daysAgo: 1 });
    await make('rent', { type: 'apartment', offer: ['yearlyRent', 'rent'], city: 1, region: 1, price: 40000,
      area: 120, specs: { rooms: 4, bathrooms: 3 }, daysAgo: 3 });
  });
  after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

  const mine = async (q: Parameters<typeof propertyPins>[1]) => {
    const names = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
    const out = await propertyPins(via(client!), q);
    return out.features.map((f) => names[f.id]).filter(Boolean);
  };
  const sale = { offerGroup: 'sale' };

  test('each filter keeps what it should and drops the rest', async (t) => {
    if (needDb(t)) return;
    const cases: [string, Parameters<typeof propertyPins>[1], string[]][] = [
      ['nothing but the offer', sale, ['land', 'flat', 'villa', 'far']],
      ['the other offer', { offerGroup: 'rent' }, ['rent']],
      ['a price floor leaves out the unpriced', { ...sale, priceMin: 800000 }, ['flat', 'far']],
      ['a price ceiling leaves out the unpriced too', { ...sale, priceMax: 1000000 }, ['land', 'flat']],
      ['an area floor leaves out area 0', { ...sale, areaMin: 1 }, ['land', 'flat', 'villa']],
      ['an area ceiling leaves out area 0 too', { ...sale, areaMax: 200 }, ['flat']],
      ['rooms: a land\'s stray rooms are not published', { ...sale, rooms: 3 }, ['flat']],
      ['baths', { ...sale, baths: 2 }, ['flat']],
      ['posted after', { ...sale, postedAfter: new Date(Date.now() - 5 * 86_400_000).toISOString() }, ['land', 'flat']],
      ['a city', { ...sale, city: 1 }, ['land', 'flat', 'villa']],
      ['a region', { ...sale, region: 2 }, ['far']],
      ['a district', { ...sale, city: 1, district: 1 }, ['land', 'flat']],
      ['one type', { ...sale, type: 'villa' }, ['villa']],
      ['a group of types', { ...sale, types: ['residentialLand', 'villa'] }, ['land', 'villa']],
      ['an empty set of types', { ...sale, types: [] }, []],
      ['all at once', { ...sale, city: 1, priceMax: 1000000, types: ['apartment'], rooms: 3 }, ['flat']],
    ];
    const wrong: string[] = [];
    for (const [name, q, want] of cases) {
      const got = await mine(q);
      if (got.join() !== want.join()) wrong.push(`${name}: ${got.join() || '∅'} (want ${want.join() || '∅'})`);
    }
    assert.deepEqual(wrong, []);
  });

  test('truncated is still exact under a filter, and the cap counts filtered pins', async (t) => {
    if (needDb(t)) return;
    const two = await propertyPins(via(client!), { ...sale, city: 1, limit: 2 });
    const three = await propertyPins(via(client!), { ...sale, city: 1, limit: 3 });
    assert.equal(two.features.length, 2);
    assert.equal(two.truncated, true, 'three city-1 sale pins under a cap of two did not say so');
    assert.equal(three.truncated, false, 'exactly three under a cap of three said truncated');
  });
});

// 0480: G3 reads through `property_map_pins`, a SECURITY DEFINER function, so the planner has the statistics (the
// migration's header has the measurement). A definer reads as the owner, past every policy, so what makes it safe is
// held here: the rows are EXACTLY what an anonymous reader sees through `properties_live` (one fixture per hidden
// state, COMMITTED so the app role reads them over its own connection), its filters are G1's clauses text for text,
// only the app role may call it, and the caller passes values, never SQL.
describe('0480: the definer read is the public read, no wider', () => {
  let own: pg.Client | null = null;
  const TAG = `g3d-${process.pid}-`;
  // A spot nothing else in the suite uses, so the newest-501 window holds only these.
  const SPOT: [number, number] = [50.123, 20.123];
  const BOX = { west: 50.1, south: 20.1, east: 50.15, north: 20.15 };
  const ids: Record<string, string> = {};
  const accounts: Record<string, string> = {};
  const etl = async (sql: string, params: unknown[] = []) => {
    await own!.query('BEGIN');
    try {
      await own!.query("SELECT set_config('app.role','etl',true)");
      const r = await own!.query(sql, params);
      await own!.query('COMMIT');
      return r;
    } catch (e) { await own!.query('ROLLBACK'); throw e; }
  };
  // By the prefix, not this run's pid: a run that died before its `after` leaves rows at SPOT for the next one.
  const cleanup = async () => {
    const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE 'g3d-%'`;
    await own!.query('BEGIN');
    try {
      await own!.query("SELECT set_config('app.role','etl',true)");
      await own!.query(`DELETE FROM property_images WHERE property_id IN (SELECT id FROM properties WHERE owner_id IN (${mine}))`);
      await own!.query(`DELETE FROM properties WHERE owner_id IN (${mine})`);
      await own!.query(`DELETE FROM accounts WHERE legacy_phone LIKE 'g3d-%'`);
      await own!.query('COMMIT');
    } catch (e) { await own!.query('ROLLBACK'); throw e; }
  };

  before(async () => {
    if (!CONN) return;
    own = new pg.Client({ connectionString: CONN });
    await own.connect();
    await cleanup();
    for (const who of ['live', 'gone', 'barred']) {
      accounts[who] = (await etl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
        [`${TAG}${who}`, 'معلن'])).rows[0].id as string;
    }
    let n = 0;
    // Each advert is made live, then moved into ONE hidden state: the state is the only difference from the control.
    const make = async (name: string, change: string | null, o: { owner?: string; offer?: [string, string];
      licence?: boolean; at?: [number, number] | null } = {}) => {
      n += 1;
      const at = o.at === undefined ? SPOT : o.at;
      // One transaction: the photo floor is a deferred check, so the photos must land before its commit.
      await own!.query('BEGIN');
      try {
      await own!.query("SELECT set_config('app.role','etl',true)");
      const { rows: [p] } = await own!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs,
                                 ad_license_number, ad_license_expiry, contact_phone, expires_at, location, posted_at)
         VALUES ($1, $2, 'عقار على الخريطة للاختبار', 'apartment', $3, $4, 1, 900000, '{}'::jsonb,
                 '7200012345', (now() AT TIME ZONE 'Asia/Riyadh')::date + CASE WHEN $5 THEN 400 ELSE -1 END,
                 '+966500000000', now() + interval '60 days',
                 CASE WHEN $6::float8 IS NULL THEN NULL ELSE point($6::float8, $7::float8) END,
                 now() - make_interval(mins => $8::int))
         RETURNING id`,
        [accounts[o.owner ?? 'live'], `${TAG}${n}`, (o.offer ?? ['sale', 'sale'])[0], (o.offer ?? ['sale', 'sale'])[1],
         o.licence ?? true, at?.[0] ?? null, at?.[1] ?? null, n]);
      await own!.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
                   ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [p.id]);
      if (name !== 'pending') await own!.query(`UPDATE properties SET status = 'approved', reviewed_at = now() WHERE id = $1`, [p.id]);
      if (change) await own!.query(`UPDATE properties SET ${change} WHERE id = $1`, [p.id]);
      await own!.query('COMMIT');
      ids[name] = p.id as string;
      } catch (e) { await own!.query('ROLLBACK'); throw e; }
    };
    await make('live', null);
    await make('reserved', `deal_status = 'reserved'`);
    await make('wanted, its licence lapsed', null, { offer: ['wantedBuy', 'wanted'], licence: false });
    await make('pending', null);
    await make('rejected', `status = 'rejected'`);
    await make('deleted', 'deleted_at = now()');
    await make('paused', 'is_active = false');
    await make('hidden by its owner', 'owner_visible = false');
    await make('expired', `expires_at = now() - interval '1 day'`);
    await make('licence lapsed', `ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date - 1`);
    await make('closed', `deal_status = 'closed'`);
    await make('no coordinate', null, { at: null });
    await make('owner deleted', null, { owner: 'gone' });
    await make('owner suspended', null, { owner: 'barred' });
    await etl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [accounts.gone]);
    await etl(`UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = $1`,
      [accounts.barred]);
    // Deleting or suspending an account also hides its adverts (`owner_visible`, 0205's sweep), and properties_live
    // reads that flag. Put it back, so these two differ from the control in the ACCOUNT alone and only the policy's
    // `account_is_live` arm stands between them and the map — the arm the function must carry.
    await etl('UPDATE properties SET owner_visible = true WHERE owner_id = ANY($1::uuid[])', [[accounts.gone, accounts.barred]]);
  });
  after(async () => { if (own) { try { await cleanup(); } finally { await own.end(); } } });

  const named = (got: string[]) => {
    const names = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
    return got.map((id) => names[id] ?? `foreign ${id}`).sort();
  };
  const viaFunction = async (c: pg.Pool | pg.Client) =>
    named((await propertyPins(via(c), { bbox: BOX })).features.map((f) => f.id));
  // The public read as it is today, written out: the app role, anonymous, through properties_live.
  const publicRead = async () => named((await pool!.query(
    `SELECT id FROM properties_live WHERE location IS NOT NULL AND owner_id = ANY($1::uuid[])`,
    [Object.values(accounts)])).rows.map((r) => r.id as string));

  test('THE SAME ADVERTS AS THE ANONYMOUS PUBLIC READ, one fixture per hidden state', async (t) => {
    if (needDb(t)) return;
    const want = ['live', 'reserved', 'wanted, its licence lapsed'].sort();
    // Positive first: an empty answer satisfies every exclusion.
    assert.deepEqual(await publicRead(), want, 'CONTROL: the fixtures do not stand where this test thinks');
    assert.deepEqual(await viaFunction(pool!), want);
  });

  test('a signed-in owner is shown the public map, never their own non-public advert', async (t) => {
    if (needDb(t)) return;
    const c = await pool!.connect();
    try {
      await c.query('BEGIN');
      await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [accounts.barred]);
      // CONTROL: through the policy's own-rows arm the suspended owner reads their advert…
      const theirs = (await c.query(`SELECT id FROM properties_live WHERE id = $1`, [ids['owner suspended']])).rows;
      assert.equal(theirs.length, 1, 'CONTROL: the own-rows arm did not show the owner their advert');
      // …and the map, which is public, does not.
      assert.deepEqual(await viaFunction(c), ['live', 'reserved', 'wanted, its licence lapsed'].sort());
      await c.query('ROLLBACK');
    } finally { c.release(); }
  });

  // 0496 asks the gates (a type's declared bounds for rooms, baths and floors; a multiChoice's published options) of
  // the filters' newest rows only, so the four clauses G1 writes with a gate in them are in the body in two halves: the
  // filter, then its gate. A clause is found whole, or in those two halves, the filter's first. It may be split only at a
  // gate: split anywhere else (a BETWEEN's AND), it must still be found whole.
  const GATES = [' AND greatest((SELECT p.', ' AND (SELECT p.', ' AND spec_choices_published('];
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
  // `(a AND b)` -> `a AND b`, when the first parenthesis is the one that closes at the end.
  const unwrap = (s: string) => {
    if (!s.startsWith('(')) return s;
    let depth = 0;
    for (let i = 0; i < s.length; i += 1) {
      if (s[i] === '(') depth += 1;
      else if (s[i] === ')' && --depth === 0) return i === s.length - 1 ? s.slice(1, -1) : s;
    }
    return s;
  };
  const inBody = (body: string, clause: string) => {
    if (body.includes(clause)) return true;
    const c = unwrap(clause);
    const gate = GATES.find((g) => c.includes(g));
    if (!gate) return false;
    const at = c.indexOf(gate);
    const filter = c.slice(0, at);
    const found = body.indexOf(filter);
    return found >= 0 && body.indexOf(c.slice(at + ' AND '.length), found + filter.length) >= 0;
  };
  const mapBody = async () => flat(String((await pool!.query(
    `SELECT prosrc FROM pg_proc WHERE proname = 'property_map_pins' AND pronamespace = 'public'::regnamespace`)).rows[0].prosrc));

  test("ITS FILTERS ARE G1'S CLAUSES, text for text, in the function's body", async (t) => {
    if (needDb(t)) return;
    // `boardFilterWhere` rendered with every field set, each value standing in for the argument 0480 binds it to.
    const slot = new Map<unknown, string>([['og', '$1'], ['ty', '$2'], ['ts', '$3'], [9001, '$4'], [9002, '$5'],
      [9003, '$6'], [9004, '$7'], [9005, '$8'], [9006, '$9'], [9007, '$10'], ['pa', '$11'], [9008, '$12'], [9009, '$13'],
      [9010, '$19']]);
    const push = (v: unknown) => {
      const s = slot.get(Array.isArray(v) ? v[0] : v);
      if (!s) throw new Error(`boardFilterWhere bound a value this test does not know: ${String(v)}`);
      return s;
    };
    const clauses = boardFilterWhere({ offerGroup: 'og', type: 'ty', types: ['ts'], city: 9001, region: 9002,
      district: 9003, priceMin: 9004, priceMax: 9005, areaMin: 9006, areaMax: 9007, postedAfter: 'pa', rooms: 9008,
      baths: 9009, floors: 9010 }, push);
    assert.equal(clauses.length, 14, 'boardFilterWhere wrote another number of clauses: 0490 must follow it');
    const body = await mapBody();
    const missing = clauses.map(flat).filter((c) => !inBody(body, c));
    assert.deepEqual(missing, [], 'a board filter means something else on the map: replace property_map_pins');
  });

  test("AND THE TYPE'S OWN QUESTIONS (0490): each spec clause G1 writes is a template in the function's body", async (t) => {
    if (needDb(t)) return;
    // The function reads filter i of its 20th argument where G1 binds a value; `%1$s` is the position it splices. A
    // field as text, a list as a text[] (a sub-select), or a field as it is: a choice's options, one JSON list (0494).
    const at = (field: string, as: 'text' | 'list' | 'json' = 'text') => as === 'text'
      ? `($20 -> %1$s ->> '${field}')` : as === 'json' ? `($20 -> %1$s -> '${field}')`
        : `ARRAY(SELECT jsonb_array_elements_text($20 -> %1$s -> '${field}'))`;
    const slot = new Map<unknown, string>([['SPEC_KEY', at('key')], [JSON.stringify(['SPEC_VALUES']), at('values', 'json')],
      ['SPEC_OPTIONS', at('options', 'list')], [90001, at('lo')], [90002, at('hi')]]);
    const push = (v: unknown) => {
      const s = slot.get(Array.isArray(v) ? v[0] : v);
      if (!s) throw new Error(`a spec clause bound a value this test does not know: ${String(v)}`);
      return s;
    };
    const clauses = boardFilterWhere({ specFilters: [
      { key: 'SPEC_KEY', op: 'choice', values: ['SPEC_VALUES'] },
      { key: 'SPEC_KEY', op: 'choices', values: ['SPEC_VALUES'], options: ['SPEC_OPTIONS'] },
      { key: 'SPEC_KEY', op: 'yes' },
      { key: 'SPEC_KEY', op: 'between', lo: 90001, hi: 90002 },
    ] }, push);
    assert.equal(clauses.length, 4, 'one clause per spec filter');
    const body = await mapBody();
    const missing = clauses.map(flat).filter((c) => !inBody(body, c));
    assert.deepEqual(missing, [], 'a spec filter means something else on the map: replace property_map_pins');
  });

  test('only the app role may call it; it runs as its owner with a fixed path; nobody may write through it', async (t) => {
    if (needDb(t)) return;
    const { rows } = await pool!.query(
      `SELECT p.prosecdef, p.provolatile, p.proconfig, p.proacl::text[] AS acl, pg_get_userbyid(p.proowner) AS owner,
              (SELECT array_agg(r ORDER BY r) FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r
                WHERE has_function_privilege(r, p.oid, 'EXECUTE')) AS callers
         FROM pg_proc p WHERE p.proname = 'property_map_pins' AND p.pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'one property_map_pins, not an overload beside it');
    const f = rows[0];
    assert.equal(f.prosecdef, true);
    assert.equal(f.provolatile, 's', 'STABLE: it reads, and the planner may not call it per row as VOLATILE');
    assert.deepEqual([...f.proconfig].sort(), ['jit=off', 'search_path=public']);
    assert.deepEqual(f.callers, ['mokawlon_app']);
    assert.deepEqual([...f.acl].sort(), [`${f.owner}=X/${f.owner}`, `mokawlon_app=X/${f.owner}`].sort(),
      'PUBLIC or another role holds EXECUTE');
  });

  test('the caller cannot widen the cap or pass a partial viewport', async (t) => {
    if (needDb(t)) return;
    for (const [label, sql] of [
      ['limit 502', `SELECT count(*) FROM property_map_pins(p_limit => 502)`],
      ['limit 0', `SELECT count(*) FROM property_map_pins(p_limit => 0)`],
      ['limit NULL', `SELECT count(*) FROM property_map_pins(p_limit => NULL)`],
      ['three corners', `SELECT count(*) FROM property_map_pins(p_west => 46, p_south => 24, p_east => 47)`],
    ] as const) {
      await assert.rejects(pool!.query(sql), (e: { code?: string }) => e.code === '22023', `${label} was served`);
    }
    // CONTROL: the edge of the cap is served.
    assert.ok((await pool!.query(`SELECT count(*) FROM property_map_pins(p_limit => 501)`)).rows.length === 1);
  });
});
