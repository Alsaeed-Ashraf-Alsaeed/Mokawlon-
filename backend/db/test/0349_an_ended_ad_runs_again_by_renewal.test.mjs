// منصة مقاولون — 0349: an ended sponsored announcement runs again by renewal, and approving an edit never restarts it.
//
// The route's half (POST /api/v1/ads/:id/renew over HTTP: 200, 404, 409 not_renewable, 400 for a body) is held in
// backend/api/test/ad-write.db.test.ts. This file holds the door's and the decision's: the life the defect was found
// on, with the REAL sweep run (0255's test moved the clock and never swept, so `is_active` stayed true and the
// re-approved row looked live); the renewal, what it writes and what it keeps; every state it refuses, and nothing
// written; one answer for not yours, withdrawn and never there; the owner's two answers (30 Oct 2026) — the new run
// from the APPROVAL, and an edit's approval keeping an ended run ended; the publisher's notice for each way an approved
// row is not on the board; a renewal rejected, then edited and approved; two writers at once; the worker's sweep behind
// a writer holding the row; and the catalogue.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test: two publishers, a stranger, a
// moderator.
const PUBLISHER = '+966552180170', STRANGER = '+966552180171', MOD = '+966552180172', HIDDEN = '+966552180173';
const PHONES = [PUBLISHER, STRANGER, MOD, HIDDEN];

let db, app, me, other, mod, hidden, modSession;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
  const mk = async (phone, name) => (await db.query(
    'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
  me = await mk(PUBLISHER, 'ناشر'); other = await mk(STRANGER, 'غريب'); mod = await mk(MOD, 'مشرف');
  hidden = await mk(HIDDEN, 'ناشر آخر');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  modSession = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days')
     RETURNING id`, [mod])).rows[0].id;
  await db.query(
    `INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')`,
    [mod, modSession]);
});
after(async () => {
  try { await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]); }
  finally { await db?.end(); await app?.end(); }
});

