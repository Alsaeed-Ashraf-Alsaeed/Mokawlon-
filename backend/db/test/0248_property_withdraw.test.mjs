// منصة مقاولون — 0248: an owner takes their advertisement down, and its pictures go with it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const SELLER = '+966552170094';
const STRANGER = '+966552170095';

let db, app, worker, me, other;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[SELLER, STRANGER]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`,
    [phone, name])).rows[0].id;
  me = await mk(SELLER, 'مالك'); other = await mk(STRANGER, 'غريب');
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
/** An advertisement with its three photographs, in one transaction (the floor is deferred). */
async function property(owner) {
  const tag = `${++n}-${Date.now()}`;
  const pics = [await picture(owner), await picture(owner), await picture(owner)];
  await db.query('BEGIN');
  try {
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               area, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, 'فيلا للبيع في حي النرجس', 'villa', 'sale', 'sale', 400, '7000012345',
               (now() AT TIME ZONE 'Asia/Riyadh')::date + 365) RETURNING id`,
      [owner, `فيلا-${tag}`])).rows[0].id;
    for (const [i, p] of pics.entries()) {
      await db.query(
        'INSERT INTO property_images (property_id, ordinal, url, upload_id) VALUES ($1, $2, $3, $4)',
        [id, i + 1, p.url, p.id]);
    }
    await db.query('COMMIT');
    return { id, pics };
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const withdraw = (who, id) =>
  asApp(who, 'SELECT property_withdraw($1) AS o', [id]).then((r) => r.rows[0].o);
const rowOf = async (id) => (await db.query(
  'SELECT deleted_at, is_active, status FROM properties WHERE id = $1', [id])).rows[0];
const detachedAt = async (id) => (await db.query(
  'SELECT detached_at FROM uploads WHERE id = $1', [id])).rows[0]?.detached_at ?? null;

