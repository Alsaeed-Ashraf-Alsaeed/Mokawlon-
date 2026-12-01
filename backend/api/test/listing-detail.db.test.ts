// منصة مقاولون — H3 against the schema and the seeded listing catalogue.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  listingById, resolveListing, filterListingSpecs, loadListingCatalogue,
  loadFamilies, resetListingCatalogue, listingAddressHeld,
} from '../../core/src/listing-detail.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, why = '';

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
    pool = null; why = describeRejection(err);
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
  console.log(`NO DATABASE — H3's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}
const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("H3's statements are valid against the schema", () => {
  test('every column the body names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    resetListingCatalogue();
    assert.equal(await listingById(via(pool!), '01890a5d-ac96-774b-bcce-ffffffffff01'), null);
  });

  test('slug_resolve accepts the listing target', async (t) => {
    if (needDb(t)) return;
    assert.equal(await resolveListing(via(pool!), 'an-address-that-matches-nothing'), null);
  });

  test('listingAddressHeld: the app role may ask; a HIDDEN listing\'s legacy address is held, an unknown one is not', async (t) => {
    if (needDb(t)) return;
    assert.equal(await listingAddressHeld(via(pool!), 'an-address-that-matches-nothing'), false);
    // The true arm needs a legacy_slugs row, written as the owner in a rolled-back
    // transaction; asked on that connection, since the app pool cannot see it.
    const owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    try {
      await owner.query('BEGIN');
      const acc = (await owner.query(
        `INSERT INTO accounts (phone, name, slug) VALUES ('+966552170002','بائع','own-held') RETURNING id`)).rows[0].id;
      const l = (await owner.query(
        `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group)
         VALUES ($1,'l-held','أسمنت للبيع','cement','sale','sale') RETURNING id`, [acc])).rows[0].id;
      await owner.query(
        `INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('listing','HeldFsId000000000001',$1)`, [l]);
      // Pending, so not live: resolveListing declines it and listingAddressHeld still says held.
      assert.equal(await resolveListing(via(owner), 'HeldFsId000000000001'), null);
      assert.equal(await listingAddressHeld(via(owner), 'HeldFsId000000000001'), true);
    } finally {
      await owner.query('ROLLBACK');
      await owner.end();
    }
  });
});

describe('the listing catalogue is composed on both axes, over the real seed', () => {
  test('SIX PSEUDO-GROUPS, and a third of the keys need them', async (t) => {
    if (needDb(t)) return;
    resetListingCatalogue();
    const cat = await loadListingCatalogue(via(pool!));
    const pseudo = [...cat.byOwner.keys()].filter((o) => !cat.groupOf.has(o)).sort();
    assert.deepEqual(pseudo, ['COMMON', 'MACHINE', 'RENT', 'SUPPLY', 'UNIT', 'WANTED'],
      `spec_fields owners that are not listing types: ${pseudo}`);

    const underType = new Set<string>();
    for (const [owner, fields] of cat.byOwner) {
      if (!cat.groupOf.has(owner)) continue;
      for (const k of fields.keys()) underType.add(k);
    }
    const onlyShared = new Set<string>();
    for (const o of pseudo) {
      for (const k of cat.byOwner.get(o)!.keys()) if (!underType.has(k)) onlyShared.add(k);
    }
    // 29, from 31 before goods catalogue C4: a generator set now declares «سنة الصنع» and «ساعات التشغيل» on its own type, so those two keys are reachable
    // through a type as well as through MACHINE (the F7 test below pins them as spanning keys). The floor moves by exactly those two and stays at what is true.
    assert.ok(onlyShared.size >= 29,
      `only ${onlyShared.size} keys are reachable through a pseudo-group`);
  });

  test('THE FAMILY HOP RESOLVES FOR EVERY TYPE, both hops', async (t) => {
    if (needDb(t)) return;
    // `listing_types.group_key` -> `listing_groups.family_key`. A type whose
    // group is missing from `listing_groups` falls to UNIT silently, which is the
    // right FALLBACK and the wrong thing to be relying on for 144 types.
    resetListingCatalogue();
    const cat = await loadListingCatalogue(via(pool!));
    const families = await loadFamilies(via(pool!));
    assert.ok(families.size > 0, 'no listing groups were loaded; the loop judges nothing');

    const orphan: string[] = [];
    let checked = 0;
    for (const [type, group] of cat.groupOf) {
      checked += 1;
      if (!families.has(group)) orphan.push(`${type} -> ${group}`);
    }
    assert.equal(checked, cat.groupOf.size, 'a type was skipped');
    assert.ok(checked >= 100, `only ${checked} types; the catalogue has stopped loading`);
    assert.deepEqual(orphan, [],
      `these types' group resolves to no family, so they silently fall to UNIT: ${orphan}`);
  });

  test('EQUIPMENT GETS MACHINE AND NOTHING ELSE DOES, across all 144 types', async (t) => {
    if (needDb(t)) return;
    resetListingCatalogue();
    const cat = await loadListingCatalogue(via(pool!));
    const families = await loadFamilies(via(pool!));

    // Probe with one key from each block, taken from the catalogue, and assert
    // they are distinct first so neither can satisfy the other's expectation.
    const first = (o: string) => [...(cat.byOwner.get(o)?.keys() ?? [])][0];
    const machineKey = first('MACHINE'), unitKey = first('UNIT');
    assert.ok(machineKey && unitKey && machineKey !== unitKey,
      `MACHINE and UNIT do not have two distinct first keys: ${machineKey}/${unitKey}`);

    const wrong: string[] = [];
    let equipment = 0, other = 0;
    for (const [type, group] of cat.groupOf) {
      if (!cat.byOwner.has(type)) continue;
      const isEquip = families.get(group) === 'equipment';
      if (isEquip) equipment += 1; else other += 1;
      const out = filterListingSpecs(cat, families, type, 'sale',
        { [machineKey]: 'x', [unitKey]: 'x' });
      const got = Object.keys(out);
      const want = isEquip ? machineKey : unitKey;
      const foreign = got.filter((k) => k !== want);
      if (foreign.length > 0) wrong.push(`${type}(${group}) -> ${foreign}`);
    }
    // BOTH ARMS MUST HAVE JUDGED SOMETHING, or the empty array below is a fact
    // about the loop rather than about the rule.
    assert.ok(equipment > 0 && other > 0,
      `judged ${equipment} equipment and ${other} other; one arm saw nothing`);
    assert.deepEqual(wrong, [], `these got the wrong block: ${wrong}`);
  });

  test('WHERE A KEY SPANS A TYPE AND A PSEUDO-GROUP, THE DECLARATIONS AGREE', async (t) => {
    if (needDb(t)) return;
    // THE INVARIANT IS DIFFERENT HERE, and that is the point. The property and
    // project suites pin "no key spans the boundary" — true for them, FALSE for
    // listings: `powerSource` is declared under MACHINE and five real types. So
    // this catalogue's merge really does arbitrate, and what makes it safe is
    // that every spanning key agrees with itself rather than that none exists.
    const { rows: spanning } = await pool!.query(
      `SELECT key FROM spec_fields WHERE catalogue = 'listing'
        GROUP BY key
       HAVING count(*) FILTER (WHERE owner_key IN (SELECT key FROM listing_types)) > 0
          AND count(*) FILTER (WHERE owner_key NOT IN (SELECT key FROM listing_types)) > 0
        ORDER BY 1`);
    // Pinned as a LIST, so a second one is a visible decision rather than a
    // silent widening of what the merge has to arbitrate. Goods catalogue C4
    // added two: a generator set declares «سنة الصنع» and «ساعات التشغيل» on its
    // own type, and the MACHINE block declares the same two keys. (The other
    // five questions of C4 span TYPES only: a crusher plant's and a batch
    // plant's output and kind, mobility, a hammer's drive.)
    assert.deepEqual(spanning.map((r) => String(r.key)), ['manufactureYear', 'operatingHours', 'powerSource'],
      'the set of keys the merge arbitrates has changed; check they still agree');

    const { rows: disagree } = await pool!.query(
      `SELECT key FROM spec_fields WHERE catalogue = 'listing'
          AND key = ANY($1)
        GROUP BY key
       HAVING count(DISTINCT (kind, min_value, max_value, options)) > 1`,
      [spanning.map((r) => String(r.key))]);
    assert.deepEqual(disagree.map((r) => String(r.key)), [],
      'a key the merge arbitrates has disagreeing declarations; first-wins now decides');

    // The control: the same query shape DOES find disagreement where it exists,
    // so an empty result is a fact about these keys rather than about the query.
    const { rows: known } = await pool!.query(
      `SELECT key FROM spec_fields WHERE catalogue = 'listing'
        GROUP BY key HAVING count(DISTINCT (kind, min_value, max_value, options)) > 1`);
    assert.ok(known.length > 0,
      'no listing key disagrees with itself at all; the disagreement query proves nothing');
  });
});