/** As the app role, signed in as [who] (nobody when null), in one transaction. */
const asApp = async (who, sql, params = [], session = null) => {
  await app.query('BEGIN');
  try {
    if (who) {
      await app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    }
    if (session) await app.query("SELECT set_config('app.session_id', $1, true)", [session]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const renew = (who, id) => asApp(who, 'SELECT ad_renew($1) AS o', [id]).then((r) => r.rows[0].o);
const decide = (id, status, note = null) => asApp(mod,
  'SELECT ad_review($1, $2::moderation_status, $3) AS o', [id, status, note], modSession).then((r) => r.rows[0].o);

let n = 0;
/** An announcement by [who], born pending as every insert is. */
const ad = async (who = me, title = 'مؤسسة الإنشاءات الحديثة') => (await db.query(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, details, kind)
   VALUES ($1, $2, $3, 'خدمات مقاولات عامة', 'offering') RETURNING id`,
  [who, `تجديد-${process.pid}-${++n}`, title])).rows[0].id;
const rowOf = async (id) => (await db.query(
  `SELECT status::text AS status, review_note, reviewed_at, reviewed_by, is_active, expires_at, posted_at,
          expires_at <= now() AS ended, round(extract(epoch FROM (expires_at - now())) / 86400.0)::int AS run_days
     FROM sponsored_ads WHERE id = $1`, [id])).rows[0];
const onTheBoard = async (id) => Number((await db.query(
  'SELECT count(*) FROM sponsored_ads_live WHERE id = $1', [id])).rows[0].count);
const lastNotice = async (who) => (await db.query(
  `SELECT title, body FROM notifications WHERE account_id = $1 AND type = 'moderation'
    ORDER BY created_at DESC, id DESC LIMIT 1`, [who])).rows[0];
// A renewal is a return to the queue: since 0507 it is told on its own, under its own title (it was the quarter hour's digest,
// «إعلانات جديدة بانتظار المراجعة»).
const moderatorsTold = async () => Number((await db.query(
  `SELECT count(*) FROM notifications WHERE account_id = $1 AND type = 'system'
      AND title = 'إعلان أُعيد إرساله للمراجعة'`, [mod])).rows[0].count);
/** The run ends, and the worker's sweep takes it off the strip — the real one, as the worker calls it. */
const runEnds = async (id) => {
  await db.query("UPDATE sponsored_ads SET expires_at = now() - interval '2 days' WHERE id = $1", [id]);
  const swept = (await db.query('SELECT id FROM retire_expired_ads()')).rows.map((r) => r.id);
  assert.ok(swept.includes(id), 'the sweep did not take the ended run, so this would measure a row it never touched');
  assert.equal((await rowOf(id)).is_active, false, 'CONTROL: the sweep switches an ended run off');
};
/** Approved by the moderator, its notice read, and the run ended and swept. */
const anEndedRun = async (who = me) => {
  const id = await ad(who);
  assert.equal(await decide(id, 'approved'), 'decided');
  assert.equal(await onTheBoard(id), 1, 'CONTROL: an approval puts it on the board');
  await runEnds(id);
  assert.equal(await onTheBoard(id), 0);
  return id;
};

describe('0349 the defect, on the life it was found on', () => {
  test('an ended run, EDITED and approved again, stays ended — and the publisher is not told it is showing', async () => {
    const id = await anEndedRun();
    const before = await rowOf(id);
    await db.query(`UPDATE sponsored_ads SET title = 'إعلان ممول محدث' WHERE id = $1`, [id]);
    assert.equal((await rowOf(id)).status, 'pending', 'CONTROL: the edit sent it back for review');
    assert.equal(await decide(id, 'approved'), 'decided');
    const after = await rowOf(id);
    // THE OWNER'S SECOND ANSWER: approving an edit never restarts an ended run.
    assert.equal(after.status, 'approved');
    assert.equal(after.expires_at.getTime(), before.expires_at.getTime(), 'approving an edit restarted an ended run');
    assert.equal(await onTheBoard(id), 0);
    // 0255's invariant, on the path it was not tested on: before 0349 this was «ظاهر الآن» beside 0 rows.
    assert.deepEqual(await lastNotice(me), {
      title: 'تم اعتماد إعلانك المموّل',
      body: 'إعلانك "إعلان ممول محدث" اعتُمد، لكن مدة عرضه انتهت. أعد نشره ليُعرض من جديد',
    });
  });
});

describe('0349 renewing', () => {
  test('an ended run goes back for review with no run held, switched on, its place and its words kept', async () => {
    const id = await anEndedRun();
    // A note from the last review, which the next one must not inherit.
    await db.query(`UPDATE sponsored_ads SET review_note = 'اعتُمد بعد تعديل الصورة' WHERE id = $1`, [id]);
    const before = await rowOf(id);
    await db.query('DELETE FROM notifications WHERE account_id = $1', [mod]);
    assert.equal(await renew(me, id), 'renewed');
    const row = await rowOf(id);
    assert.deepEqual(
      [row.status, row.review_note, row.reviewed_at, row.reviewed_by, row.is_active, row.expires_at],
      ['pending', '', null, null, true, null]);
    // The strip orders by `posted_at`, and renewing must not jump its queue (the app's rule).
    assert.equal(row.posted_at.getTime(), before.posted_at.getTime(), 'renewing moved the announcement up the strip');
    assert.equal((await db.query('SELECT title FROM sponsored_ads WHERE id = $1', [id])).rows[0].title,
      'مؤسسة الإنشاءات الحديثة');
    // The moderators are told by 0298's trigger, as an edit tells them.
    assert.equal(await moderatorsTold(), 1, 'a renewal reached the queue and no moderator was told');
    assert.equal(await onTheBoard(id), 0, 'a renewal is on the board before anybody approved it');
  });

  test('THE OWNER\'S FIRST ANSWER: the new thirty days start at the APPROVAL, and then it is showing', async () => {
    const id = await anEndedRun();
    assert.equal(await renew(me, id), 'renewed');
    // There is no run while it waits — `expires_at` is NULL (the case above) — so the thirty days are counted from here.
    assert.equal(await decide(id, 'approved'), 'decided');
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.run_days, row.is_active], ['approved', 30, true]);
    assert.equal(await onTheBoard(id), 1);
    assert.deepEqual(await lastNotice(me), {
      title: 'تم نشر إعلانك المموّل',
      body: 'إعلانك "مؤسسة الإنشاءات الحديثة" ظاهر الآن بين العقارات والمشاريع والمنتجات',
    });
    // And once running it is not renewable: there is nothing to have ended.
    assert.equal(await renew(me, id), 'not_renewable');
  });

  test('a PAUSED run that ended is renewed too, and the pause does not carry into the next run', async () => {
    const id = await ad();
    assert.equal(await decide(id, 'approved'), 'decided');
    await asApp(me, 'UPDATE sponsored_ads SET is_active = false WHERE id = $1', [id]);
    await db.query("UPDATE sponsored_ads SET expires_at = now() - interval '1 day' WHERE id = $1", [id]);
    assert.equal(await renew(me, id), 'renewed');
    assert.equal((await rowOf(id)).is_active, true);
  });

  test('every state but approved-and-ended is refused, by one name, and nothing is written', async () => {
    const pending = await ad();
    const rejected = await ad(); assert.equal(await decide(rejected, 'rejected'), 'decided');
    const running = await ad(); assert.equal(await decide(running, 'approved'), 'decided');
    // A migrated announcement may be approved with no window at all — «never expires» (0100).
    const forever = await ad();
    await db.query("UPDATE sponsored_ads SET status = 'approved', reviewed_at = now(), expires_at = NULL WHERE id = $1",
      [forever]);
    const renewed = await anEndedRun(); assert.equal(await renew(me, renewed), 'renewed');
    // And the two that carry an ENDED window but are not approved — an ended run edited (pending), and that edit
    // rejected: the window alone does not make a row renewable, its status does.
    const edited = await anEndedRun();
    await db.query(`UPDATE sponsored_ads SET title = 'إعلان معدل بعد انتهائه' WHERE id = $1`, [edited]);
    const editRejected = await anEndedRun();
    await db.query(`UPDATE sponsored_ads SET title = 'إعلان معدل ثم مرفوض' WHERE id = $1`, [editRejected]);
    assert.equal(await decide(editRejected, 'rejected'), 'decided');
    for (const [id, status] of [[edited, 'pending'], [editRejected, 'rejected']]) {
      assert.deepEqual([(await rowOf(id)).status, (await rowOf(id)).ended], [status, true], 'CONTROL: the fixture');
    }
    for (const [name, id] of [['pending', pending], ['rejected', rejected], ['running', running],
      ['never expiring', forever], ['renewed already', renewed], ['edited after it ended', edited],
      ['edited after it ended and rejected', editRejected]]) {
      const before = await db.query('SELECT to_jsonb(a) AS r FROM sponsored_ads a WHERE id = $1', [id]);
      assert.equal(await renew(me, id), 'not_renewable', name);
      const after = await db.query('SELECT to_jsonb(a) AS r FROM sponsored_ads a WHERE id = $1', [id]);
      assert.deepEqual(after.rows[0].r, before.rows[0].r, `a refused renewal wrote to the ${name} announcement`);
    }
  });

  test('ONE ANSWER for somebody else\'s, a withdrawn one and none at all; no session and NULL are named', async () => {
    const theirs = await anEndedRun(other);
    const withdrawn = await anEndedRun();
    assert.equal((await asApp(me, 'SELECT ad_withdraw($1) AS o', [withdrawn])).rows[0].o, 'withdrawn');
    assert.equal(await renew(me, theirs), 'unknown');
    assert.equal((await rowOf(theirs)).status, 'approved', 'a stranger renewed somebody else\'s announcement');
    assert.equal(await renew(me, withdrawn), 'unknown');
    assert.equal(await renew(me, '01890a5d-ac96-774b-bcce-b30209a00349'), 'unknown');
    assert.equal(await renew(other, theirs), 'renewed', 'CONTROL: its own publisher can');
    await assert.rejects(renew(null, theirs), (e) => e.code === '42501');
    await assert.rejects(renew(me, null), (e) => e.code === '22023');
  });

  test('a renewal REJECTED keeps no run; edited and approved, it gets the run the renewal asked for', async () => {
    const id = await anEndedRun();
    assert.equal(await renew(me, id), 'renewed');
    assert.equal(await decide(id, 'rejected', 'الصورة غير واضحة'), 'decided');
    assert.equal((await rowOf(id)).expires_at, null, 'a rejection gave a renewal a run');
    await db.query(`UPDATE sponsored_ads SET details = 'خدمات مقاولات عامة وترميم' WHERE id = $1`, [id]);
    assert.equal(await decide(id, 'approved'), 'decided');
    assert.deepEqual([(await rowOf(id)).run_days, await onTheBoard(id)], [30, 1]);
  });
});

describe('0349 the publisher\'s notice is chosen from the board', () => {
  test('paused: approved, not showing, and told how to switch it on', async () => {
    const id = await ad();
    assert.equal(await decide(id, 'approved'), 'decided');
    await asApp(me, 'UPDATE sponsored_ads SET is_active = false WHERE id = $1', [id]);
    await db.query(`UPDATE sponsored_ads SET title = 'إعلان موقوف' WHERE id = $1`, [id]);
    assert.equal(await decide(id, 'approved'), 'decided');
    assert.equal(await onTheBoard(id), 0);
    assert.deepEqual(await lastNotice(me), {
      title: 'تم اعتماد إعلانك المموّل',
      body: 'إعلانك "إعلان موقوف" اعتُمد، وهو متوقف مؤقتًا. شغّله ليظهر بين العقارات والمشاريع والمنتجات',
    });
  });

  test('the owner hidden: approved, and nothing promised', async () => {
    const id = await ad(hidden);
    // `owner_visible` is the column the view reads, kept false while the owner is deleted or suspended (0175/0205).
    await db.query('UPDATE sponsored_ads SET owner_visible = false WHERE id = $1', [id]);
    assert.equal(await decide(id, 'approved'), 'decided');
    assert.equal(await onTheBoard(id), 0);
    assert.deepEqual(await lastNotice(hidden), { title: 'تم اعتماد إعلانك المموّل', body: 'إعلانك "مؤسسة الإنشاءات الحديثة" اعتُمد' });
  });
});

describe('0349 two writers at once', () => {
  const racing = async (first, second) => {
    const t1 = new pg.Client({ connectionString: APP_URL }), t2 = new pg.Client({ connectionString: APP_URL });
    await t1.connect(); await t2.connect();
    try {
      for (const t of [t1, t2]) {
        await t.query('BEGIN');
        await t.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [me]);
      }
      const a = (await t1.query(first.sql, first.params)).rows[0];
      const pid = (await t2.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const pendingB = t2.query(second.sql, second.params);
      let waiting = null;
      for (let i = 0; i < 200 && waiting === null; i++) {
        // Asked as the app role, the writers' own: pg_stat_activity does not show this owner another role's wait (it
        // shows it to a superuser, to pg_read_all_stats, and to a role with that role's privileges), so the owner reads
        // NULL here and would never see the writers wait.
        const [r] = (await app.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1', [pid])).rows;
        if (r?.wait_event_type === 'Lock') waiting = r.wait_event_type; else await new Promise((ok) => setTimeout(ok, 10));
      }
      assert.ok(waiting !== null, 'the second writer was never seen waiting, so this test was not inside the window');
      await t1.query('COMMIT');
      const b = (await pendingB).rows[0];
      await t2.query('COMMIT');
      return [a, b];
    } finally {
      for (const t of [t1, t2]) { await t.query('ROLLBACK').catch(() => {}); await t.end(); }
    }
  };

  test('two renewals: one renews, the other reads the first\'s row and is refused', async () => {
    const id = await anEndedRun();
    const r = { sql: 'SELECT ad_renew($1) AS o', params: [id] };
    const [a, b] = await racing(r, r);
    assert.deepEqual([a.o, b.o], ['renewed', 'not_renewable']);
  });

  test('an edit and a renewal: the edit sends it back, and the renewal behind it is refused', async () => {
    const id = await anEndedRun();
    const [, b] = await racing(
      { sql: `UPDATE sponsored_ads SET title = 'تعديل وتجديد معًا' WHERE id = $1 RETURNING status::text AS o`, params: [id] },
      { sql: 'SELECT ad_renew($1) AS o', params: [id] });
    assert.equal(b.o, 'not_renewable', 'a renewal behind an edit restarted the run');
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.ended], ['pending', true], 'the edit\'s pending row lost its ended run');
  });
});

describe('0349 the sweep, behind a writer holding the row', () => {
  // The worker's sweep (retire_expired_ads) chooses its rows in a sub-SELECT, and a row another transaction changes while
  // the sweep waits for it is checked again against the UPDATE's WHERE alone. Each case holds the row in one
  // transaction, starts the REAL sweep, sees it wait, and commits: the sweep must leave the row as its writer left it,
  // and not count it as retired. One case for each condition the sweep chose the row by, each falsified alone by a
  // writer that has it (a renewal falsifies three: status, the window and its end).
  const actAs = async (c, who, session = null) => {
    await c.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    if (session) await c.query("SELECT set_config('app.session_id', $1, true)", [session]);
  };
  /** Approved, its run ended long ago (first in the sweep's order), and not yet swept: still switched on. */
  const endedUnswept = async () => {
    const id = await ad();
    assert.equal(await decide(id, 'approved'), 'decided');
    await db.query("UPDATE sponsored_ads SET expires_at = now() - interval '9000 days' WHERE id = $1", [id]);
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.is_active, row.ended], ['approved', true, true], 'CONTROL: one the sweep chooses');
    return id;
  };
  /** [hold] writes in an open transaction as the app role, the sweep runs behind it, then [hold] commits. Whether the
   *  sweep counted the row as one it retired. */
  const sweepBehind = async (id, hold) => {
    const w = new pg.Client({ connectionString: APP_URL }), s = new pg.Client({ connectionString: OWNER_URL });
    await w.connect(); await s.connect();
    try {
      await w.query('BEGIN');
      await hold(w);
      const pid = (await s.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const sweeping = s.query('SELECT id FROM retire_expired_ads(200)');
      let waiting = false;
      for (let i = 0; i < 300 && !waiting; i++) {
        // Asked as the owner, the sweep's own role here (`app_is_system()` admits the owner and the worker):
        // pg_stat_activity shows a role its own sessions' waits.
        const [r] = (await db.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1', [pid])).rows;
        if (r?.wait_event_type === 'Lock') waiting = true; else await new Promise((ok) => setTimeout(ok, 10));
      }
      assert.ok(waiting, 'the sweep was never seen waiting for the row, so this test was not inside the window');
      await w.query('COMMIT');
      return (await sweeping).rows.some((r) => r.id === id);
    } finally {
      await w.query('ROLLBACK').catch(() => {});
      await w.end(); await s.end();
    }
  };

  test('a RENEWAL holding the row: the sweep leaves it switched on, and approved it is showing', async () => {
    const id = await endedUnswept();
    const swept = await sweepBehind(id, async (w) => {
      await actAs(w, me);
      assert.equal((await w.query('SELECT ad_renew($1) AS o', [id])).rows[0].o, 'renewed');
    });
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.expires_at, row.is_active], ['pending', null, true],
      'the sweep switched off a renewal it waited for');
    assert.equal(swept, false, 'the sweep counted a renewal as an ended run');
    assert.equal(await decide(id, 'approved'), 'decided');
    assert.equal(await onTheBoard(id), 1, 'a renewal the sweep waited for, once approved, is on no board');
    assert.deepEqual(await lastNotice(me), {
      title: 'تم نشر إعلانك المموّل',
      body: 'إعلانك "مؤسسة الإنشاءات الحديثة" ظاهر الآن بين العقارات والمشاريع والمنتجات',
    });
  });

  test('a renewal APPROVED before the sweep reached it: the new run is left running', async () => {
    const id = await endedUnswept();
    const swept = await sweepBehind(id, async (w) => {
      await actAs(w, me);
      assert.equal((await w.query('SELECT ad_renew($1) AS o', [id])).rows[0].o, 'renewed');
      await actAs(w, mod, modSession);
      assert.equal((await w.query("SELECT ad_review($1, 'approved') AS o", [id])).rows[0].o, 'decided');
    });
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.run_days, row.is_active], ['approved', 30, true],
      'the sweep switched off a run approved while it waited');
    assert.equal(swept, false);
    assert.equal(await onTheBoard(id), 1);
  });

  test('an EDIT holding the row: back to pending with its ended run, and the sweep leaves it as the edit left it', async () => {
    const id = await endedUnswept();
    const swept = await sweepBehind(id, async (w) => {
      await actAs(w, me);
      await w.query(`UPDATE sponsored_ads SET title = 'إعلان عُدّل والمسح ينتظر' WHERE id = $1`, [id]);
    });
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.ended, row.is_active], ['pending', true, true],
      'the sweep wrote its choice onto an edit it waited for');
    assert.equal(swept, false);
  });

  test('a PAUSE holding the row: switched off by its publisher, and not counted as retired', async () => {
    const id = await endedUnswept();
    const swept = await sweepBehind(id, async (w) => {
      await actAs(w, me);
      await w.query('UPDATE sponsored_ads SET is_active = false WHERE id = $1', [id]);
    });
    assert.equal((await rowOf(id)).is_active, false, 'CONTROL: the pause');
    assert.equal(swept, false, 'the sweep counted a row its publisher switched off as one it retired');
  });
});

describe('0349 the catalogue', () => {
  test('the door is a definer with a fixed path, granted to the app role alone; the decision and the sweep keep theirs', async () => {
    const { rows } = await db.query(
      `SELECT prosecdef, provolatile, proconfig, proacl::text[] AS acl FROM pg_proc WHERE proname = 'ad_renew'`);
    assert.deepEqual(rows, [{ prosecdef: true, provolatile: 'v', proconfig: ['search_path=public'],
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner'] }]);
    // And the decision kept its grants through the replace.
    const { rows: [r] } = await db.query(
      `SELECT proacl::text[] AS acl FROM pg_proc WHERE oid = 'ad_review(uuid,moderation_status,text,integer)'::regprocedure`);
    assert.deepEqual(r.acl, ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_app=X/mokawlon_owner']);
    // And the sweep, replaced here, kept the worker's: a sweep the worker cannot execute never runs.
    const { rows: [sw] } = await db.query(
      `SELECT prosecdef, proconfig, proacl::text[] AS acl FROM pg_proc WHERE oid = 'retire_expired_ads(integer)'::regprocedure`);
    assert.deepEqual(sw, { prosecdef: true, proconfig: ['search_path=public'],
      acl: ['mokawlon_owner=X/mokawlon_owner', 'mokawlon_worker=X/mokawlon_owner'] });
  });
});
