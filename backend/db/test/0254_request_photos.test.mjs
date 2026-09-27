// منصة مقاولون — 0254: a project's two galleries, from checked uploads.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { letGoWhileHeld } from './held-upload.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180006';
const STRANGER = '+966552180007';

let db, app, worker, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CUSTOMER, STRANGER]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`,
    [phone, name])).rows[0].id;
  me = await mk(CUSTOMER, 'عميل'); other = await mk(STRANGER, 'غريب');
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, other]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CUSTOMER, STRANGER]]);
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
const project = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه') RETURNING id`,
  [customer, `مشروع-${++n}-${Date.now()}`])).rows[0].id;
const setPhotos = (who, id, site, insp) => asApp(who,
  'SELECT outcome, photos FROM request_photos_set($1, $2::uuid[], $3::uuid[])', [id, site, insp])
  .then((r) => r.rows[0]);
const photosOf = async (id) => (await db.query(
  `SELECT kind::text AS kind, ordinal, upload_id FROM request_photos
    WHERE request_id = $1 ORDER BY kind, ordinal`, [id])).rows;

describe('0254 the two galleries', () => {
  test('site and inspiration are set together, each with its own ordinals from one', async () => {
    const id = await project(me);
    const site = [await picture(me), await picture(me)];
    const insp = [await picture(me)];
    assert.deepEqual(
      await setPhotos(me, id, site.map((p) => p.id), insp.map((p) => p.id)),
      { outcome: 'set', photos: 3 });
    const rows = await photosOf(id);
    // THE ORDINALS RESTART PER KIND, which is what makes this door unlike its three siblings:
    // the primary key is (request_id, kind, ordinal), not (parent_id, ordinal).
    assert.deepEqual(rows.filter((r) => r.kind === 'site').map((r) => r.ordinal), [1, 2]);
    assert.deepEqual(rows.filter((r) => r.kind === 'inspiration').map((r) => r.ordinal), [1]);
    assert.deepEqual(rows.filter((r) => r.kind === 'site').map((r) => r.upload_id),
      site.map((p) => p.id));
  });

  test('SIX PER KIND, not six in total', async () => {
    const id = await project(me);
    const six = []; for (let i = 0; i < 6; i++) six.push((await picture(me)).id);
    const sixMore = []; for (let i = 0; i < 6; i++) sixMore.push((await picture(me)).id);
    // Twelve pictures is fine — six in each gallery.
    assert.deepEqual(await setPhotos(me, id, six, sixMore), { outcome: 'set', photos: 12 });
    // Seven in one is not.
    assert.equal((await setPhotos(me, id, [...six, (await picture(me)).id], [])).outcome,
      'too_many_photos');
    assert.equal((await photosOf(id)).length, 12, 'a refused save changed the project');
  });

  test('one picture may not be in BOTH galleries, nor twice in one', async () => {
    const id = await project(me);
    const p = await picture(me);
    // ACROSS the two lists: the primary key would allow it (different `kind`), and the sweep's
    // guard would then hold the object alive after only one row was removed.
    assert.equal((await setPhotos(me, id, [p.id], [p.id])).outcome, 'duplicate_photo');
    // And within one list, where the primary key would raise 23505 — a 500 where an answer
    // belongs.
    assert.equal((await setPhotos(me, id, [p.id, p.id], [])).outcome, 'duplicate_photo');
    assert.equal((await photosOf(id)).length, 0, 'a refused save wrote something');
  });

  test('somebody else\'s project, and somebody else\'s picture', async () => {
    const mine = await project(me);
    const theirs = await project(other);
    const p = await picture(me);
    assert.equal((await setPhotos(me, theirs, [p.id], [])).outcome, 'unknown');
    assert.equal((await setPhotos(me, '01890a5d-ac96-774b-bcce-b30209a00999', [], [])).outcome, 'unknown');
    const notMine = await picture(other);
    // Checked across BOTH lists, so a stranger's picture in the inspiration gallery is caught
    // even when the site gallery is clean.
    assert.equal((await setPhotos(me, mine, [p.id], [notMine.id])).outcome, 'unknown_photo');
    assert.equal((await photosOf(mine)).length, 0, 'the refusal wrote the site gallery anyway');
  });

  test('replacing lets the dropped pictures go, and keeps the ones that stay', async () => {
    const id = await project(me);
    const a = await picture(me), b = await picture(me), c = await picture(me);
    await setPhotos(me, id, [a.id, b.id], []);
    // `b` MOVES BETWEEN GALLERIES and must not be let go: the detach compares against the
    // combined list, not against one kind.
    assert.deepEqual(await setPhotos(me, id, [a.id], [b.id, c.id]), { outcome: 'set', photos: 3 });
    const detached = async (u) => (await db.query(
      'SELECT detached_at FROM uploads WHERE id = $1', [u])).rows[0].detached_at;
    assert.equal(await detached(a.id), null, 'a kept picture was let go');
    assert.equal(await detached(b.id), null, 'a picture that only changed gallery was let go');
    // And one genuinely dropped is released.
    await setPhotos(me, id, [a.id], []);
    assert.ok(await detached(b.id), 'a dropped picture is stored for ever');
    assert.ok(await detached(c.id), 'a dropped picture is stored for ever');
  });

  test('the sweep holds a referenced object and takes it once the project lets go', async () => {
    const id = await project(me);
    const p = await picture(me);
    await setPhotos(me, id, [p.id], []);
    // Built past 0304's invariant (`letGoWhileHeld`): the guard is the defence behind the counter.
    await letGoWhileHeld(db, p.id);
    const sweep = async () => (await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id);
    assert.ok(!(await sweep()).includes(p.id), 'the sweep would delete a picture a project shows');
    await db.query('UPDATE request_photos SET upload_id = NULL WHERE upload_id = $1', [p.id]);
    assert.ok((await sweep()).includes(p.id), 'an unreferenced picture is paid for for ever');
  });

  test('the door is the app\'s alone, and NULL lists are refused', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal((await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
        [role, 'request_photos_set(uuid,uuid[],uuid[])', 'EXECUTE'])).rows[0].v, may,
        `${role} EXECUTE on request_photos_set`);
    }
    const id = await project(me);
    await assert.rejects(() => setPhotos(me, id, null, []), (e) => e.code === '22023');
    for (const priv of ['INSERT', 'UPDATE']) {
      assert.equal((await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS v',
        ['mokawlon_app', 'request_photos', 'upload_id', priv])).rows[0].v, false,
        `the app can write request_photos.upload_id directly (${priv})`);
    }
  });

  test('this door is deliberately NOT in the family pin, and the reason is its key', async () => {
    // The three photograph doors are one body. This one is not, and 0254 says why: its
    // primary key carries a KIND. Asserted from the catalogue rather than from the comment,
    // so the justification stays true — if `request_photos` ever loses its kind column, the
    // argument for keeping this door separate has gone and somebody should know.
    const { rows: [k] } = await db.query(
      `SELECT count(*) AS n FROM information_schema.key_column_usage
        WHERE table_name = 'request_photos' AND column_name = 'kind'`);
    assert.equal(Number(k.n), 1, 'request_photos no longer keys on kind; revisit the family pin');
    for (const t of ['listing_images', 'property_images', 'sponsored_ad_images']) {
      const { rows: [s] } = await db.query(
        `SELECT count(*) AS n FROM information_schema.columns
          WHERE table_name = $1 AND column_name = 'kind'`, [t]);
      assert.equal(Number(s.n), 0, `${t} grew a kind column; the four doors may now be one`);
    }
  });
});
