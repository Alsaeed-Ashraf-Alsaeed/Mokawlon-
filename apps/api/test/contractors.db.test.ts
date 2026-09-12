// منصة مقاولون — the contractors query, against a real schema.
//
// THIS IS THE ONLY THING HOLDING THE ROUTE TO THE DATABASE. `apps/api` cannot
// import the generated types — two independent walls, see the README — so no
// compiler relates `contractors.ts`'s column names to the columns that exist.
// A migration renaming `about_me` would leave every other test in this package
// green, because they all hand the query a fabricated row.
//
// So this one runs the real SQL against the real view and lets Postgres be the
// judge. It is not a data test: it asserts almost nothing about the CONTENT,
// because a development database has whatever somebody last loaded into it. It
// asserts that the statement is valid, that the columns exist, that the app
// role may read them, and that the shape coming back is the shape the route
// promises.
//
// NO DEFAULT URL. Guessing 55432 reaches whichever container an agent happens
// to be running, which is a trap this repository has already removed once.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { listContractors, type Queryer } from '../src/contractors.ts';

const CONN = process.env.DATABASE_URL ?? '';
let pool: pg.Pool | null = null, why = '';

before(async () => {
  if (!CONN) { why = 'DATABASE_URL is not set'; return; }
  try {
    // As the APP role, never the owner: the owner bypasses row-level security,
    // so a query that works as the owner proves nothing about the one the
    // service will run.
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
  } catch (err) { pool = null; why = (err as Error).message; }
});
after(async () => { await pool?.end(); });

function needDb(t: { skip(reason: string): void }): boolean {
  if (pool) return false;
  console.log(`NO DATABASE — the contractors SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`);
  return true;
}

const db = (): Queryer => ({
  query: async (sql, params = []) => {
    const r = await pool!.query(sql, params as unknown[]);
    return { rows: r.rows as Record<string, unknown>[] };
  },
});

describe('the directory query is valid against the schema it describes', () => {
  test('every column it names exists, and the app role may read them', async (t) => {
    if (needDb(t)) return;
    // Postgres is the assertion. A renamed or removed column is `42703
    // column d.<x> does not exist`, and this is the only test in the package
    // that would see it.
    const page = await listContractors(db(), { limit: 3 });
    assert.ok(Array.isArray(page.items));
    for (const c of page.items) {
      assert.equal(typeof c.id, 'string');
      assert.equal(typeof c.verified, 'boolean');
      assert.equal(typeof c.name, 'string');
    }
  });

  test('both sorts run, and the rating one carries its NULLS LAST', async (t) => {
    if (needDb(t)) return;
    // The two orderings use different columns and different comparison types,
    // so a mistake in one is invisible in the other.
    for (const sort of ['newest', 'rating'] as const) {
      const page = await listContractors(db(), { sort, limit: 3 });
      assert.ok(Array.isArray(page.items), `${sort} did not return a page`);
    }
  });

  test('the cursor predicate is valid SQL for both sorts', async (t) => {
    if (needDb(t)) return;
    // The keyset comparison casts to `numeric` for rating and `timestamptz` for
    // newest. A wrong cast is a runtime error the fake database cannot produce,
    // and it only appears on the SECOND page, which is the page nobody tries.
    const { encodeCursor } = await import('../src/contractors.ts');
    const id = '00000000-0000-7000-8000-000000000001';
    await listContractors(db(), { sort: 'rating', cursor: encodeCursor('rating', '4.5', id) });
    await listContractors(db(), {
      sort: 'newest', cursor: encodeCursor('newest', '2026-01-01T00:00:00.000Z', id) });
    await listContractors(db(), { sort: 'rating', cursor: encodeCursor('rating', null, id) });
  });

  test('every filter is valid SQL, including the trade subquery', async (t) => {
    if (needDb(t)) return;
    await listContractors(db(), { trade: 1, city: 3, verified: true, minRating: 4 });
  });

  test('and the view itself exposes no contact column', async (t) => {
    if (needDb(t)) return;
    // Belt to the shaping's braces, asserted where it is true rather than
    // where it is convenient: if a phone ever appears in this view, this reds
    // before any route has to be careful about it.
    const { rows } = await pool!.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'contractor_directory'
          AND column_name ~ 'phone|email|national|suspend|deleted'`);
    assert.deepEqual(rows, [], 'contractor_directory grew a contact column');
  });
});
