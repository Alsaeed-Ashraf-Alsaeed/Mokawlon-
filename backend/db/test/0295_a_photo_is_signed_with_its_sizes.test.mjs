// منصة مقاولون — 0295: a photo is signed with its sizes. The door's outcomes and its meter, the
// table's own rule, completion compared size by size, what the sweeps say, and the grants of the
// five functions this migration dropped and created again.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = '+966552180156';
let db, app, worker, me;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
  me = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مصوّر', true) RETURNING id", [PH])).rows[0].id;
});
async function cleanup() {
  await db.query("DELETE FROM rate_limits WHERE scope IN ('uploads', 'uploads_complete') AND key IN (SELECT id::text FROM accounts WHERE phone = $1)", [PH]);
  await db.query('DELETE FROM accounts WHERE phone = $1', [PH]);
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

const asApp = async (sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [me]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};
const signed = async (kind, type, bytes, medium = null, small = null) =>
  (await asApp('SELECT outcome, id, object_key FROM upload_sign($1::upload_kind, $2, $3, $4, $5)', [kind, type, bytes, medium, small])).rows[0];
const charges = async () => Number((await db.query(
  "SELECT coalesce(max(day_count), 0) AS n FROM rate_limits WHERE scope = 'uploads' AND key = $1", [me])).rows[0].n);
const rowOf = async (id) => (await db.query('SELECT object_key, public_key, medium_bytes, small_bytes FROM uploads WHERE id = $1', [id])).rows[0];
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

describe('0295 signing a photo with its sizes', () => {
  test('a public image signed with both sizes: the t2_ address, the sizes recorded, one charge', async () => {
    const before = await charges();
    const r = await signed('public_image', 'image/webp', 40000, 12000, 4000);
    assert.equal(r.outcome, 'signed');
    const row = await rowOf(r.id);
    assert.equal(row.object_key, `incoming/${me}/${r.id}.webp`, 'the key the client PUTs to is unchanged');
    assert.equal(row.public_key, `public/images/t2_${r.id}.webp`);
    assert.deepEqual([Number(row.medium_bytes), Number(row.small_bytes)], [12000, 4000]);
    assert.equal(await charges(), before + 1, 'one photo, one charge, however many sizes');
  });

  test('alone, as before: no marker and no sizes — and a three-argument call still reaches the door', async () => {
    const r = (await asApp("SELECT outcome, id FROM upload_sign('public_image', 'image/webp', 100)")).rows[0];
    assert.equal(r.outcome, 'signed');
    const row = await rowOf(r.id);
    assert.equal(row.public_key, `public/images/${r.id}.webp`);
    assert.deepEqual([row.medium_bytes, row.small_bytes], [null, null]);
  });

  test('sizes are for a public image, both or neither, each within the cap — refused by name, and none charged', async () => {
    const before = await charges();
    const cases = [
      [['verification_doc', 'application/pdf', 100, 10, 5], 'unsupported_rungs'],
      [['stage_evidence', 'image/webp', 100, 10, 5], 'unsupported_rungs'],
      [['public_image', 'image/webp', 100, 10, null], 'unsupported_rungs'],
      [['public_image', 'image/webp', 100, null, 5], 'unsupported_rungs'],
      [['public_image', 'image/webp', 100, 0, 5], 'too_large'],
      [['public_image', 'image/webp', 100, 10, 8388609], 'too_large'],
      [['public_image', 'image/gif', 100, 10, 5], 'unsupported_type'],
    ];
    for (const [args, want] of cases) assert.equal((await signed(...args)).outcome, want, JSON.stringify(args));
    assert.equal(await charges(), before, 'a refusal is not charged');
  });

  test('the table holds the rule too: one size without the other, or sizes on a document, is refused', async () => {
    const put = (kind, medium, small) => db.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, medium_bytes, small_bytes)
       VALUES ($1, $2, 'incoming/t/' || gen_random_uuid() || '.webp', 'image/webp', 10, $3, $4)`, [me, kind, medium, small]);
    assert.deepEqual(await refusalOf(() => put('public_image', 10, null)), { code: '23514', constraint: 'uploads_rungs_paired' });
    assert.deepEqual(await refusalOf(() => put('verification_doc', 10, 5)), { code: '23514', constraint: 'uploads_rungs_public' });
    assert.deepEqual(await refusalOf(() => put('public_image', 10, 8388609)), { code: '23514', constraint: 'uploads_rungs_public' });
  });

  test('completion compares every size with the store\'s numbers; the database is the one that decides', async () => {
    const r = await signed('public_image', 'image/webp', 40000, 12000, 4000);
    const url = `https://files.mokawlon.com/public/images/t2_${r.id}.webp`;
    const done = async (medium, small) => (await asApp(
      'SELECT outcome, url FROM upload_complete($1, 40000, $2, $3, $4, $5)', [r.id, 'image/webp', url, medium, small])).rows[0];
    assert.deepEqual(await done(null, null), { outcome: 'mismatch', url: null }, 'sizes nobody checked');
    assert.deepEqual(await done(12000, 4001), { outcome: 'mismatch', url: null });
    assert.deepEqual(await done(12001, 4000), { outcome: 'mismatch', url: null });
    assert.deepEqual(await done(12000, 4000), { outcome: 'done', url });
    const row = await rowOf(r.id);
    assert.equal(row.object_key, `public/images/t2_${r.id}.webp`, 'the row follows the bytes');
  });

  test('upload_completing answers the sizes, for the route to check before anything moves', async () => {
    const r = await signed('public_image', 'image/webp', 40000, 12000, 4000);
    const k = (await asApp('SELECT outcome, medium_bytes, small_bytes FROM upload_completing($1)', [r.id])).rows[0];
    assert.deepEqual([k.outcome, Number(k.medium_bytes), Number(k.small_bytes)], ['ok', 12000, 4000]);
  });

  test('the sweeps say which rows own sizes, so the worker deletes every key', async () => {
    const withSizes = await signed('public_image', 'image/webp', 40000, 12000, 4000);
    const alone = await signed('public_image', 'image/webp', 100);
    await db.query("UPDATE uploads SET created_at = now() - interval '2 hours' WHERE id = ANY($1)", [[withSizes.id, alone.id]]);
    const stale = Object.fromEntries((await asWorker('SELECT id, rungs FROM uploads_stale(200)')).rows.map((x) => [x.id, x.rungs]));
    assert.deepEqual([stale[withSizes.id], stale[alone.id]], [true, false]);
    // A finished photo let go: the detached sweep says the same.
    await db.query("UPDATE uploads SET completed_at = now(), public_url = 'https://files.mokawlon.com/x', detached_at = now() - interval '2 hours' WHERE id = $1", [withSizes.id]);
    const detached = Object.fromEntries((await asWorker('SELECT id, rungs FROM uploads_detached(200)')).rows.map((x) => [x.id, x.rungs]));
    assert.equal(detached[withSizes.id], true);
  });

  test('the five functions keep their callers, and the old signatures are gone rather than left beside the new', async () => {
    const g = (await db.query(`SELECT
      has_function_privilege('mokawlon_app', 'upload_sign(upload_kind,text,bigint,bigint,bigint)', 'EXECUTE') AS app_sign,
      has_function_privilege('mokawlon_worker', 'upload_sign(upload_kind,text,bigint,bigint,bigint)', 'EXECUTE') AS worker_sign,
      has_function_privilege('mokawlon_app', 'upload_completing(uuid)', 'EXECUTE') AS app_completing,
      has_function_privilege('mokawlon_app', 'upload_complete(uuid,bigint,text,text,bigint,bigint)', 'EXECUTE') AS app_complete,
      has_function_privilege('mokawlon_worker', 'upload_complete(uuid,bigint,text,text,bigint,bigint)', 'EXECUTE') AS worker_complete,
      has_function_privilege('mokawlon_worker', 'uploads_stale(integer)', 'EXECUTE') AS worker_stale,
      has_function_privilege('mokawlon_app', 'uploads_stale(integer)', 'EXECUTE') AS app_stale,
      has_function_privilege('mokawlon_worker', 'uploads_detached(integer)', 'EXECUTE') AS worker_detached,
      has_function_privilege('mokawlon_app', 'uploads_detached(integer)', 'EXECUTE') AS app_detached,
      to_regprocedure('upload_sign(upload_kind,text,bigint)') IS NULL AS old_sign_gone,
      to_regprocedure('upload_complete(uuid,bigint,text,text)') IS NULL AS old_complete_gone`)).rows[0];
    assert.deepEqual(g, {
      app_sign: true, worker_sign: false, app_completing: true, app_complete: true, worker_complete: false,
      worker_stale: true, app_stale: false, worker_detached: true, app_detached: false,
      old_sign_gone: true, old_complete_gone: true,
    });
  });
});
