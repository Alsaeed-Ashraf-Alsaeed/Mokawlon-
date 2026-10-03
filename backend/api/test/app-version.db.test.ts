// منصة مقاولون — S1 against the real table.
//
// The unit suite covers the withholding rule and the shape. What it cannot cover
// is that the query reads a table with the columns and the platform values it
// names — `platform` is an enum, so a value this module spells wrong is a runtime
// error the fake will never produce, and the two spellings live in different
// files.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { appVersion } from '../../core/src/app-version.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let client: pg.Client | null = null, why = '';

const via = (c: pg.Client) => ({
  query: async (sql: string, params: readonly unknown[] = []) =>
    ({ rows: (await c.query(sql, params as unknown[])).rows as Record<string, unknown>[] }),
});

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
    return;
  }
  try {
    client = new pg.Client({ connectionString: CONN });
    await client.connect();
    await client.query('SELECT 1');
  } catch (err) {
    client = null; why = describeRejection(err);
    throw new Error(`DATABASE_URL names a database and it could not be reached (${why})`);
  }
  await client.query('BEGIN');
  await client.query("SET LOCAL app.role = 'etl'");
});
after(async () => { if (client) { try { await client.query('ROLLBACK'); } finally { await client.end(); } } });

function needDb(t: { skip(reason: string): void }): boolean {
  if (client) return false;
  console.log(`NO DATABASE — S1 SQL is NOT checked (${why})`);
  t.skip(`no database: ${why}`); return true;
}

/**
 * Put a platform's row where this file needs it, and refuse to do nothing.
 *
 * THIS FILE USED TO `UPDATE app_version … WHERE platform = 'ios'` AND ASSUME THE
 * SEEDED ROW WAS THERE. `ci.yml` runs one database through `backend/db`'s suite
 * before `backend/api`'s, and two files there — `0020_identity.test.mjs:44` and
 * `0175_account_deletion.test.mjs:26` — run `TRUNCATE accounts … CASCADE`, which
 * reaches `app_version` through `updated_by`. CASCADE truncates every
 * referencing table whatever its ON DELETE action, so `ON DELETE SET NULL` does
 * not protect the rows, and `0170_config.sql` warns about exactly this beside
 * its own INSERT.
 *
 * IT WOULD NOT HAVE GONE RED IN CI, and the reason is worse than if it had.
 * `mokawlon-2f` first reported it as a live CI failure and then corrected
 * themselves; I reproduced the correction. Three OTHER files insert into
 * `app_version` for their own fixtures and leave the rows behind — measured,
 * each starting from an empty table:
 *
 *     0020_identity           leaves 0 rows
 *     0175_account_deletion   leaves 0 rows
 *     0170_config             leaves 3
 *     0190_rls                leaves 3
 *     as-the-app-role         leaves 3
 *
 * `backend/db`'s test script pins `--test-concurrency=1`, so the order is fixed
 * and `0190_rls` runs after `0175_account_deletion`: the last word always
 * belongs to a file that recreates the rows. So this test was passing on another
 * file's leftovers, DETERMINISTICALLY, and CI could never have surfaced it. It
 * bites only someone running a single file — which is how it was found.
 *
 * That is the argument for "own your rows" rather than "beware TRUNCATE":
 * beware-truncate implies the danger is visible, and this one is invisible
 * precisely because the suite hides it.
 *
 * AND THE RED IT PRODUCED POINTED AT THE WRONG THING, which is why this is a
 * helper rather than a one-line fix. An UPDATE matching nothing raises nothing,
 * so the fixture could not tell "I set it to 34" from "there was no row to set"
 * — and the constraint test then failed with "the wall-with-no-door write was
 * accepted", which reads as the safety constraint this file exists to pin NOT
 * BEING ENFORCED. It is enforced; the write touched no row. A reader would have
 * gone looking for a missing CHECK that is there. (`mokawlon-2f` found it by
 * running CI's order and bisecting which files truncate.)
 *
 * So: INSERT … ON CONFLICT, which does not care what any other file truncated,
 * plus an assertion on `rowCount` so a fixture that does nothing reds AS A
 * FIXTURE. My pre-push hook did not catch it because it runs only the
 * `contractors` db file from this package, not this one.
 */
const setPlatform = async (platform: string, minBuild: number, url: string) => {
  const res = await client!.query(
    `INSERT INTO app_version (platform, min_build, update_url)
     VALUES ($1::device_platform, $2, $3)
     ON CONFLICT (platform) DO UPDATE
        SET min_build = excluded.min_build, update_url = excluded.update_url`,
    [platform, minBuild, url]);
  assert.equal(res.rowCount, 1,
    `the fixture for '${platform}' wrote ${res.rowCount} rows, so this test asserts nothing`);
};

