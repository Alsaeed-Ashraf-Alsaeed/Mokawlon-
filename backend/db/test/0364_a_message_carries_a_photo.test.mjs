// منصة مقاولون — 0364: a message carries one photograph the sender uploaded. The door checks the upload, the row keeps
// the store's key and the upload, one upload is one message, the upload is held for as long as the message is, and the
// sweep's guard names messages. The grants: one writer nobody may call, two doors the app may.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { a: '+966552183640', b: '+966552183641', stranger: '+966552183642' };
let db, app, worker, ro, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await worker.connect(); await ro.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await ro.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_ro');
  await cleanup();
  for (const [k, phone] of Object.entries(PH))
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query("DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); await ro?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const open = async (who, other) => (await asApp(who, 'SELECT conversation_open($1) AS id', [other])).rows[0].id;
/** A `kind` upload of `who`'s, finished unless `done` is false. */
const upload = async (who, kind = 'chat_image', done = true) => (await db.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at)
   VALUES ($1::uuid, $2::upload_kind, 'chat/' || $1::text || '/' || gen_random_uuid() || '.webp', 'image/webp', 64, CASE WHEN $3::boolean THEN now() END) RETURNING id`,
  [who, kind, done])).rows[0].id;
const sendPhoto = async (who, conv, text, up) => (await asApp(who, 'SELECT id FROM message_send_photo($1, $2, $3)', [conv, text, up])).rows[0].id;

describe('0364 a message carries a checked photo', () => {
  test('the door: the row keeps the KEY and the upload, the thread previews a picture, the push is queued, the upload is held', async () => {
    const conv = await open(ids.a, ids.b);
    const up = await upload(ids.a);
    const id = await sendPhoto(ids.a, conv, null, up);
    const row = (await db.query(
      `SELECT m.image_url = u.object_key AS is_key, m.upload_id, m.text, u.held_by FROM messages m JOIN uploads u ON u.id = m.upload_id WHERE m.id = $1`, [id])).rows[0];
    assert.deepEqual([row.is_key, row.upload_id, row.text, Number(row.held_by)], [true, up, '', 1]);
    assert.equal((await db.query('SELECT last_message_text FROM conversations WHERE id = $1', [conv])).rows[0].last_message_text, '📷 صورة');
    assert.equal((await db.query("SELECT count(*) FROM outbox WHERE aggregate = 'message' AND aggregate_id = $1", [id])).rows[0].count, '1');
    // Words beside it are kept, as 0273 keeps them.
    const withWords = await sendPhoto(ids.a, conv, '  الحمام  ', await upload(ids.a));
    assert.equal((await db.query('SELECT text FROM messages WHERE id = $1', [withWords])).rows[0].text, 'الحمام');
  });

  test('refused by name, and nothing written: not signed in, no picture, not a party, another\'s, a public image, unfinished, let go, already sent', async () => {
    const conv = await open(ids.a, ids.b);
    const count = async () => Number((await db.query('SELECT count(*) FROM messages WHERE conversation_id = $1', [conv])).rows[0].count);
    const before = await count();
    const sent = await upload(ids.a);
    await sendPhoto(ids.a, conv, null, sent);
    const letGo = await upload(ids.a);
    await db.query("UPDATE uploads SET detached_at = now() WHERE id = $1", [letGo]);
    const cases = {
      no_picture: [ids.a, null, 'message_required'],
      stranger: [ids.stranger, await upload(ids.stranger), 'conversation_party'],
      anothers: [ids.a, await upload(ids.b), 'unknown_photo'],
      public_image: [ids.a, await upload(ids.a, 'public_image'), 'unknown_photo'],
      unfinished: [ids.a, await upload(ids.a, 'chat_image', false), 'unknown_photo'],
      let_go: [ids.a, letGo, 'unknown_photo'],
      already_sent: [ids.a, sent, 'already_used'],
    };
    for (const [name, [who, up, constraint]] of Object.entries(cases)) {
      assert.equal((await refusalOf(() => sendPhoto(who, conv, null, up))).constraint, constraint, name);
    }
    // Not signed in: no account on the connection.
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true)");
      assert.equal((await refusalOf(() => app.query('SELECT message_send_photo($1, NULL, $2)', [conv, letGo]))).constraint, 'signed_in');
    } finally { await app.query('ROLLBACK'); }
    assert.equal(await count(), before + 1, 'a refusal wrote a message');
  });

  test('0366: a blocked pair is refused as blocked before the picture is looked at, and nothing is written', async () => {
    const conv = await open(ids.a, ids.b);
    const before = Number((await db.query('SELECT count(*) FROM messages WHERE conversation_id = $1', [conv])).rows[0].count);
    // A block belongs to the person who set it (trg_blocks_own): set and lifted as b, or it outlives this test.
    await asApp(ids.b, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ids.b, ids.a]);
    try {
      // A picture that would fail its own check (a public image) is still `blocked`: the block is asked first.
      assert.equal((await refusalOf(async () => sendPhoto(ids.a, conv, null, await upload(ids.a, 'public_image')))).constraint, 'blocked');
      assert.equal((await refusalOf(async () => sendPhoto(ids.a, conv, null, await upload(ids.a)))).constraint, 'blocked');
    } finally {
      const lifted = await asApp(ids.b, 'DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [ids.b, ids.a]);
      assert.equal(lifted.rowCount, 1, 'the block was not lifted');
    }
    assert.equal(Number((await db.query('SELECT count(*) FROM messages WHERE conversation_id = $1', [conv])).rows[0].count), before);
  });

  test('THE GUARD: a message\'s upload is never let go, and the sweep would not list it even if it were (the ninth member)', async () => {
    const conv = await open(ids.a, ids.b);
    const up = await upload(ids.a);
    await sendPhoto(ids.a, conv, null, up);
    assert.equal((await refusalOf(() => db.query("UPDATE uploads SET detached_at = now() WHERE id = $1", [up]))).constraint, 'upload_still_held');
    // The state the counter prevents, built on purpose (held-upload.mjs): the sweep's own list must still skip it.
    await letGoWhileHeld(db, up);
    const listed = new Set((await asWorker('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id));
    assert.equal(listed.has(up), false, 'the sweep lists an upload a message names');
    // CONTROL: the same state with no message is listed.
    const loose = await upload(ids.a);
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [loose]);
    assert.equal(new Set((await asWorker('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id)).has(loose), true);
    await db.query('UPDATE uploads SET detached_at = NULL WHERE id = ANY($1)', [[up]]).catch(() => {});
  });

  test('grants: message_post is nobody\'s; the two doors are the app\'s alone; the app reads upload_id and the read-only role does not; the row stays immutable', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS f, p.prosecdef,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro
         FROM pg_proc p WHERE p.proname IN ('message_post', 'message_send', 'message_send_photo', 'uploads_detached') ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.f, r.prosecdef, r.app, r.worker, r.ro]), [
      ['message_post(uuid,text,text,uuid)', true, false, false, false],
      ['message_send(uuid,text,text)', true, true, false, false],
      ['message_send_photo(uuid,text,uuid)', true, true, false, false],
      ['uploads_detached(integer)', true, false, true, false],
    ]);
    const cols = await db.query(
      `SELECT has_column_privilege('mokawlon_app', 'messages', 'upload_id', 'SELECT') AS app,
              has_column_privilege('mokawlon_ro', 'messages', 'upload_id', 'SELECT') AS ro,
              has_column_privilege('mokawlon_app', 'messages', 'upload_id', 'UPDATE') AS app_update`);
    assert.deepEqual(cols.rows[0], { app: true, ro: false, app_update: false });
    const conv = await open(ids.a, ids.b);
    const id = await sendPhoto(ids.a, conv, null, await upload(ids.a));
    assert.notEqual((await refusalOf(() => db.query('UPDATE messages SET upload_id = NULL WHERE id = $1', [id]))).code, null, 'a message\'s upload was changed');
  });
});
