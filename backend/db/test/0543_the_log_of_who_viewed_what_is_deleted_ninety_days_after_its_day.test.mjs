// منصة مقاولون — 0543 (privacy batch R, follow-up): the log of who viewed what is deleted ninety days after the day it was written for.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 7 Dec 2026: what the platform keeps about a person is kept ninety days past its end; the published policy says «ونحذف سجل المشاهدات بعد ٩٠ يومًا من يوم المشاهدة، ويبقى العدد وحده.» `content_views` is one row
// per viewer per thing per Riyadh day (the viewer: an account, or a guest's device key). What this file holds:
//   * `content_views_prune` (the worker's) deletes a row whose DAY is before the cut (the Riyadh date `identity_record_retention()` ago) and keeps the cut's own day, yesterday, today
//     and later; a second run changes nothing. (The cut is a Riyadh DATE, so a row planted for the cut's own day is kept until Riyadh midnight: planting by date, not by a minute, is the boundary.)
//   * deleting the log lowers no total (`content_view_counts.views` stays: the trigger is INSERT-only), and the door's once-a-day rule and yesterday's digest need nothing it removes;
//   * bounded by its batch and by a ceiling of 500, skips a row another transaction holds, is the worker's alone, and reads the index built for it (0473's `content_views_by_day`).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const TAG = `p543${process.pid}`;
let db, worker, app, ro, n = 0;
const things = [];

/** The cut: the Riyadh date `identity_record_retention()` ago. A view day BEFORE it is deleted; the day itself is not. As the sweep reads it, written independently here with a literal period. */
const CUT = "(((now() - interval '90 days') AT TIME ZONE 'Asia/Riyadh')::date)";
const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const sweep = async (limit = 500) => Number((await worker.query('SELECT content_views_prune($1) AS n', [limit])).rows[0].n);
const thing = () => { const id = randomUUID(); things.push(id); return id; };
const key = () => `${TAG}-v${String(++n).padStart(5, '0')}`;
/** One view, written as the owner (the way the loader and a test may): `day` is a SQL date expression. The AFTER INSERT trigger counts it, as it counts every view. */
async function view({ target = 'property', id = thing(), viewer = key(), day }) {
  await db.query(`INSERT INTO content_views (target, content_id, viewer_key, day) VALUES ($1::notification_target, $2, $3, ${day})`, [target, id, viewer]);
  return { target, id, viewer, day };
}
const held = async (v) => Number((await db.query(`SELECT count(*) AS n FROM content_views WHERE target = $1::notification_target AND content_id = $2 AND viewer_key = $3 AND day = ${v.day}`, [v.target, v.id, v.viewer])).rows[0].n) === 1;
const total = async (id) => Number((await db.query('SELECT coalesce(max(views), 0) AS n FROM content_view_counts WHERE content_id = $1', [id])).rows[0].n);
async function cleanup() {
  await db.query('DELETE FROM content_views WHERE viewer_key LIKE $1', [`${TAG}%`]);
  if (things.length > 0) await db.query('DELETE FROM content_view_counts WHERE content_id = ANY($1::uuid[])', [things]);
}
async function drain() { for (let i = 0; i < 1000; i++) if ((await sweep()) === 0) return; throw new Error('content_views_prune never answered 0'); }

before(async () => {
  db = await connect(OWNER_URL); worker = await connect(WORKER_URL); app = await connect(APP_URL); ro = await connect(RO_URL);
  assert.deepEqual([(await worker.query('SELECT current_user AS u')).rows[0].u, (await app.query('SELECT current_user AS u')).rows[0].u], ['mokawlon_worker', 'mokawlon_app']);
  await cleanup();
  await drain(); // whatever older than the cut another file left, so every count below is about the rows planted here
});
after(async () => { try { await cleanup(); } finally { for (const c of [db, worker, app, ro]) await c?.end(); } });