describe('S1 reads the table it names', () => {
  test('THE PLATFORM LITERALS MATCH THE ENUM, which a fake can never check', async (t) => {
    if (needDb(t)) return;
    // `platform` is an enum. A literal this module spells wrong is 22P02 at
    // runtime and invisible to the unit suite, and the two spellings sit in
    // different files with nothing joining them.
    // The type is `device_platform`, not `platform` — the first draft of this
    // test guessed the latter from the column name and got 42704, which is the
    // whole reason a literal spelled in one file and checked in another needs a
    // test that runs against the catalogue rather than against a guess.
    const { rows } = await client!.query(
      `SELECT unnest(enum_range(NULL::device_platform))::text AS v`);
    const values = rows.map((r) => r.v as string);
    for (const named of ['ios', 'android']) {
      assert.ok(values.includes(named),
        `this module queries platform = '${named}' and the enum holds ${values.join(', ')}`);
    }
    // The query runs at all, which is the other half of the same check.
    await appVersion(via(client!));
  });

  test('the seeded rows come back as the gate reads them', async (t) => {
    if (needDb(t)) return;
    await setPlatform('ios', 34, 'https://apps.apple.com/sa/app/x/id1');
    await setPlatform('android', 31, 'https://play.google.com/store/apps/details?id=x');
    const c = await appVersion(via(client!));
    assert.equal(c.minBuildIos, 34);
    assert.equal(c.minBuildAndroid, 31, 'the two platforms were not read separately');
    assert.match(c.updateUrlIos, /apps\.apple\.com/);
    assert.match(c.updateUrlAndroid, /play\.google\.com/);
  });

  test('A GATE WITH NO DOOR CANNOT BE STORED, and the constraint is pinned', async (t) => {
    if (needDb(t)) return;
    // `SECURITY.md:85-89`: raise `minBuildIos` before setting `updateUrlIos` and
    // "every iPhone user is walled out of the app with a button that sends them
    // to a store they cannot install from." The API used to guard that state.
    // The DATABASE already refuses it, so the guard was unreachable code whose
    // tests passed because a fake can produce a row Postgres will not. The guard
    // is gone; this is what stands in its place.
    //
    // Both halves: the constraint reads what it must read, AND the write it
    // forbids is actually forbidden. Either alone is weaker — a pin on the text
    // does not prove it is enforced, and a refused write does not say WHICH rule
    // refused it.
    const { rows } = await client!.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conrelid = 'app_version'::regclass AND conname = 'app_version_check'`);
    assert.equal(rows.length, 1,
      'app_version_check is gone; a build number with no update URL can now be stored');
    assert.equal(rows[0].def, "CHECK (((min_build = 0) OR (update_url <> ''::text)))",
      'the constraint no longer says what the API stopped guarding');

    // THE ROW MUST EXIST FOR THE PROBE TO PROBE ANYTHING. An UPDATE against an
    // empty table is accepted because it matches nothing, and the assertion below
    // then says the CHECK is absent.
    await setPlatform('ios', 0, 'https://apps.apple.com/sa/app/x/id1');
    await client!.query('SAVEPOINT probe');
    let code: string | undefined;
    try {
      await client!.query(
        `UPDATE app_version SET min_build = 34, update_url = '' WHERE platform = 'ios'`);
    } catch (err) {
      code = (err as { code?: string }).code;
    } finally {
      await client!.query('ROLLBACK TO SAVEPOINT probe');
      await client!.query('RELEASE SAVEPOINT probe');
    }
    assert.equal(code, '23514',
      `the wall-with-no-door write was accepted (SQLSTATE ${code ?? 'none'})`);
  });

  test('and update_url is NOT NULL, so there is no third spelling of "unset"', async (t) => {
    if (needDb(t)) return;
    // A nullable column would give "not set" two spellings and the constraint
    // covers only one — `NULL <> ''` is NULL, not false, so the CHECK would pass.
    const { rows } = await client!.query(
      `SELECT is_nullable FROM information_schema.columns
        WHERE table_name = 'app_version' AND column_name = 'update_url'`);
    assert.equal(rows[0].is_nullable, 'NO',
      'update_url became nullable, and NULL <> \'\' is NULL — the CHECK would admit it');
  });

  test('the app role can read it, which is the role that will', async (t) => {
    if (needDb(t)) return;
    const { rows } = await client!.query(
      `SELECT count(*)::int AS n FROM information_schema.role_table_grants
        WHERE table_name = 'app_version' AND grantee = 'mokawlon_app'
          AND privilege_type = 'SELECT'`);
    assert.equal(rows[0].n, 1,
      'mokawlon_app cannot SELECT app_version, so every launch check would 500');
  });
});
