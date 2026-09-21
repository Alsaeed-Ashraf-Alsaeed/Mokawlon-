// منصة مقاولون — 0241: a seller takes their listing off the marketplace, and its pictures go with it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170083';
const STRANGER = '+966552170084';

let db, app, worker, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, STRANGER]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id;
  me = await mk(SELLER, 'بائع'); other = await mk(STRANGER, 'غريب');
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, other]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, STRANGER]]);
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
const picture = async (who) => {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done', 'the fixture never finished, so this would measure nothing');
  return { id: s.id, url: done.url };
};
let n = 0;
/** A listing with one real photograph, both in one transaction (the photo floor is deferred). */
async function listing(owner) {
  const tag = `${++n}-${Date.now()}`;
  const pic = await picture(owner);
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price)
       VALUES ($1, $2, 'أسمنت مقاوم للكبريتات', 'cement', 'sale', 'sale', 22) RETURNING id`,
      [owner, `اسمنت-${tag}`])).rows[0].id;
    await db.query(
      'INSERT INTO listing_images (listing_id, ordinal, url, upload_id) VALUES ($1, 1, $2, $3)',
      [id, pic.url, pic.id]);
    await db.query('COMMIT');
    return { id, pic };
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const withdraw = (who, id) => asApp(who, 'SELECT listing_withdraw($1) AS o', [id]).then((r) => r.rows[0].o);
const rowOf = async (id) => (await db.query(
  'SELECT deleted_at, is_active, status FROM listings WHERE id = $1', [id])).rows[0];
const detachedAt = async (id) => (await db.query(
  'SELECT detached_at FROM uploads WHERE id = $1', [id])).rows[0]?.detached_at ?? null;

describe('0241 withdrawing a listing', () => {
  test('it comes off the board, the row stays, and the pictures are let go', async () => {
    const { id, pic } = await listing(me);
    assert.equal(await withdraw(me, id), 'withdrawn');
    const row = await rowOf(id);
    assert.ok(row.deleted_at, 'the listing is not marked withdrawn');
    assert.equal(row.is_active, false, 'a withdrawn listing must not be active');
    // SOFT: the record survives, because a listing that was bought from is the other half of
    // somebody's purchase.
    assert.equal(Number((await db.query('SELECT count(*) FROM listings WHERE id = $1', [id])).rows[0].count), 1);
    // And it is off every public surface.
    assert.equal(Number((await db.query('SELECT count(*) FROM listings_live WHERE id = $1', [id])).rows[0].count), 0);
    // THE PICTURES: let go, and the row's claim on them released, or the sweep's guard would
    // hold the objects alive against the detach that was just made.
    assert.ok(await detachedAt(pic.id), 'the photograph is still nobody\'s to sweep');
    assert.equal(
      (await db.query('SELECT upload_id FROM listing_images WHERE listing_id = $1', [id])).rows[0].upload_id,
      null, 'the image row still claims the upload, so the guard will keep the object for ever');
    // Which means the worker will actually take it.
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [pic.id]);
    const stale = (await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id);
    assert.ok(stale.includes(pic.id), 'a withdrawn listing\'s photograph is stored for ever');
  });

  test('somebody else\'s listing is unknown, and twice over one listing is not an error', async () => {
    const { id } = await listing(me);
    assert.equal(await withdraw(other, id), 'unknown', 'a stranger withdrew another seller\'s listing');
    assert.equal((await rowOf(id)).deleted_at, null);
    assert.equal(await withdraw(me, id), 'withdrawn');
    assert.equal(await withdraw(me, id), 'unknown', 'an already-withdrawn listing answers the same as a missing one');
    assert.equal(await withdraw(me, '01890a5d-ac96-774b-bcce-b30209a00999'), 'unknown');
    await assert.rejects(() => withdraw(me, null), (e) => e.code === '22023');
  });

  test('the address is NOT retired: there is nowhere to redirect a withdrawn listing to', async () => {
    const { id } = await listing(me);
    const slug = (await db.query('SELECT slug FROM listings WHERE id = $1', [id])).rows[0].slug;
    await withdraw(me, id);
    // `slug_retire` maps an old address to THE SAME row, for a rename. Pointing one at a row
    // no view returns is the "one address means two things" state 0170 argues against.
    assert.equal(
      Number((await db.query("SELECT count(*) FROM legacy_slugs WHERE entity = 'listing' AND old_slug = $1", [slug])).rows[0].count),
      0, 'a withdrawn listing left a redirect pointing at nothing');
    // And the row keeps its slug, so nothing else can take the address either.
    assert.equal((await db.query('SELECT slug FROM listings WHERE id = $1', [id])).rows[0].slug, slug);
  });

  test('0242: the hard DELETE the door replaces is taken away from the app', async () => {
    // The door is soft BECAUSE a hard delete cascades the picture rows away and strands
    // their objects — so leaving the grant in place left the guarantee stated and not
    // enforced (a0, batch 22, measured: DELETED 1, images cascaded, the upload still
    // attached and no sweep that will ever take it).
    assert.equal(
      (await db.query("SELECT has_table_privilege('mokawlon_app', 'listings', 'DELETE') AS v")).rows[0].v,
      false, 'the app can still hard-delete a listing, which strands its photographs for ever');
    const decl = (await db.query("SELECT del FROM app_write_surface WHERE table_name = 'listings'")).rows[0];
    assert.equal(decl.del, false, 'the declaration still says the app may delete a listing');
    // Behaviourally, on the app's OWN listing — the row it is otherwise allowed to write.
    const { id } = await listing(me);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', 'user', true)");
      await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
      await assert.rejects(() => app.query('DELETE FROM listings WHERE id = $1', [id]),
        (e) => e.code === '42501', 'the app deleted its own listing outright');
    } finally { await app.query('ROLLBACK'); }
    // And the seller's real route still works.
    assert.equal(await withdraw(me, id), 'withdrawn');
  });

  test('the door is the app\'s alone, and the app still cannot write deleted_at itself', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, 'listing_withdraw(uuid)', 'EXECUTE'])).rows[0].v,
        may, `${role} EXECUTE on listing_withdraw`);
    }
    // THE LOCK IS WHY THE DOOR EXISTS: `deleted_at` is app-locked (0090), so withdrawal
    // cannot be done in a grant and a handler bug cannot do it by accident.
    assert.equal(
      (await db.query("SELECT has_column_privilege('mokawlon_app', 'listings', 'deleted_at', 'UPDATE') AS v")).rows[0].v,
      false, 'the app can mark a listing deleted without going through the door');
  });
});
