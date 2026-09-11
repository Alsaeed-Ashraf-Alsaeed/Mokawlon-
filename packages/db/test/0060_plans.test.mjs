// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0060_plans.sql`.
//
// The first block is the one that matters: `SECURITY.md:18` describes a hole
// that is open in production today — a contractor can mark their own milestone
// approved and then paid — and it is open because the matrix deciding who may
// move a milestone runs on the phone of whoever wants to move it.
//
// These tests are that hole, from both sides, asserted shut.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let db, app, cols;
before(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon' });
  // The application role, because every assertion in this file reads through
  // the owner and the owner bypasses RLS. `project_plans_party` is
  // `USING (plan_role_of(request_id) IS NOT NULL)` and `plan_role_of` read
  // `project_plans`, so as an invoker the policy called the function which read
  // the table which evaluated the policy — `stack depth limit exceeded` for
  // anybody who is not the owner. The project board could not be read by the
  // product at all, and 780 tests did not see it because none of them was the
  // role that cannot see it. (`mokawlon-90`, sweeping all 21 views the app may
  // SELECT as the real app role.)
  app = new pg.Client({ connectionString: (process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon')
    .replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect();
  await app.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
});
after(async () => { await app?.end(); await db?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

/** A hired contractor, a customer, and a three-milestone schedule. */
async function plan(tag) {
  const [cu, co] = (await db.query(
    `INSERT INTO accounts (phone) VALUES ($1),($2) RETURNING id`,
    [`+96655420${tag}1`, `+96655420${tag}2`])).rows.map((r) => r.id);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [co]);
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at)
     VALUES ($1,$2,'بناء عظم','open',now()) RETURNING id`, [cu, `r-plan-${tag}`])).rows[0].id;
  const app = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,300000) RETURNING id`,
    [req, co])).rows[0].id;
  await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [app]);
  const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [req]);
  await db.query(
    'INSERT INTO project_plans (request_id, contractor_id, engagement_id) VALUES ($1,$2,$3)',
    [req, co, eng]);
  // As the ETL — which is how plans will actually be loaded, and which the
  // function refuses to do for anyone who is not the customer otherwise. The
  // tests below drive it as a real party.
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.role','etl',true)");
  await db.query(`SELECT plan_save_structure($1, $2::jsonb)`, [req, JSON.stringify([
    { id: 's1', title: 'الأساسات', amount: 100000 },
    { id: 's2', title: 'العظم', amount: 120000 },
    { id: 's3', title: 'التشطيب', amount: 80000 },
  ])]);
  await db.query('COMMIT');
  const stages = (await db.query(
    'SELECT id, stage_key FROM plan_stages WHERE plan_id=$1 ORDER BY ordinal', [req])).rows;
  return { cu, co, req, eng, stages };
}