describe('0248 withdrawing a property advertisement', () => {
  test('it comes off the board, the row stays, and the pictures are let go', async () => {
    const { id, pics } = await property(me);
    assert.equal(await withdraw(me, id), 'withdrawn');
    const row = await rowOf(id);
    assert.ok(row.deleted_at, 'the advertisement is not marked withdrawn');
    // `is_active` MATTERS TWICE HERE: a withdrawn advertisement left switched on is a row the
    // licence sweep keeps finding, and its owner would be told their licence had lapsed on an
    // advertisement they took down themselves.
    assert.equal(row.is_active, false, 'a withdrawn advertisement must not be active');
    // SOFT: the record survives, because an advertisement somebody enquired about is the
    // other half of a conversation.
    assert.equal(Number((await db.query(
      'SELECT count(*) FROM properties WHERE id = $1', [id])).rows[0].count), 1);
    // And it is off every public surface.
    assert.equal(Number((await db.query(
      'SELECT count(*) FROM properties_live WHERE id = $1', [id])).rows[0].count), 0);
    // THE PICTURES: all three let go, and the rows' claim on them released, or the sweep's
    // guard would hold the objects alive against the detach that was just made.
    for (const p of pics) assert.ok(await detachedAt(p.id), 'a photograph is still nobody\'s to sweep');
    assert.deepEqual(
      (await db.query('SELECT upload_id FROM property_images WHERE property_id = $1', [id])).rows
        .map((r) => r.upload_id), [null, null, null],
      'the image rows still claim their uploads, so the guard will keep the objects for ever');
    // Which means the worker will actually take them.
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = ANY($1)",
      [pics.map((p) => p.id)]);
    const stale = (await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id);
    for (const p of pics) {
      assert.ok(stale.includes(p.id), 'a withdrawn advertisement\'s photograph is stored for ever');
    }
  });

  test('somebody else\'s advertisement is unknown, and twice over is not an error', async () => {
    const { id } = await property(me);
    assert.equal(await withdraw(other, id), 'unknown', 'a stranger withdrew another owner\'s advert');
    assert.equal((await rowOf(id)).deleted_at, null);
    assert.equal(await withdraw(me, id), 'withdrawn');
    assert.equal(await withdraw(me, id), 'unknown',
      'an already-withdrawn advertisement answers the same as a missing one');
    assert.equal(await withdraw(me, '01890a5d-ac96-774b-bcce-b30209a00999'), 'unknown');
    await assert.rejects(() => withdraw(me, null), (e) => e.code === '22023');
  });

  test('0248: the hard DELETE the door replaces is taken away from the app', async () => {
    // The door is soft BECAUSE a hard delete cascades `property_images` away and strands
    // their objects — the same thing measured on the listings side in batch 22, and reopened
    // here the moment 0246 gave `property_images` an `upload_id`.
    assert.equal(
      (await db.query("SELECT has_table_privilege('mokawlon_app', 'properties', 'DELETE') AS v")).rows[0].v,
      false, 'the app can still hard-delete an advertisement, stranding its photographs');
    assert.equal(
      (await db.query("SELECT del FROM app_write_surface WHERE table_name = 'properties'")).rows[0].del,
      false, 'the declaration still says the app may delete an advertisement');
    // Behaviourally, on the app's OWN advertisement — the row it is otherwise allowed to write.
    const { id } = await property(me);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', 'user', true)");
      await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
      await assert.rejects(() => app.query('DELETE FROM properties WHERE id = $1', [id]),
        (e) => e.code === '42501', 'the app deleted its own advertisement outright');
    } finally { await app.query('ROLLBACK'); }
    // And the owner's real route still works.
    assert.equal(await withdraw(me, id), 'withdrawn');
  });

  test('the door is the app\'s alone, and the app still cannot write deleted_at itself', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal(
        (await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
          [role, 'property_withdraw(uuid)', 'EXECUTE'])).rows[0].v,
        may, `${role} EXECUTE on property_withdraw`);
    }
    // THE LOCK IS WHY THE DOOR EXISTS: `deleted_at` is app-locked (0080), so withdrawal
    // cannot be done in a grant and a handler bug cannot do it by accident.
    assert.equal(
      (await db.query("SELECT has_column_privilege('mokawlon_app', 'properties', 'deleted_at', 'UPDATE') AS v")).rows[0].v,
      false, 'the app can mark an advertisement deleted without going through the door');
  });

  test('the FOUR withdrawal doors are one door, and the owner column is visible', async () => {
    // Was a TWO-way pin; 0252 added the third sibling. Same amendment as the photograph
    // family: THE OWNERSHIP COLUMN IS NOT MAPPED, so the line deciding whose rows a caller
    // may touch appears in the diff instead of being absorbed into the name list
    // (`mokawlon-a0`, closing batch 26).
    const NAMES = [
      // All four take `p_id`, so there is no per-entity parameter name to map. The first
      // version mapped `p_listing_id` and friends — names these bodies do not contain — and
      // reported five differing lines that were the instrument. Third time a normaliser in
      // this repo has done that; it is why the controls below exist.
      ['listing_withdraw', 'listing_images', 'listing_id', 'listings', 'listing'],
      ['property_withdraw', 'property_images', 'property_id', 'properties', 'property'],
      ['ad_withdraw', 'sponsored_ad_images', 'ad_id', 'sponsored_ads', 'ad'],
      ['request_withdraw', 'request_photos', 'request_id', 'requests', 'request'],
    ];
    const TOKENS = ['FN', 'CHILD', 'PARENT_ID', 'PARENT', 'PARENT'];
    const OWNER_LINE = [/owner_id = me/, /owner_id = me/, /publisher_id = me/, /customer_id = me/];
    const normalise = (src, row) => {
      let t = src.replace(/--[^\n]*/g, '');
      for (const [i, name] of row.entries()) {
        t = t.replace(new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`, 'g'), TOKENS[i]);
      }
      return t.replace(/\s+/g, ' ').replaceAll("'an PARENT id", "'a PARENT id")
        .replaceAll(';', ';\n').split('\n').map((l) => l.trim()).filter(Boolean);
    };
    const bodies = [];
    for (const row of NAMES) {
      const { rows: [r] } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [row[0]]);
      assert.ok(r, `${row[0]} is missing, so this comparison would pass over nothing`);
      let src = String(r.prosrc);
      // 0390 (item 16): a project in progress is cancelled before it is deleted — the project door's third permitted
      // divergence, and one no board has. Taken out, each exactly once, so 0390 cannot change anything else unseen.
      if (row[0] === 'request_withdraw') {
        for (const [added, was] of [[' mine uuid; st request_status;', ' mine uuid;'],
          ['SELECT customer_id, status INTO mine, st FROM', 'SELECT customer_id INTO mine FROM'],
          ["  IF st = 'inProgress' THEN RETURN 'hired'; END IF;\n", '']]) {
          assert.equal(src.split(added).length - 1, 1, `request_withdraw: 0390's text not found exactly once: ${added}`);
          src = src.split(added).join(was);
        }
      }
      bodies.push(normalise(src, row));
    }
    for (const [i, b] of bodies.entries()) {
      const t = b.join(' ');
      assert.ok(t.includes('PARENT') && t.includes('CHILD'), `${NAMES[i][0]}: normalisation did not fire`);
      assert.ok(!t.includes('OWNER'), `${NAMES[i][0]}: the ownership column was normalised away`);
      assert.ok(t.includes('uploads') && !t.includes('uploPARENT'), `${NAMES[i][0]}: a token was MANGLED`);
      assert.ok(t.length > 500, `${NAMES[i][0]}: normalised to ${t.length} characters`);
    }
    const diff = (a, b) => a.filter((l, i) => b[i] !== l).concat(b.filter((l, i) => a[i] !== l));
    assert.deepEqual(diff(bodies[0], bodies[1]), [],
      'the listings and properties withdrawal doors have drifted apart');
    // The ad door differs ONLY on its ownership column — there is no ceiling here to diverge on.
    // FOUR doors now. Each differs from the listings one ONLY on its ownership column —
    // there is no ceiling on this family to diverge on — and that column is unmapped on
    // purpose so it appears here rather than being absorbed.
    // THE PERMITTED DIVERGENCES ARE DECLARED PER DOOR, and the fourth earned a second one.
    //
    // `requests` HAS NO `is_active` COLUMN — measured, where all three boards do — so its
    // withdrawal marks `deleted_at` and nothing else. The other three also switch the row off,
    // because a live row left active is one their expiry sweeps keep finding. A project has no
    // such sweep and no such column.
    //
    // The pin found that rather than my declaring it: I added the fourth door expecting one
    // divergence and it reported two. That is the pin working — a claim of equivalence that
    // stops being true should fail, not be widened until the difference disappears.
    const PERMITTED = [
      [2, 'ad', [/(owner_id|publisher_id) = me/]],
      [3, 'request', [/(owner_id|customer_id) = me/, /deleted_at = now\(\)/]],
    ];
    for (const [i, name, allowed] of PERMITTED) {
      const d = diff(bodies[0], bodies[i]);
      for (const line of d) {
        assert.ok(allowed.some((re) => re.test(line)),
          `the ${name} door diverges somewhere it may not:\n${line}`);
      }
      assert.equal(d.length, allowed.length * 2,
        `the ${name} door diverges on ${d.length / 2} lines, not ${allowed.length}:\n` + d.join('\n'));
    }
    // And the one that is NOT about ownership is asserted positively, so a door that quietly
    // stopped switching its row off would red here rather than pass as "a permitted difference".
    for (const [i, name] of [[0, 'listing'], [1, 'property'], [2, 'ad']]) {
      assert.ok(bodies[i].some((l) => /is_active = false/.test(l)),
        `${name}_withdraw no longer switches the row off, so its expiry sweep keeps finding it`);
    }
    assert.ok(!bodies[3].some((l) => /is_active/.test(l)),
      'request_withdraw names is_active, which requests does not have');
    // And each scopes its lock CORRECTLY, which a diff cannot show.
    for (const [i, re] of OWNER_LINE.entries()) {
      assert.ok(bodies[i].some((l) => re.test(l)), `${NAMES[i][0]} does not scope by ${re.source}`);
    }
  });
});
