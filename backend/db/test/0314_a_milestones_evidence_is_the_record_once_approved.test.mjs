// منصة مقاولون — 0314: a milestone's evidence is the record once the customer approves it. E5
// replaces the set while the work goes on, and refuses (`evidence_frozen`) once the milestone is
// approved or paid, leaving its rows and their holds as they were (rev, E-3b-2 MEDIUM).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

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
let n = 0;
/** A hired project with an accepted three-milestone schedule, through the doors. */
const accepted = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `e5f-${++n}-${Date.now()}`])).rows[0].id;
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
  [who, kind, `${kind === 'public_image' ? 'public/images' : 'stages/' + who}/e5f-${++u}.webp`, completed, detached])).rows[0].id;
const attach = async (who, stage, uploads) => (await asApp(who, 'SELECT outcome, photos FROM plan_stage_photos_set($1, $2::uuid[])', [stage, uploads])).rows[0];
const rows = async (stage) => (await db.query('SELECT ordinal, url, upload_id, added_by FROM plan_stage_photos WHERE stage_id = $1 ORDER BY ordinal', [stage])).rows;

const move = (who, stage, next) => asApp(who, 'SELECT plan_stage_move($1, $2)', [stage, next]);
const held = async (ids_) => (await db.query('SELECT id FROM uploads WHERE id = ANY($1) AND detached_at IS NULL ORDER BY id', [ids_])).rows.map((x) => x.id);
const statusOf = async (stage) => (await db.query('SELECT status::text AS s FROM plan_stages WHERE id = $1', [stage])).rows[0].s;

describe('0314 a milestone\'s evidence is the record once approved', () => {
  test('WHILE THE WORK GOES ON the set is replaced — pending, in progress and submitted — and an empty one clears it', async () => {
    const { s1 } = await accepted();
    const [a, b, c] = [await upload(ids.contractor), await upload(ids.contractor), await upload(ids.contractor)];
    assert.equal(await statusOf(s1), 'pending');
    assert.deepEqual(await attach(ids.contractor, s1, [a]), { outcome: 'set', photos: 1 });
    await move(ids.contractor, s1, 'inProgress');
    assert.deepEqual(await attach(ids.contractor, s1, [a, b]), { outcome: 'set', photos: 2 });
    await move(ids.contractor, s1, 'submitted');
    assert.deepEqual(await attach(ids.contractor, s1, [b, c]), { outcome: 'set', photos: 2 }, 'a resubmission replaces the set');
    assert.deepEqual(await attach(ids.contractor, s1, []), { outcome: 'set', photos: 0 }, 'nothing recorded yet: an empty set clears it');
    assert.deepEqual(await rows(s1), []);
  });

  test('ONCE APPROVED, AND ONCE PAID, it is the record: E5 refuses (evidence_frozen) a new set and an empty one, and the rows and their holds stay as they were', async () => {
    const { s1 } = await accepted();
    const [a, b, c] = [await upload(ids.contractor), await upload(ids.contractor), await upload(ids.contractor)];
    await move(ids.contractor, s1, 'inProgress');
    await attach(ids.contractor, s1, [a, b]);
    await move(ids.contractor, s1, 'submitted');
    const before = await rows(s1);
    for (const next of ['approved', 'paid']) {
      await move(ids.customer, s1, next);
      assert.equal(await statusOf(s1), next);
      assert.deepEqual(await attach(ids.contractor, s1, [c]), { outcome: 'evidence_frozen', photos: 0 }, `${next}: a new set`);
      assert.deepEqual(await attach(ids.contractor, s1, []), { outcome: 'evidence_frozen', photos: 0 }, `${next}: an empty set`);
      assert.deepEqual(await rows(s1), before, `${next}: the rows changed`);
      assert.deepEqual(await held([a, b]), [a, b].sort(), `${next}: a picture the customer accepted was let go`);
    }
  });

  test('the party comes first: a stranger is still `unknown` and the customer `not_the_contractor` on a frozen milestone, so the refusal says nothing about a milestone that is not yours', async () => {
    const { s1 } = await accepted();
    const a = await upload(ids.contractor);
    await move(ids.contractor, s1, 'inProgress'); await move(ids.contractor, s1, 'submitted'); await move(ids.customer, s1, 'approved');
    assert.equal((await attach(ids.stranger, s1, [a])).outcome, 'unknown');
    assert.equal((await attach(ids.customer, s1, [await upload(ids.customer)])).outcome, 'not_the_contractor');
    assert.equal((await attach(ids.contractor, s1, [a])).outcome, 'evidence_frozen');
  });

  test('THE GRANT, restated after the replace: the app may run the door, the worker and the reporting login may not', async () => {
    const can = async (role) => (await db.query("SELECT has_function_privilege($1, 'plan_stage_photos_set(uuid, uuid[])', 'EXECUTE') AS ok", [role])).rows[0].ok;
    assert.deepEqual([await can('mokawlon_app'), await can('mokawlon_worker'), await can('mokawlon_ro')], [true, false, false]);
  });
});
