// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0211_suspension_ends_with_a_notice.sql`.
//
// Which suspensions end (a past end date, on a live account) and which do not
// (a future end date, forever, a deleted account, one a moderator holds); that an
// end is exactly a lift — the four columns cleared, the adverts back — with the
// person told in the words below and no moderation record written; that a second
// run does nothing; and that a moderator's lift now tells the person too.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

// THE WORDS THE PERSON READS. Editing these changes a notification.
const TITLE = 'انتهى إيقاف حسابك';
const BODY = 'يمكنك استخدام حسابك من جديد.';

// Written out, and declared in backend/etl/fixtures/known-numbers.txt.
const PHONES = ['+966552110001', '+966552110002', '+966552110003', '+966552110004',
  '+966552110005', '+966552110006', '+966552110007', '+966552110008', '+966552110009'];

let db, worker, app, holder;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
  app = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_app') });
  holder = new pg.Client({ connectionString: databaseUrl() });
  await worker.connect(); await app.connect(); await holder.connect();
});
after(async () => { await db?.end(); await worker?.end(); await app?.end(); await holder?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
let seq = 0;
const account = async () => {
  const i = seq++;
  return (await db.query(`INSERT INTO accounts (phone, name, slug) VALUES ($1, 'مالك', $2) RETURNING id`,
    [PHONES[i], `own-0211-${i}`])).rows[0].id;
};

/** Suspended by an owner write, `endsIn` an interval text or null for forever. */
const suspend = (id, endsIn) => db.query(
  `UPDATE accounts SET suspended_at = now() - interval '2 days',
          suspended_until = CASE WHEN $2::text IS NULL THEN NULL ELSE now() + $2::interval END,
          suspension_reason = 'سبب مكتوب عن الشخص' WHERE id = $1`, [id, endsIn]);

const sweep = async (limit = 200) => (await worker.query('SELECT suspension_end_sweep($1) AS v', [limit])).rows[0].v;
const state = (id) => db.query(
  `SELECT suspended_at, suspended_until, suspended_by, suspension_reason FROM accounts WHERE id = $1`, [id])
  .then((r) => r.rows[0]);
const notices = (id) => db.query(
  `SELECT type, title, body, by_system FROM notifications WHERE account_id = $1 ORDER BY id`, [id])
  .then((r) => r.rows);

describe('the sweep ends what has ended, and only that', () => {
  let lapsed, older, future, forever, deleted, property;

  before(async () => {
    lapsed = await account(); older = await account(); future = await account();
    forever = await account(); deleted = await account();
    // An advert for `lapsed`, so the end is seen putting it back.
    await db.query('BEGIN');
    property = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group,
                               ad_license_number, ad_license_expiry)
       VALUES ($1, 'p-0211', 'فيلا للبيع', 'villa', 'sale', 'sale', '7200077', '2999-01-01') RETURNING id`,
      [lapsed])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES
      ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [property]);
    await db.query('COMMIT');
    // THE CLOCK HAS TO PASS THE END DATE. The trigger reads the clock when the
    // columns are written, so a suspension written already over hides nothing;
    // these end a second or so from now, and the test waits.
    await suspend(older, '1 second');
    await suspend(lapsed, '1.5 seconds');
    await suspend(future, '5 days');
    await suspend(forever, null);
    await suspend(deleted, '1.2 seconds');
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [deleted]);
    assert.equal(await one('SELECT owner_visible AS v FROM properties WHERE id = $1', [property]), false,
      'CONTROL: the suspension hid the advert when it was written');
    await new Promise((r) => setTimeout(r, 2000));
  });

  test('CONTROL: the end date has passed, and nothing has happened by itself', async () => {
    assert.equal(await one('SELECT account_is_live($1) AS v', [lapsed]), true, 'the clock has not ended it');
    assert.equal(await one('SELECT owner_visible AS v FROM properties WHERE id = $1', [property]), false,
      'the stored flag came back without the sweep, so the sweep is not what this measures');
    for (const id of [lapsed, older]) assert.deepEqual(await notices(id), []);
  });

  test('a limit of one ends the OLDEST end date first', async () => {
    assert.equal(await sweep(1), 1);
    assert.equal((await state(older)).suspended_at, null, 'the older end date was not taken first');
    assert.ok((await state(lapsed)).suspended_at, 'CONTROL: the newer one is still waiting');
  });

  test('a past end date is ended exactly as a lift ends it, and the person is told', async () => {
    assert.equal(await sweep(), 1);
    assert.deepEqual(await state(lapsed),
      { suspended_at: null, suspended_until: null, suspended_by: null, suspension_reason: null });
    assert.deepEqual(await notices(lapsed), [{ type: 'moderation', title: TITLE, body: BODY, by_system: true }]);
    assert.equal(await one('SELECT owner_visible AS v FROM properties WHERE id = $1', [property]), true,
      'the advert did not come back');
  });

  test('a future end date, forever, and a deleted account are left alone and not told', async () => {
    assert.ok((await state(future)).suspended_at);
    assert.ok((await state(forever)).suspended_at);
    assert.equal((await state(forever)).suspended_until, null);
    assert.ok((await state(deleted)).suspended_at);
    for (const id of [future, forever, deleted]) assert.deepEqual(await notices(id), []);
  });

  test('a second run ends nothing and tells nobody twice', async () => {
    assert.equal(await sweep(), 0);
    assert.equal((await notices(lapsed)).length, 1);
    assert.equal((await notices(older)).length, 1);
  });

  test('no moderation record is written for an end nobody decided', async () => {
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM account_moderation WHERE account_id = ANY($1)', [[lapsed, older]]), 0);
  });
});

describe('a moderator acting at the same moment wins', () => {
  test('an account a moderator holds is skipped, and ended on the next run', async () => {
    const held = await account();
    await suspend(held, '-1 hour');
    await holder.query('BEGIN');
    try {
      // FOR NO KEY UPDATE is the mode a moderator's suspend takes since 0412 (it was FOR UPDATE): the sweep must skip a row held in THAT mode.
      await holder.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [held]);
      assert.equal(await sweep(), 0, 'the sweep waited for, or took, a row somebody holds');
      assert.deepEqual(await notices(held), []);
    } finally { await holder.query('ROLLBACK'); }
    assert.equal(await sweep(), 1, 'CONTROL: released, it is ended');
  });

  test('re-suspended into the future before the run: not ended', async () => {
    const again = await account();
    await suspend(again, '-1 hour');
    await suspend(again, '3 days');
    assert.equal(await sweep(), 0);
    assert.deepEqual(await notices(again), []);
  });
});

describe('the lock that makes a concurrent re-suspension safe', () => {
  test('the due accounts are locked FOR NO KEY UPDATE SKIP LOCKED, in the body as it stands', async () => {
    // NO SUITE-SIZED TEST CAN HIT THIS RACE. The window is between the statement's
    // snapshot and the lock reaching the row; `mokawlon-3e` hit it with 3,000,000 due
    // rows and a tiny work_mem, and the body WITHOUT this clause wiped a moderator's
    // new suspension and told the person it had ended. So the clause is pinned.
    // 0412 (L1) took the lock FOR NO KEY UPDATE instead of FOR UPDATE, so that a notice written for the account does not queue behind it.
    // It still conflicts with a moderator's suspend (the same mode), which is what this clause is for.
    const src = (await db.query(
      "SELECT prosrc AS v FROM pg_proc WHERE proname = 'suspension_end_sweep'")).rows[0]?.v ?? '';
    const code = src.split('\n').map((l) => l.replace(/--.*$/, '')).join('\n');
    assert.match(code, /WITH due AS \(/, 'CONTROL: the body was read and has its due CTE');
    assert.match(code, /LIMIT app_batch\(p_limit, 200\)\s+FOR NO KEY UPDATE SKIP LOCKED\s+\)/);
  });
});

describe('who may run it', () => {
  test('the application role and analytics cannot', async () => {
    for (const c of [app]) {
      await assert.rejects(() => c.query('SELECT suspension_end_sweep()'), (e) => e.code === '42501');
    }
    const { rows: [r] } = await db.query(
      `SELECT has_function_privilege('mokawlon_app', 'suspension_end_sweep(int)', 'EXECUTE') AS app,
              has_function_privilege('mokawlon_ro', 'suspension_end_sweep(int)', 'EXECUTE') AS ro,
              has_function_privilege('mokawlon_worker', 'suspension_end_sweep(int)', 'EXECUTE') AS worker`);
    assert.deepEqual(r, { app: false, ro: false, worker: true });
  });
});

describe("a moderator's lift tells the person too", () => {
  test('the same words, never the reason, and the app may still call the lift', async () => {
    const target = await account();
    const mod = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const s = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`,
      [mod])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
    await suspend(target, '5 days');
    // As the APP ROLE: the grant a replaced definer loses is what this proves.
    await app.query('BEGIN');
    try {
      await app.query(`SELECT set_config('app.account_id', $1, true), set_config('app.role', 'moderator', true),
                              set_config('app.session_id', $2, true)`, [mod, s]);
      await app.query(`SELECT account_unsuspend($1, 'انتهت المراجعة')`, [target]);
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.equal((await state(target)).suspended_at, null, 'CONTROL: the lift ran');
    assert.deepEqual(await notices(target), [{ type: 'moderation', title: TITLE, body: BODY, by_system: true }]);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM account_moderation WHERE account_id = $1 AND action = 'unsuspend'`, [target]), 1);
  });
});
