// منصة مقاولون — 0252/0253: taking an announcement down, and deciding on one.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PUBLISHER = '+966552180003';
const STRANGER = '+966552180004';
const MOD = '+966552180005';

let db, app, worker, me, other, mod, modSession;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[PUBLISHER, STRANGER, MOD]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`,
    [phone, name])).rows[0].id;
  me = await mk(PUBLISHER, 'ناشر'); other = await mk(STRANGER, 'غريب'); mod = await mk(MOD, 'مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  modSession = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days')
     RETURNING id`, [mod])).rows[0].id;
  // The elevation names a SESSION and the family is derived by a BEFORE trigger.
  await db.query(
    `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
     VALUES ($1, $2, now() + interval '12 hours')`, [mod, modSession]);
  // THE FIXTURE IS ONLY A FIXTURE IF IT WORKS.
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.account_id', $1, true)", [mod]);
  await app.query("SELECT set_config('app.session_id', $1, true)", [modSession]);
  assert.equal((await app.query('SELECT app_is_moderator() AS v')).rows[0].v, true,
    'the elevation fixture is not live, so every refusal below would be the wrong refusal');
  await app.query('ROLLBACK');
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[me, other, mod]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[PUBLISHER, STRANGER, MOD]]);
  await db?.end(); await app?.end(); await worker?.end();
});

const asApp = async (who, sql, params = [], session = null) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    if (session) await app.query("SELECT set_config('app.session_id', $1, true)", [session]);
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
async function ad(publisher, title = 'مؤسسة الإنشاءات الحديثة') {
  const tag = `${++n}-${Date.now()}`;
  return (await db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind)
     VALUES ($1, $2, $3, 'خدمات مقاولات عامة', 'offering') RETURNING id`,
    [publisher, `اعلان-${tag}`, title])).rows[0].id;
}
const withdraw = (who, id) => asApp(who, 'SELECT ad_withdraw($1) AS o', [id]).then((r) => r.rows[0].o);
const decide = (id, status, note = null, runDays = 30) => asApp(mod,
  'SELECT ad_review($1, $2::moderation_status, $3, $4) AS o', [id, status, note, runDays], modSession)
  .then((r) => r.rows[0].o);
const rowOf = async (id) => (await db.query(
  `SELECT status::text AS status, review_note, reviewed_by, deleted_at, is_active, expires_at,
          round(extract(epoch FROM (expires_at - now())) / 86400.0) AS run_days
     FROM sponsored_ads WHERE id = $1`, [id])).rows[0];
const noticesFor = async (who) => (await db.query(
  `SELECT title, body, type::text AS type, target_type::text AS target_type, target_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;

describe('0252 withdrawing a sponsored announcement', () => {
  test('it comes off the strip, the row stays, and the pictures are let go', async () => {
    const id = await ad(me);
    const pic = await picture(me);
    assert.equal((await asApp(me, 'SELECT outcome FROM ad_photos_set($1, $2::uuid[])',
      [id, [pic.id]])).rows[0].outcome, 'set');
    assert.equal(await withdraw(me, id), 'withdrawn');
    const row = await rowOf(id);
    assert.ok(row.deleted_at, 'the announcement is not marked withdrawn');
    // `is_active` false matters for the same reason it does on the property board:
    // `retire_expired_ads` sweeps live rows, and one left switched on keeps being found.
    assert.equal(row.is_active, false, 'a withdrawn announcement must not be active');
    assert.equal(Number((await db.query(
      'SELECT count(*) FROM sponsored_ads WHERE id = $1', [id])).rows[0].count), 1, 'the record is gone');
    assert.equal((await db.query(
      'SELECT upload_id FROM sponsored_ad_images WHERE ad_id = $1', [id])).rows[0].upload_id, null,
      'the image row still claims its upload, so the guard will keep the object for ever');
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = $1", [pic.id]);
    assert.ok((await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id)
      .includes(pic.id), 'a withdrawn announcement\'s picture is stored for ever');
  });

  test('somebody else\'s is unknown, twice over is not an error, and NULL is refused', async () => {
    const id = await ad(me);
    assert.equal(await withdraw(other, id), 'unknown', 'a stranger withdrew another publisher\'s ad');
    assert.equal((await rowOf(id)).deleted_at, null);
    assert.equal(await withdraw(me, id), 'withdrawn');
    assert.equal(await withdraw(me, id), 'unknown');
    assert.equal(await withdraw(me, '01890a5d-ac96-774b-bcce-b30209a00999'), 'unknown');
    await assert.rejects(() => withdraw(me, null), (e) => e.code === '22023');
  });

  test('0252: the hard DELETE the door replaces is taken away', async () => {
    assert.equal((await db.query(
      "SELECT has_table_privilege('mokawlon_app', 'sponsored_ads', 'DELETE') AS v")).rows[0].v,
      false, 'the app can still hard-delete an announcement, stranding its pictures');
    assert.equal((await db.query(
      "SELECT del FROM app_write_surface WHERE table_name = 'sponsored_ads'")).rows[0].del, false);
    const id = await ad(me);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role', 'user', true)");
      await app.query("SELECT set_config('app.account_id', $1, true)", [me]);
      await assert.rejects(() => app.query('DELETE FROM sponsored_ads WHERE id = $1', [id]),
        (e) => e.code === '42501', 'the app deleted its own announcement outright');
    } finally { await app.query('ROLLBACK'); }
    assert.equal(await withdraw(me, id), 'withdrawn');
  });
});