/** Move a milestone as a particular person, the way a request would. */
async function moveAs(account, stageId, next) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                   [account]);
    await db.query('SELECT plan_stage_move($1, $2)', [stageId, next]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

// ---------------------------------------------------------------------------

describe('the hole SECURITY.md describes is shut', () => {
  let p;
  before(async () => { p = await plan(1); });

  test('the hole is still described as open in the repo', () => {
    // If this stops matching, the Firebase side was fixed and this test should
    // be re-read rather than deleted.
    assert.match(read('SECURITY.md'), /OPEN — `stages` is client-writable in production/);
    assert.match(read('SECURITY.md'), /a \*\*contractor\*\* can mark their own milestone approved/);
  });

  test('a NULL list of milestones is not an empty schedule', async () => {
    // The worst thing in this file, and it wiped money. `jsonb_array_length(NULL)`
    // is NULL and `jsonb_typeof(NULL)` is NULL, so every disjunct of
    // `jsonb_typeof(p_stages) <> 'array' OR n < 1 OR n > 30` was NULL, the
    // disjunction was NULL, the IF did not fire, and execution walked into the
    // delete-and-rewrite below it. Measured before the fix, as the customer:
    //
    //     stages before: 3   total 300000.00   paid 100000.00
    //     plan_save_structure(plan, NULL)  -> no error
    //     stages after:  0   total      0.00   paid      0.00
    //
    // `paid_amount` is money already released. (`mokawlon-90`.)
    const q = await plan(9);
    const stages = async () => Number(await one(
      'SELECT count(*) AS v FROM plan_stages WHERE plan_id=$1', [q.req]));
    assert.equal(await stages(), 3);
    // As the customer, which is who drafts a schedule — otherwise the party
    // check answers first and this would be asserting about that instead.
    const asCustomer = async (body) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                       [q.cu]);
        const out = await body(); await db.query('COMMIT'); return out;
      } catch (e) { await db.query('ROLLBACK'); throw e; }
    };
    await assert.rejects(
      () => asCustomer(() => db.query('SELECT plan_save_structure($1, $2::jsonb)', [q.req, null])),
      (e) => e.code === '22023', 'a NULL list was accepted');
    // A NULL PLAN IS ANSWERED BY THE PARTY CHECK, and that is the right order:
    // `plan_role_of(NULL)` is NULL, `IS DISTINCT FROM 'customer'` is true, and
    // authorization refusing first is a habit worth keeping. The argument check
    // still matters, for the one caller the party check waves through —
    const one_ = JSON.stringify([{ id: 'a', title: 'أ' }]);
    await assert.rejects(
      () => db.query('SELECT plan_save_structure($1::uuid, $2::jsonb)', [null, one_]),
      (e) => e.code === '42501', 'a NULL plan got past the party check');
    // — the ETL, which is the loader that will call this in a loop.
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await assert.rejects(
        () => db.query('SELECT plan_save_structure($1::uuid, $2::jsonb)', [null, one_]),
        (e) => e.code === '22023', 'the ETL could save a schedule onto no plan at all');
    } finally { await db.query('ROLLBACK'); }
    // A jsonb that is not an array gets its own sentence rather than «cannot
    // get array length of a non-array», which is what the old order produced
    // because `jsonb_array_length` RAISES instead of returning NULL.
    for (const bad of ['{}', '"x"', 'null', '3']) {
      await assert.rejects(
        () => asCustomer(() => db.query('SELECT plan_save_structure($1, $2::jsonb)', [q.req, bad])),
        (e) => e.code === '22023', `${bad} was not refused as a non-list`);
    }
    assert.equal(await stages(), 3, 'a refused save still changed the schedule');
  });

  test('and it can be called twice in one transaction, which the ETL will do', async () => {
    // `CREATE TEMP TABLE _in ON COMMIT DROP` drops at COMMIT, not at RETURN, so
    // the second call in a transaction failed with 42P07 «relation "_in"
    // already exists». One plan per request never noticed. The loader will save
    // plans in a loop — the fixture above already drives this function as
    // `app.role='etl'` on exactly that note — and would have failed on the
    // second plan, at cutover, with a message about a temp table.
    const q = await plan(8);
    const two = JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 1 }]);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('SELECT plan_save_structure($1,$2::jsonb)', [q.req, two]);
      await db.query('SELECT plan_save_structure($1,$2::jsonb)', [q.req, two]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(Number(await one(
      'SELECT count(*) AS v FROM plan_stages WHERE plan_id=$1', [q.req])), 1);
  });

  test('a NULL move is refused here, not by whatever it would have reached', async () => {
    // Both refusals in `plan_stage_move` already fired on a NULL before the
    // argument check: a scalar subquery over no rows is NULL so the party check
    // raised, and an UPDATE matching no row leaves NOT FOUND true. The outcome
    // was right and nobody had chosen it — which is the sentence that was also
    // true of `otp_verify` until a NULL hash turned it into a login. So the
    // check is explicit now, and this asserts it is THIS check answering:
    // 22023, not the 42501 the party check raises or the P0002 the UPDATE does.
    await assert.rejects(() => moveAs(p.co, null, 'inProgress'),
      (e) => e.code === '22023', 'a NULL milestone was refused by the party check instead');
    await assert.rejects(() => moveAs(p.co, p.stages[2].id, null),
      (e) => e.code === '22023', 'a NULL status reached the UPDATE');
    assert.equal((await db.query('SELECT status FROM plan_stages WHERE id=$1',
                                 [p.stages[2].id])).rows[0].status, 'pending',
      'a refused move still moved the milestone');
  });

  test('a contractor cannot approve their own milestone', async () => {
    await moveAs(p.co, p.stages[0].id, 'inProgress');
    await moveAs(p.co, p.stages[0].id, 'submitted');
    await assert.rejects(() => moveAs(p.co, p.stages[0].id, 'approved'),
      (e) => e.code === '23514' && /may not move a milestone from submitted to approved/.test(e.message));
  });

  test('and cannot mark it paid', async () => {
    await assert.rejects(() => moveAs(p.co, p.stages[0].id, 'paid'), (e) => e.code === '23514');
  });

  test('a customer cannot walk a milestone straight to paid', async () => {
    // "a customer can walk the schedule forward to `paid` without the money
    // moving" — approved is reachable, paid only from approved.
    await assert.rejects(() => moveAs(p.cu, p.stages[1].id, 'paid'), (e) => e.code === '23514');
  });

  test('a stranger cannot move anything at all', async () => {
    const stranger = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966554299099') RETURNING id`)).rows[0].id;
    await assert.rejects(() => moveAs(stranger, p.stages[0].id, 'approved'),
      (e) => e.code === '42501');
  });

  test('the legitimate sequence works, end to end', async () => {
    await moveAs(p.cu, p.stages[0].id, 'approved');
    await moveAs(p.cu, p.stages[0].id, 'paid');
    assert.equal(await one('SELECT status AS v FROM plan_stages WHERE id=$1', [p.stages[0].id]),
                 'paid');
  });

  test('«ليس بعد» sends a submitted milestone back for more work', async () => {
    await moveAs(p.co, p.stages[1].id, 'inProgress');
    await moveAs(p.co, p.stages[1].id, 'submitted');
    await moveAs(p.cu, p.stages[1].id, 'inProgress');
    assert.equal(await one('SELECT status AS v FROM plan_stages WHERE id=$1', [p.stages[1].id]),
                 'inProgress');
  });

  test('a paid milestone cannot be moved again by anyone', async () => {
    for (const who of [p.cu, p.co]) {
      for (const next of ['pending', 'inProgress', 'submitted', 'approved']) {
        await assert.rejects(() => moveAs(who, p.stages[0].id, next),
          (e) => e.code === '23514', `${next} should be refused`);
      }
    }
  });
});

