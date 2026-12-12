// منصة مقاولون — 0580 (legal issue 29-a): «أقر بأن عمري 18 سنة أو أكثر» at sign-up, recorded.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   * only the app calls the door, and nobody writes the column directly;
//   * a guest and a deleted account are refused; the first date is kept, a second call moves nothing;
//   * the copy of one's data carries the statement beside the consents, and is 0578's body with that one field added;
//   * an account from before the line has none, and its copy says so (null), never a date it did not give.
import { test, before, beforeEach, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const role = (r) => OWNER_URL.replace('mokawlon_owner', r);
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const FILE = '0580_a_person_states_they_are_eighteen_or_older_at_sign_up.sql';
// Declared in backend/etl/fixtures/known-numbers.txt.
const ADULT = '+966552185821', GONE = '+966552185822';
const PHONES = [ADULT, GONE];

let db, app;

/** One call as the app, signed in as `who` (or a guest), in its own transaction. */
async function asApp(who, sql, params = []) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
    if (who) await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r.rows[0];
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
async function asEtl(fn) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await fn();
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => asEtl(async () => {
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
});
const account = async (phone, name) =>
  (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
const stated = async (id) => (await db.query('SELECT adult_declared_at AS at FROM accounts WHERE id = $1', [id])).rows[0].at;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: role('mokawlon_app') });
  await db.connect(); await app.connect();
  await cleanup();
});
beforeEach(cleanup);
after(async () => {
  await cleanup();
  await db.end(); await app.end();
});

describe('0580 the statement', () => {
  test('only the app calls the door, and nobody writes the column directly', async () => {
    const { rows } = await db.query(
      `SELECT r AS role, has_function_privilege(r, 'account_declare_adult()', 'EXECUTE') AS run,
              has_column_privilege(r, 'accounts', 'adult_declared_at', 'UPDATE') AS write,
              has_column_privilege(r, 'accounts', 'adult_declared_at', 'INSERT') AS put
         FROM unnest(ARRAY['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker']) r ORDER BY r`);
    assert.deepEqual(rows, [
      { role: 'mokawlon_app', run: true, write: false, put: false },
      { role: 'mokawlon_ro', run: false, write: false, put: false },
      { role: 'mokawlon_worker', run: false, write: false, put: false },
    ]);
    const { rows: [p] } = await db.query(
      "SELECT has_function_privilege('public', 'account_declare_adult()', 'EXECUTE') AS anyone");
    assert.equal(p.anyone, false);
  });

  test('a guest is refused; a deleted account is refused and keeps no date', async () => {
    await assert.rejects(asApp(null, 'SELECT account_declare_adult() AS at'), /a statement belongs to a signed-in account/);
    const g = await account(GONE, 'سيُحذف');
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [g]);
    await assert.rejects(asApp(g, 'SELECT account_declare_adult() AS at'), /a deleted account states nothing/);
    assert.equal(await stated(g), null);
  });

  test('the first date is kept: a second statement moves nothing', async () => {
    const a = await account(ADULT, 'بالغ');
    assert.equal(await stated(a), null, 'an account from before the line has none');
    const first = (await asApp(a, 'SELECT account_declare_adult() AS at')).at;
    assert.ok(first instanceof Date);
    assert.deepEqual(await stated(a), first);
    await db.query("UPDATE accounts SET adult_declared_at = adult_declared_at - interval '1 day' WHERE id = $1", [a]);
    const kept = await stated(a);
    const again = (await asApp(a, 'SELECT account_declare_adult() AS at')).at;
    assert.deepEqual(again, kept, 'the door answers the date it keeps');
    assert.deepEqual(await stated(a), kept, 'and keeps the first one');
  });

  test('the copy carries the statement beside the consents, and null for an account from before the line', async () => {
    const a = await account(ADULT, 'بالغ');
    const before = (await asApp(a, 'SELECT account_data_copy() AS r')).r;
    assert.equal(before.outcome, 'ok');
    assert.ok('adult_declared_at' in before.copy.account, 'the field is there');
    assert.equal(before.copy.account.adult_declared_at, null, 'never a date it did not give');
    await asApp(a, 'SELECT account_declare_adult() AS at');
    await db.query("UPDATE data_requests SET requested_at = requested_at - interval '1 hour' WHERE account_id = $1", [a]);
    const after = (await asApp(a, 'SELECT account_data_copy() AS r')).r;
    assert.equal(after.outcome, 'ok');
    assert.equal(new Date(after.copy.account.adult_declared_at).getTime(), (await stated(a)).getTime());
  });
});

// ---- the restatement --------------------------------------------------------------------------------------------------------------
const bodies = (f, name) => {
  const sql = readFileSync(join(MIGRATIONS, f), 'utf8');
  const out = [];
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    const start = m.index + open.index + open[0].length;
    out.push(sql.slice(start, sql.indexOf(open[1], start)));
  }
  return out;
};
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) {
    const found = bodies(f, name);
    if (found.length) return { file: f, body: found.at(-1) };
  }
  return null;
};

describe('0580 the copy is restated with one field added and nothing else', () => {
  test('the migration defines the door and the copy, once each', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
    assert.deepEqual(defined, ['account_declare_adult', 'account_data_copy']);
  });

  test('account_data_copy: the previous body plus the statement, and the database holds the last migration\'s', async () => {
    const earlier = lastDefinition('account_data_copy', FILES.filter((f) => f < FILE));
    const from = "'privacy_version', a.privacy_version, 'privacy_accepted_at', a.privacy_accepted_at,";
    assert.equal(earlier.body.split(from).length - 1, 1, `the consents line is in ${earlier.file}'s body once`);
    const want = earlier.body.replace(from, `${from} 'adult_declared_at', a.adult_declared_at,`);
    const mine = bodies(FILE, 'account_data_copy');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], want, `${FILE}'s copy is not ${earlier.file}'s plus the statement`);
    const last = lastDefinition('account_data_copy', FILES);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'account_data_copy' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].prosrc, last.body, `the installed copy is not the last migration's (${last.file})`);
  });
});