describe('0253 the decision, and the publisher\'s notice', () => {
  test('approved: the announcement runs, and the publisher is told', async () => {
    const id = await ad(me);
    assert.equal(await decide(id, 'approved'), 'decided');
    const row = await rowOf(id);
    assert.equal(row.status, 'approved');
    assert.equal(row.reviewed_by, mod);
    assert.equal(Number(row.run_days), 30, 'the run window is not the ad board\'s thirty days');
    const [notice] = (await noticesFor(me)).slice(-1);
    // NOT PORTED FROM FIREBASE — there is no `onAdDecided`. Derived from the product's own
    // copy: `sponsored_ad_form_page.dart` promises «إعلانك يظهر بين العقارات والمشاريع والمنتجات» (0522; it said
    // «أعلى الصفحة الرئيسية» until the owner moved the adverts into the boards, 27 Nov 2026).
    assert.equal(notice.title, 'تم نشر إعلانك المموّل');
    assert.equal(notice.body, 'إعلانك "مؤسسة الإنشاءات الحديثة" ظاهر الآن بين العقارات والمشاريع والمنتجات');
    assert.equal(notice.type, 'moderation');
    assert.equal(notice.target_type, 'sponsoredAd');
    assert.equal(notice.target_id, id);
    assert.equal(notice.by_system, true);
  });

  test('the DEFAULT run window is thirty days, and nothing had to ask for it', async () => {
    // A default nothing calls is a value nothing pins — a surviving mutant proved that in
    // batch 25. Two arguments only, so the defaults are what is measured.
    const id = await ad(me);
    assert.equal((await asApp(mod, `SELECT ad_review($1, 'approved'::moderation_status) AS o`,
      [id], modSession)).rows[0].o, 'decided');
    assert.equal(Number((await rowOf(id)).run_days), 30);
  });

  test('an EXISTING run window is kept, not extended — the one arm that is not a copy', async () => {
    // 0100's rule: `coalesce(expires_at, …)`. Both sibling doors overwrite; this one must not,
    // because an announcement may already carry the window its publisher was sold.
    const id = await ad(me);
    await db.query("UPDATE sponsored_ads SET expires_at = now() + interval '5 days' WHERE id = $1", [id]);
    assert.equal(await decide(id, 'approved', null, 30), 'decided');
    assert.equal(Number((await rowOf(id)).run_days), 5,
      'approving silently extended a window the publisher had already been sold');
  });

  test('rejected, with and without a note, and the truncations', async () => {
    const a = await ad(me);
    assert.equal(await decide(a, 'rejected', 'المحتوى لا يطابق شروط النشر'), 'decided');
    assert.equal((await noticesFor(me)).slice(-1)[0].title, 'لم يتم نشر إعلانك المموّل');
    assert.equal((await noticesFor(me)).slice(-1)[0].body,
      'إعلانك "مؤسسة الإنشاءات الحديثة": المحتوى لا يطابق شروط النشر');
    const b = await ad(me);
    assert.equal(await decide(b, 'rejected'), 'decided');
    assert.equal((await noticesFor(me)).slice(-1)[0].body,
      'إعلانك "مؤسسة الإنشاءات الحديثة" لم يُقبل. يمكنك تعديله وإعادة إرساله');
    // Forty on approval, thirty when a note follows, eighty for the note — the siblings'.
    const long = 'ا'.repeat(80);
    const c = await ad(me, long);
    await decide(c, 'approved');
    assert.equal((await noticesFor(me)).slice(-1)[0].body,
      `إعلانك "${'ا'.repeat(40)}…" ظاهر الآن بين العقارات والمشاريع والمنتجات`);
    const d = await ad(me, long);
    await decide(d, 'rejected', 'ن'.repeat(120));
    assert.equal((await noticesFor(me)).slice(-1)[0].body,
      `إعلانك "${'ا'.repeat(30)}…": ${'ن'.repeat(80)}…`);
  });

  test('THE INVARIANT: the publisher is told it is showing only when it IS', async () => {
    // 0255. The assertion is over the INVARIANT rather than either path that broke it, which
    // is `mokawlon-a0`'s framing and the reason it is worth having: it fails for an ETL row
    // with a spent window and for the edit-then-reapprove lifecycle alike, without knowing
    // that either exists.
    //
    // Whatever a decision does to `expires_at`, an approval that sends
    // «ظاهر الآن بين العقارات والمشاريع والمنتجات» must leave a row `sponsored_ads_live` returns.
    const onTheBoard = async (id) => Number((await db.query(
      'SELECT count(*) FROM sponsored_ads_live WHERE id = $1', [id])).rows[0].count);

    // THE LIFECYCLE THAT BROKE IT, with no ETL: approve, let the window run out, the
    // publisher edits (back to pending, window untouched — it is on the exempt list), and a
    // moderator approves again.
    const id = await ad(me);
    assert.equal(await decide(id, 'approved'), 'decided');
    await db.query("UPDATE sponsored_ads SET expires_at = now() - interval '5 days' WHERE id = $1", [id]);
    await db.query(`UPDATE sponsored_ads SET title = 'إعلان ممول محدث' WHERE id = $1`, [id]);
    assert.equal((await rowOf(id)).status, 'pending', 'the edit did not send it back for review');
    assert.equal(await decide(id, 'approved'), 'decided');

    const after = await rowOf(id);
    assert.equal(after.status, 'approved');
    const told = (await noticesFor(me)).slice(-1)[0];
    // THE INVARIANT ITSELF, under the owner's answer of 30 Oct 2026 (0349): approving an EDIT never restarts an ended
    // run, so the spent window is KEPT and the row is on no board — and the publisher is told so, not «ظاهر الآن».
    // 0255 replaced the window here instead, and this case passed only because the clock was moved and the sweep never
    // ran: run, the sweep switches the row off and nothing switched it back. A renewal is the way to run again
    // (0349_an_ended_ad_runs_again_by_renewal.test.mjs holds it, with the sweep run).
    assert.equal(await onTheBoard(id), 0, 'approving an edit restarted an ended run');
    assert.equal(told.title, 'تم اعتماد إعلانك المموّل');
    assert.ok(!told.body.includes('ظاهر الآن'),
      'the publisher was told the announcement is showing while no board returns it');
    assert.equal(Number(after.run_days), -5, 'the ended window was not kept');

    // THE ARM 0253 BUILT COALESCE FOR IS UNTOUCHED: approving during a LIVE window leaves it
    // exactly as it was, so a moderator still cannot extend what a publisher was sold.
    const live = await ad(me);
    await db.query("UPDATE sponsored_ads SET expires_at = now() + interval '5 days' WHERE id = $1", [live]);
    assert.equal(await decide(live, 'approved', null, 30), 'decided');
    assert.equal(Number((await rowOf(live)).run_days), 5,
      'approving extended a window the publisher had already been sold');
    assert.equal(await onTheBoard(live), 1);
  });

  test('a moderator deciding on their OWN announcement is told too, in a publisher\'s words and with no actor (0420)', async () => {
    // The owner, 12 Nov 2026, first-hand: «send notifation». A notice never names its receiver as its actor
    // (notifications_check), so the moderator's own notice has none; anybody else's still names the moderator.
    const before = (await noticesFor(mod)).length;
    const id = await ad(mod);
    assert.equal(await decide(id, 'approved'), 'decided');
    assert.equal((await rowOf(id)).status, 'approved', 'the decision itself must still happen');
    const mine = await noticesFor(mod);
    assert.equal(mine.length, before + 1, 'a moderator was not told about their own decision');
    const theirs = await ad(me);
    assert.equal(await decide(theirs, 'approved'), 'decided');
    const own = mine.at(-1), publishers = (await noticesFor(me)).at(-1);
    const words = ({ type, title, body, target_type, by_system }) => ({ type, title, body, target_type, by_system });
    assert.deepEqual(words(own), words(publishers), 'the moderator\'s own notice is not in a publisher\'s words');
    const actorOf = async (target, who) => (await db.query('SELECT actor_id FROM notifications WHERE target_id = $1 AND account_id = $2', [target, who])).rows.map((r) => r.actor_id);
    assert.deepEqual([own.target_id, await actorOf(id, mod), await actorOf(theirs, me)], [id, [null], [mod]]);
  });

  test('a WITHDRAWN announcement is unknown — the door agrees with the queue', async () => {
    const id = await ad(me);
    assert.equal(await withdraw(me, id), 'withdrawn');
    const before = (await noticesFor(me)).length;
    assert.equal(await decide(id, 'approved'), 'unknown');
    assert.equal((await rowOf(id)).status, 'pending', 'a withdrawn announcement was decided on');
    assert.equal((await noticesFor(me)).length, before,
      'the publisher was told about a decision on an announcement they withdrew');
    assert.equal(await decide('01890a5d-ac96-774b-bcce-b30209a00999', 'approved'), 'unknown');
  });

  test('a caller who is not an elevated moderator is refused, and NULL is named', async () => {
    const id = await ad(me);
    await assert.rejects(
      () => asApp(me, `SELECT ad_review($1, 'approved'::moderation_status)`, [id]),
      (e) => e.code === '42501' && /moderators only/.test(e.message));
    assert.equal((await rowOf(id)).status, 'pending');
    await assert.rejects(() => decide(id, null), (e) => e.code === '22023');
    await assert.rejects(() => decide(id, 'approved', null, null), (e) => e.code === '22023');
    await assert.rejects(() => decide(id, 'approved', null, 0), (e) => e.code === '22023');
  });

  test('both doors are the app\'s alone', async () => {
    for (const sig of ['ad_withdraw(uuid)', 'ad_review(uuid,moderation_status,text,integer)']) {
      for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
        assert.equal((await db.query('SELECT has_function_privilege($1, $2, $3) AS v',
          [role, sig, 'EXECUTE'])).rows[0].v, may, `${role} EXECUTE on ${sig}`);
      }
    }
    assert.equal((await db.query(
      "SELECT has_column_privilege('mokawlon_app', 'sponsored_ads', 'deleted_at', 'UPDATE') AS v")).rows[0].v,
      false, 'the app can mark an announcement deleted without the door');
  });
});
