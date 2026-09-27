// منصة مقاولون — 0239: the three things that became reachable when a person could write a listing.
//
//   1. a category and an offer that disagree — nothing referenced `listing_type_offers`
//   2. a photograph on somebody else's listing — the child policy asked only that the parent
//      be VISIBLE, and every approved listing is visible to everyone
//   3. the pictures are uploads, so the sweep's guard gains its third member
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170076';
const STRANGER = '+966552170077';

let db, app, worker, me, other, city, region;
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
  // A real city with its own region: `(city_id, region_id)` is a composite foreign key.
  const c = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0];
  city = c.id; region = c.region_id;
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
/**
 * A listing row as the OWNER, so these tests are about the rule under test and not the
 * grants. ROW AND PHOTOGRAPH IN ONE TRANSACTION: the photo floor is a DEFERRED constraint
 * trigger, so a listing that is not `wanted` and has no picture raises at COMMIT — which is
 * how this fixture failed the first time it ran.
 */
const listing = async (owner, over = {}) => {
  const group = over.group ?? 'sale';
  await db.query('BEGIN');
  try {
    const { rows: [row] } = await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, city_id, region_id, price)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [owner, over.slug ?? `اسمنت-${++n}-${Date.now()}`, over.title ?? 'أسمنت مقاوم للكبريتات',
       over.category ?? 'cement', over.offer ?? 'sale', group,
       over.city === null ? null : city, over.city === null ? null : region, over.price ?? 22]);
    if (group !== 'wanted') {
      await db.query(
        `INSERT INTO listing_images (listing_id, ordinal, url)
         VALUES ($1, 1, 'https://files.mokawlon.com/public/images/seed-' || $2 || '.webp')`,
        [row.id, n]);
    }
    await db.query('COMMIT');
    return row.id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const photosSet = (who, id, uploads) =>
  asApp(who, 'SELECT * FROM listing_photos_set($1, $2::uuid[])', [id, uploads]).then((r) => r.rows[0]);
const photosOf = async (id) => (await db.query(
  'SELECT ordinal, url, upload_id FROM listing_images WHERE listing_id = $1 ORDER BY ordinal', [id])).rows;