describe('the matrix is data, not code in three languages', () => {
  test('it is exactly what allowedStageMove allows', async () => {
    const js = /function allowedStageMove[\s\S]*?\n\}/.exec(read('functions/index.js'))[0];
    const fromJs = [...js.matchAll(
      /from === '(\w+)' && next === '(\w+)'/g)].map((m) => [m[1], m[2]]);
    // The role each pair sits under, in source order: two contractor rules then
    // three customer ones.
    const roles = ['contractor', 'contractor', 'customer', 'customer', 'customer'];
    const expected = fromJs.map(([f, t], i) => `${roles[i]}:${f}->${t}`).sort();
    const stored = (await db.query(
      `SELECT moved_by || ':' || from_status || '->' || to_status AS v
         FROM stage_transitions ORDER BY 1`)).rows.map((r) => r.v).sort();
    assert.deepEqual(stored, expected);
  });

  test('adding a transition is an INSERT, not a deploy of three clients', async () => {
    assert.equal(await one('SELECT count(*)::int AS v FROM stage_transitions'), 5);
    assert.equal(await one(
      "SELECT has_table_privilege('mokawlon_app','stage_transitions','INSERT') AS v"), false);
  });

  test('every transition carries the Arabic the button says', async () => {
    assert.equal(await one(
      `SELECT label_ar AS v FROM stage_transitions
        WHERE moved_by='customer' AND from_status='submitted' AND to_status='inProgress'`),
      'ليس بعد');
  });
});

describe('every move leaves a record, which the document never did', () => {
  let p;
  before(async () => { p = await plan(2); });

  test('a move writes who, when, and from what', async () => {
    await moveAs(p.co, p.stages[0].id, 'inProgress');
    const e = (await db.query(
      'SELECT * FROM plan_stage_events WHERE stage_id=$1 ORDER BY ordinal', [p.stages[0].id])).rows;
    assert.equal(e.length, 1);
    assert.equal(e[0].from_status, 'pending');
    assert.equal(e[0].to_status, 'inProgress');
    assert.equal(e[0].moved_by, 'contractor');
    assert.equal(e[0].actor_id, p.co);
  });

  test('the history is gapless and append-only', async () => {
    await moveAs(p.co, p.stages[0].id, 'submitted');
    const ords = (await db.query(
      'SELECT ordinal FROM plan_stage_events WHERE stage_id=$1 ORDER BY ordinal',
      [p.stages[0].id])).rows.map((r) => r.ordinal);
    assert.deepEqual(ords, [1, 2]);
    await assert.rejects(() => db.query(
      'UPDATE plan_stage_events SET to_status=$1 WHERE stage_id=$2', ['paid', p.stages[0].id]),
      (e) => e.code === '42501');
    await assert.rejects(() => db.query(
      'DELETE FROM plan_stage_events WHERE stage_id=$1', [p.stages[0].id]), (e) => e.code === '42501');
  });

  test('and the app role cannot write one directly', async () => {
    assert.equal(await one(
      "SELECT has_table_privilege('mokawlon_app','plan_stage_events','INSERT') AS v"), false);
    assert.equal(await one(
      "SELECT has_table_privilege('mokawlon_app','plan_stage_events','SELECT') AS v"), true);
  });
});

