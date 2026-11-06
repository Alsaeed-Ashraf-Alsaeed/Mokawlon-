// منصة مقاولون — 0365: one past project holds up to ten pictures, in order (PORTFOLIO-GALLERY). The cover stays the
// project row's own; the rest are readable exactly when the project is; removing the project lets every one go; and
// the sweep's guard names the new table.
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
const PH = { me: '+966552183650', other: '+966552183651', viewer: '+966552183652' };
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
  for (const k of ['me', 'other']) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
});
async function cleanup() {
  await db.query('DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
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
/** A picture all the way through U1 and U2 (0233), as 0237's test makes one. */
const picture = async (who) => {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done');
  return { id: s.id, url: done.url };
};
const add = (who, uploadIds, title = 'مشروع') => asApp(who,
  "SELECT * FROM portfolio_add($1::uuid[], $2, 'تفاصيل')", [uploadIds, title]).then((r) => r.rows[0]);
const remove = (who, id) => asApp(who, 'SELECT portfolio_remove($1) AS o', [id]).then((r) => r.rows[0].o);
const projects = async (who) => (await db.query(
  'SELECT id, image_url, upload_id, title FROM contractor_portfolio WHERE account_id = $1 ORDER BY ordinal', [who])).rows;
const photosOf = async (project) => (await db.query(
  'SELECT ordinal, image_url, upload_id FROM contractor_portfolio_photos WHERE portfolio_id = $1 ORDER BY ordinal', [project])).rows;

describe('0365 one project, many photos', () => {
  test('three pictures are ONE project: the first its cover, the rest in the order sent, each held', async () => {
    const [a, b, c] = [await picture(ids.me), await picture(ids.me), await picture(ids.me)];
    // Sent in an order that is NOT the order they were made (REVIEW-GAL F3): an ordinal taken from the upload's age,
    // or a read with no ORDER BY over insertion order, would still pass a list sent oldest first.
    assert.deepEqual(await add(ids.me, [c.id, a.id, b.id], 'مجلس'), { outcome: 'added', added: 1 });
    const rows = await projects(ids.me);
    assert.equal(rows.length, 1, 'each picture made a project of its own');
    assert.deepEqual([rows[0].image_url, rows[0].upload_id, rows[0].title], [c.url, c.id, 'مجلس']);
    assert.deepEqual((await photosOf(rows[0].id)).map((r) => [r.ordinal, r.image_url, r.upload_id]), [[2, a.url, a.id], [3, b.url, b.id]]);
    const held = (await db.query('SELECT id, held_by FROM uploads WHERE id = ANY($1) ORDER BY id', [[a.id, b.id, c.id]])).rows;
    assert.deepEqual(held.map((r) => Number(r.held_by)), [1, 1, 1]);
    // One picture is a project with no photos rows: what every project before 0365 is.
    const d = await picture(ids.me);
    assert.equal((await add(ids.me, [d.id], 'مطبخ')).added, 1);
    assert.deepEqual(await photosOf((await projects(ids.me))[1].id), []);
  });

  test('refused by name: a picture already in a project, as cover or as photo; eleven; the cap counts projects', async () => {
    const [cover, photo] = [(await projects(ids.me))[0].upload_id, (await photosOf((await projects(ids.me))[0].id))[0].upload_id];
    const fresh = await picture(ids.me);
    assert.equal((await add(ids.me, [fresh.id, cover])).outcome, 'already_used', 'a cover again');
    assert.equal((await add(ids.me, [fresh.id, photo])).outcome, 'already_used', 'a photo again');
    // 0367 (REVIEW-GAL F2): one upload twice, as the cover's echo or among the rest, is refused by name, nothing written.
    const [x, y] = [await picture(ids.me), await picture(ids.me)];
    const had = (await projects(ids.me)).length;
    assert.equal((await add(ids.me, [x.id, x.id])).outcome, 'duplicate_photo', 'the cover twice');
    assert.equal((await add(ids.me, [x.id, y.id, y.id])).outcome, 'duplicate_photo', 'a photo twice');
    assert.equal((await projects(ids.me)).length, had, 'a refused project was written');
    const eleven = []; for (let i = 0; i < 11; i++) eleven.push((await picture(ids.other)).id);
    assert.equal((await add(ids.other, eleven)).outcome, 'too_many_photos');
    // 199 projects, then one of ten pictures is the two-hundredth; the next is refused.
    await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url)
       SELECT $1, n, 'قديم', 'https://files.mokawlon.com/public/images/g-' || n || '.webp' FROM generate_series(1, 199) AS n`, [ids.other]);
    assert.deepEqual(await add(ids.other, eleven.slice(0, 10)), { outcome: 'added', added: 1 }, 'ten pictures are one project, not ten');
    assert.equal((await add(ids.other, [eleven[10]])).outcome, 'too_many');
    assert.equal(Number((await db.query('SELECT count(*) FROM contractor_portfolio WHERE account_id = $1', [ids.other])).rows[0].count), 200);
    await db.query('DELETE FROM contractor_portfolio WHERE account_id = $1 AND upload_id IS NULL', [ids.other]);
  });

  test('a project\'s photos are readable exactly when it is: hidden, they are its owner\'s alone', async () => {
    const p = (await projects(ids.me))[0];
    const seen = async (who) => (await asApp(who, 'SELECT count(*) FROM contractor_portfolio_photos WHERE portfolio_id = $1', [p.id])).rows[0].count;
    const seenRo = async () => (await ro.query('SELECT count(*) FROM contractor_portfolio_photos WHERE portfolio_id = $1', [p.id])).rows[0].count;
    assert.deepEqual([await seen(ids.me), await seen(ids.viewer), await seenRo()], ['2', '2', '2']);
    await db.query('UPDATE contractor_portfolio SET is_hidden = true WHERE id = $1', [p.id]);
    try {
      assert.deepEqual([await seen(ids.me), await seen(ids.viewer), await seenRo()], ['2', '0', '0'], 'a hidden project\'s photos are still published');
    } finally { await db.query('UPDATE contractor_portfolio SET is_hidden = false WHERE id = $1', [p.id]); }
  });

  test('B5 removes the project with every picture and lets each go; somebody else\'s is unknown and lets nothing go', async () => {
    const p = (await projects(ids.me))[0];
    const all = [p.upload_id, ...(await photosOf(p.id)).map((r) => r.upload_id)];
    assert.equal(await remove(ids.other, p.id), 'unknown');
    assert.equal(Number((await db.query('SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL', [all])).rows[0].count), 0);
    assert.equal(await remove(ids.me, p.id), 'removed');
    assert.deepEqual(await photosOf(p.id), []);
    const after = (await db.query('SELECT held_by, detached_at IS NOT NULL AS gone FROM uploads WHERE id = ANY($1)', [all])).rows;
    assert.equal(after.length, 3);
    assert.ok(after.every((r) => Number(r.held_by) === 0 && r.gone), 'a picture of the removed project was not let go');
  });

  test('THE GUARD: a photo is never let go while its project holds it, and the sweep skips it even if it were', async () => {
    const [a, b] = [await picture(ids.me), await picture(ids.me)];
    await add(ids.me, [a.id, b.id]);
    const refused = await db.query("UPDATE uploads SET detached_at = now() WHERE id = $1", [b.id]).then(() => null, (e) => e.constraint);
    assert.equal(refused, 'upload_still_held');
    await letGoWhileHeld(db, b.id);
    const listed = new Set((await asWorker('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id));
    assert.equal(listed.has(b.id), false, 'the sweep lists a picture a project still shows');
    // CONTROL: a loose one, let go the same way, is listed.
    const loose = await picture(ids.me);
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [loose.id]);
    assert.equal(new Set((await asWorker('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id)).has(loose.id), true);
  });

  test('grants: the table is read by the app and the read-only role and written by nobody; both doors stay the app\'s', async () => {
    const g = (await db.query(`SELECT
      has_table_privilege('mokawlon_app', 'contractor_portfolio_photos', 'SELECT') AS app_read,
      has_table_privilege('mokawlon_app', 'contractor_portfolio_photos', 'INSERT,UPDATE,DELETE') AS app_write,
      has_table_privilege('mokawlon_ro', 'contractor_portfolio_photos', 'SELECT') AS ro_read,
      has_table_privilege('mokawlon_worker', 'contractor_portfolio_photos', 'SELECT') AS worker_read,
      has_function_privilege('mokawlon_app', 'portfolio_add(uuid[],text,text,smallint,date,bigint)', 'EXECUTE') AS add_,
      has_function_privilege('mokawlon_app', 'portfolio_remove(uuid)', 'EXECUTE') AS remove_,
      has_function_privilege('mokawlon_worker', 'uploads_detached(integer)', 'EXECUTE') AS sweep,
      (SELECT relrowsecurity FROM pg_class WHERE relname = 'contractor_portfolio_photos') AS rls`)).rows[0];
    assert.deepEqual(g, { app_read: true, app_write: false, ro_read: true, worker_read: false, add_: true, remove_: true, sweep: true, rls: true });
  });
});
