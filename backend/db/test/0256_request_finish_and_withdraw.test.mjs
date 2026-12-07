// منصة مقاولون — 0256: finishing a project answers one thing, and withdrawing it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180009';
const STRANGER = '+966552180010';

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
/** The SQLSTATE and the CONSTRAINT name together — the name is what core matches on. */
const refusalOf = async (who, sql, params = []) => {
  try { await asApp(who, sql, params); return { code: null, constraint: null }; }
  catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
};
let n = 0;
const project = async (customer, status = 'inProgress') => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه', $3::request_status,
           now(), now()) RETURNING id`,
  [customer, `مشروع-${++n}-${Date.now()}`, status])).rows[0].id;

describe('0256 the oracle that told a stranger which ids are real', () => {
  test('exists-but-not-mine and does-not-exist are ONE answer', async () => {
    const theirs = await project(other);
    const a = await refusalOf(me, 'SELECT request_complete($1)', [theirs]);
    const b = await refusalOf(me, 'SELECT request_complete($1)',
      ['01890a5d-ac96-774b-bcce-b30209a00999']);
    // BEFORE 0256 these were 42501 and 23503 — two codes, so a caller could walk uuids and
    // learn which ones are projects. Every other door in this family collapses that.
    assert.deepEqual(a, b, 'the two refusals differ, so this door says which ids are real');
    assert.equal(a.code, '23503');
    assert.equal(a.constraint, 'request_is_yours');
    // And the stranger's project was not touched.
    assert.equal((await db.query('SELECT status FROM requests WHERE id = $1', [theirs])).rows[0].status,
      'inProgress');
  });

  test('every refusal carries a NAME, and none of them is a real constraint', async () => {
    // The API maps no PostgreSQL error codes, so core matches on the CONSTRAINT rather than
    // the message — a denylist over spellings otherwise (batch 22).
    const open = await project(me, 'open');
    const r = await refusalOf(me, 'SELECT request_complete($1)', [open]);
    assert.deepEqual([r.code, r.constraint], ['23514', 'request_in_progress']);
    // COLLISION DETECTOR, as in batch 25: these name rules a function enforces, not rows in
    // `pg_constraint`. If one ever becomes real, two refusals arrive under one name.
    // (`request_plan_unpaid` and `request_plan_unaccepted` left in 0544 with the payment plan: the test below.)
    for (const name of ['request_is_yours', 'request_in_progress', 'request_close_by_both']) {
      assert.equal(Number((await db.query(
        'SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0,
        `something created a real constraint called ${name}; it would now collide with the raise`);
    }
    // And the body still names all three, four raises (0491 added request_close_by_both; «not yours»
    // is raised twice; 0544 took the plan's two) — a restatement that dropped one would leave core
    // matching a name nothing raises.
    const { rows: [k] } = await db.query(
      `SELECT count(*) AS n FROM regexp_split_to_table(
                regexp_replace((SELECT prosrc FROM pg_proc WHERE proname='request_complete'),
                               '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE line ~ 'CONSTRAINT ='`);
    assert.equal(Number(k.n), 4, 'the named refusals moved; core matches names nothing raises');
  });

  test('0544 RETIRED THE TWO PLAN FINDINGS: a kept schedule, unpaid or never accepted, no longer stops the finish', async () => {
    // 0256 restated a body holding two findings: `mokawlon-e6`'s (a milestone still to pay refused the finish,
    // `request_plan_unpaid`) and `mokawlon-2f`'s (a schedule paid in full but never agreed refused it,
    // `request_plan_unaccepted`). The payment plan is retired (the owner, 27 Nov 2026: «the payemnt plan remove
    // it»; 0544, pathwalk D5b) and its rows are kept (17 Sep: delete = mark only), so a kept schedule nobody can
    // pay or agree any more would have stopped its project from ever finishing. Each now finishes, by the door's
    // ordinary rule (0491: alone once the contractor cannot answer), and the kept rows are left as they were.
    for (const [status, accepted] of [['pending', true], ['paid', false]]) {
      const id = await project(me);
      await db.query('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)', [id, me, other]);
      await db.query(
        `INSERT INTO project_plans (request_id, contractor_id, accepted_by_contractor_at, accepted_total, total_amount, paid_amount)
         VALUES ($1, $2, $3, $4, 1000, $5)`,
        [id, other, accepted ? new Date() : null, accepted ? 1000 : null, status === 'paid' ? 1000 : 0]);
      await db.query(
        `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, status)
         VALUES ($1, 1, 'first', 'الدفعة الأولى', 1000, $2)`, [id, status]);
      const kept = async () => (await db.query(
        `SELECT p.completed_at, p.paid_amount::text, p.accepted_by_contractor_at IS NOT NULL AS accepted, s.status::text
           FROM project_plans p JOIN plan_stages s ON s.plan_id = p.request_id WHERE p.request_id = $1`, [id])).rows;
      const was = await kept();
      await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [other]);
      try { await asApp(me, 'SELECT request_complete($1, $2)', [id, 'بناء ملحق خارجي']); }
      finally { await db.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [other]); }
      assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s, 'completed',
        `a kept ${status} milestone${accepted ? '' : ' on a schedule never agreed'} stopped the finish`);
      assert.deepEqual(await kept(), was, 'finishing rewrote a kept schedule');
    }
  });

  test('and a lump-sum hire with no plan still finishes', async () => {
    // CONTROL for the two above: the refusals are the plan's rules, not a door that refuses
    // everything. Without this, the three assertions could pass over a function that never
    // completes anything.
    const id = await project(me);
    await db.query(
      `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)`,
      [id, me, other]);
    // 0491: the customer finishes alone only once the contractor can no longer answer (suspended here, and back after);
    // while they can, the project closes when both agree. Measured in 0491's own test.
    await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [other]);
    try { await asApp(me, 'SELECT request_complete($1, $2)', [id, 'بناء ملحق خارجي']); }
    finally { await db.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [other]); }
    const row = (await db.query(
      'SELECT status::text AS status, completed_at FROM requests WHERE id = $1', [id])).rows[0];
    assert.equal(row.status, 'completed');
    assert.ok(row.completed_at);
    assert.equal(Number((await db.query(
      'SELECT count(*) FROM engagements WHERE request_id = $1 AND completed_at IS NOT NULL',
      [id])).rows[0].count), 1, 'the engagement was not completed with the project');
  });
});

