// منصة مقاولون — 0476: a contractor someone saved leaving the directory, or coming back, tells the savers: a suspension
// (and its end by the clock, through the worker's sweep), a deletion; never the contractor, never whoever acted, never why.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
// Declared in backend/etl/fixtures/known-numbers.txt (0475's test uses them too; this suite runs one file at a time).
const PH = { contractor: '+966552170007', saver: '+966552170008', other: '+966552170012', moderator: '+966552170013' };
const LEFT = 'مقاول محفوظ لم يعد متاحًا', BACK = 'عاد مقاول محفوظ متاحًا';
const LEFT_BODY = 'المقاول "مؤسسة البناء الحديث" الذي حفظته لم يعد ظاهرًا في دليل المقاولين.';
const BACK_BODY = 'المقاول "مؤسسة البناء الحديث" الذي حفظته ظاهر من جديد في دليل المقاولين.';
let db;
const id = {};

/** One transaction as [who] (the door's caller), or in ETL mode. */
const as = async (who, sql, params = [], role = 'user') => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', $1, true)", [role]);
    if (who) await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const cleanup = () => as(null, 'DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)], 'etl');
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); await db.connect(); await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, false) RETURNING id',
      [phone, who === 'contractor' ? 'مؤسسة البناء الحديث' : `حساب ${who}`])).rows[0].id;
  }
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
  // The two savers and the moderator who will act saved the contractor (saved_contractors' CHECK keeps the contractor
  // from saving themself).
  for (const who of ['saver', 'other', 'moderator']) {
    await as(null, 'INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1, $2)', [id[who], id.contractor], 'etl');
  }
});
after(async () => { if (db) await cleanup(); await db?.end(); });

/** What each account was told about the contractor, oldest first, as [title, body]. */
const told = async () => {
  const { rows } = await db.query(
    `SELECT a.phone, n.title, n.body, n.type::text, n.target_type::text, n.by_system, n.actor_id
       FROM notifications n JOIN accounts a ON a.id = n.account_id
      WHERE n.target_id = $1 AND n.title IN ($2, $3) ORDER BY n.created_at, n.id`, [id.contractor, LEFT, BACK]);
  const out = {};
  for (const [who, phone] of Object.entries(PH)) out[who] = rows.filter((r) => r.phone === phone).map((r) => [r.title, r.body]);
  return { out, rows };
};
const age = () => db.query("UPDATE notifications SET created_at = created_at - interval '16 minutes' WHERE target_id = $1", [id.contractor]);
const suspend = (until = "now() + interval '3 days'") => as(id.moderator,
  `UPDATE accounts SET suspended_at = now(), suspended_until = ${until} WHERE id = $1`, [id.contractor]);

describe('0476 a saved contractor leaving the directory, or coming back, tells the savers', () => {
  test('a suspension tells each saver, from the system, opening the contractor; never the contractor, never the moderator who acted', async () => {
    await suspend();
    const { out, rows } = await told();
    assert.deepEqual(out, { contractor: [], saver: [[LEFT, LEFT_BODY]], other: [[LEFT, LEFT_BODY]], moderator: [] });
    for (const r of rows) assert.deepEqual([r.type, r.target_type, r.by_system, r.actor_id], ['system', 'worker', true, null]);
  });

  test('its end by the clock is told when the worker\'s sweep clears it, and a lengthening inside it crosses nothing', async () => {
    await as(id.moderator, "UPDATE accounts SET suspended_until = now() + interval '9 days' WHERE id = $1", [id.contractor]);
    assert.equal((await told()).out.saver.length, 1, 'a suspension made longer was told as a crossing');
    await db.query("UPDATE accounts SET suspended_until = now() - interval '1 minute' WHERE id = $1", [id.contractor]);
    assert.ok(Number((await db.query('SELECT suspension_end_sweep(200) AS n')).rows[0].n) >= 1, 'CONTROL: the sweep cleared it');
    assert.deepEqual((await told()).out.saver, [[LEFT, LEFT_BODY], [BACK, BACK_BODY]]);
    assert.deepEqual((await told()).out.moderator, [[BACK, BACK_BODY]], 'the sweep acts for nobody, so the moderator is a saver like any other');
  });

  test('once a quarter hour per contractor and direction; past it, told again', async () => {
    await suspend();
    assert.equal((await told()).out.saver.filter(([t]) => t === LEFT).length, 1, 'a second leaving in the quarter hour was told');
    await age();
    await as(id.moderator, 'UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [id.contractor]);
    await suspend();
    assert.equal((await told()).out.saver.filter(([t]) => t === LEFT).length, 2, 'CONTROL: past the quarter hour it is told again');
    await as(id.moderator, 'UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [id.contractor]);
  });

  test('a deletion is a leaving, in the same words; the loader\'s history tells nobody', async () => {
    await age();
    const before = (await told()).rows.length;
    await as(null, "UPDATE accounts SET deleted_at = now() WHERE id = $1", [id.contractor], 'etl');
    assert.equal((await told()).rows.length, before, 'the ETL told somebody');
    await as(null, 'UPDATE accounts SET deleted_at = NULL WHERE id = $1', [id.contractor], 'etl');
    // Counted, not read off the last row: the saver's last notice is already a leaving, from the case above.
    const lefts = async () => (await told()).out.saver.filter(([t]) => t === LEFT).length;
    const was = await lefts();
    await as(id.contractor, 'UPDATE accounts SET deleted_at = now() WHERE id = $1', [id.contractor]);
    assert.equal(await lefts(), was + 1, 'a deletion was not told as a leaving');
    const { out } = await told();
    assert.deepEqual(out.saver.at(-1), [LEFT, LEFT_BODY]);
    assert.deepEqual(out.contractor, [], 'the contractor was told of their own leaving');
  });

  test('made a test account (a canary, which the directory hides) is a leaving, and made a real one again a return', async () => {
    await as(null, 'UPDATE accounts SET deleted_at = NULL WHERE id = $1', [id.contractor], 'etl');
    await age();
    const count = async () => (await told()).out.saver.length;
    const was = await count();
    await as(id.moderator, 'UPDATE accounts SET is_canary = true WHERE id = $1', [id.contractor]);
    assert.equal(await count(), was + 1, 'made a canary was not told');
    assert.deepEqual((await told()).out.saver.at(-1), [LEFT, LEFT_BODY]);
    await as(id.moderator, 'UPDATE accounts SET is_canary = false WHERE id = $1', [id.contractor]);
    assert.equal(await count(), was + 2, 'made a real account again was not told');
    assert.deepEqual((await told()).out.saver.at(-1), [BACK, BACK_BODY]);
  });
});
