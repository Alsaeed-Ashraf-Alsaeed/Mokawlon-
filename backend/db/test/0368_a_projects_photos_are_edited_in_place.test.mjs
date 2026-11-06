// منصة مقاولون — 0368: a published project's pictures are edited in place (GALLERY-EDIT). One ordered list, the first
// the cover; a migrated cover kept by its address; what the edit drops is let go in the same call; every refusal by
// name and before anything is written.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { me: '+966552183653', other: '+966552183654' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH))
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
  for (const k of ['me', 'other']) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
});
async function cleanup() {
  await db.query('DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const codeOf = async (run) => { try { await run(); return null; } catch (e) { return e.code; } };
/** A picture all the way through U1 and U2 (0233). */
const picture = async (who) => {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done');
  return { id: s.id, url: done.url };
};
const add = async (who, pics, title = 'مشروع') => {
  const r = (await asApp(who, "SELECT * FROM portfolio_add($1::uuid[], $2, 'تفاصيل')", [pics.map((p) => p.id), title])).rows[0];
  assert.equal(r.outcome, 'added');
  return (await db.query('SELECT id FROM contractor_portfolio WHERE account_id = $1 AND title = $2', [who, title])).rows[0].id;
};
const put = (who, project, list) => asApp(who, 'SELECT * FROM portfolio_photos_put($1, $2::jsonb)', [project, JSON.stringify(list)])
  .then((r) => r.rows[0]);
const up = (p) => ({ upload: p.id });
/** The project as stored: [url, upload] for the cover, then for each other picture in its order. */
const album = async (project) => {
  const c = (await db.query('SELECT image_url, upload_id FROM contractor_portfolio WHERE id = $1', [project])).rows[0];
  const rest = (await db.query('SELECT ordinal, image_url, upload_id FROM contractor_portfolio_photos WHERE portfolio_id = $1 ORDER BY ordinal', [project])).rows;
  assert.deepEqual(rest.map((r) => r.ordinal), rest.map((_, i) => i + 2), 'the ordinals are not 2.. in order');
  return [[c.image_url, c.upload_id], ...rest.map((r) => [r.image_url, r.upload_id])];
};
const state = async (u) => (await db.query('SELECT held_by, detached_at IS NOT NULL AS let_go FROM uploads WHERE id = $1', [u]))
  .rows.map((r) => ({ held_by: Number(r.held_by), let_go: r.let_go }))[0];

describe('0368 a project\'s pictures are edited in place', () => {
  test('drop one, add one, reorder, a new cover: one call, the dropped one let go, the rest held', async () => {
    const [a, b, c, d] = [await picture(ids.me), await picture(ids.me), await picture(ids.me), await picture(ids.me)];
    const p = await add(ids.me, [a, b, c], 'مجلس');
    // b dropped, d added, c the new cover, a moved to last.
    assert.deepEqual(await put(ids.me, p, [up(c), up(d), up(a)]), { outcome: 'set', photos: 3 });
    assert.deepEqual(await album(p), [[c.url, c.id], [d.url, d.id], [a.url, a.id]]);
    assert.deepEqual(await state(b.id), { held_by: 0, let_go: true }, 'the dropped picture was not let go in the call');
    for (const k of [a, c, d]) assert.deepEqual(await state(k.id), { held_by: 1, let_go: false }, 'a picture still shown was let go');
    // Down to the cover alone: a one-picture project, as every one before 0365.
    assert.deepEqual(await put(ids.me, p, [up(a)]), { outcome: 'set', photos: 1 });
    assert.deepEqual(await album(p), [[a.url, a.id]]);
    for (const k of [c, d]) assert.equal((await state(k.id)).let_go, true);
  });

  test('refused by name, nothing written: another\'s project, eleven, twice, not theirs, in another project, none', async () => {
    const [a, b] = [await picture(ids.me), await picture(ids.me)];
    const p = await add(ids.me, [a, b], 'مطبخ');
    const before = await album(p);
    const elsewhere = await picture(ids.me); await add(ids.me, [elsewhere], 'آخر');
    const theirs = await picture(ids.other);
    const eleven = []; for (let i = 0; i < 11; i++) eleven.push(up(await picture(ids.me)));
    const cases = [
      [ids.other, [up(a)], 'unknown'],                           // not the caller's project: B5's one answer
      [ids.me, eleven, 'too_many_photos'],
      [ids.me, [up(a), up(b), up(a)], 'duplicate_photo'],
      [ids.me, [up(a), up(theirs)], 'unknown_photo'],
      [ids.me, [up(a), up(elsewhere)], 'already_used'],
      [ids.me, [up(a), { keep: b.url }], 'photo_has_upload'],     // an uploaded picture's address sent as a keep
      [ids.me, [up(a), { keep: 'https://files.mokawlon.com/public/images/never.webp' }], 'photo_gone'],
    ];
    for (const [who, list, outcome] of cases) {
      assert.equal((await put(who, p, list)).outcome, outcome, `${outcome}`);
      assert.deepEqual(await album(p), before, `${outcome} wrote something`);
    }
    assert.equal((await put(ids.me, '00000000-0000-4000-8000-000000000000', [up(a)])).outcome, 'unknown', 'no such project');
    assert.equal(await codeOf(() => put(ids.me, p, [])), '22023', 'a project with no cover');
    assert.equal(await codeOf(() => put(ids.me, p, [{ upload: a.id, keep: a.url }])), '22023', 'an entry both at once');
    assert.equal(await codeOf(() => asApp(ids.me, 'SELECT * FROM portfolio_photos_put(NULL, NULL)')), '22023');
    for (const k of [a, b]) assert.deepEqual(await state(k.id), { held_by: 1, let_go: false });
  });

  test('REVIEW-GE F2/F3: the other halves of each refusal, and the cap\'s own edge', async () => {
    const [a, b, c] = [await picture(ids.me), await picture(ids.me), await picture(ids.me)];
    const p = await add(ids.me, [a], 'حدود');
    const q = await add(ids.me, [b, c], 'جار');                  // c is q's second picture, not its cover
    const before = await album(p);
    // Another project's PHOTO, as the cover and further on: refused by name, never a raw unique violation.
    assert.equal((await put(ids.me, p, [up(c)])).outcome, 'already_used', 'another project\'s photo as the cover');
    assert.equal((await put(ids.me, p, [up(a), up(c)])).outcome, 'already_used', 'another project\'s photo further on');
    // By ADDRESS (0238): a fresh upload whose address is already another project's cover.
    const twin = await picture(ids.me);
    await db.query(`INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url) VALUES ($1, 160, 'بالعنوان', $2)`, [ids.me, twin.url]);
    assert.equal((await put(ids.me, p, [up(a), up(twin)])).outcome, 'already_used', 'an address another project shows');
    // Not finished, and let go: one answer, `unknown_photo`.
    const unfinished = (await db.query(
      `INSERT INTO uploads (account_id, kind, object_key, content_type, bytes) VALUES ($1, 'public_image', 'public/images/' || gen_random_uuid() || '.webp', 'image/webp', 64) RETURNING id`,
      [ids.me])).rows[0].id;
    assert.equal((await put(ids.me, p, [up(a), { upload: unfinished }])).outcome, 'unknown_photo', 'an unfinished upload');
    const loose = await picture(ids.me);
    await db.query('UPDATE uploads SET detached_at = now() WHERE id = $1', [loose.id]);
    assert.equal((await put(ids.me, p, [up(a), up(loose)])).outcome, 'unknown_photo', 'an upload let go');
    assert.deepEqual(await album(p), before, 'a refusal wrote something');
    // Ten is the cap, and ten are taken.
    const ten = [up(a)]; for (let i = 0; i < 9; i++) ten.push(up(await picture(ids.me)));
    assert.deepEqual(await put(ids.me, p, ten), { outcome: 'set', photos: 10 });
  });

  test('REVIEW-GE F1: an ideabook\'s copy of a dropped picture is no longer "published"; the kept one\'s still is', async () => {
    const [a, b] = [await picture(ids.me), await picture(ids.me)];
    const p = await add(ids.me, [a, b], 'مفضلة');
    const book = (await db.query(`INSERT INTO ideabooks (account_id, title) VALUES ($1, 'أفكاري') RETURNING id`, [ids.other])).rows[0].id;
    await db.query(
      `INSERT INTO ideabook_items (book_id, ordinal, image_url, portfolio_id, contractor_id) VALUES ($1, 1, $2, $4, $5), ($1, 2, $3, $4, $5)`,
      [book, a.url, b.url, p, ids.me]);
    const published = async () => (await db.query(
      'SELECT image_url, still_published FROM ideabook_contents WHERE book_id = $1 ORDER BY ordinal', [book])).rows.map((r) => r.still_published);
    assert.deepEqual(await published(), [true, true], 'CONTROL: both live before the edit');
    assert.deepEqual(await put(ids.me, p, [up(a)]), { outcome: 'set', photos: 1 });
    assert.deepEqual(await published(), [true, false], 'the dropped picture still reads as published, or the kept one does not');
  });

  test('a MIGRATED project keeps its old picture by address, at the cover or further on, and takes new ones', async () => {
    const old = 'https://files.mokawlon.com/public/images/migrated-0368.webp';
    const p = (await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, title, image_url) VALUES ($1, 150, 'قديم', $2) RETURNING id`,
      [ids.me, old])).rows[0].id;
    const n = await picture(ids.me);
    assert.deepEqual(await put(ids.me, p, [up(n), { keep: old }]), { outcome: 'set', photos: 2 });
    assert.deepEqual(await album(p), [[n.url, n.id], [old, null]], 'the old picture moved off the cover');
    // And back to the cover, still by its address; the new one dropped and let go.
    assert.deepEqual(await put(ids.me, p, [{ keep: old }]), { outcome: 'set', photos: 1 });
    assert.deepEqual(await album(p), [[old, null]]);
    assert.equal((await state(n.id)).let_go, true);
    // One kept address twice is one picture twice.
    assert.equal((await put(ids.me, p, [{ keep: old }, { keep: old }])).outcome, 'duplicate_photo');
    // Another project's migrated address is not this one's to keep.
    const q = await add(ids.me, [await picture(ids.me)], 'جديد');
    assert.equal((await put(ids.me, q, [{ keep: old }])).outcome, 'photo_gone');
  });

  test('grants: the app alone may call it', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false], ['public', false]]) {
      assert.equal((await db.query("SELECT has_function_privilege($1, 'portfolio_photos_put(uuid,jsonb)', 'EXECUTE') AS v", [role])).rows[0].v, may, role);
    }
  });
});