describe('deleted ninety days after the day: a view is a record of what somebody looked at', () => {
  test('a view from before the cut is deleted whole, whoever the viewer and whatever the thing; the cut\'s own day, yesterday, today and a later day are kept; a second run changes nothing', async () => {
    const guestOld = await view({ target: 'request', day: `${CUT} - 1` });
    const accountOld = await view({ target: 'listing', viewer: randomUUID(), day: `${CUT} - 30` });
    const ancient = await view({ target: 'sponsoredAd', day: `${CUT} - 400` });
    const propertyOld = await view({ target: 'property', day: `${CUT} - 1` });
    const cutDay = await view({ day: `${CUT}` });
    const young = await view({ day: `${CUT} + 1` });
    const yesterday = await view({ day: "((now() AT TIME ZONE 'Asia/Riyadh')::date - 1)" });
    const today = await view({ day: "((now() AT TIME ZONE 'Asia/Riyadh')::date)" });
    const later = await view({ day: "((now() AT TIME ZONE 'Asia/Riyadh')::date + 3)" });
    // One viewer, one thing, two days: the old row goes and the young one stays, so a delete that matched on less than the whole key would take both.
    const sameViewer = key(), sameThing = thing();
    const sameKeyOld = await view({ id: sameThing, viewer: sameViewer, day: `${CUT} - 3` });
    const sameKeyYoung = await view({ id: sameThing, viewer: sameViewer, day: `${CUT} + 3` });
    const olds = [guestOld, accountOld, ancient, propertyOld, sameKeyOld], keeps = [cutDay, young, yesterday, today, later, sameKeyYoung];
    assert.deepEqual(await Promise.all([...olds, ...keeps].map(held)), [...olds, ...keeps].map(() => true), 'the fixtures do not hold what they should');
    assert.equal(await sweep(), 5, 'the sweep did not handle exactly the five views from before the cut');
    assert.deepEqual(await Promise.all(olds.map(held)), olds.map(() => false), 'a view from before the cut was kept');
    assert.deepEqual(await Promise.all(keeps.map(held)), keeps.map(() => true), 'a view on or after the cut\'s day was touched');
    assert.equal(await sweep(), 0, 'a second run found something to do');
    assert.deepEqual(await Promise.all(keeps.map(held)), keeps.map(() => true));
  });

  test('deleting the log lowers no total: the number a board shows stays, and the once-a-day rule has nothing to forget', async () => {
    const id = thing();
    const a = await view({ id, day: `${CUT} - 5` }), b = await view({ id, day: `${CUT} - 6` }), c = await view({ id, day: `${CUT} + 2` });
    assert.equal(await total(id), 3, 'the counter trigger did not count the three views');
    assert.equal(await sweep(), 2);
    assert.deepEqual([await held(a), await held(b), await held(c)], [false, false, true]);
    assert.equal(await total(id), 3, 'deleting the log lowered the total a contractor sees on an advert');
  });

  test('the door still counts once a day per viewer after a sweep', async () => {
    const id = thing();
    const tx = await connect(APP_URL);
    try {
      const v = `${TAG}-door-${randomUUID().slice(0, 8)}`;
      // the application's door: a guest key, written for today
      assert.equal((await tx.query("SELECT content_view('property', $1, $2) AS counted", [id, v])).rows[0].counted, true);
      await sweep();
      assert.equal((await tx.query("SELECT content_view('property', $1, $2) AS counted", [id, v])).rows[0].counted, false, 'a second view the same day was counted after a sweep');
      assert.equal(await total(id), 1);
    } finally { await tx.end(); }
  });

  test('the application role still cannot delete a view: the sweep is not a way round that, and analytics cannot read the log at all', async () => {
    const v = await view({ day: `${CUT} - 2` });
    await assert.rejects(() => app.query('DELETE FROM content_views WHERE viewer_key = $1', [v.viewer]), (e) => e.code === '42501');
    await assert.rejects(() => ro.query('SELECT 1 FROM content_views LIMIT 1'), (e) => e.code === '42501');
    assert.equal(await held(v), true);
    await sweep();
  });
});

