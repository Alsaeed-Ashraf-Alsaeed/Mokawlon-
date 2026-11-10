// منصة مقاولون — G5's SQL and its resolution, against a real schema.
//
// The unit suite covers the spec filter's logic against a fabricated catalogue.
// What only a database can answer: that every column the statement names exists
// and the app role may read it, that `slug_resolve` is reachable and returns
// what this route expects, and that the second look at `properties_live` refuses
// a legacy address whose destination is no longer live.
//
// FIXTURE NUMBERS ARE LITERALS AND ARE DECLARED, and different from every other
// db test's: `node --test` runs files in parallel.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  resolveProperty, propertyById, loadSpecCatalogue, resetSpecCatalogue, filterSpecs,
  propertyFirestoreId,
} from '../../core/src/property-detail.ts';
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
  console.log(`NO DATABASE — G5's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("G5's statements are valid against the schema they describe", () => {
  test('every column the body names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    // A uuid that resolves to nothing still plans the statement, which is the
    // point: a renamed `national_address`, a dropped `rights_notes` or an
    // `ad_license_expiry` that moved is 42703 here and green everywhere else.
    resetSpecCatalogue();
    const gone = await propertyById(via(pool!), '01890a5d-ac96-774b-bcce-ffffffffff01');
    assert.equal(gone, null);
  });

  test('slug_resolve is reachable by the app role, with the property target', async (t) => {
    if (needDb(t)) return;
    // `slug_resolve` is SECURITY DEFINER over a table no role may read, so
    // "the app can call it" is a grant claim a unit test cannot make. An
    // address that matches nothing returns NULL rather than raising.
    const hit = await resolveProperty(via(pool!), 'an-address-that-matches-nothing');
    assert.equal(hit, null);
  });

  test('and the real catalogue has the shape the filter assumes', async (t) => {
    if (needDb(t)) return;
    // The unit suite feeds `filterSpecs` a fabricated catalogue. This asserts
    // the real one is the same shape — a villa has typed keys, and the kinds
    // are the six the filter switches on. A seventh kind added to `spec_fields`
    // would silently drop every value carrying it, so it must red here.
    resetSpecCatalogue();
    const cat = await loadSpecCatalogue(via(pool!));
    const villa = cat.byOwner.get('villa');
    assert.ok(villa && villa.size > 5, `villa has ${villa?.size ?? 0} declared spec keys`);

    const { rows } = await pool!.query(
      `SELECT DISTINCT kind FROM spec_fields WHERE catalogue = 'property' ORDER BY 1`);
    assert.deepEqual(rows.map((r) => String(r.kind)).sort(),
      ['boolean', 'choice', 'decimal', 'integer', 'multiChoice', 'text'],
      'a spec kind the filter does not switch on drops every value carrying it');
  });

  test('THE PSEUDO-GROUPS ARE REAL IN THE SEEDED CATALOGUE, and composed from', async (t) => {
    if (needDb(t)) return;
    // The unit suite proves `filterSpecs` composes a FABRICATED catalogue. It
    // cannot prove the real one needs composing — that claim is about seed data,
    // and if `gen-seeds.mjs` ever wrote the shared fields under every type
    // instead of under three owners, the composition would become dead code and
    // every unit test would stay green.
    //
    // So this asserts the premise: there ARE owner_keys that are not types, and
    // there ARE keys reachable only through them.
    resetSpecCatalogue();
    const cat = await loadSpecCatalogue(via(pool!));

    const owners = [...cat.byOwner.keys()];
    const pseudo = owners.filter((o) => !cat.groupOf.has(o)).sort();
    assert.deepEqual(pseudo, ['BUILT', 'COMMON', 'RENT'],
      `spec_fields owners that are not property types: ${pseudo}`);

    // The 8 keys `mokawlon-fa` measured — declared under a pseudo-group and
    // under no real type. If this is ever zero the composition is unnecessary,
    // and it should be deleted rather than left as an unexercised branch.
    const underType = new Set();
    for (const [owner, fields] of cat.byOwner) {
      if (!cat.groupOf.has(owner)) continue;
      for (const k of fields.keys()) underType.add(k);
    }
    const onlyShared = new Set();
    for (const o of pseudo) {
      for (const k of cat.byOwner.get(o)!.keys()) if (!underType.has(k)) onlyShared.add(k);
    }
    assert.ok(onlyShared.size > 0,
      'no key is reachable only through a pseudo-group; the composition is dead code');

    // And it reaches a real advert — asserted over EVERY real type rather than
    // one picked as representative, because "a representative type works" is the
    // claim that was true of `villa` and false of the eight keys nobody checked.
    // `deposit` is the key named in the finding: no rent advert could show it.
    const noDeposit = [], leaked = [];
    let checked = 0;
    for (const type of cat.groupOf.keys()) {
      if (!cat.byOwner.has(type)) continue;
      checked += 1;
      const asRent = filterSpecs(cat, type, 'rent', { deposit: 5000 });
      const asSale = filterSpecs(cat, type, 'sale', { deposit: 5000 });
      if (asRent.deposit !== 5000) noDeposit.push(type);
      if ('deposit' in asSale) leaked.push(type);
    }
    // ∀-OVER-EMPTY, AND IT IS FIRST BECAUSE IT IS THE BETTER MESSAGE. Both
    // arrays below are built inside a loop with a silent `continue`, so if no
    // `property_types.key` appears as a `spec_fields.owner_key` the loop body
    // never runs and both assertions pass having examined nothing —
    // "every rent advert shows its deposit" about zero adverts. `mokawlon-2f`.
    //
    // The correspondence this depends on is exactly what the commit around it
    // found to be non-obvious: owner_key is not a type column. So the test that
    // proves the composition assumes the very thing the composition exists
    // because of, and it should say so out loud rather than infer it.
    assert.equal(checked, cat.groupOf.size,
      `skipped ${cat.groupOf.size - checked} of ${cat.groupOf.size} types: `
      + 'property_types.key and spec_fields.owner_key have diverged');
    assert.deepEqual(noDeposit, [], `these rent adverts cannot show a deposit: ${noDeposit}`);
    assert.deepEqual(leaked, [], `these SALE adverts were given a rental deposit: ${leaked}`);
  });

  test('AND THE BUILT ARM, WHICH ONLY REAL DATA CAN TEST', async (t) => {
    if (needDb(t)) return;
    // `mokawlon-fa`'s gap, and the reason it is a db test rather than a unit
    // test is a distinction worth keeping. Pseudo-group addressability is a
    // property of the CODE — "an owner that is not a type publishes nothing" —
    // and holds whatever the catalogue contains, so a fabricated catalogue tests
    // it honestly. `UNBUILT_GROUPS` is not that: it is a hardcoded PROJECTION of
    // catalogue data, so a fabricated catalogue can only ever agree with it.
    //
    // Measured before this existed: dropping `'space'` from UNBUILT_GROUPS
    // changed nothing in the entire api suite. The unit fixture's only unbuilt
    // group is `land`, and the db test above iterates all 45 real types but asks
    // only the RENT question. This is the same loop, the other arm.
    resetSpecCatalogue();
    const cat = await loadSpecCatalogue(via(pool!));

    // `condition` is the only key declared under BUILT, so it is the whole
    // observable surface of that arm. It is a `choice`, so the probe value has
    // to be one of its declared options or the options check drops it and every
    // built type reads as unreachable — which is exactly what the first version
    // of this test reported, all 37 of them, on a value of `'new'` against an
    // option list that is in Arabic.
    //
    // The literal is written here rather than read from the catalogue, and then
    // checked AGAINST the catalogue, so that a seed that renames the option reds
    // with that sentence instead of quietly making the reachability question
    // untestable.
    const BUILT_PROBE = 'جديد';
    //
    // TWO SEED EDITS, TWO MESSAGES. `condition` leaving BUILT and the option
    // being renamed are different repairs with different fixes, and a single
    // assertion reports both as "no longer declares جديد: undefined" with the
    // `undefined` as the only tell. BUILT holds exactly one key, so the first
    // case empties this arm entirely — worth its own sentence for whoever meets
    // it at 2am (`mokawlon-2f`).
    const builtField = cat.byOwner.get('BUILT')?.get('condition');
    assert.ok(builtField,
      'BUILT no longer declares `condition` at all; this arm now tests nothing');
    assert.ok(builtField.options.includes(BUILT_PROBE),
      `BUILT.condition no longer declares ${BUILT_PROBE}: ${builtField.options}`);

    const wrongly = [], missing = [];
    let built = 0, unbuiltSeen = 0;
    for (const [type, group] of cat.groupOf) {
      if (!cat.byOwner.has(type)) continue;
      const got = 'condition' in filterSpecs(cat, type, 'sale', { condition: BUILT_PROBE });
      const unbuilt = group === 'land' || group === 'space';
      if (unbuilt) unbuiltSeen += 1; else built += 1;
      if (unbuilt && got) wrongly.push(`${type}(${group})`);
      if (!unbuilt && !got) missing.push(`${type}(${group})`);
    }
    // THE CONTROL FIRST, and it counts what the LOOP saw rather than what the
    // catalogue holds — the same ∀-over-empty hole `mokawlon-2f` found in the
    // deposit loop above. Counting `cat.groupOf.values()` would be a fact about
    // the catalogue and would stay true while the `continue` skipped every type.
    // BOTH arms must have judged something, or one of the two arrays below is an
    // assertion about nothing.
    assert.ok(built > 0 && unbuiltSeen > 0,
      `the loop judged ${built} built and ${unbuiltSeen} unbuilt of ${cat.groupOf.size} types; `
      + 'an arm with nothing in it passes whatever the rule does');
    assert.deepEqual(wrongly, [], `these have no structure and were given its condition: ${wrongly}`);
    assert.deepEqual(missing, [], `these are built and cannot state their condition: ${missing}`);

    // The literals `land` and `space` are written here a SECOND time on purpose,
    // rather than imported from `UNBUILT_GROUPS`. A test that reads its expected
    // list from the declaration it guards cannot catch that declaration changing.
    assert.deepEqual(
      [...new Set([...cat.groupOf.values()])].filter((g) => g === 'land' || g === 'space').sort(),
      ['land', 'space'], 'a group named in the isBuilt rule is no longer in property_types');
  });

  test('NO KEY SPANS A TYPE AND A PSEUDO-GROUP, so the merge arbitrates nothing', async (t) => {
    if (needDb(t)) return;
    // `filterSpecs` merges with `if (!allowed.has(k))` — first declaration wins.
    // That is safe only while no key is declared under BOTH a real type and a
    // pseudo-group, because two such rows can carry different min/max/options
    // and the merge would silently keep whichever the four merge lines reach
    // first.
    //
    // The declarations DO disagree in this catalogue — `unitsCount` is 1..10000
    // under `compound` and `mall` and 1..100000 under `offPlanProject` — but
    // those are type-vs-type, and `byOwner` keys per owner, so each type reads
    // its own row and no merge happens. This pins the premise that makes that
    // true, so a seed change turning the merge order into a live decision about
    // whose range wins reds here instead of quietly picking one.
    const { rows } = await pool!.query(
      `SELECT key,
              count(*) FILTER (WHERE owner_key IN (SELECT key FROM property_types)) AS by_type,
              count(*) FILTER (WHERE owner_key NOT IN (SELECT key FROM property_types)) AS by_shared
         FROM spec_fields WHERE catalogue = 'property'
        GROUP BY key
       HAVING count(*) FILTER (WHERE owner_key IN (SELECT key FROM property_types)) > 0
          AND count(*) FILTER (WHERE owner_key NOT IN (SELECT key FROM property_types)) > 0`);
    assert.deepEqual(rows.map((r) => String(r.key)), [],
      'a key is declared under both a type and a pseudo-group; decide whose declaration wins');

    // The positive control: the query above finds nothing because the overlap is
    // empty, not because it is malformed. Drop the type/shared split and the
    // same shape must find the keys that ARE declared more than once.
    const { rows: dup } = await pool!.query(
      `SELECT key FROM spec_fields WHERE catalogue = 'property'
        GROUP BY key HAVING count(*) > 1`);
    assert.ok(dup.length > 0, 'no key is declared twice at all; this query proves nothing');

    const { rows: pseudoDup } = await pool!.query(
      `SELECT key FROM spec_fields WHERE catalogue = 'property'
          AND owner_key NOT IN (SELECT key FROM property_types)
        GROUP BY key HAVING count(*) > 1`);
    assert.deepEqual(pseudoDup.map((r) => String(r.key)), [],
      'a key is declared under two pseudo-groups; the merge order now decides which wins');
  });
});

describe('a legacy address is checked against the view, not just the redirect table', () => {
  let client: pg.Client | null = null;
  let liveId = '', deadId = '';

  before(async () => {
    if (!CONN) return;
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('BEGIN');
    const { rows: [own] } = await client.query(
      `INSERT INTO accounts (phone, name, slug) VALUES ($1,'مالك','own-g5') RETURNING id`,
      [OWNER]);
    const make = async (slug: string) => {
      const { rows: [p] } = await client!.query(
        `INSERT INTO properties (owner_id, slug, title, property_type, offer_type,
                                 offer_group, price, specs, ad_license_number,
                                 ad_license_expiry, contact_phone, expires_at, legacy_key)
         VALUES ($1,$2,'فيلا للبيع بحي الملقا','villa','sale','sale', 2500000,
                 $3::jsonb, '7200012345', '2027-01-01', '+966500000000',
                 now() + interval '60 days', $4) RETURNING id`,
        // legacy_key at INSERT: an UPDATE of it is a content edit, which sends the
        // advert back for review and takes it off the board for every test below.
        [own.id, slug, JSON.stringify({ bathrooms: 4, callMe: '+9665XXXXXXXX' }), `Fs-${slug}-AutoId`]);
      await client!.query(
        `INSERT INTO property_images (property_id, ordinal, url) VALUES
           ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`,
        [p.id]);
      await client!.query(
        `UPDATE properties SET status='approved', reviewed_at=now() WHERE id=$1`, [p.id]);
      return p.id as string;
    };
    liveId = await make('g5-live');
    deadId = await make('g5-dead');
    // The dead one is taken off the board the way a real one would be, WITHOUT
    // removing its redirect: that is the state the second look exists for.
    await client.query(`UPDATE properties SET is_active = false WHERE id = $1`, [deadId]);
    await client.query(
      `INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES
         ('property','g5-old-live',$1), ('property','g5-old-dead',$2)`,
      [liveId, deadId]);
  });
  after(async () => {
    if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } }
  });

  test('the body names the advertiser and counts the views; the Firestore id answers only for live', async (t) => {
    if (needDb(t)) return;
    // 0215. Read through the definers, in the fixture's transaction.
    await client!.query(
      `INSERT INTO content_view_counts (target, content_id, views) VALUES ('property', $1, 7)`, [liveId]);
    const body = await propertyById(via(client!), liveId);
    assert.equal(body?.advertiserName, 'مالك');
    assert.equal(body?.views, 7);
    assert.equal(await propertyFirestoreId(via(client!), liveId), 'Fs-g5-live-AutoId');
    assert.equal(await propertyFirestoreId(via(client!), deadId), null, 'a property no longer live answered');
    assert.equal(await propertyFirestoreId(via(client!), 'not-a-uuid'), null);
  });

  test('a canonical slug serves the body and is not a redirect', async (t) => {
    if (needDb(t)) return;
    const hit = await resolveProperty(via(client!), 'g5-live');
    assert.equal(hit?.matchedBy, 'slug');
    assert.equal(hit?.id, liveId);
  });

  test('a uuid resolves, and wants a redirect rather than a body', async (t) => {
    if (needDb(t)) return;
    const hit = await resolveProperty(via(client!), liveId);
    assert.equal(hit?.matchedBy, 'id');
  });

  test('a legacy address for a LIVE property resolves to it', async (t) => {
    if (needDb(t)) return;
    const hit = await resolveProperty(via(client!), 'g5-old-live');
    assert.equal(hit?.matchedBy, 'legacy');
    assert.equal(hit?.id, liveId);
    assert.equal(hit?.slug, 'g5-live', 'the redirect has nowhere to point');
  });

  test('AND ONE FOR A PROPERTY NO LONGER LIVE IS 404, NOT A REDIRECT', async (t) => {
    if (needDb(t)) return;
    // The redirect table still holds the row — `slug_resolve` finds it — and the
    // view declines the destination. Without the second look this would 301 to a
    // page that itself 404s. The control below proves the address really is in
    // the table, so this null is a refusal rather than a miss.
    const { rows } = await client!.query(
      "SELECT slug_resolve('property'::notification_target, 'g5-old-dead') AS id");
    assert.equal(String(rows[0].id), deadId,
      'the redirect row is absent, so the refusal below proves nothing');
    assert.equal(await resolveProperty(via(client!), 'g5-old-dead'), null);
  });

  test('the body filters specs against the REAL catalogue', async (t) => {
    if (needDb(t)) return;
    // The fixture stores an injected `callMe` alongside a real `bathrooms`.
    // `villa` declares `bathrooms` and does not declare `callMe`.
    resetSpecCatalogue();
    const body = (await propertyById(via(client!), liveId))!;
    assert.equal(body.specs.callMe, undefined,
      'an injected spec key reached the page through the real catalogue');
    assert.equal(body.specs.bathrooms, 4,
      'the real spec was dropped too, so the check above proves nothing');
    // And the endpoint carries what the board does not. The contact number is not it:
    // `no-contact-numbers-published.db.test.ts` looks for the value in every body.
    assert.equal((body as unknown as Record<string, unknown>).contactPhone, undefined);
    assert.equal(body.images.length, 3, 'images come back in ordinal order');
  });

  test('THE LICENCE EXPIRY IS THE DAY STORED, in a process east of UTC', async (t) => {
    if (needDb(t)) return;
    // node-postgres parses a DATE into a JS Date at LOCAL midnight, so a date read
    // that way and published through toISOString() is the PREVIOUS day anywhere east
    // of UTC. The fixture stores 2027-01-01 and the page said 2026-12-31 in Riyadh.
    // The unit fixture could not show it — it supplied UTC midnight, which the driver
    // never produces — so this reads through the real driver with the zone set.
    // (`mokawlon-2f`, who measured it under both zones.)
    const was = process.env.TZ;
    process.env.TZ = 'Asia/Riyadh';
    try {
      // CONTROL: in this zone the driver really does move a DATE, so the literal
      // below is a claim about the code, not about a zone where nothing moves.
      const { rows } = await client!.query("SELECT '2027-01-01'::date AS d");
      assert.equal((rows[0].d as Date).toISOString().slice(0, 10), '2026-12-31',
        'the zone did not take effect, so the assertion below would prove nothing');
      resetSpecCatalogue();
      const body = (await propertyById(via(client!), liveId))!;
      assert.equal(body.adLicenseExpiry, '2027-01-01');
    } finally {
      if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
    }
  });
});