describe('the schedule is the customer’s to draft', () => {
  let p;
  before(async () => { p = await plan(3); });

  const asRole = async (account, sql, params) => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                     [account]);
      const r = await db.query(sql, params);
      await db.query('COMMIT');
      return r;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };

  test('a contractor cannot redraft it', async () => {
    await assert.rejects(() => asRole(p.co,
      'SELECT plan_save_structure($1, $2::jsonb)',
      [p.req, JSON.stringify([{ id: 'x', title: 'كل شيء', amount: 300000 }])]),
      (e) => e.code === '42501');
  });

  test('at most thirty milestones', async () => {
    const many = Array.from({ length: 31 }, (_, i) => ({ id: `s${i}`, title: 'م', amount: 1 }));
    await assert.rejects(() => asRole(p.cu,
      'SELECT plan_save_structure($1, $2::jsonb)', [p.req, JSON.stringify(many)]),
      (e) => e.code === '23514' && /too_many_stages/.test(e.message));
  });

  test('a started milestone cannot be dropped', async () => {
    await moveAs(p.co, p.stages[0].id, 'inProgress');
    await assert.rejects(() => asRole(p.cu, 'SELECT plan_save_structure($1, $2::jsonb)',
      [p.req, JSON.stringify([{ id: 's2', title: 'العظم', amount: 120000 }])]),
      (e) => e.code === '23514');
  });

  test('a surviving milestone keeps its status and its history', async () => {
    // Which is why `stage_key` is not the primary key: the row survives a
    // redraft, and the status, note, photos and events survive with it.
    //
    // This test used to re-title and re-price the started milestone as part of
    // the redraft, and asserted that the new figures stuck — the hole
    // `mokawlon-90` found, written down as the behaviour. The redraft now
    // changes the milestones that have not started and leaves the started one
    // as it was.
    await asRole(p.cu, 'SELECT plan_save_structure($1, $2::jsonb)', [p.req, JSON.stringify([
      { id: 's1', title: 'الأساسات', amount: 100000 },
      { id: 's3', title: 'التشطيب', amount: 90000 },
    ])]);
    const rows_ = (await db.query(
      'SELECT stage_key, title, amount, status FROM plan_stages WHERE plan_id=$1 ORDER BY ordinal',
      [p.req])).rows;
    assert.deepEqual(rows_.map((r) => [r.stage_key, r.title, Number(r.amount), r.status]), [
      ['s1', 'الأساسات', 100000, 'inProgress'],
      ['s3', 'التشطيب', 90000, 'pending'],
    ], 'the redraft must not reset progress, and must still edit what has not started');
    assert.ok(await one(
      'SELECT count(*)::int AS v FROM plan_stage_events WHERE stage_id=$1', [p.stages[0].id]) >= 1);
  });

  test('and keeps the amount, title and date it was started with', async () => {
    const started = (patch) => JSON.stringify([
      { id: 's1', title: 'الأساسات', amount: 100000, ...patch },
      { id: 's3', title: 'التشطيب', amount: 90000 },
    ]);
    for (const patch of [{ amount: 110000 }, { title: 'الأساسات (معدّل)' }, { dueAt: '2026-12-01' }]) {
      await assert.rejects(() => asRole(p.cu, 'SELECT plan_save_structure($1, $2::jsonb)',
        [p.req, started(patch)]),
        (e) => e.code === '23514' && /keeps the amount, title and date/.test(e.message),
        `a started milestone accepted ${JSON.stringify(patch)}`);
    }
    // At the column's scale: a figure the column would store identically is
    // not a change, so a client's float noise is not a refusal.
    await asRole(p.cu, 'SELECT plan_save_structure($1, $2::jsonb)',
      [p.req, started({ amount: 100000.004 })]);
  });

  test('and a paid milestone’s figure, which is money already released, cannot be rewritten',
    async () => {
      // `mokawlon-90`'s measurement, as a test: three milestones so the project
      // stays open, the first paid, then the customer re-drafts it down to 1.
      // Before the guard the stage said 1.00 and so did `paid_amount`.
      const q = await plan(13);
      await moveAs(q.co, q.stages[0].id, 'inProgress');
      await moveAs(q.co, q.stages[0].id, 'submitted');
      await moveAs(q.cu, q.stages[0].id, 'approved');
      await moveAs(q.cu, q.stages[0].id, 'paid');
      const money = async () => (await db.query(
        `SELECT s.amount, p.paid_amount FROM plan_stages s JOIN project_plans p ON p.request_id = s.plan_id
          WHERE s.id = $1`, [q.stages[0].id])).rows.map((r) => [Number(r.amount), Number(r.paid_amount)])[0];
      assert.deepEqual(await money(), [100000, 100000]);
      await assert.rejects(() => asRole(q.cu, 'SELECT plan_save_structure($1, $2::jsonb)',
        [q.req, JSON.stringify([
          { id: 's1', title: 'الأساسات', amount: 1 },
          { id: 's2', title: 'العظم', amount: 120000 },
          { id: 's3', title: 'التشطيب', amount: 80000 },
        ])]),
        (e) => e.code === '23514' && /keeps the amount, title and date/.test(e.message));
      assert.deepEqual(await money(), [100000, 100000], 'the record of money paid moved');
    });

  test('redrafting clears the contractor’s acceptance', async () => {
    // A schedule they agreed to is not the schedule any more.
    await db.query('UPDATE project_plans SET accepted_by_contractor_at = now() WHERE request_id=$1',
                   [p.req]);
    await asRole(p.cu, 'SELECT plan_save_structure($1, $2::jsonb)',
      [p.req, JSON.stringify([{ id: 's1', title: 'الأساسات', amount: 100000 }])]);
    assert.equal(await one(
      'SELECT accepted_by_contractor_at AS v FROM project_plans WHERE request_id=$1', [p.req]), null);
  });

  test('two milestones cannot share a key', async () => {
    // Stage ids were derived from list position once: "deleting a middle
    // milestone and adding one produced two stages sharing an id, and every
    // lookup by id then found the wrong one".
    await assert.rejects(() => db.query(
      `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount)
       VALUES ($1, 9, 's1', 'مكرر', 1)`, [p.req]), (e) => e.code === '23505');
  });
});

