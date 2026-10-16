// منصة مقاولون — 0268: a milestone's photographs are the contractor's own checked
// `stage_evidence` uploads (E5); the sweep's guard has its seventh member; the move no longer
// carries pictures for the app.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552180081', contractor: '+966552180082', stranger: '+966552180083' };
let db, app, worker, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
    if (k !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
async function cleanup() {
  await db.query('BEGIN');
  // THE ONE TRANSACTION THAT NEEDS THE CASCADE ASKS FOR IT (0270): a photo row a mutant left
  // with the customer's own upload and added_by fails the stage key's re-check mid-cascade
  // unless the key is deferred for this delete. Every ordinary writer keeps it immediate.
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED'); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
let n = 0;
/** A hired project with an accepted three-milestone schedule, through the doors. */
const accepted = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `e5-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await asApp(ids.customer, 'SELECT plan_open($1)', [req]);
  await asApp(ids.customer, 'SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }, { id: 's2', title: 'العظم', amount: 200000 }])]);
  await asApp(ids.contractor, 'SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [req]);
  const s1 = (await db.query("SELECT id FROM plan_stages WHERE plan_id = $1 AND stage_key = 's1'", [req])).rows[0].id;
  return { req, s1 };
};
let u = 0;
/** A completed upload by `who`, of a kind (evidence unless said otherwise). */
const upload = async (who, { kind = 'stage_evidence', completed = true, detached = false } = {}) => (await db.query(
  `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes, completed_at, detached_at)
   VALUES ($1, $2::upload_kind, $3, 'image/webp', 64, CASE WHEN $4 THEN now() END, CASE WHEN $5 THEN now() END) RETURNING id`,
  [who, kind, `${kind === 'public_image' ? 'public/images' : 'stages/' + who}/e5-${++u}.webp`, completed, detached])).rows[0].id;
const attach = async (who, stage, uploads) => (await asApp(who, 'SELECT outcome, photos FROM plan_stage_photos_set($1, $2::uuid[])', [stage, uploads])).rows[0];
const rows = async (stage) => (await db.query('SELECT ordinal, url, upload_id, added_by FROM plan_stage_photos WHERE stage_id = $1 ORDER BY ordinal', [stage])).rows;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

describe('0268 the door: every answer, and the rows it writes', () => {
  test('the contractor attaches their own completed evidence; the rows carry the object key and the upload', async () => {
    const { s1 } = await accepted();
    const [a, b] = [await upload(ids.contractor), await upload(ids.contractor)];
    assert.deepEqual(await attach(ids.contractor, s1, [a, b]), { outcome: 'set', photos: 2 });
    const r = await rows(s1);
    assert.deepEqual(r.map((x) => [Number(x.ordinal), x.upload_id, x.added_by]), [[1, a, ids.contractor], [2, b, ids.contractor]]);
    assert.match(r[0].url, new RegExp(`^stages/${ids.contractor}/`), 'the row carries an address, not the private key');
    // The same set again is a no-op that detaches nothing.
    assert.deepEqual(await attach(ids.contractor, s1, [a, b]), { outcome: 'set', photos: 2 });
    assert.equal(Number((await db.query('SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [[a, b]])).rows[0].count), 0);
  });
  test('every refusal is an outcome: not a party and no such milestone are ONE answer; the customer; a finished project; seven; a duplicate; a picture that is not evidence', async () => {
    const { req, s1 } = await accepted();
    const mine = await upload(ids.contractor);
    assert.equal((await attach(ids.stranger, s1, [mine])).outcome, 'unknown');
    assert.equal((await attach(ids.stranger, NOWHERE, [mine])).outcome, 'unknown');
    assert.equal((await attach(ids.contractor, NOWHERE, [mine])).outcome, 'unknown');
    assert.equal((await attach(ids.customer, s1, [await upload(ids.customer)])).outcome, 'not_the_contractor');
    assert.equal((await attach(ids.contractor, s1, Array.from({ length: 7 }, () => mine))).outcome, 'too_many_photos');
    assert.equal((await attach(ids.contractor, s1, [mine, mine])).outcome, 'duplicate_photo');
    for (const [why, bad] of [['somebody else\'s', await upload(ids.stranger)], ['a public image', await upload(ids.contractor, { kind: 'public_image' })],
      ['not completed', await upload(ids.contractor, { completed: false })], ['already let go', await upload(ids.contractor, { detached: true })], ['no such upload', NOWHERE]])
      assert.equal((await attach(ids.contractor, s1, [mine, bad])).outcome, 'unknown_photo', why);
    assert.deepEqual(await rows(s1), [], 'a refused set wrote rows');
    await db.query("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [req]);
    assert.equal((await attach(ids.contractor, s1, [mine])).outcome, 'finished');
  });
  test('replacing the set lets the dropped picture go, and the sweep takes it an hour later — never one still referenced', async () => {
    const { s1 } = await accepted();
    const [a, b, c] = [await upload(ids.contractor), await upload(ids.contractor), await upload(ids.contractor)];
    await attach(ids.contractor, s1, [a, b]);
    assert.deepEqual(await attach(ids.contractor, s1, [b, c]), { outcome: 'set', photos: 2 });
    const gone = (await db.query('SELECT id FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [[a, b, c]])).rows.map((x) => x.id);
    assert.deepEqual(gone, [a], 'the kept picture was let go, or the dropped one was not');
    // Backdate both a dropped and a kept picture: the sweep lists the dropped one only. The kept one
    // is still held, so since 0304 it can be let go only past the invariant (`letGoWhileHeld`) — which
    // is the point: the guard behind the counter keeps it anyway.
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [a]);
    await letGoWhileHeld(db, b);
    await worker.query('BEGIN'); await worker.query("SELECT set_config('app.role','system',true)");
    const swept = (await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((x) => x.id);
    await worker.query('ROLLBACK');
    assert.ok(swept.includes(a), 'the dropped picture is not swept'); assert.ok(!swept.includes(b), 'a picture still on a milestone is swept: the seventh clause is missing');
    await db.query('UPDATE uploads SET detached_at = NULL WHERE id = $1', [b]);
  });
});

describe('0270 the stage key is immediate for every writer, and deferred only when asked', () => {
  test('a violating insert fails AT THE STATEMENT, inside a savepoint — never at the commit past core\'s mapping', async () => {
    const { rows: [k] } = await db.query("SELECT condeferrable, condeferred FROM pg_constraint WHERE conname = 'plan_stage_photos_stage_id_fkey'");
    assert.deepEqual(k, { condeferrable: true, condeferred: false });
    await db.query('BEGIN');
    try {
      await db.query('SAVEPOINT s');
      const now = await refusalOf(() => db.query("INSERT INTO plan_stage_photos (stage_id, ordinal, url) VALUES ($1, 1, 'k')", [NOWHERE]));
      assert.equal(now.code, '23503', 'the violation waited for the commit (c8\'s mechanism on 0268): a route would have answered 200 and then died');
      await db.query('ROLLBACK TO SAVEPOINT s');
      // Asked for, the same insert waits until commit — the cleanup's arm.
      await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED');
      await db.query("INSERT INTO plan_stage_photos (stage_id, ordinal, url) VALUES ($1, 1, 'k')", [NOWHERE]);
      const later = await refusalOf(() => db.query('COMMIT'));
      assert.equal(later.code, '23503');
    } finally { await db.query('ROLLBACK').catch(() => null); }
  });
  test('the failing cascade shape deletes only with the deferral asked for', async () => {
    // The shape 0268 measured: the CUSTOMER's own upload and added_by on a row of their project.
    const { s1 } = await accepted();
    const theirs = await upload(ids.customer);
    await db.query("INSERT INTO plan_stage_photos (stage_id, ordinal, url, upload_id, added_by) VALUES ($1, 1, 'k', $2, $3)", [s1, theirs, ids.customer]);
    const plain = await refusalOf(async () => { await db.query('BEGIN'); try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE id = $1', [ids.customer]); await db.query('ROLLBACK'); } catch (e) { await db.query('ROLLBACK'); throw e; } });
    assert.equal(plain.code, '23503', 'the failing shape no longer fails plain — the arm below proves nothing');
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('SET CONSTRAINTS plan_stage_photos_stage_id_fkey DEFERRED'); await db.query('DELETE FROM accounts WHERE id = $1', [ids.customer]); await db.query('ROLLBACK'); }
    catch (e) { await db.query('ROLLBACK'); assert.fail(`asked for, the cascade still fails: ${e.message}`); }
    await db.query('DELETE FROM plan_stage_photos WHERE stage_id = $1', [s1]);
  });
});

describe('0268 the move no longer carries pictures for the app; the loader keeps its path', () => {
  test('an address list through plan_stage_move is refused by name; the ETL still loads legacy addresses', async () => {
    const { s1 } = await accepted();
    assert.deepEqual(await refusalOf(() => asApp(ids.contractor, "SELECT plan_stage_move($1, 'inProgress', NULL, $2::text[])", [s1, ['https://firebasestorage.googleapis.com/x.webp']])),
      { code: '42501', constraint: 'photos_by_door' });
    assert.equal((await db.query("SELECT status::text AS s FROM plan_stages WHERE id = $1", [s1])).rows[0].s, 'pending', 'the refused move moved the milestone');
    await asEtl("SELECT plan_stage_move($1, 'inProgress', NULL, $2::text[])", [s1, ['https://firebasestorage.googleapis.com/x.webp']]);
    const r = await rows(s1);
    assert.deepEqual(r.map((x) => [Number(x.ordinal), x.url, x.upload_id]), [[1, 'https://firebasestorage.googleapis.com/x.webp', null]]);
    // And the contractor's checked set replaces a legacy picture like any other.
    const mine = await upload(ids.contractor);
    assert.deepEqual(await attach(ids.contractor, s1, [mine]), { outcome: 'set', photos: 1 });
    assert.deepEqual((await rows(s1)).map((x) => x.upload_id), [mine]);
  });
  test('grants: the door is the app\'s; the sweep is the worker\'s; the app cannot name upload_id on the table', async () => {
    const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', 'plan_stage_photos_set(uuid,uuid[])', 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', 'plan_stage_photos_set(uuid,uuid[])', 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', 'plan_stage_photos_set(uuid,uuid[])', 'EXECUTE') AS ro`)).rows[0];
    assert.deepEqual(g, { app: true, worker: false, ro: false });
    for (const priv of ['INSERT', 'UPDATE']) {
      assert.equal((await db.query("SELECT has_column_privilege('mokawlon_app', 'plan_stage_photos', 'upload_id', $1) AS v", [priv])).rows[0].v, false, `the app can ${priv} plan_stage_photos.upload_id directly`);
    }
    assert.equal((await db.query("SELECT has_any_column_privilege('mokawlon_app', 'plan_stage_photos', 'INSERT') AS v")).rows[0].v, false);
    const { rows: [surface] } = await db.query("SELECT why FROM app_write_surface WHERE table_name = 'plan_stage_photos'");
    assert.ok(surface.why.includes('stage_evidence'), `the declared surface does not say where the evidence comes from: ${surface.why}`);
  });
});
