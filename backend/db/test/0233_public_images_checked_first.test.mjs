// منصة مقاولون — 0233: an unchecked object is never at a public address.
//
// The route decides WHEN the bytes travel; these are the database's half — that a public
// image is signed somewhere private, that completing it is what moves the row to the public
// address, and that the sweep can still find both addresses afterwards.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552170067';
const OTHER = '+966552170068';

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
  await db.query("DELETE FROM rate_limits WHERE scope = 'uploads' AND key = ANY($1)", [[me, other]]);
});
after(async () => {
  await db?.query("DELETE FROM rate_limits WHERE key = ANY($1)", [[me, other]]);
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
const sign = (who, kind, type, bytes = 512) =>
  asApp(who, 'SELECT * FROM upload_sign($1::upload_kind, $2, $3)', [kind, type, bytes]).then((r) => r.rows[0]);
const keysOf = (who, id) => asApp(who, 'SELECT * FROM upload_completing($1)', [id]).then((r) => r.rows[0] ?? null);
const complete = (who, id, bytes, type, url) =>
  asApp(who, 'SELECT * FROM upload_complete($1, $2, $3, $4)', [id, bytes, type, url]).then((r) => r.rows[0]);
const rowOf = async (id) => (await db.query('SELECT * FROM uploads WHERE id = $1', [id])).rows[0];

describe('0233 a public image is checked before it is public', () => {
  test('the signed key is private and the public one is the promise, and only an image has one', async () => {
    const pic = await sign(me, 'public_image', 'image/webp');
    const row = await rowOf(pic.id);
    // What the client PUTs to says whose it is; where it lands says nothing about anybody.
    assert.match(row.object_key, new RegExp(`^incoming/${me}/[0-9a-f-]{36}\\.webp$`));
    assert.match(row.public_key, /^public\/images\/[0-9a-f-]{36}\.webp$/);
    assert.ok(!row.public_key.includes(me), 'the public address must not name the uploader');
    // The same uuid at both addresses, so one signature is one object, however it moves.
    assert.equal(row.object_key.split('/').pop(), row.public_key.split('/').pop());
    for (const [kind, type] of [['verification_doc', 'application/pdf'], ['stage_evidence', 'image/png'], ['chat_image', 'image/webp']]) {
      const priv = await rowOf((await sign(me, kind, type)).id);
      assert.equal(priv.public_key, null, `${kind} is served where it was signed`);
    }
  });

  test('completing is what moves the row to the public address', async () => {
    const pic = await sign(me, 'public_image', 'image/webp', 4096);
    const before = await rowOf(pic.id);
    const url = 'https://files.mokawlon.com/' + before.public_key;
    const done = await complete(me, pic.id, 4096, 'image/webp', url);
    assert.deepEqual([done.outcome, done.url], ['done', url]);
    const after = await rowOf(pic.id);
    assert.equal(after.object_key, before.public_key, 'the row follows the bytes');
    assert.equal(after.public_key, null, 'and stops promising an address it has reached');
    assert.equal(after.public_url, url);
  });

  test('a refusal moves nothing: the row still names the private address', async () => {
    const pic = await sign(me, 'public_image', 'image/webp', 4096);
    const before = await rowOf(pic.id);
    // The store reported a different size, and a different type.
    assert.equal((await complete(me, pic.id, 4097, 'image/webp', 'https://x/y')).outcome, 'mismatch');
    assert.equal((await complete(me, pic.id, 4096, 'image/png', 'https://x/y')).outcome, 'mismatch');
    const after = await rowOf(pic.id);
    assert.deepEqual([after.object_key, after.public_key, after.completed_at],
      [before.object_key, before.public_key, null]);
  });

  test('upload_completing hands the caller what was signed, and hands a stranger nothing', async () => {
    const pic = await sign(me, 'public_image', 'image/jpeg', 777);
    const k = await keysOf(me, pic.id);
    // The API compares these with what the store reports BEFORE it moves anything, so they
    // are part of the answer rather than something a caller re-derives.
    assert.equal(k.outcome, 'ok');
    assert.equal(k.bytes, '777');
    assert.equal(k.content_type, 'image/jpeg');
    assert.equal(k.object_key, pic.object_key);
    assert.match(k.public_key, /^public\/images\//);
    // One answer for a stranger's id and for an id that never existed, and NEITHER carries a
    // key: the charge is the same, so the cheap answer does not say which ids are real.
    const stranger = await keysOf(other, pic.id);
    assert.deepEqual([stranger.outcome, stranger.object_key], ['unknown', null]);
    const nobody = await keysOf(me, '01890a5d-ac96-774b-bcce-b30209a00999');
    assert.deepEqual([nobody.outcome, nobody.object_key], ['unknown', null]);
  });

  test('the sweep can still find both addresses of an unfinished image', async () => {
    const pic = await sign(me, 'public_image', 'image/webp');
    await db.query("UPDATE uploads SET created_at = now() - interval '2 hours' WHERE id = $1", [pic.id]);
    const row = await rowOf(pic.id);
    const stale = (await worker.query('SELECT * FROM uploads_stale(200)')).rows.find((r) => r.id === pic.id);
    assert.ok(stale, 'an abandoned public image is swept');
    // BOTH, because the API can die between the move and the completion: the bytes are then
    // at the public address and the row still names the private one.
    assert.equal(stale.object_key, row.object_key);
    assert.equal(stale.public_key, row.public_key);
    // A completed one is nobody's litter, at either address.
    const done = await sign(me, 'public_image', 'image/webp');
    await complete(me, done.id, 512, 'image/webp', 'https://files.mokawlon.com/x.webp');
    await db.query("UPDATE uploads SET created_at = now() - interval '2 hours' WHERE id = $1", [done.id]);
    assert.ok(!(await worker.query('SELECT * FROM uploads_stale(200)')).rows.some((r) => r.id === done.id));
  });

  test('0234: asking whether it has arrived is charged, and the charge lands before the answer', async () => {
    const pic = await sign(me, 'public_image', 'image/webp');
    const meter = async () => (await db.query(
      "SELECT day_count FROM rate_limits WHERE scope = 'uploads_complete' AND key = $1", [me])).rows[0]?.day_count ?? 0;
    const before = Number(await meter());
    await keysOf(me, pic.id);
    await keysOf(me, '01890a5d-ac96-774b-bcce-b30209a00999');  // an id that is nobody's
    assert.equal(Number(await meter()), before + 2, 'a miss must cost what an answer costs');
    // At the ceiling the door closes, and it closes without saying anything about the id.
    await db.query(`INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, updated_at)
      VALUES ('uploads_complete', $1, now(), 0, (now() AT TIME ZONE 'Asia/Riyadh')::date, 300, now())
      ON CONFLICT (scope, key) DO UPDATE SET day_count = 300,
        day_stamp = (now() AT TIME ZONE 'Asia/Riyadh')::date`, [me]);
    const shut = await keysOf(me, pic.id);
    assert.deepEqual([shut.outcome, shut.object_key, shut.bytes], ['daily_limit', null, null]);
    await db.query("DELETE FROM rate_limits WHERE scope = 'uploads_complete' AND key = $1", [me]);
  });

  test('two rows never aim at one public address', async () => {
    const pic = await sign(me, 'public_image', 'image/webp');
    const row = await rowOf(pic.id);
    const clash = await sign(other, 'public_image', 'image/webp');
    await assert.rejects(
      () => db.query('UPDATE uploads SET public_key = $1 WHERE id = $2', [row.public_key, clash.id]),
      (e) => e.code === '23505');
    // And a private kind may not acquire one at all.
    const doc = await sign(me, 'verification_doc', 'application/pdf');
    await assert.rejects(
      () => db.query('UPDATE uploads SET public_key = $1 WHERE id = $2', ['public/images/x.pdf', doc.id]),
      (e) => e.code === '23514');
  });
});
