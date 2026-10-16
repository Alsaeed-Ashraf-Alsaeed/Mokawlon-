// منصة مقاولون — 0235: your picture is one you uploaded, and the one it replaces is let go.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552170070';
const OTHER = '+966552170071';

let db, app, worker, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[ME, OTHER]]);
  me = (await db.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'رافع', true) RETURNING id`, [ME])).rows[0].id;
  other = (await db.query(`INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'آخر', true) RETURNING id`, [OTHER])).rows[0].id;
  await db.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, other]]);
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, other]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[ME, OTHER]]);
  await db?.end(); await app?.end(); await worker?.end();
});

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** A picture that has been through U1 and U2: signed, moved, and completed (0233). */
const picture = async (who, kind = 'public_image', type = 'image/webp') => {
  const s = (await asApp(who, 'SELECT * FROM upload_sign($1::upload_kind, $2, 512)', [kind, type])).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const url = row.public_key === null ? null : 'https://files.mokawlon.com/' + row.public_key;
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)', [s.id, type, url])).rows[0];
  assert.equal(done.outcome, 'done', 'the fixture never became a finished upload, so this measures nothing');
  return { id: s.id, url: done.url };
};
const setPhoto = (who, id) => asApp(who, 'SELECT * FROM account_photo_set($1)', [id]).then((r) => r.rows[0]);
const photoOf = async (who) => (await db.query(
  'SELECT image_url, photo_upload_id FROM accounts WHERE id = $1', [who])).rows[0];
const detachedAt = async (id) => (await db.query('SELECT detached_at FROM uploads WHERE id = $1', [id])).rows[0]?.detached_at ?? null;

describe('0235 the profile picture', () => {
  test('a finished upload of your own becomes your picture, at the address the store serves', async () => {
    const pic = await picture(me);
    const out = await setPhoto(me, pic.id);
    assert.deepEqual([out.outcome, out.url], ['done', pic.url]);
    const row = await photoOf(me);
    assert.deepEqual([row.image_url, row.photo_upload_id], [pic.url, pic.id]);
    // Setting the one you already have changes nothing and lets go of nothing.
    assert.equal((await setPhoto(me, pic.id)).outcome, 'done');
    assert.equal(await detachedAt(pic.id), null, 'the picture in use was detached');
  });

  test('replacing it lets the old one go, and clearing lets the current one go', async () => {
    const first = await picture(me);
    const second = await picture(me);
    await setPhoto(me, first.id);
    await setPhoto(me, second.id);
    assert.ok(await detachedAt(first.id), 'the replaced picture is still nobody\'s to sweep');
    assert.equal(await detachedAt(second.id), null);
    assert.equal((await photoOf(me)).image_url, second.url);
    // And off entirely.
    assert.equal((await asApp(me, 'SELECT account_photo_clear() AS o')).rows[0].o, 'done');
    const row = await photoOf(me);
    assert.deepEqual([row.image_url, row.photo_upload_id], ['', null]);
    assert.ok(await detachedAt(second.id));
    // Clearing again is not an error, and there is nothing left to let go of.
    assert.equal((await asApp(me, 'SELECT account_photo_clear() AS o')).rows[0].o, 'done');
  });

  test('somebody else\'s upload, an unfinished one, a document, and an id that never existed', async () => {
    const theirs = await picture(other);
    assert.equal((await setPhoto(me, theirs.id)).outcome, 'unknown', 'another account\'s picture');
    assert.equal((await setPhoto(me, '01890a5d-ac96-774b-bcce-b30209a00999')).outcome, 'unknown');
    // Theirs but not yet confirmed by the store: a DIFFERENT answer, because it is about
    // their own upload and the remedy is to finish U2.
    const unfinished = (await asApp(me, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
    assert.equal((await setPhoto(me, unfinished.id)).outcome, 'not_ready');
    // A document is not a picture, and saying `unknown` rather than `not_ready` keeps the
    // kinds from being probed through this door.
    const doc = await picture(me, 'verification_doc', 'application/pdf');
    assert.equal((await setPhoto(me, doc.id)).outcome, 'unknown');
    // A detached one is spent: it cannot be brought back after the sweep has been told to
    // remove its object.
    const spent = await picture(me);
    await setPhoto(me, spent.id);
    await asApp(me, 'SELECT account_photo_clear()');
    assert.equal((await setPhoto(me, spent.id)).outcome, 'unknown');
    await assert.rejects(() => setPhoto(me, null), (e) => e.code === '22023');
    // Their picture is untouched by any of that.
    assert.equal((await photoOf(other)).image_url, '');
  });

  test('the app cannot write the picture in a grant, only through the door', async () => {
    // THE LOCK IS THE LAYER (0235): validating the column would leave a handler bug able to
    // set it; taking the privilege away means the app role cannot name it at all.
    for (const col of ['image_url', 'photo_upload_id']) {
      assert.equal(
        (await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS v',
          ['mokawlon_app', 'accounts', col, 'UPDATE'])).rows[0].v,
        false, `the app may still UPDATE accounts.${col}`);
    }
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
    await assert.rejects(
      () => app.query("UPDATE accounts SET image_url = 'https://elsewhere.example/tracker.gif' WHERE id = $1", [me]),
      (e) => e.code === '42501');
    await app.query('ROLLBACK');
    // AND THE RESTATEMENT DID NOT HAND BACK THE INSERT. `app_lock_cols` grants every column
    // it did not lock, at INSERT as well as UPDATE, so calling it again undid the table-level
    // REVOKE that 0020 does on the next line — the app could make an ACCOUNT, and nothing
    // about a picture would have looked wrong. Caught by the app_write_surface declaration
    // (0180) when this migration was written; pinned here, where the call is.
    assert.equal(
      (await db.query("SELECT has_table_privilege('mokawlon_app', 'accounts', 'INSERT') AS v")).rows[0].v,
      false, 'the app can make an account again: app_lock_cols re-granted INSERT');
    // Of any column, by any grant or inherited membership: `column_privileges` read for the app by
    // name dropped PUBLIC's and an inherited one (LB-6g).
    assert.equal(
      (await db.query("SELECT has_any_column_privilege('mokawlon_app', 'accounts', 'INSERT') AS v")).rows[0].v,
      false, 'a COLUMN-level INSERT survived, which the table-level question cannot see');
    // And the columns it MUST still be able to write are untouched by the restatement.
    for (const col of ['name', 'about_me', 'city_id', 'locale']) {
      assert.equal(
        (await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS v',
          ['mokawlon_app', 'accounts', col, 'UPDATE'])).rows[0].v,
        true, `the lock took accounts.${col} with it — app_lock_cols is a subtraction helper`);
    }
  });

  test('the sweep sees a let-go picture an hour later, and never one in use', async () => {
    const live = await picture(me);
    const gone = await picture(me);
    await setPhoto(me, gone.id);
    await setPhoto(me, live.id);            // `gone` is now detached
    const list = async () => (await worker.query('SELECT * FROM uploads_detached(200)')).rows.map((r) => r.id);
    assert.ok(!(await list()).includes(gone.id), 'an hour of grace: a page somebody has open still shows it');
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [gone.id]);
    const rows = (await worker.query('SELECT * FROM uploads_detached(200)')).rows;
    const row = rows.find((r) => r.id === gone.id);
    assert.ok(row, 'a picture let go two hours ago is still being served');
    // The object_key is where the bytes ARE: a completed public image was already moved to
    // the public address (0233), so there is no second place to look.
    assert.match(row.object_key, /^public\/images\//);
    assert.ok(!(await list()).includes(live.id), 'the picture in use was swept');
    // 0236: and a row something still POINTS AT is off the list even when it is detached.
    // Through the doors that cannot happen — both writers move the account's column and only then
    // offer the old picture for release — and since 0304 the data refuses it outright
    // (`uploads_held_stays`). So this is built past the invariant (`letGoWhileHeld`), to prove the
    // guard behind it: the sweep refuses it rather than deleting an object an account names.
    await letGoWhileHeld(db, live.id);
    assert.ok(!(await list()).includes(live.id),
      'a detached row an account still points at was swept: its image_url now names a deleted object');
    await db.query('UPDATE uploads SET detached_at = NULL WHERE id = $1', [live.id]);
    // And `upload_forget` removes it, while refusing the one still in use.
    assert.equal((await worker.query('SELECT upload_forget($1) AS n', [gone.id])).rows[0].n, 1);
    assert.equal((await worker.query('SELECT upload_forget($1) AS n', [live.id])).rows[0].n, 0);
    assert.equal((await photoOf(me)).photo_upload_id, live.id, 'the account lost its picture with the sweep');
  });

  test('the doors answer to the right roles and to nobody else', async () => {
    for (const [role, fn, may] of [
      ['mokawlon_app', 'account_photo_set(uuid)', true], ['mokawlon_worker', 'account_photo_set(uuid)', false],
      ['mokawlon_app', 'account_photo_clear()', true], ['mokawlon_ro', 'account_photo_clear()', false],
      ['mokawlon_worker', 'uploads_detached(int)', true], ['mokawlon_app', 'uploads_detached(int)', false],
      ['mokawlon_worker', 'upload_forget(uuid)', true], ['mokawlon_app', 'upload_forget(uuid)', false],
    ]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, fn, 'EXECUTE'])).rows[0].v,
        may, `${role} EXECUTE on ${fn}`);
    }
  });
});