describe('the totals and the finish line are derived', () => {
  let p;
  before(async () => { p = await plan(4); });

  test('the plan totals itself', async () => {
    const row = (await db.query(
      'SELECT total_amount, paid_amount FROM project_plans WHERE request_id=$1', [p.req])).rows[0];
    assert.equal(Number(row.total_amount), 300000);
    assert.equal(Number(row.paid_amount), 0);
  });

  test('paying a milestone moves the paid total', async () => {
    await moveAs(p.co, p.stages[0].id, 'inProgress');
    await moveAs(p.co, p.stages[0].id, 'submitted');
    await moveAs(p.cu, p.stages[0].id, 'approved');
    await moveAs(p.cu, p.stages[0].id, 'paid');
    assert.equal(Number(await one(
      'SELECT paid_amount AS v FROM project_plans WHERE request_id=$1', [p.req])), 100000);
    assert.equal(await one(
      'SELECT completed_at AS v FROM project_plans WHERE request_id=$1', [p.req]), null);
  });

  test('paid can never exceed the total', async () => {
    await assert.rejects(() => db.query(
      'UPDATE project_plans SET paid_amount = 999999 WHERE request_id=$1', [p.req]),
      (e) => e.code === '23514');
  });

  test('the last milestone finishes the project, the hire and the job record', async () => {
    for (const s of p.stages.slice(1)) {
      await moveAs(p.co, s.id, 'inProgress');
      await moveAs(p.co, s.id, 'submitted');
      await moveAs(p.cu, s.id, 'approved');
      await moveAs(p.cu, s.id, 'paid');
    }
    assert.ok(await one('SELECT completed_at AS v FROM project_plans WHERE request_id=$1', [p.req]));
    assert.equal(await one('SELECT status AS v FROM requests WHERE id=$1', [p.req]), 'completed');
    assert.ok(await one('SELECT completed_at AS v FROM engagements WHERE id=$1', [p.eng]));
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM contractor_jobs_done WHERE engagement_id=$1', [p.eng]), 1);
  });

  test('a wrong contractor is corrected by cancelling, and the right one is credited', async () => {
    // `mokawlon-2f` followed the remedy message LITERALLY for a wrong contractor
    // and measured the previous fix failing. The plan still named X while the
    // engagement named Y, so the pair join matched nothing, the hire stayed
    // open, and the credit went to X on Y's engagement. This is that arm, made
    // a test: cancel, re-hire the right contractor, and correct the plan's
    // contractor together with its link.
    const q = await plan(5);
    const y = (await db.query(
      `INSERT INTO accounts (phone) VALUES ($1) RETURNING id`, ['+96655420' + '5' + '3'])).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [y]);

    // The direct correction is refused, and the message names the remedy.
    await assert.rejects(
      () => db.query('UPDATE engagements SET contractor_id=$1 WHERE id=$2', [y, q.eng]),
      (e) => e.code === '23514' && /cancel it/.test(e.message));

    const partiesBefore = Number(await one(
      'SELECT count(*)::int AS v FROM engagement_parties WHERE engagement_id=$1', [q.eng]));
    await db.query(`UPDATE engagements SET cancelled_at=now(), cancelled_by=$1,
                      cancel_reason='wrong contractor' WHERE id=$2`, [q.cu, q.eng]);
    const e2 = (await db.query(
      `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1,$2,$3)
       RETURNING id`, [q.req, q.cu, y])).rows[0].id;
    await db.query('UPDATE project_plans SET contractor_id=$1, engagement_id=$2 WHERE request_id=$3',
                   [y, e2, q.req]);

    for (const st of q.stages) {
      await moveAs(y, st.id, 'inProgress');
      await moveAs(y, st.id, 'submitted');
      await moveAs(q.cu, st.id, 'approved');
      await moveAs(q.cu, st.id, 'paid');
    }
    assert.ok(await one('SELECT completed_at AS v FROM engagements WHERE id=$1', [e2]),
      "the right contractor's hire did not complete");
    assert.equal(await one('SELECT completed_at AS v FROM engagements WHERE id=$1', [q.eng]), null);
    assert.equal(Number(await one(
      'SELECT count(*)::int AS v FROM contractor_jobs_done WHERE account_id=$1 AND engagement_id=$2',
      [y, e2])), 1, 'the credit did not land on the contractor who did the job');
    assert.equal(Number(await one(
      'SELECT count(*)::int AS v FROM contractor_jobs_done WHERE account_id=$1', [q.co])), 0,
      'the wrong contractor was credited');
    // Cancelling keeps the party rows that reviews hang off; deleting would not.
    assert.equal(Number(await one(
      'SELECT count(*)::int AS v FROM engagement_parties WHERE engagement_id=$1', [q.eng])),
      partiesBefore, 'correcting the contractor removed what a review of the old job resolves through');
  });

  test('and a plan cannot point at another contractor’s engagement while it names the first', async () => {
    // The refused state, asserted, so the composite key is proved by a refusal
    // and not only by the absence of a bad outcome. (`mokawlon-2f`.)
    const q = await plan(0);
    const y = (await db.query(
      `INSERT INTO accounts (phone) VALUES ($1) RETURNING id`, ['+96655420' + '0' + '3'])).rows[0].id;
    await db.query(`UPDATE engagements SET cancelled_at=now(), cancelled_by=$1,
                      cancel_reason='wrong contractor' WHERE id=$2`, [q.cu, q.eng]);
    const e2 = (await db.query(
      `INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1,$2,$3)
       RETURNING id`, [q.req, q.cu, y])).rows[0].id;
    await assert.rejects(
      () => db.query('UPDATE project_plans SET engagement_id=$1 WHERE request_id=$2', [e2, q.req]),
      (e) => e.code === '23503', "the plan was pointed at Y's engagement while it still named X");
  });

  test('a contractor mid-job cannot be un-hired, and an un-hired one cannot act', async () => {
    // `mokawlon-e6`'s scenario, through the customer's ordinary actions. The
    // previous version of this test asserted that a contractor could keep
    // driving a plan with no live engagement behind it, and that the credit then
    // went to the live engagement's contractor. In e6's case that meant crediting
    // someone for work only the un-hired contractor did and was paid for. That
    // was the wrong answer written down as the right one.
    const q = await plan(7);
    const app = await one(
      'SELECT id AS v FROM applications WHERE request_id=$1 AND contractor_id=$2', [q.req, q.co]);
    await moveAs(q.co, q.stages[0].id, 'inProgress');
    await assert.rejects(
      () => db.query(`UPDATE applications SET status='pending' WHERE id=$1`, [app]),
      (e) => e.code === '23514', 'a contractor who had started work was un-hired');

    const r = await plan(12);
    const app2 = await one(
      'SELECT id AS v FROM applications WHERE request_id=$1 AND contractor_id=$2', [r.req, r.co]);
    await db.query(`UPDATE applications SET status='pending' WHERE id=$1`, [app2]);
    assert.ok(await one('SELECT cancelled_at AS v FROM engagements WHERE id=$1', [r.eng]),
      'un-hiring before any work did not cancel the hire');
    await assert.rejects(() => moveAs(r.co, r.stages[0].id, 'inProgress'),
      (e) => e.code === '42501', 'an un-hired contractor could still move a milestone');
  });

  test('and a plan with no live engagement behind it does not let the contractor act', async () => {
    // This used to assert the opposite: that a plan which had lost its link
    // still let the contractor finish the job (`9d7faa2`, after 90 found the
    // detached plan leaving the hire open). The contractor role now needs a live
    // linked engagement, so a detached plan cannot be driven at all until it is
    // re-pointed — which the composite key only allows with the contractor
    // corrected alongside it. The question detached plans raised no longer arises.
    const q = await plan(6);
    await db.query('UPDATE project_plans SET engagement_id = NULL WHERE request_id = $1', [q.req]);
    await assert.rejects(() => moveAs(q.co, q.stages[0].id, 'inProgress'),
      (e) => e.code === '42501', 'a contractor drove a plan with no engagement behind it');
  });
});

