// منصة مقاولون — what a test file that registers accounts through A3 needs since A3 records the acceptance of the
// terms and the privacy policy (owner, 22 October 2026): published versions to accept, and a way to remove an
// account that has accepted them.
//
// THE FILE OWNS ITS ROW. `app_config` hangs off `accounts` through `updated_by`, so a `TRUNCATE accounts … CASCADE`
// in `backend/db`'s suite, which runs first on the same database, can leave no 'legal' row at all
// (app-version.db.test.ts tells how that once passed on another file's leftovers). So the row is put in place for
// the file's run, and put back as it was found afterwards, or removed when there was none.
//
// AND AN ACCEPTANCE IS A RECORD. `account_consents` is append-only to everyone but the ETL, and its reference to
// the account refuses the account's delete (0170), so a file clears the acceptances as the ETL first.
import assert from 'node:assert/strict';
import type pg from 'pg';

/** The versions a file publishes for its run: not the real texts' fingerprints, so nothing passes by matching them. */
export const LEGAL = { terms: 'terms-a1b2c3d4e5f6', privacy: 'privacy-a1b2c3d4e5f6' } as const;

/** Publishes LEGAL; answers what puts the row back as it was found. */
export async function publishLegal(owner: pg.Client): Promise<() => Promise<void>> {
  const found = (await owner.query("SELECT value FROM app_config WHERE key = 'legal'")).rows[0]?.value ?? null;
  const put = await owner.query(
    `INSERT INTO app_config (key, value, note) VALUES ('legal', $1, 'published by a test file for its run')
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`, [LEGAL]);
  assert.equal(put.rowCount, 1, 'the legal versions were not published, so every registration below would be refused');
  return async () => {
    if (found === null) await owner.query("DELETE FROM app_config WHERE key = 'legal'");
    else await owner.query("UPDATE app_config SET value = $1 WHERE key = 'legal'", [found]);
  };
}

/** Removes the accounts on these numbers, and their acceptances first, as the ETL. */
export async function removeAccounts(owner: pg.Client, phones: readonly string[]): Promise<void> {
  await owner.query('BEGIN');
  try {
    await owner.query("SELECT set_config('app.role', 'etl', true)");
    await owner.query(
      'DELETE FROM account_consents WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [phones]);
    await owner.query('DELETE FROM accounts WHERE phone = ANY($1)', [phones]);
    await owner.query('COMMIT');
  } catch (err) {
    await owner.query('ROLLBACK');
    throw err;
  }
}
