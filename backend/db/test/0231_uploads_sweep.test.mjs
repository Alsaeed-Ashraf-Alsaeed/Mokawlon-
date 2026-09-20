// منصة مقاولون — 0231/0232: a signature nobody finished is swept, and only the worker sweeps it.
//
// The api suite exercises the ORDER (object before row) against a fake store. This one is about
// the doors and the predicate: who may call them, what they refuse to touch, and the index the
// worker's query rides (0232, measured by mokawlon-a0 at 60,000 rows).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552170066';

let db, app, worker, me;
const mk = async (ageMinutes, completed) =>
  (await db.query(
    `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, created_at, completed_at)
     VALUES ($1, 'public_image', 'public/images/' || gen_random_uuid() || '.webp', 'image/webp', 512,
             now() - make_interval(mins => $2), CASE WHEN $3 THEN now() END)
     RETURNING id, object_key`,
    [me, ageMinutes, completed],
  )).rows[0];

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  // The mechanism ran as whom it says: a URL substitution is not a login (measured, batch 5).
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = $1', [ME]);
  me = (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'رافع', true) RETURNING id`, [ME],
  )).rows[0].id;
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = $1', [ME]);
  await db?.end(); await app?.end(); await worker?.end();
});

const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try {
    await worker.query("SELECT set_config('app.role', 'system', true)");
    const r = await worker.query(sql, params);
    await worker.query('COMMIT');
    return r;
  } catch (e) { await worker.query('ROLLBACK'); throw e; }
};
const stale = (limit = 200) => asWorker('SELECT * FROM uploads_stale($1)', [limit]).then((r) => r.rows);
const forget = (id) => asWorker('SELECT upload_forget($1) AS n', [id]).then((r) => r.rows[0].n);

describe('0231 the uploads sweep', () => {
  test('an hour of grace, and a completed upload is nobody\'s litter', async () => {
    const old = await mk(90, false);
    const fresh = await mk(5, false);
    const done = await mk(90, true);
    const ids = (await stale()).map((r) => r.id);
    assert.ok(ids.includes(old.id), 'an abandoned signature past the hour is swept');
    assert.ok(!ids.includes(fresh.id), 'five minutes on a mobile network is not abandoned');
    assert.ok(!ids.includes(done.id), 'a completed upload is somebody\'s photo');
    // The key comes back with the id, because the object is deleted first and the row second.
    assert.equal((await stale()).find((r) => r.id === old.id).object_key, old.object_key);
  });

  test('the list is bounded and ordered oldest first, so a batch boundary neither skips nor repeats', async () => {
    const rows = await stale(1);
    assert.equal(rows.length, 1);
    const all = await stale();
    const ages = await db.query(
      'SELECT id, created_at FROM uploads WHERE id = ANY($1) ORDER BY created_at, id', [all.map((r) => r.id)]);
    assert.deepEqual(all.map((r) => r.id), ages.rows.map((r) => r.id));
  });

  test('upload_forget removes an abandoned row only, and answers how many', async () => {
    const old = await mk(90, false);
    const done = await mk(90, true);
    assert.equal(await forget(old.id), 1);
    assert.equal(await forget(old.id), 0, 'twice over the same row is not an error: the sweep may run twice');
    assert.equal(await forget(done.id), 0, 'a completed upload survives the sweep');
    assert.equal((await db.query('SELECT 1 FROM uploads WHERE id = $1', [done.id])).rowCount, 1);
    await assert.rejects(() => forget(null), (e) => e.code === '22023');
  });

  test('the app role is refused at the GRANT, and no claimed role gets it past', async () => {
    const doors = ['SELECT * FROM uploads_stale(10)', "SELECT upload_forget('01890a5d-ac96-774b-bcce-b30209a00999')"];
    // WHICH LAYER refuses, pinned at the PRIVILEGE rather than at the wording (mokawlon-a0,
    // 19a): both layers raise 42501, so the code cannot tell them apart — but a message is a
    // locale- and version-dependent string PostgreSQL translates and may reword, and the
    // catalogue is not. The in-body `app_is_system()` is a SECOND layer with no behavioural
    // shadow today: every login that can execute these IS system, so removing it reds nothing.
    // That is disclosed in 0233 beside the guard itself, with what would give it a shadow.
    for (const fn of ['uploads_stale(int)', 'upload_forget(uuid)']) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', ['mokawlon_app', fn, 'EXECUTE'])).rows[0].v,
        false, `the app holds EXECUTE on ${fn}, so the grant is not the layer refusing it`);
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', ['mokawlon_worker', fn, 'EXECUTE'])).rows[0].v,
        true, `the worker cannot execute ${fn}`);
    }
    for (const claimed of ['user', 'system', 'moderator']) {
      for (const sql of doors) {
        await app.query('BEGIN');
        await app.query("SELECT set_config('app.role', $1, true)", [claimed]);
        await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
        await assert.rejects(() => app.query(sql), (e) => e.code === '42501',
          `the app is refused while it claims ${claimed}: ${sql}`);
        await app.query('ROLLBACK');
      }
    }
    // And the worker needs no claim at all: `app_is_system()` reads session_user, not a setting.
    assert.ok(Array.isArray((await worker.query('SELECT * FROM uploads_stale(10)')).rows));
  });

  test('0232: the sweep\'s query rides a partial index over the unfinished rows only', async () => {
    const ix = (await db.query(`SELECT indexdef FROM pg_indexes WHERE indexname = 'uploads_unfinished'`)).rows[0];
    assert.ok(ix, 'the index 0232 creates is on this database');
    // The predicate is what keeps it small while the table grows for ever, and the trailing id
    // is what makes the keyset boundary safe. Both are properties, not spellings.
    assert.match(ix.indexdef, /\(created_at, id\)/);
    assert.match(ix.indexdef, /WHERE \(completed_at IS NULL\)/);
  });
});