describe('0239 writing a listing', () => {
  test('a category and an offer that disagree are refused, and the legacy rows are exempt', async () => {
    // `listing_type_offers` has 790 rows saying which offers each type is listed under, and
    // until 0239 nothing referenced it: cement could be offered for daily rent.
    await assert.rejects(
      () => listing(me, { category: 'cement', offer: 'dailyRent', group: 'rent' }),
      (e) => e.code === '23514' && e.constraint === 'listing_offer_fits_type');
    // The pair that IS in the catalogue goes in.
    const ok = await listing(me, { category: 'cement', offer: 'clearance', group: 'sale' });
    assert.ok(ok);
    // An offer that exists for no type at all, on a type that exists.
    await assert.rejects(
      () => listing(me, { category: 'readyMixConcrete', offer: 'withOperator', group: 'rent' }),
      (e) => e.code === '23514');
    // THE EXEMPTION: the old app had no such rule, and the export cannot be checked from
    // here, so a migrated row loads whatever it carried.
    // As the LOADER: `trg_listings_publish` refuses a migrated row from anybody else, and a
    // migrated row needs no photograph either.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    const legacy = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, migrated, legacy_slug, price)
       VALUES ($1, $2, 'قديم', 'cement', 'dailyRent', 'rent', true, $3, 9) RETURNING id`,
      [me, `قديم-${++n}-${Date.now()}`, `legacy-${n}-${Date.now()}`])).rows[0].id;
    await db.query('COMMIT');
    assert.ok(legacy, 'a migrated row must load whatever the old app wrote');
    // And an UPDATE that moves a live row onto a pair that does not agree is refused too:
    // the trigger is on the columns, not only on the insert.
    await assert.rejects(
      () => db.query("UPDATE listings SET offer_type = 'dailyRent', offer_group = 'rent' WHERE id = $1", [ok]),
      (e) => e.code === '23514');
  });

  test('a photograph goes on your own listing, and reading one is still anybody\'s', async () => {
    const mine = await listing(me);
    const theirs = await listing(other);
    // The stranger's listing is APPROVED, which is what made the old policy admit a write:
    // it asked only that the parent be visible, and an approved listing is visible to all.
    await db.query(
      "UPDATE listings SET status = 'approved', reviewed_at = now() WHERE id = $1", [theirs]);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', 'user', true)");
      await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
      // A SAVEPOINT, because the refusal aborts the transaction it runs in and everything
      // after it would read `current transaction is aborted` instead of its own answer.
      await app.query('SAVEPOINT try_theirs');
      await assert.rejects(
        () => app.query(
          "INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 9, 'https://files.mokawlon.com/public/images/mine.webp')",
          [theirs]),
        (e) => e.code === '42501', 'a picture was added to somebody else\'s approved listing');
      await app.query('ROLLBACK TO SAVEPOINT try_theirs');
      // My own: allowed.
      await app.query(
        "INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 9, 'https://files.mokawlon.com/public/images/mine.webp')",
        [mine]);
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    // And READING is unchanged — the board and the detail page need every listing's pictures.
    // Ordinal 2: the fixture already put one at 1, because a listing that is not `wanted`
    // may not exist without a picture.
    await db.query(
      "INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 2, 'https://files.mokawlon.com/public/images/theirs.webp')",
      [theirs]);
    const seen = await asApp(me, 'SELECT count(*)::int AS n FROM listing_images WHERE listing_id = $1', [theirs]);
    assert.equal(seen.rows[0].n, 2, 'the owner-only policy took the public read with it');
  });

  test('the photographs are the caller\'s own uploads, in the order they were sent', async () => {
    const mine = await listing(me);
    const a = await picture(me); const b = await picture(me);
    const set = await photosSet(me, mine, [b.id, a.id]);
    assert.deepEqual([set.outcome, set.photos], ['set', 2]);
    const rows = await photosOf(mine);
    assert.deepEqual(rows.map((r) => r.ordinal), [1, 2]);
    assert.deepEqual(rows.map((r) => r.url), [b.url, a.url], 'the order sent is the order shown');
    assert.deepEqual(rows.map((r) => r.upload_id), [b.id, a.id]);
    // Somebody else's picture, an unfinished one, and an id that is nobody's: one answer.
    const theirs = await picture(other);
    assert.equal((await photosSet(me, mine, [theirs.id])).outcome, 'unknown_photo');
    const unfinished = (await asApp(me, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
    assert.equal((await photosSet(me, mine, [unfinished.id])).outcome, 'unknown_photo');
    assert.equal((await photosSet(me, mine, [a.id, theirs.id])).outcome, 'unknown_photo');
    assert.deepEqual((await photosOf(mine)).map((r) => r.url), [b.url, a.url], 'a refused save changed the pictures');
    // Somebody else's LISTING is unknown, whether or not it is theirs to see.
    assert.equal((await photosSet(other, mine, [theirs.id])).outcome, 'unknown');
    // Eleven is more than the table's ordinals allow.
    assert.equal((await photosSet(me, mine, Array.from({ length: 11 }, () => a.id))).outcome, 'too_many_photos');
    await assert.rejects(() => photosSet(me, null, [a.id]), (e) => e.code === '22023');
    await assert.rejects(() => photosSet(me, mine, null), (e) => e.code === '22023');
  });

  test('a picture dropped from a listing is let go, and one that stays is not', async () => {
    const mine = await listing(me);
    const a = await picture(me); const b = await picture(me); const c = await picture(me);
    await photosSet(me, mine, [a.id, b.id]);
    // The edit screen sends the list as it now stands: `a` stays, `b` goes, `c` arrives.
    assert.equal((await photosSet(me, mine, [a.id, c.id])).photos, 2);
    const detached = async (id) => (await db.query('SELECT detached_at FROM uploads WHERE id = $1', [id])).rows[0].detached_at;
    assert.equal(await detached(a.id), null, 'a picture still on the listing was let go');
    assert.ok(await detached(b.id), 'the picture that was dropped is still nobody\'s to sweep');
    assert.equal(await detached(c.id), null);
    assert.deepEqual((await photosOf(mine)).map((r) => r.ordinal), [1, 2], 'the ordinals did not close up');
  });

  test('the sweep will not delete a picture a listing still shows (the guard\'s third member)', async () => {
    // A `wanted` listing, because this test ends by taking every picture off it — and a
    // listing that is not `wanted` may not be left without one (the photo floor, 0090).
    const mine = await listing(me, { offer: 'wantedBuy', group: 'wanted' });
    const pic = await picture(me);
    // The same picture is also this account's profile photo, then the photo is cleared: since 0304
    // the upload STAYS, because the listing still shows it (rev's multi-holder finding, H4i-1).
    await asApp(me, 'SELECT * FROM account_photo_set($1)', [pic.id]);
    await photosSet(me, mine, [pic.id]);
    await asApp(me, 'SELECT account_photo_clear()');
    assert.deepEqual((await db.query('SELECT held_by, detached_at FROM uploads WHERE id = $1', [pic.id])).rows[0], { held_by: 1, detached_at: null },
      'clearing the profile picture let go of an upload a listing still shows');
    // The GUARD, behind that invariant: let go anyway (past the trigger), the sweep still keeps it.
    await letGoWhileHeld(db, pic.id);
    const list = async () => (await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id);
    assert.ok(!(await list()).includes(pic.id),
      'the object would be deleted while a published listing still names its address');
    // Take it off the listing and nothing points at it any more — and the SAVE lets it go (taken back
    // first, so the release measured here is the door's own).
    await db.query('UPDATE uploads SET detached_at = NULL WHERE id = $1', [pic.id]);
    await photosSet(me, mine, []);
    assert.notEqual((await db.query('SELECT held_by, detached_at FROM uploads WHERE id = $1', [pic.id])).rows[0].detached_at, null, 'the save that dropped the last holder did not let the upload go');
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [pic.id]);
    assert.ok((await list()).includes(pic.id), 'nothing references it and it is still not swept');
  });

  test('the door answers to the app alone, and the write surface is unchanged', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
          [role, 'listing_photos_set(uuid,uuid[])', 'EXECUTE'])).rows[0].v,
        may, `${role} EXECUTE on listing_photos_set`);
    }
    // The app still INSERTS and UPDATES listings and their images directly — this batch
    // changed WHICH rows, not whether. DELETE on `listings` was taken away later, by 0242,
    // because a hard delete cascades the picture rows away and strands their objects in the
    // store: withdrawal is `listing_withdraw` (0241) and nothing else.
    const listings = (await db.query("SELECT ins, upd, del FROM app_write_surface WHERE table_name = 'listings'")).rows[0];
    assert.deepEqual([listings.ins, listings.upd, listings.del], [true, true, false]);
    const images = (await db.query("SELECT ins, upd, del FROM app_write_surface WHERE table_name = 'listing_images'")).rows[0];
    assert.deepEqual([images.ins, images.upd, images.del], [true, true, true],
      'the images must stay deletable: replacing a listing\'s photographs deletes rows');
  });
});
