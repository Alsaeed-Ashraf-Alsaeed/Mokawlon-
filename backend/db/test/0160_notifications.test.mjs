// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0160_notifications.sql`.
//
// Thirteen Firestore triggers fan work out today and every one of them can fire
// for a transaction that rolled back, or fire twice. Both defences were written
// by hand, per trigger, and the comments record what the second one cost: "a
// second Vision call, a second Wathq lookup, and (before this) a second inbox
// row and push."
//
// So the outbox tests are about those two properties — a row that exists only
// if the work committed, and a redelivery that is a no-op by construction — and
// the rest are about the two ceilings that decide whether an inbox row becomes
// a buzz, both of which suppress the push and leave the row.

import { test, before, after, afterEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const JS = 'backend/functions/index.js';

let db, app, worker, a, b, city;
before(async () => {
  const url = databaseUrl();
  db = new pg.Client({ connectionString: url });
  worker = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_worker') });
  app = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect();
  await worker.connect();
  await app.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  await db.query('TRUNCATE outbox, content_views, content_view_counts');
  const acc = async (p, n) => (await db.query(
    `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
  a = await acc('+966551100001', 'أحمد');
  b = await acc('+966551100002', 'بدر');
  city = (await db.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(async () => { await app?.end(); await worker?.end(); await db?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
/** A live sign-in of `acc`: since 0294 the door files a device under the caller's own session. */
const sessionOf = async (acc) => (await db.query(
  `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
   VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '90 days') RETURNING id`, [acc])).rows[0].id;
const notify = (over = {}) => db.query(
  `INSERT INTO notifications (account_id, type, title, body, actor_id, by_system)
   VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
  [over.account ?? a, over.type ?? 'system', over.title ?? 'عنوان',
   over.body ?? 'نص', over.actor ?? null, over.by_system ?? false]);

// ---------------------------------------------------------------------------

describe('an outbox row exists only if the work did', () => {
  test('the triggers it replaces could not promise that', () => {
    assert.match(read(JS), /an Eventarc redelivery of the create event arrives with no/);
  });

  test('a rolled-back transaction emits nothing', async () => {
    await db.query('BEGIN');
    await notify({ title: 'سيُلغى' });
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM outbox WHERE event_type='notification.created'`), 1);
    await db.query('ROLLBACK');
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM outbox WHERE event_type='notification.created'`), 0);
  });

  test('and the same event twice is one row, by construction', async () => {
    const id = (await notify()).rows[0].id;
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM outbox WHERE dedupe_key = $1`, ['push:' + id]), 1);
    assert.equal(await one(
      `SELECT outbox_emit('notification.created','notification',$1,$2) AS v`,
      [id, 'push:' + id]), null, 'a redelivery emitted a second row');
  });

  test('the dedupe key cannot be forgotten, because the column is NOT NULL', async () => {
    assert.equal(await one(`SELECT attnotnull AS v FROM pg_attribute
       WHERE attrelid='outbox'::regclass AND attname='dedupe_key'`), true);
  });
});

describe('the queue is the worker’s', () => {
  test('nobody else claims, acks or fails', async () => {
    // The application role, saying it is the system, which it is not: the
    // credential is the login, and `mokawlon_owner` genuinely is one (it is
    // what the ETL and these tests run as).
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role','system',true)");
    try {
      for (const sql of ['SELECT * FROM outbox_claim(1)',
                         'SELECT outbox_ack(gen_random_uuid())',
                         `SELECT outbox_fail(gen_random_uuid(),'x')`]) {
        await app.query('SAVEPOINT s');
        await assert.rejects(() => app.query(sql), (e) => e.code === '42501',
          `saying system was enough for: ${sql}`);
        await app.query('ROLLBACK TO SAVEPOINT s');
      }
    } finally { await app.query('ROLLBACK'); }
  });

  test('and the worker does, taking a lease', async () => {
    const claimed = (await worker.query('SELECT * FROM outbox_claim(10)')).rows;
    assert.ok(claimed.length >= 1);
    assert.equal(claimed[0].status, 'processing');
    assert.ok(claimed[0].locked_until > new Date());
    assert.equal(claimed[0].attempts, 1);
  });

  test('a leased row is invisible to the next claim, so two workers can exist', async () => {
    assert.deepEqual((await worker.query('SELECT * FROM outbox_claim(10)')).rows, []);
  });

  test('a failure backs off and eventually dies rather than retrying forever', async () => {
    const id = await one(`SELECT id AS v FROM outbox LIMIT 1`);
    assert.equal((await worker.query('SELECT outbox_fail($1,$2) AS v', [id, 'boom'])).rows[0].v,
                 'pending');
    const row = (await db.query('SELECT * FROM outbox WHERE id=$1', [id])).rows[0];
    assert.ok(row.run_after > new Date(), 'it was made available again immediately');
    assert.equal(row.last_error, 'boom');

    await db.query('UPDATE outbox SET attempts = max_attempts WHERE id=$1', [id]);
    assert.equal((await worker.query('SELECT outbox_fail($1,$2) AS v', [id, 'boom'])).rows[0].v,
                 'dead');
    // "dead rows > 0" is an alert somebody can act on.
    assert.equal(await one(`SELECT count(*)::int AS v FROM outbox WHERE status='dead'`), 1);
  });

  test('and an ack is final', async () => {
    const id = await one(`SELECT id AS v FROM outbox WHERE status <> 'dead' LIMIT 1`);
    if (!id) return;
    await worker.query('SELECT outbox_ack($1)', [id]);
    const row = (await db.query('SELECT status, done_at FROM outbox WHERE id=$1', [id])).rows[0];
    assert.equal(row.status, 'done');
    assert.ok(row.done_at);
  });
});

describe('an inbox row is written by whatever caused it', () => {
  test('never by a client', async () => {
    for (const p of ['INSERT', 'UPDATE', 'DELETE']) {
      // Of any column where a column grant can carry the privilege; DELETE has no column form.
      const ask = p === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
      assert.equal(await one(
        `SELECT ${ask}('mokawlon_app','notifications',$1) AS v`, [p]), false,
        `the app role holds ${p} on notifications`);
    }
  });

  test('and reading one is the only thing a client does to its own inbox', async () => {
    const id = (await notify()).rows[0].id;
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true)", [a]);
    await db.query('SELECT notification_mark_read($1)', [id]);
    await db.query('COMMIT');
    assert.equal(await one('SELECT read AS v FROM notifications WHERE id=$1', [id]), true);
  });

  test('and not to somebody else’s', async () => {
    const id = (await notify({ account: a })).rows[0].id;
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true)", [b]);
    await db.query('SELECT notification_mark_read($1)', [id]);
    await db.query('SELECT notification_delete($1)', [id]);
    await db.query('COMMIT');
    assert.equal(await one('SELECT read AS v FROM notifications WHERE id=$1', [id]), false);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM notifications WHERE id=$1', [id]), 1);
  });

  test('the badge is the caller’s own, and takes no account to name', async () => {
    // It took one, defaulting to the caller — and a default is not a check. Since 0342 it takes ONE argument, the
    // types the reader muted, and nothing else: this pin said "no argument at all", which 0342 makes untrue by
    // design, so it now names the one it may take (W-8i).
    const { rows } = await db.query(`SELECT proargnames AS names, proargtypes::regtype[]::text[] AS types
       FROM pg_proc WHERE proname = 'notifications_unread_count'`);
    assert.deepEqual(rows, [{ names: ['p_muted', 'count', 'capped'], types: ['notification_type[]'] }]);
  });

  test('the badge counts to twenty-one and says twenty-plus', async () => {
    // The app's ceiling, in its API inbox since the Firestore one went (API-ONLY, 2 Nov 2026).
    const cap = Number(/unreadBadgeCap = (\d+)/.exec(
      read('mobile-app/lib/data/api/notifications_inbox.dart'))[1]);
    assert.equal(cap, 20);
    for (let i = 0; i < cap + 3; i++) await notify({ account: b });
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true)", [b]);
    const row = (await db.query('SELECT * FROM notifications_unread_count()')).rows[0];
    await db.query('COMMIT');
    assert.equal(row.capped, true);
    assert.ok(row.count <= cap + 1, `counted ${row.count}, past the ceiling`);
  });
});

describe('the two ceilings are two functions, because they fail opposite ways', () => {
  // They used to be one. `push_allowed(actor, recipient, by_system)` answered
  // the block AND the sixty-a-day ceiling, under one instruction to the worker:
  // fail open. That instruction is right for a quota — a meter that fails
  // closed silences the whole product when the datastore hiccups, and a missed
  // push is worse than an unmetered one — and wrong for a block, where failing
  // open buzzes somebody with a message from the person they blocked.
  //
  // Two rules with opposite failure policies cannot share a call, so the
  // ceiling moved to `push_quota_take`, which was already the better mechanism:
  // a SELECT that two concurrent workers both pass at fifty-nine, against a
  // check and increment in one statement.

  // The cleanup is a hook, not the last statement of a test.
  //
  // It used to be the last four lines of the block test, and when that test
  // threw early the block survived into the next one, which then failed with
  // "push_allowed still meters: the ceiling is being counted in two places" —
  // a confident claim about the wrong thing. A failure message naming a
  // different cause than the actual one is the shape being removed from the
  // schema all week; this one was in a test. (`mokawlon-90`, who hit it.)
  afterEach(async () => {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM blocks');
    await db.query('COMMIT');
  });

  test('a block, asked in the direction the original asks it', async () => {
    // `hasBlocked(recipient, actor)`. The symmetric question would also silence
    // the blocked party's notifications from their blocker, which is wrong.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true)", [a]);
    await db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [a, b]);
    await db.query('COMMIT');

    assert.equal(await one('SELECT push_allowed($1,$2) AS v', [b, a]), false,
      'a blocked actor still buzzed the person who blocked them');
    assert.equal(await one('SELECT push_allowed($1,$2) AS v', [a, b]), true,
      'blocking somebody silenced their own notifications from that person');

    // The row is written either way: "the recipient still sees it if they open
    // the app; what they do not get is a hundred buzzes from a stranger."
    const before = await one(
      'SELECT count(*)::int AS v FROM notifications WHERE account_id=$1', [a]);
    await notify({ account: a, actor: b });
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM notifications WHERE account_id=$1', [a]), before + 1);
  });

  test('and the application role cannot ask it anything at all', async () => {
    // It is a definer over `blocks`, whose whole design is that the blocked
    // person cannot see the block — and `mokawlon_app` held EXECUTE by nothing
    // but `bootstrap.sql`'s blanket default, the same mechanism that once left
    // `legacy_slugs` readable by three roles. Any signed-in caller could ask
    // whether any account had blocked any other, one pair at a time.
    // (`mokawlon-40`.)
    await assert.rejects(() => app.query('SELECT push_allowed($1,$2)', [a, b]),
      (e) => e.code === '42501',
      'the application role reached the block oracle');
  });

  test('and the grant is not the only thing stopping it', async () => {
    // Grant it back and the function must still refuse a caller who is neither
    // party — because the grant came from a default once and could again, and
    // because `blocked_between` in 0150 was given exactly this guard for
    // exactly this reason while this one was exempted on a sentence about
    // writing. Writing was never the harm.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true)", [a]);
    await db.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [a, b]);
    await db.query('COMMIT');
    const stranger = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966555901003','غريب') RETURNING id`)).rows[0].id;
    await db.query('GRANT EXECUTE ON FUNCTION push_allowed(uuid, uuid) TO mokawlon_app');
    try {
      await app.query('BEGIN');
      await app.query("SELECT set_config('app.role','user',true)");
      await app.query("SELECT set_config('app.account_id',$1,true)", [stranger]);
      const ask = async (x, y) =>
        (await app.query('SELECT push_allowed($1,$2) AS v', [x, y])).rows[0].v;
      assert.equal(await ask(b, a), false);
      assert.equal(await ask(a, b), false,
        'the two directions differ for a stranger, which is the disclosure itself');
      await app.query('ROLLBACK');

      // AND THE CALLER WITH NO IDENTITY AT ALL, which the version above missed.
      // The guard was `WHEN NOT (app_is_system() OR app_account_id() IN (…))`,
      // and for a signed-out caller `app_account_id()` is NULL, so the whole
      // expression is NULL and `CASE WHEN NULL` is not `WHEN true` — it fell to
      // the ELSE and answered. Picking a STRANGER to test with hid it, because
      // signing in is the step that turned the guard on. (`mokawlon-90`.)
      await app.query('BEGIN');
      await app.query("SELECT set_config('app.role','guest',true)");
      assert.equal(await ask(b, a), false);
      assert.equal(await ask(a, b), false,
        'a signed-out caller read the block graph, direction intact');
      await app.query('ROLLBACK');
    } finally {
      // If this never runs — the process dies mid-test — the grant leaks into
      // the next run against this database. The net is a DIFFERENT test in this
      // file, 'and the application role cannot ask it anything at all', which
      // goes red on the next run rather than letting a leaked grant pass
      // unnoticed. Named here because deleting that test would remove this
      // one's safety without touching this one. (`mokawlon-40`, who leaked the
      // grant deliberately to check the net catches it.)
      await db.query('REVOKE EXECUTE ON FUNCTION push_allowed(uuid, uuid) FROM mokawlon_app');
    }
    // ...while the worker, who the function is for, still gets the truth.
    assert.equal((await worker.query('SELECT push_allowed($1,$2) AS v', [b, a])).rows[0].v, false);
    assert.equal((await worker.query('SELECT push_allowed($1,$2) AS v', [a, b])).rows[0].v, true);
  });

  test('and it no longer meters, so there is one ceiling and not two', async () => {
    // The half that moved out. Flooding the actor's notifications past the
    // ceiling must not change the block answer — if it does, the two meters are
    // back and whichever the worker calls decides the semantics.
    const cap = Number(/MAX_PUSHES_PER_ACTOR_PER_DAY = (\d+)/.exec(read(JS))[1]);
    assert.equal(cap, 60);
    assert.equal(await one('SELECT push_allowed($1,$2) AS v', [b, a]), true);
    for (let i = 0; i < cap + 1; i++) await notify({ account: a, actor: b });
    assert.equal(await one('SELECT push_allowed($1,$2) AS v', [b, a]), true,
      'push_allowed still meters: the ceiling is being counted in two places');
  });
});

