// منصة مقاولون — 0329: a schedule the load finishes is dated by its last payment, never the load's clock.
//
// The plans loader writes each milestone's status as its document recorded it, and `plan_totals` runs
// `plan_recount` on every write; the one that leaves nothing unpaid on a schedule meeting its rule finishes
// the schedule, the hire, the request and the contractor's completed job. They took `now()`, the load's one
// instant (mokawlon-2a's reviewer, LB-6c R4). This holds what they take now: on the load's path, the latest
// milestone `updated_at`, which the loader writes from each one's `updatedAt` in the same statement, and its
// stand-in where none reads; live, the moment the schedule finishes, through a real door. Every case runs in
// one transaction that is rolled back, so nothing here is kept.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const TAG = 'lb6d-0329-';
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(6200 + n).padStart(8, '0');
let db;
before(async () => { db = new pg.Client({ connectionString: databaseUrl() }); await db.connect(); });
after(async () => { await db?.end(); });

async function rolledBack(work) {
  await db.query('BEGIN');
  try { return await work(); } finally { await db.query('ROLLBACK'); }
}
const asEtl = () => db.query("SELECT set_config('app.role','etl',true)");

/** A hire on an in-progress project and a three-milestone schedule, opened and drafted as the loader does. */
async function schedule(n, price) {
  await asEtl();
  const [cu, co] = (await db.query('INSERT INTO accounts (phone) VALUES ($1),($2) RETURNING id',
    [phone(2 * n - 1), phone(2 * n)])).rows.map((r) => r.id);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [co]);
  const req = (await db.query(
    "INSERT INTO requests (customer_id, slug, details, status, published_at) VALUES ($1,$2,'بناء عظم','open',now())"
    + ' RETURNING id', [cu, `${TAG}${n}`])).rows[0].id;
  const app = (await db.query('INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,$3) RETURNING id',
    [req, co, price])).rows[0].id;
  await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [app]);
  await db.query('SELECT plan_open($1)', [req]);
  await db.query('SELECT plan_save_structure($1, $2::jsonb)', [req, JSON.stringify([
    { id: 's1', title: 'الأساسات', amount: 100000 },
    { id: 's2', title: 'العظم', amount: 120000 },
    { id: 's3', title: 'التشطيب', amount: 80000 },
  ])]);
  return { cu, co, req };
}
/** The acceptance as the loader leaves it: its time corrected after `plan_accept`. */
async function accepted(h) {
  await db.query('SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [h.req]);
  await db.query("UPDATE project_plans SET accepted_by_contractor_at = '2026-01-02 09:00:00+03' WHERE request_id = $1",
    [h.req]);
}
/** One milestone paid as the loader writes it: the status and its time in one statement. */
const pay = (h, key, at) => db.query(
  "UPDATE plan_stages SET status = 'paid', updated_at = $3 WHERE plan_id = $1 AND stage_key = $2", [h.req, key, at]);

const riyadh = (c) => `to_char(${c} AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD HH24:MI')`;
/** The four rows a finish writes, each as Riyadh's wall time. */
async function finished(h) {
  return (await db.query(`
    SELECT (SELECT ${riyadh('completed_at')} FROM project_plans WHERE request_id = $1) AS plan,
           (SELECT ${riyadh('completed_at')} FROM engagements WHERE request_id = $1) AS hire,
           (SELECT status::text || ' ' || coalesce(${riyadh('completed_at')}, '-') FROM requests WHERE id = $1) AS request,
           (SELECT string_agg(${riyadh('completed_at')}, ',') FROM contractor_jobs_done WHERE account_id = $2) AS job`,
    [h.req, h.co])).rows[0];
}

test('the load finishes a schedule at its last payment: the schedule, the hire, the request and the job', async () => {
  await rolledBack(async () => {
    const h = await schedule(1, 300000);
    await accepted(h);
    // The latest payment written FIRST, and the write that finishes it neither the latest nor the earliest:
    // so the time is the latest of the milestones', not the last write's, nor the first payment's.
    await pay(h, 's2', '2026-02-05 10:00:00+03');
    await pay(h, 's1', '2026-01-05 10:00:00+03');
    const { rows: [mid] } = await db.query(
      'SELECT paid_amount, completed_at FROM project_plans WHERE request_id = $1', [h.req]);
    assert.deepEqual([Number(mid.paid_amount), mid.completed_at], [220000, null],
      'the recount ran on each write and finished nothing while a milestone was unpaid');
    await pay(h, 's3', '2026-01-20 10:00:00+03');
    assert.deepEqual(await finished(h), {
      plan: '2026-02-05 10:00', hire: '2026-02-05 10:00', request: 'completed 2026-02-05 10:00', job: '2026-02-05 10:00',
    }, 'each finish at the last payment, the latest of the three, and the request completed');
  });
});

test('a payment with no readable time does not move the finish: the latest readable one, else the stand-in', async () => {
  await rolledBack(async () => {
    const h = await schedule(2, 300000);
    await accepted(h);
    await pay(h, 's1', '2026-01-05 10:00:00+03');
    await pay(h, 's2', UNDATED_PHOTO_AT);
    await pay(h, 's3', UNDATED_PHOTO_AT);
    assert.deepEqual(await finished(h), {
      plan: '2026-01-05 10:00', hire: '2026-01-05 10:00', request: 'completed 2026-01-05 10:00', job: '2026-01-05 10:00',
    }, 'the one readable payment, which the work cannot have finished before');
  });
  await rolledBack(async () => {
    const h = await schedule(3, 300000);
    await accepted(h);
    for (const key of ['s1', 's2', 's3']) await pay(h, key, UNDATED_PHOTO_AT);
    assert.deepEqual(await finished(h), {
      plan: '2000-01-01 00:00', hire: '2000-01-01 00:00', request: 'completed 2000-01-01 00:00', job: '2000-01-01 00:00',
    }, 'no payment readable: the stand-in on all four, never the load\'s clock');
  });
});

test('live, a schedule finishes at the moment it does: a contractor accepting one already paid in full', async () => {
  // The door the comment in `plan_accept` names: «accepting a schedule whose milestones are already paid is
  // what finishes it». An unpriced hire, so the schedule paid in full does not finish without the acceptance
  // (its floor is zero), and payments dated weeks before it, so the moment of the finish is not theirs.
  await rolledBack(async () => {
    const h = await schedule(4, 0);
    await pay(h, 's1', '2026-01-05 10:00:00+03');
    await pay(h, 's2', '2026-02-05 10:00:00+03');
    await pay(h, 's3', '2026-01-20 10:00:00+03');
    assert.equal((await finished(h)).plan, null, 'it finished before the acceptance: not the live case');
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [h.co]);
    await db.query('SELECT plan_accept($1, (SELECT structure_version FROM project_plans WHERE request_id = $1))', [h.req]);
    const { rows: [x] } = await db.query(`
      SELECT (SELECT completed_at = now() FROM project_plans WHERE request_id = $1) AS plan,
             (SELECT completed_at = now() FROM engagements WHERE request_id = $1) AS hire,
             (SELECT status = 'completed' AND completed_at = now() FROM requests WHERE id = $1) AS request,
             (SELECT bool_and(completed_at = now()) FROM contractor_jobs_done WHERE account_id = $2) AS job,
             (SELECT accepted_by_contractor_at = now() FROM project_plans WHERE request_id = $1) AS accepted_now`,
      [h.req, h.co]);
    assert.deepEqual(x, { plan: true, hire: true, request: true, job: true, accepted_now: true },
      'each finish at the acceptance that finished it, not at a payment');
  });
});

test('the recount is still nobody\'s to call but the definers that run it', async () => {
  const { rows } = await db.query(
    `SELECT r AS role, has_function_privilege(r, 'plan_recount(uuid)', 'EXECUTE') AS may
       FROM unnest(ARRAY['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) r ORDER BY r`);
  assert.deepEqual(rows.map((r) => [r.role, r.may]),
    [['mokawlon_app', false], ['mokawlon_ro', false], ['mokawlon_worker', false]]);
});