describe('0256 withdrawing a project', () => {
  const withdraw = (who, id) =>
    asApp(who, 'SELECT request_withdraw($1) AS o', [id]).then((r) => r.rows[0].o);

  test('it comes off the board, the row stays, and both galleries are let go', async () => {
    const id = await project(me, 'open');
    const pic = async () => {
      const s = (await asApp(me, "SELECT * FROM upload_sign('public_image','image/webp',512)")).rows[0];
      const k = (await db.query('SELECT public_key FROM uploads WHERE id=$1', [s.id])).rows[0];
      await asApp(me, 'SELECT * FROM upload_complete($1,512,$2,$3)',
        [s.id, 'image/webp', 'https://files.mokawlon.com/' + k.public_key]);
      return s.id;
    };
    const a = await pic(), b = await pic();
    assert.equal((await asApp(me,
      'SELECT outcome FROM request_photos_set($1,$2::uuid[],$3::uuid[])', [id, [a], [b]]))
      .rows[0].outcome, 'set');
    assert.equal(await withdraw(me, id), 'withdrawn');
    assert.ok((await db.query('SELECT deleted_at FROM requests WHERE id=$1', [id])).rows[0].deleted_at);
    // SOFT: the record survives, because applications and an engagement hang off it.
    assert.equal(Number((await db.query(
      'SELECT count(*) FROM requests WHERE id=$1', [id])).rows[0].count), 1);
    // BOTH galleries released — the detach and the claim, or the sweep's guard holds them.
    assert.equal(Number((await db.query(
      'SELECT count(*) FROM uploads WHERE id = ANY($1) AND detached_at IS NOT NULL',
      [[a, b]])).rows[0].count), 2, 'a withdrawn project\'s pictures are stored for ever');
    assert.deepEqual((await db.query(
      'SELECT upload_id FROM request_photos WHERE request_id=$1', [id])).rows.map((r) => r.upload_id),
      [null, null]);
    await db.query("UPDATE uploads SET detached_at = now() - interval '2 hours' WHERE id = ANY($1)",
      [[a, b]]);
    const stale = (await worker.query('SELECT id FROM uploads_detached(200)')).rows.map((r) => r.id);
    for (const u of [a, b]) assert.ok(stale.includes(u), 'the worker will never take it');
  });

  test('somebody else\'s is unknown, twice over is not an error, and the DELETE is revoked', async () => {
    const id = await project(me, 'open');
    assert.equal(await withdraw(other, id), 'unknown', 'a stranger withdrew another customer\'s project');
    assert.equal((await db.query('SELECT deleted_at FROM requests WHERE id=$1', [id])).rows[0].deleted_at, null);
    assert.equal(await withdraw(me, id), 'withdrawn');
    assert.equal(await withdraw(me, id), 'unknown');
    assert.equal(await withdraw(me, '01890a5d-ac96-774b-bcce-b30209a00999'), 'unknown');
    await assert.rejects(() => withdraw(me, null), (e) => e.code === '22023');
    // The door is soft BECAUSE a hard delete cascades a contractor's applications away.
    assert.equal((await db.query(
      "SELECT has_table_privilege('mokawlon_app','requests','DELETE') AS v")).rows[0].v, false);
    assert.equal((await db.query(
      "SELECT del FROM app_write_surface WHERE table_name='requests'")).rows[0].del, false);
  });

  test('the door is the app\'s alone, and deleted_at stays out of its reach', async () => {
    for (const [role, may] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal((await db.query('SELECT has_function_privilege($1,$2,$3) AS v',
        [role, 'request_withdraw(uuid)', 'EXECUTE'])).rows[0].v, may,
        `${role} EXECUTE on request_withdraw`);
    }
    assert.equal((await db.query(
      "SELECT has_column_privilege('mokawlon_app','requests','deleted_at','UPDATE') AS v")).rows[0].v,
      false, 'the app can mark a project deleted without the door');
  });
});