describe('a device is a row, and its token is its name', () => {
  // A token is a row's value, not a Firestore document id, so the '/' guard the app's
  // push_tokens_firestore.dart carried has nothing to guard; that file left the app with its
  // Firebase build (API-ONLY, 2 Nov 2026), and the test that pinned the guard with it.

  test('registering twice is one device', async () => {
    const sid = await sessionOf(a);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [a, sid]);
    await db.query(`SELECT push_token_register($1,'android')`, ['t'.repeat(40)]);
    await db.query(`SELECT push_token_register($1,'android')`, ['t'.repeat(40)]);
    await db.query('COMMIT');
    assert.equal(await one('SELECT count(*)::int AS v FROM push_tokens WHERE account_id=$1', [a]), 1);
  });

  test('and the twenty-first device evicts the oldest rather than being refused', async () => {
    const sid = await sessionOf(a);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [a, sid]);
    for (let i = 0; i < 25; i++) {
      await db.query(`SELECT push_token_register($1,'ios')`, [`dev-${i}`.padEnd(40, 'x')]);
    }
    await db.query('COMMIT');
    assert.equal(await one('SELECT count(*)::int AS v FROM push_tokens WHERE account_id=$1', [a]), 20);
  });

  test('signing out drops this device and not the others', async () => {
    const token = (await db.query(
      'SELECT token FROM push_tokens WHERE account_id=$1 LIMIT 1', [a])).rows[0].token;
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true)", [a]);
    await db.query('SELECT push_token_forget($1)', [token]);
    await db.query('COMMIT');
    assert.equal(await one('SELECT count(*)::int AS v FROM push_tokens WHERE account_id=$1', [a]), 19);
  });

  test('and only the sender may say a token is dead', async () => {
    const token = (await db.query(
      'SELECT token FROM push_tokens LIMIT 1')).rows[0].token;
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [a]);
    try {
      await assert.rejects(() => app.query(`SELECT push_token_bury($1,'UNREGISTERED')`, [token]),
        (e) => e.code === '42501');
    } finally { await app.query('ROLLBACK'); }
    await worker.query(`SELECT push_token_bury($1,'UNREGISTERED')`, [token]);
    assert.ok(await one('SELECT dead_at IS NOT NULL AS v FROM push_tokens WHERE token=$1', [token]));
  });
});

