// منصة مقاولون — 0370 (REPORT-HOLD, owner 6 Nov: "Keep the photos on a report"): a picture dropped from a project — by
// an edit (B6) or with the whole project (B5) — while the project has an OPEN report keeps its file until that report
// closes; then it is let go through the one release door. A project with no open report lets go at once, as before.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { me: '+966552183657', reporter: '+966552183658', mod: '+966552183659' };
let db, app, ids = {}, session;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH))
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, k])).rows[0].id;
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids.me]);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.mod]);
  session = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [ids.mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
    [ids.mod, session]);
});
async function cleanup() {
  await db.query('DELETE FROM reports WHERE reporter_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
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
/** The moderator's door, as O3 calls it: elevated, through the session the elevation was made on. */
const resolve = async (report, status) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [ids.mod, session]);
    await app.query('SELECT report_resolve($1, $2::report_status)', [report, status]); await app.query('COMMIT');
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** A picture all the way through U1 and U2 (0233). */
const picture = async (who) => {
  const s = (await asApp(who, "SELECT * FROM upload_sign('public_image', 'image/webp', 512)")).rows[0];
  const row = (await db.query('SELECT public_key FROM uploads WHERE id = $1', [s.id])).rows[0];
  const done = (await asApp(who, 'SELECT * FROM upload_complete($1, 512, $2, $3)',
    [s.id, 'image/webp', 'https://files.mokawlon.com/' + row.public_key])).rows[0];
  assert.equal(done.outcome, 'done');
  return { id: s.id, url: done.url };
};
let n = 0;
const add = async (pics) => {
  const title = `مشروع مبلغ عنه ${++n}`;
  const r = (await asApp(ids.me, "SELECT * FROM portfolio_add($1::uuid[], $2, 'تفاصيل')", [pics.map((p) => p.id), title])).rows[0];
  assert.equal(r.outcome, 'added');
  return (await db.query('SELECT id FROM contractor_portfolio WHERE account_id = $1 AND title = $2', [ids.me, title])).rows[0].id;
};
const put = (project, list) => asApp(ids.me, 'SELECT * FROM portfolio_photos_put($1, $2::jsonb)', [project, JSON.stringify(list.map((p) => ({ upload: p.id })))])
  .then((r) => r.rows[0]);
const remove = (project) => asApp(ids.me, 'SELECT portfolio_remove($1) AS o', [project]).then((r) => r.rows[0].o);
/** A report on the project, filed as O1b files one: by the project's id, the maker named. */
const report = async (project) => (await db.query(
  `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id) VALUES ($1, $2, 'ideaPhoto', 'spam', $3) RETURNING id`,
  [ids.reporter, ids.me, project])).rows[0].id;
const state = async (u) => (await db.query('SELECT held_by, detached_at IS NOT NULL AS let_go FROM uploads WHERE id = $1', [u]))
  .rows.map((r) => ({ held_by: Number(r.held_by), let_go: r.let_go }))[0];
const held = async (report_) => (await db.query('SELECT upload_id, image_url FROM report_held_photos WHERE report_id = $1 ORDER BY upload_id', [report_]))
  .rows.map((r) => [r.upload_id, r.image_url]);
const HELD = { held_by: 1, let_go: false };
const GONE = { held_by: 0, let_go: true };

describe('0370 a reported project\'s pictures are kept until the report closes', () => {
  test('an edit under an open report: the dropped picture is held with its address, the project stays hidden; closing lets it go', async () => {
    const [a, b, c] = [await picture(ids.me), await picture(ids.me), await picture(ids.me)];
    const p = await add([a, b, c]);
    const r = await report(p);
    await db.query('UPDATE contractor_portfolio SET is_hidden = true WHERE id = $1', [p]);
    assert.deepEqual(await put(p, [c, a]), { outcome: 'set', photos: 2 });
    assert.deepEqual(await state(b.id), HELD, 'a picture dropped under an open report was let go');
    assert.deepEqual(await held(r), [[b.id, b.url]]);
    assert.equal((await db.query('SELECT is_hidden FROM contractor_portfolio WHERE id = $1', [p])).rows[0].is_hidden, true,
      'an edit brought a hidden project back');
    await resolve(r, 'dismissed');
    assert.deepEqual(await held(r), []);
    assert.deepEqual(await state(b.id), GONE, 'closing the report did not let the held picture go');
    for (const k of [a, c]) assert.deepEqual(await state(k.id), HELD, 'closing the report let go a picture still shown');
  });

  test('with no open report an edit lets go at once, as before — a closed report holds nothing', async () => {
    const [a, b] = [await picture(ids.me), await picture(ids.me)];
    const p = await add([a, b]);
    const r = await report(p);
    await resolve(r, 'resolved');
    assert.deepEqual(await put(p, [a]), { outcome: 'set', photos: 1 });
    assert.deepEqual(await state(b.id), GONE);
    assert.deepEqual(await held(r), []);
  });

  test('a project removed under an open report: every picture held for each open report; the last close lets each go', async () => {
    const [a, b] = [await picture(ids.me), await picture(ids.me)];
    const p = await add([a, b]);
    const [r1, r2] = [await report(p), await report(p)];
    assert.equal(await remove(p), 'removed');
    for (const k of [a, b]) assert.deepEqual(await state(k.id), { held_by: 2, let_go: false }, 'a removed project\'s picture was let go under its reports');
    assert.deepEqual((await held(r1)).map(([u]) => u).sort(), [a.id, b.id].sort());
    await resolve(r1, 'resolved');
    for (const k of [a, b]) assert.deepEqual(await state(k.id), HELD, 'one report closing let go what another still holds');
    await resolve(r2, 'dismissed');
    for (const k of [a, b]) assert.deepEqual(await state(k.id), GONE);
  });

  test('a report on another project, or on another kind, holds nothing here', async () => {
    const [a, b, x] = [await picture(ids.me), await picture(ids.me), await picture(ids.me)];
    const p = await add([a, b]);
    const elsewhere = await add([x]);
    const r = await report(elsewhere);
    const profile = (await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id) VALUES ($1, $2, 'profile', 'spam', $3) RETURNING id`,
      [ids.reporter, ids.me, p])).rows[0].id;
    assert.deepEqual(await put(p, [a]), { outcome: 'set', photos: 1 });
    assert.deepEqual(await state(b.id), GONE);
    assert.deepEqual(await held(r), []);
    assert.deepEqual(await held(profile), []);
  });

  test('the sweep\'s list names the table, the triggers fire in the order the count needs, and nobody reaches it', async () => {
    const det = (await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'uploads_detached'")).rows[0].prosrc;
    assert.match(det, /FROM report_held_photos h WHERE h\.upload_id = u\.id/);
    // Same event, same timing: Postgres fires them by name, and the release must ask after the count went down.
    const trg = (await db.query(`SELECT tgname FROM pg_trigger WHERE tgrelid = 'report_held_photos'::regclass AND NOT tgisinternal
                                  AND tgtype & 8 = 8 ORDER BY tgname`)).rows.map((r) => r.tgname);
    assert.deepEqual(trg, ['uploads_hold', 'uploads_hold_then_let_go']);
    for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      const t = (await db.query("SELECT has_table_privilege($1, 'report_held_photos', 'SELECT,INSERT,UPDATE,DELETE') AS p", [role])).rows[0].p;
      assert.equal(t, false, `${role} reaches report_held_photos`);
      for (const fn of ['portfolio_report_hold(uuid, uuid[])', 'trg_report_held_photo_let_go()', 'trg_report_closed_lets_held_photos_go()']) {
        const f = (await db.query('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS p', [role, fn])).rows[0].p;
        assert.equal(f, false, `${role} may call ${fn}`);
      }
    }
    // B5 and B6 kept their grants: the app's, nobody else's.
    for (const fn of ['portfolio_photos_put(uuid, jsonb)', 'portfolio_remove(uuid)']) {
      const got = [];
      for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro'])
        if ((await db.query('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS p', [role, fn])).rows[0].p) got.push(role);
      assert.deepEqual(got, ['mokawlon_app'], fn);
    }
  });
});