describe('bounded, the worker\'s alone, and served by an index', () => {
  /** `k` views from before the cut, in one statement (the day, the thing and the viewer all differ). */
  const plant = async (k) => {
    const id = thing();
    await db.query(
      `INSERT INTO content_views (target, content_id, viewer_key, day)
       SELECT 'property', $1::uuid, $2 || lpad(g::text, 5, '0'), ${CUT} - 1 - (g % 40) FROM generate_series(1, $3::int) g`, [id, `${TAG}-b`, k]);
  };

  test('it handles at most the batch it is given, and runs out', async () => {
    await plant(7);
    assert.deepEqual([await sweep(3), await sweep(3), await sweep(3), await sweep(3)], [3, 3, 1, 0], 'seven due rows in batches of three should answer 3, 3, 1, 0');
  });

  test('a batch beyond the ceiling is clamped to 500 whatever the caller asks', async () => {
    await plant(510);
    assert.equal(await sweep(100000), 500, 'a caller asking for a hundred thousand handled more (or fewer) than the 500 ceiling');
    assert.equal(await sweep(100000), 10);
    assert.equal(await sweep(100000), 0);
  });

  test('it skips a view somebody else holds instead of waiting for it', async () => {
    await plant(3);
    const holder = await connect(OWNER_URL);
    try {
      await holder.query('BEGIN');
      assert.equal((await holder.query("SELECT 1 FROM content_views WHERE viewer_key LIKE $1 AND day < ((now() - interval '90 days') AT TIME ZONE 'Asia/Riyadh')::date FOR UPDATE", [`${TAG}%`])).rowCount, 3, 'the holder did not lock the three due rows');
      await worker.query("SET lock_timeout = '1500ms'");
      try { assert.equal(await sweep(), 0, 'a sweep handled a view another transaction held'); } finally { await worker.query('RESET lock_timeout'); }
      await holder.query('COMMIT');
      assert.equal(await sweep(), 3, 'the rows were not left for the next round');
    } finally { await holder.query('ROLLBACK').catch(() => {}); await holder.end(); }
  });

  test('it refuses no batch size and a batch of nothing, before it writes; and it is the worker\'s alone: not the application, not analytics, not PUBLIC', async () => {
    for (const bad of ['NULL', '0', '-3']) await assert.rejects(() => worker.query(`SELECT content_views_prune(${bad})`), (e) => e.code === '22023', bad);
    const { rows: [p] } = await db.query(
      `SELECT has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker, has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, p.prosecdef AS definer, p.prosrc ~ 'app_is_system' AS checks,
              coalesce((SELECT bool_or(a.grantee = 0) FROM aclexplode(p.proacl) a), false) AS public_
         FROM pg_proc p WHERE p.oid = 'content_views_prune(integer)'::regprocedure`);
    assert.deepEqual(p, { worker: true, app: false, ro: false, definer: true, checks: true, public_: false });
    for (const [who, c] of [['the application', app], ['analytics', ro]]) await assert.rejects(() => c.query('SELECT content_views_prune(10)'), (e) => e.code === '42501', who);
  });

  test('the predicate is the one the index was built for, so a round with nothing to do is one probe', async () => {
    const { rows: [{ prosrc }] } = await db.query("SELECT prosrc FROM pg_proc WHERE oid = 'content_views_prune(integer)'::regprocedure");
    assert.ok(prosrc.includes("v.day < ((now() - identity_record_retention()) AT TIME ZONE 'Asia/Riyadh')::date"), 'the sweep\'s predicate has drifted from the one this test plans');
    assert.ok(prosrc.includes('ORDER BY v.day, v.target, v.content_id, v.viewer_key'), 'the sweep\'s order has drifted from the one this test plans');
    await db.query('SET enable_seqscan = off'); await db.query('SET enable_bitmapscan = off');
    try {
      const plan = (await db.query(`EXPLAIN SELECT v.target, v.content_id, v.viewer_key, v.day FROM content_views v
                                    WHERE v.day < ((now() - identity_record_retention()) AT TIME ZONE 'Asia/Riyadh')::date
                                    ORDER BY v.day, v.target, v.content_id, v.viewer_key LIMIT 500`)).rows.map((r) => r['QUERY PLAN']).join('\n');
      assert.match(plan, /Index (Only )?Scan using content_views_by_day\b/, plan);
      // The range must be the index's own condition, and nothing sorts: an index on a wrong key would be scanned whole with the range as a filter.
      assert.match(plan, /Index Cond: \(.*day < /, plan);
      assert.doesNotMatch(plan, /\bSort\b/, plan);
    } finally { await db.query('RESET enable_seqscan'); await db.query('RESET enable_bitmapscan'); }
  });
});