describe('the plan document is fully covered', () => {
  const PLAN_LANDS = {
    contractorPhone:     ['project_plans', 'contractor_id'],
    stages:              ['plan_stages', 'stage_key'],
    acceptedByContractor:['project_plans', 'accepted_by_contractor_at'],
    acceptedAt:          ['project_plans', 'accepted_by_contractor_at'],
    createdAt:           ['project_plans', 'created_at'],
    updatedAt:           ['project_plans', 'updated_at'],
  };
  const PLAN_DROPPED = {
    contractorName:   'a snapshot of accounts.name — JOIN',
    ratedByCustomer:  'derived: a review exists with this engagement and this rater',
    ratedByContractor:'derived: the same, from the other side',
    jobRecorded:      'derived: a contractor_jobs_done row names this engagement',
  };
  const STAGE = { id: 'stage_key', title: 'title', amount: 'amount', status: 'status',
                  updatedAt: 'updated_at', note: 'note', dueAt: 'due_at', photos: null };

  test('every plan field lands or is dropped with a reason', () => {
    const dart = read('mobile-app/lib/data/models/project_plan_model.dart');
    const blocks = [...dart.matchAll(/Map<String, dynamic> toJson\(\) => <String, dynamic>\{([\s\S]*?)\n      \};/g)];
    const planBlock = blocks.find((b) => b[1].includes('contractorPhone'));
    assert.ok(planBlock, 'ProjectPlan.toJson not found');
    const fields = [...new Set([...planBlock[1].matchAll(/'(\w+)':/g)].map((m) => m[1]))];
    const unaccounted = fields.filter((f) => !(f in PLAN_LANDS) && !(f in PLAN_DROPPED));
    assert.deepEqual(unaccounted, []);
    for (const [f, [t, c]] of Object.entries(PLAN_LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('every stage key has a column', () => {
    const ts = read('webapp/src/lib/models/projectPlan.ts');
    const block = /export interface ProjectStage \{([\s\S]*?)\n\}/.exec(ts);
    const keys = [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1]);
    for (const k of keys) {
      assert.ok(k in STAGE, `ProjectStage.${k} is not in the ledger`);
      if (STAGE[k]) assert.ok(has('plan_stages', STAGE[k]), `${k} -> plan_stages.${STAGE[k]}`);
    }
    assert.ok(has('plan_stage_photos', 'url'), 'photos -> plan_stage_photos');
    assert.deepEqual(keys.sort(), Object.keys(STAGE).sort());
  });

  test('the caps are the ones the callables enforce', () => {
    assert.match(read('mobile-app/lib/data/models/project_plan_model.dart'),
      /static const int maxNoteLength = 280/);
    assert.match(read('functions/index.js'), /incoming\.length > 30/);
    assert.match(read('functions/index.js'), /\.slice\(0, 6\)/);
    const sql = read('packages/db/migrations/0060_plans.sql');
    assert.match(sql, /length\(note\) <= 280/);
    assert.match(sql, /ordinal BETWEEN 1 AND 30/);
    assert.match(sql, /ordinal BETWEEN 1 AND 6/);
  });
});

// ---------------------------------------------------------------------------
describe('and the board can be read by the people whose board it is', () => {
  // The read path, as the role that reads it. Everything else in this file is
  // about what a party may DO; nothing was about whether a party can LOOK, and
  // looking was broken for every non-owner.
  let f;
  before(async () => { f = await plan('91'); });

  /** Runs `sql` on the app connection with a request context, and rolls back. */
  const asParty = async (account, sql, params = []) => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true)");
      if (account) await app.query("SELECT set_config('app.account_id',$1,true)", [account]);
      return (await app.query(sql, params)).rows[0]?.v;
    } finally { await app.query('ROLLBACK'); }
  };

  test('the customer sees their own plan, its stages and the board', async () => {
    assert.equal(Number(await asParty(f.cu,
      'SELECT count(*)::int AS v FROM project_plans WHERE request_id=$1', [f.req])), 1);
    assert.equal(Number(await asParty(f.cu,
      'SELECT count(*)::int AS v FROM plan_stages WHERE plan_id=$1', [f.req])), 3);
    // One row per milestone, not per plan — it is the board, not the header.
    assert.equal(Number(await asParty(f.cu,
      'SELECT count(*)::int AS v FROM plan_board WHERE request_id=$1', [f.req])), 3);
  });

  test('and so does the contractor', async () => {
    assert.equal(Number(await asParty(f.co,
      'SELECT count(*)::int AS v FROM plan_board WHERE request_id=$1', [f.req])), 3);
    assert.equal(await asParty(f.co, 'SELECT plan_role_of($1)::text AS v', [f.req]), 'contractor');
  });

  test('a stranger sees none of it, and a signed-out caller sees none either', async () => {
    const stranger = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966554209199') RETURNING id`)).rows[0].id;
    assert.equal(Number(await asParty(stranger,
      'SELECT count(*)::int AS v FROM plan_board WHERE request_id=$1', [f.req])), 0);
    assert.equal(await asParty(stranger, 'SELECT plan_role_of($1)::text AS v', [f.req]), null);
    // No `app.account_id` at all — the caller the guards in 0150 and 0160 could
    // not refuse until this morning.
    assert.equal(Number(await asParty(null,
      'SELECT count(*)::int AS v FROM plan_board WHERE request_id=$1', [f.req])), 0);
  });

  test('and the two other tables whose policies go through plan_role_of', async () => {
    // FOUR tables recurse, not three, and `proposed_stages` is not one of them
    // — its policy is a direct EXISTS over `applications JOIN requests` and
    // never calls `plan_role_of`, so grouping it here would have proved nothing
    // about this class: it passed before the fix too. The two that are evidence
    // are the ones whose policies reach `plan_stages` and through it the
    // function. (`mokawlon-90`, who seeded the rows that made the difference
    // visible — a policy with no row to evaluate proves nothing either way.)
    for (const t of ['plan_stage_photos', 'plan_stage_events']) {
      const recurses = await one(
        `SELECT bool_or(qual LIKE '%plan_role_of%') AS v FROM pg_policies WHERE tablename=$1`, [t]);
      assert.equal(recurses, true, `${t} no longer reaches plan_role_of, so this proves nothing`);
      await assert.doesNotReject(
        () => asParty(f.cu, `SELECT count(*)::int AS v FROM ${t}`),
        `${t} cannot be read by a party`);
    }
  });

  test('and every non-owner role, because the policy names three of them', async () => {
    // `project_plans_party` is `TO mokawlon_app, mokawlon_ro, mokawlon_worker`,
    // so all three re-entered the function and all three blew the stack. The
    // owner was the only role in the system that could read the project board,
    // and the owner is the only role this file used. Analytics has since had
    // its unusable SELECT revoked, so it is refused here rather than answering.
    const url = (process.env.DATABASE_URL
      || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon');
    for (const [role, expect] of [['mokawlon_worker', 'answers'], ['mokawlon_ro', 'refused']]) {
      const c = new pg.Client({ connectionString: url.replace('mokawlon_owner', role) });
      await c.connect();
      try {
        const r = await c.query('SELECT count(*)::int AS v FROM project_plans')
          .then(() => 'answers', (e) => (e.code === '42501' ? 'refused' : `raised ${e.code}`));
        assert.equal(r, expect, `${role} reading project_plans`);
      } finally { await c.end(); }
    }
  });
});
