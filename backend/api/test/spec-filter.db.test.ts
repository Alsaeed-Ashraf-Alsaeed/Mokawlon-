// منصة مقاولون — `readCatalogue` against the real schema, one test per branch.
//
// Its two statements interpolate a TABLE and a COLUMN, because identifiers
// cannot be parameters. A wrong one is a 42P01 or a 42703 that no fake can
// produce — a fake answers any table name — and no typecheck can see, since the
// column is a string. That is the class only a real schema catches.
//
// It was caught before this file, incidentally: G5, H3 and D2's db tests each
// call it on the way to a detail page, and mutating each branch's column turned
// each of them red. This makes the coverage a property rather than a
// coincidence of three call paths. And it is per branch on purpose — the table
// and the column differ per catalogue, so one bad branch is invisible while the
// others pass. (`mokawlon-2f`.)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { readCatalogue } from '../../core/src/spec-filter.ts';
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
  console.log(`NO DATABASE — the catalogue statements are NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

const via = (c: pg.Pool) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

// The three the callers pass, written out rather than imported: a test that
// read them from the callers would agree with any change the callers made.
const BRANCHES = [
  { catalogue: 'property', typesTable: 'property_types', groupColumn: 'group_key' },
  { catalogue: 'listing', typesTable: 'listing_types', groupColumn: 'group_key' },
  { catalogue: 'project', typesTable: 'project_types', groupColumn: 'family_key' },
] as const;

describe('readCatalogue runs against the schema, on every branch', () => {
  for (const b of BRANCHES) {
    test(`${b.catalogue}: every type in ${b.typesTable} arrives, each with a real ${b.groupColumn}`, async (t) => {
      if (needDb(t)) return;
      const cat = await readCatalogue(via(pool!), b.catalogue, b.typesTable, b.groupColumn);

      // The count comes from a statement that does not share the one under test.
      const expected = Number((await pool!.query(`SELECT count(*) AS n FROM ${b.typesTable}`)).rows[0].n);
      assert.ok(expected > 0, `${b.typesTable} is empty, so this branch proves nothing — are the reference seeds loaded?`);
      assert.equal(cat.groupOf.size, expected,
        `readCatalogue returned ${cat.groupOf.size} types; ${b.typesTable} holds ${expected}`);

      // The shape the first version got wrong: reading the group through an alias
      // turned every group into the STRING 'undefined'. Real rows are the only
      // thing that shows it, which is this file's reason to exist.
      const hollow = [...cat.groupOf].filter(([, g]) => g === 'undefined' || g === 'null' || g === '');
      assert.deepEqual(hollow, [], `types whose ${b.groupColumn} did not arrive as a value`);

      assert.ok(cat.byOwner.size > 0, `no spec fields at all for the '${b.catalogue}' catalogue`);
    });
  }
});
