// منصة مقاولون — D2 against the schema and the seeded project catalogue.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  requestById, resolveRequest, filterRequestSpecs, loadProjectCatalogue,
  loadScopeGroups, resetProjectCatalogue, resetScopeGroups,
} from '../../core/src/request-detail.ts';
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
  console.log(`NO DATABASE — D2's SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}
const via = (c: pg.Pool | pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

describe("D2's statements are valid against the schema they describe", () => {
  test('every column the body names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    // A uuid that resolves to nothing still PLANS the statement, which is the
    // point: a renamed column, a dropped `views`, or a `request_photos.kind`
    // that changed shape is 42703 here and green everywhere else.
    resetProjectCatalogue(); resetScopeGroups();
    const gone = await requestById(via(pool!), '01890a5d-ac96-774b-bcce-ffffffffff01');
    assert.equal(gone, null);
  });

  test('slug_resolve accepts the request target', async (t) => {
    if (needDb(t)) return;
    // `slug_resolve` is SECURITY DEFINER over a table no role may read, so "the
    // app can call it with THIS target" is a grant-and-enum claim a unit test
    // cannot make.
    assert.equal(await resolveRequest(via(pool!), 'an-address-that-matches-nothing'), null);
  });
});

describe('the project catalogue really is composed, not read from one owner', () => {
  test('THE SIX PSEUDO-GROUPS ARE REAL, and a third of the keys need them', async (t) => {
    if (needDb(t)) return;
    // The premise a fabricated catalogue cannot establish. If `gen-seeds.mjs`
    // ever wrote the shared fields under every type, the composition would be
    // dead code and every unit test would stay green.
    resetProjectCatalogue();
    const cat = await loadProjectCatalogue(via(pool!));

    const pseudo = [...cat.byOwner.keys()].filter((o) => !cat.groupOf.has(o)).sort();
    assert.deepEqual(pseudo,
      ['COMMON', 'EXECUTION', 'PROFESSIONAL', 'SITE', 'SUPPLY_SCOPE', 'TIMELINE'],
      `spec_fields owners that are not project types: ${pseudo}`);

    const underType = new Set<string>();
    for (const [owner, fields] of cat.byOwner) {
      if (!cat.groupOf.has(owner)) continue;
      for (const k of fields.keys()) underType.add(k);
    }
    const onlyShared = new Set<string>();
    for (const o of pseudo) {
      for (const k of cat.byOwner.get(o)!.keys()) if (!underType.has(k)) onlyShared.add(k);
    }
    // Not merely non-zero: this is a third of the catalogue, and the number is
    // the argument for composing rather than a detail.
    assert.ok(onlyShared.size >= 30,
      `only ${onlyShared.size} keys are reachable through a pseudo-group; `
      + 'the composition may no longer be load-bearing');
  });

  test('EVERY SCOPE SELECTS EXACTLY ONE CONTRACT BLOCK, over the real seed', async (t) => {
    if (needDb(t)) return;
    resetProjectCatalogue(); resetScopeGroups();
    const cat = await loadProjectCatalogue(via(pool!));
    const groups = await loadScopeGroups(via(pool!));
    assert.ok(groups.size > 0, 'no scopes were loaded; the loop below judges nothing');

    // One probe key per contract block, taken from the catalogue so the test
    // does not hardcode a key name that a reseed could rename — what it pins is
    // the SELECTION, and it asserts the three blocks are distinct first so the
    // probes cannot be the same key by accident.
    const probeOf = (owner: string) => [...(cat.byOwner.get(owner)?.keys() ?? [])][0];
    const probes = { EXECUTION: probeOf('EXECUTION'), SUPPLY_SCOPE: probeOf('SUPPLY_SCOPE'),
                     PROFESSIONAL: probeOf('PROFESSIONAL') };
    assert.equal(new Set(Object.values(probes)).size, 3,
      `the three contract blocks do not have three distinct first keys: ${JSON.stringify(probes)}`);

    const type = [...cat.groupOf.keys()][0];
    assert.ok(type, 'no project types were loaded');
    const expected: Record<string, string> = {
      execution: 'EXECUTION', supply: 'SUPPLY_SCOPE', professional: 'PROFESSIONAL',
    };
    let checked = 0;
    const wrong: string[] = [];
    for (const [scope, group] of groups) {
      const want = expected[group];
      assert.ok(want, `scope ${scope} has group '${group}', which selects no block`);
      checked += 1;
      // Ask for all three probes and see which survives.
      const given: Record<string, unknown> = {};
      for (const k of Object.values(probes)) given[k as string] = 'x';
      const out = filterRequestSpecs(cat, groups, type, scope, given);
      const got = Object.keys(out);
      // The values are junk, so a `choice` probe is dropped on its options and a
      // numeric one on its kind — what matters is that at most the RIGHT key
      // could appear, never another block's.
      const foreign = got.filter((k) => k !== probes[want as keyof typeof probes]);
      if (foreign.length > 0) wrong.push(`${scope}(${group}) -> ${foreign}`);
    }
    assert.equal(checked, groups.size, 'a scope was skipped');
    assert.deepEqual(wrong, [], `these scopes reached another block: ${wrong}`);
  });

  test('NO KEY SPANS A TYPE AND A PSEUDO-GROUP, so the merge arbitrates nothing',
    async (t) => {
      if (needDb(t)) return;
      // Same premise as the property catalogue's, and the same reason to pin it:
      // `compose` keeps the first declaration, which is safe only while nothing
      // is declared twice across that boundary.
      const { rows } = await pool!.query(
        `SELECT key FROM spec_fields WHERE catalogue = 'project'
          GROUP BY key
         HAVING count(*) FILTER (WHERE owner_key IN (SELECT key FROM project_types)) > 0
            AND count(*) FILTER (WHERE owner_key NOT IN (SELECT key FROM project_types)) > 0`);
      assert.deepEqual(rows.map((r) => String(r.key)), [],
        'a key is declared under both a project type and a pseudo-group; decide whose wins');

      // The control: the query shape finds duplicates when there are any.
      const { rows: dup } = await pool!.query(
        `SELECT key FROM spec_fields WHERE catalogue = 'project'
          GROUP BY key HAVING count(*) > 1`);
      assert.ok(dup.length > 0, 'no project key is declared twice at all; this proves nothing');
    });
});