describe('a view no longer touches the row it is a view of', () => {
  let ad;
  before(async () => {
    ad = (await db.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,'ad-views','إعلان',$2,$3) RETURNING id`, [a, city.id, city.region_id])).rows[0].id;
  });

  test('the column is gone from all four of the widest rows', async () => {
    for (const t of ['requests', 'properties', 'listings', 'sponsored_ads']) {
      assert.equal(await one(
        `SELECT count(*)::int AS v FROM information_schema.columns
          WHERE table_name = $1 AND column_name = 'views'`, [t]), 0, `${t} still carries views`);
    }
  });

  test('counting one leaves the advert untouched', async () => {
    const before = await one('SELECT updated_at AS v FROM sponsored_ads WHERE id=$1', [ad]);
    assert.equal(await one(`SELECT content_view('sponsoredAd',$1,'device-aaa') AS v`, [ad]), true);
    assert.deepEqual(await one('SELECT updated_at AS v FROM sponsored_ads WHERE id=$1', [ad]),
                     before, 'the view bumped the row it was counting');
    assert.equal(await one(
      `SELECT views AS v FROM content_view_counts WHERE content_id=$1`, [ad]), '1');
  });

  test('and the same person counts once a day, by the primary key', async () => {
    assert.equal(await one(`SELECT content_view('sponsoredAd',$1,'device-aaa') AS v`, [ad]), false);
    assert.equal(await one(
      `SELECT views AS v FROM content_view_counts WHERE content_id=$1`, [ad]), '1');
    assert.equal(await one(`SELECT content_view('sponsoredAd',$1,'device-bbb') AS v`, [ad]), true);
    assert.equal(await one(
      `SELECT views AS v FROM content_view_counts WHERE content_id=$1`, [ad]), '2');
  });

  test('and a signed-in viewer cannot choose its own key', async () => {
    // The other coalesce order let one account count itself fifty-one times by
    // rotating a device string it made up — against a delivery number an
    // advertiser may pay for.
    const before = Number(await one(
      `SELECT views AS v FROM content_view_counts WHERE content_id=$1`, [ad]));
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true)", [b]);
    for (let i = 0; i < 20; i++) {
      await db.query(`SELECT content_view('sponsoredAd',$1,$2)`,
                     [ad, `device-${i}`.padEnd(12, 'x')]);
    }
    await db.query('COMMIT');
    assert.equal(Number(await one(
      `SELECT views AS v FROM content_view_counts WHERE content_id=$1`, [ad])), before + 1,
      'a signed-in caller inflated the counter with keys of its own');
  });

  test('a guest still counts, and that ceiling is best-effort by nature', async () => {
    // A guest key is a device string and a device can always send a new one.
    // Written down rather than implied: a guest can inflate a number and can
    // never read one, and the boards are readable signed out.
    const before = Number(await one(
      `SELECT views AS v FROM content_view_counts WHERE content_id=$1`, [ad]));
    await db.query(`SELECT content_view('sponsoredAd',$1,'guest-device-1')`, [ad]);
    await db.query(`SELECT content_view('sponsoredAd',$1,'guest-device-2')`, [ad]);
    assert.equal(Number(await one(
      `SELECT views AS v FROM content_view_counts WHERE content_id=$1`, [ad])), before + 2);
  });

  test('which is the dedup that used to live on the device', () => {
    assert.match(read('mobile-app/lib/data/models/sponsored_ad_model.dart'),
      /Deduplicated per device in `shared_preferences`/);
  });

  test('the counter is nobody’s to write directly', async () => {
    for (const p of ['INSERT', 'UPDATE', 'DELETE']) {
      // Of any column where a column grant can carry the privilege; DELETE has no column form.
      const ask = p === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
      assert.equal(await one(
        `SELECT ${ask}('mokawlon_app','content_view_counts',$1) AS v`, [p]), false);
    }
  });
});

describe('the sixty-a-day ceiling is a ceiling under concurrency', () => {
  // `actor_push_quota` is live data in Firestore — four rows carrying today's
  // and yesterday's stamps — and it had no table here until the profile of the
  // real database went looking for one. Losing it at cutover resets every
  // counter to zero on the day the force-update goes out, which is the worst
  // day of the migration to have no ceiling on push.

  test('the worker may take from it; nobody else may call it at all', async () => {
    await assert.rejects(() => app.query('SELECT push_quota_take($1)', [a]),
      (e) => e.code === '42501', 'the application role reached the push meter');
    assert.equal((await worker.query('SELECT push_quota_take($1, 60) AS v', [a])).rows[0].v, true);
    // The owner CAN call it, and that is the design rather than an oversight:
    // `app_is_system()` is `session_user IN ('mokawlon_owner','mokawlon_worker')`,
    // so the ETL can carry the existing counters over without a special path.
    // Asserting a refusal here would have been asserting the opposite of the
    // schema and passing for the wrong reason if the guard were ever removed.
    assert.equal((await db.query('SELECT push_quota_take($1, 60) AS v', [a])).rows[0].v, true);
  });

  test('the system and an actorless notification are outside it, and do not consume it', async () => {
    // The exemption lives in the meter rather than in the worker, so there is
    // no branch to forget: the project fan-out reaches every contractor's inbox
    // under one customer's number and is the product doing its job.
    const sent = async () => Number(
      (await one('SELECT coalesce(sum(sent),0)::int AS v FROM push_quota WHERE account_id=$1', [a])) ?? 0);
    const before = await sent();
    assert.equal((await worker.query(
      'SELECT push_quota_take($1, 60, true) AS v', [a])).rows[0].v, true);
    assert.equal((await worker.query(
      'SELECT push_quota_take(NULL, 60, false) AS v')).rows[0].v, true);
    assert.equal(await sent(), before,
      'an exempt send consumed quota, so the fan-out eats the ceiling it is exempt from');
  });

  test('the nth send is allowed and the n+1th is refused', async () => {
    // Deliberately a small limit rather than sixty: the number under test is
    // "the boundary", and running to sixty would test patience instead.
    for (let i = 0; i < 4; i++) {
      assert.equal((await worker.query('SELECT push_quota_take($1, 5) AS v', [b])).rows[0].v,
                   true, `send ${i + 1} of 5 was refused`);
    }
    assert.equal((await worker.query('SELECT push_quota_take($1, 5) AS v', [b])).rows[0].v, true,
                 'the fifth send, exactly at the ceiling, was refused');
    assert.equal((await worker.query('SELECT push_quota_take($1, 5) AS v', [b])).rows[0].v, false,
                 'the sixth send was allowed past a ceiling of five');
    // And a refusal must not have counted itself — otherwise the meter runs
    // away and a quiet day never lets anyone back under.
    assert.equal(Number(await one('SELECT sent AS v FROM push_quota WHERE account_id=$1', [b])), 5);
  });

  test('and it is per person, not a single global counter', async () => {
    const mine = Number(await one('SELECT sent AS v FROM push_quota WHERE account_id=$1', [b]));
    await worker.query('SELECT push_quota_take($1, 60)', [a]);
    assert.equal(Number(await one('SELECT sent AS v FROM push_quota WHERE account_id=$1', [b])),
                 mine, 'one account\'s sends moved another account\'s meter');
  });

  test('the day is Riyadh\'s, because that is when the evening is', async () => {
    // `dayStamp` was written by a server thinking in local time. A quota that
    // rolls at midnight UTC resets at 3am Riyadh — inside the evening people
    // actually use the app, not between two days of it.
    assert.equal(await one(
      `SELECT (day = (now() AT TIME ZONE 'Asia/Riyadh')::date) AS v
         FROM push_quota WHERE account_id = $1`, [b]), true);
    assert.match(read('backend/db/migrations/0160_notifications.sql'),
                 /The day is a `date` in \*\*Asia\/Riyadh\*\*/);
  });

  test('and the table itself is nobody\'s to read or write', async () => {
    for (const c of [app, worker]) {
      await assert.rejects(() => c.query('SELECT * FROM push_quota'),
        (e) => ['42501'].includes(e.code));
    }
  });

  test('the twenty-device ceiling is the number the original used', () => {
    // The last of the eight product ceilings in `backend/functions/index.js` with no
    // test comparing it to the JS — `mokawlon-90` swept all 34 constants and
    // found the other seven pinned and this one a bare `LIMIT 20`.
    //
    // AND THE RULE IS NOT THE SAME RULE, which is the part worth writing down.
    // `index.js:1245` caps nothing: it reads `.orderBy('updatedAt','desc')
    // .limit(MAX_PUSH_TOKENS_PER_USER)` at FAN-OUT time, so the collection
    // grows without bound and only the newest twenty are ever notified. This
    // evicts at REGISTRATION. That is the better rule — it bounds the table,
    // and a dead device stops being stored rather than merely stops being read
    // — but it is a divergence, and this file records those.
    //
    // 90 then checked whether it could show up as drift at cutover, since the
    // export could hold more than twenty for somebody and the loader would
    // carry them all: 41 users have tokens and the most any of them has is ONE.
    // So the two rules cannot disagree on this data, and verifier G has nothing
    // to reconcile. Recorded because it is the kind of thing that gets
    // rediscovered as a bug in the loader.
    const cap = Number(/MAX_PUSH_TOKENS_PER_USER = (\d+)/.exec(read(JS))[1]);
    assert.equal(cap, 20);
    assert.match(read('backend/db/migrations/0160_notifications.sql'),
      new RegExp(`ORDER BY updated_at DESC LIMIT ${cap}`));
  });

  test('a view is of the thing it was of', async () => {
    // The counter trigger is INSERT-only, so re-pointing a view row leaves both
    // counts wrong — `mokawlon-40` measured A=1 B=0 before and A=1 B=0 after,
    // so A keeps a view it no longer has and B never gets the one it does. Same
    // shape as `engagements`, same standing: `app_write_surface` says
    // `content_views: upd=false`, so this is owner and ETL only — which is the
    // argument for closing it, because an ETL correction to a mis-mapped id is
    // exactly what moves a view from one property to another.
    const [a, b] = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966553108801'),('+966553108802') RETURNING id`))
      .rows.map((r) => r.id);
    await db.query(
      `INSERT INTO content_views (target, content_id, viewer_key) VALUES ('property',$1,$2)`,
      [a, 'viewer-key-0001']);
    for (const [col, val] of [['content_id', b], ['viewer_key', 'viewer-key-0002'],
                              ['day', '2020-01-01'], ['target', 'listing']]) {
      await assert.rejects(
        () => db.query(`UPDATE content_views SET ${col} = $1 WHERE content_id = $2`, [val, a]),
        (e) => e.code === '23514', `${col} was re-pointable`);
    }
    // ...and the row is where it started.
    assert.equal(Number((await db.query(
      `SELECT count(*)::int AS n FROM content_views WHERE content_id = $1
         AND viewer_key = 'viewer-key-0001'`, [a])).rows[0].n), 1);
    await db.query('DELETE FROM content_views WHERE content_id = $1', [a]);
    await db.query('DELETE FROM accounts WHERE id = ANY($1)', [[a, b]]);
  });

  test('a token buried with no reason still records one', async () => {
    // `outbox_fail` four hundred lines above already writes
    // `coalesce(p_error, '')`; this one wrote `left(p_reason, 60)` and put NULL
    // in the column. The same shape twice, one handling a NULL and one not —
    // and the reason is the only part of the row a human ever reads. Found by
    // the one-NULL probe, which cleared `outbox_fail` by its own coalesce and
    // flagged this, which is how the two came to be compared at all.
    const acct = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966554208801') RETURNING id`)).rows[0].id;
    const sid = await sessionOf(acct);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)",
                     [acct, sid]);
      await db.query(`SELECT push_token_register($1,'android')`, ['tok-bury-000000000000000001']);
      await db.query("SELECT set_config('app.role','system',true)");
      await db.query(`SELECT push_token_bury($1, NULL)`, ['tok-bury-000000000000000001']);
      const r = (await db.query(
        'SELECT dead_at, dead_reason FROM push_tokens WHERE token=$1', ['tok-bury-000000000000000001'])).rows[0];
      assert.ok(r.dead_at, 'the token was not buried');
      assert.equal(r.dead_reason, '', 'a NULL reason was stored as NULL');
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    await db.query('DELETE FROM accounts WHERE id=$1', [acct]);
  });
});
