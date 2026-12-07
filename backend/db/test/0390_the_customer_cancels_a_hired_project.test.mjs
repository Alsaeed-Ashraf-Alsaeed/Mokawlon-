// منصة مقاولون — 0390: «إلغاء المشروع». The customer cancels their hired project, on their side only; both sides rate
// once it is cancelled; a cancelled project stays closed; a hired project is deleted only once it is cancelled
// (owner, 9 Nov, items 14 and 16).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183893', contractor: '+966552183894', stranger: '+966552183895' };
const NAMES = { customer: 'عميل الإلغاء', contractor: 'مقاول الإلغاء', stranger: 'غريب الإلغاء' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, NAMES[k]])).rows[0].id;
    if (k !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const cancel = (who, req) => asApp(who, 'SELECT request_cancel($1) AS told', [req]);
const project = async (req) => (await db.query(
  'SELECT status::text, cancelled_at IS NOT NULL AS cancelled, deleted_at IS NOT NULL AS deleted FROM requests WHERE id = $1', [req])).rows[0];
const hire = async (req) => (await db.query(
  `SELECT completed_at IS NOT NULL AS done, cancelled_at IS NOT NULL AS cancelled, cancelled_by, cancel_reason
     FROM engagements WHERE request_id = $1`, [req])).rows[0];
const notices = async (who) => (await db.query(
  "SELECT title, body, target_type::text, target_id, actor_id FROM notifications WHERE account_id = $1 AND type = 'requestUpdate' ORDER BY created_at, id",
  [who])).rows;
const canReview = async (who, subject, req) =>
  (await asApp(who, 'SELECT can_review(app_account_id(), $1, $2) AS v', [subject, req])).rows[0].v;
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00390';

let n = 0;
const posted = async (status = 'open') => (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'ترميم حمامات شقة', $3, now(), now()) RETURNING id`, [ids.customer, `c390-${process.pid}-${++n}`, status])).rows[0].id;
/** A project with the contractor hired through the customer's door: `{ req, quote }`. */
const hired = async () => {
  const req = await posted();
  const quote = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
    [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [quote]);
  await forget();
  return { req, quote };
};

describe('0390 the customer cancels a hired project', () => {
  test('every live hire ends, the project closes for good, the contractor is told once, and both sides rate', async () => {
    const { req } = await hired();
    assert.equal((await project(req)).status, 'inProgress');
    assert.equal((await cancel(ids.customer, req)).rows[0].told, 1);

    assert.deepEqual(await project(req), { status: 'closed', cancelled: true, deleted: false });
    assert.deepEqual(await hire(req), { done: false, cancelled: true, cancelled_by: ids.customer, cancel_reason: 'the customer cancelled the project' });
    assert.deepEqual(await notices(ids.contractor), [{
      title: 'تم إلغاء المشروع', body: `تم إلغاء مشروع ${NAMES.customer.split(' ')[0]} الذي تعمل عليه، ويمكنك الآن تقييمه`,   // 0521: his FIRST name, no verb for it
      target_type: 'request', target_id: req, actor_id: ids.customer,
    }]);
    assert.deepEqual(await notices(ids.customer), [], 'the customer told themselves');

    // 0389's ENDED: a cancelled hire is rated, both ways.
    assert.equal(await canReview(ids.customer, ids.contractor, req), true);
    assert.equal(await canReview(ids.contractor, ids.customer, req), true);
    assert.ok((await asApp(ids.customer, "SELECT review_write($1, $2, 2, '') AS id", [ids.contractor, req])).rows[0].id);
    assert.ok((await asApp(ids.contractor, "SELECT review_write($1, $2, 3, '') AS id", [ids.customer, req])).rows[0].id);
  });

  test('in any case: a milestone already paid does not stop it, and the paid one stays paid', async () => {
    const { req } = await hired();
    // A KEPT schedule, agreed, its first milestone paid and its second still to pay. The doors that wrote one are gone
    // with the payment plan (0544, pathwalk D5b) and its rows are kept (17 Sep: delete = mark only), so it is planted
    // as the doors left it.
    const eng = (await db.query('SELECT id FROM engagements WHERE request_id = $1', [req])).rows[0].id;
    await db.query(
      `INSERT INTO project_plans (request_id, contractor_id, engagement_id, accepted_by_contractor_at, accepted_total,
                                  total_amount, paid_amount)
       VALUES ($1, $2, $3, now(), 300000, 300000, 100000)`, [req, ids.contractor, eng]);
    await db.query(
      `INSERT INTO plan_stages (plan_id, ordinal, stage_key, title, amount, status)
       VALUES ($1, 1, 's1', 'الأساسات', 100000, 'paid'), ($1, 2, 's2', 'التشطيبات', 200000, 'pending')`, [req]);
    // The stall: the customer cannot finish it alone (0491: the contractor can answer, so it closes when both agree; before
    // 0491 the unpaid milestone refused it, and since 0544 a kept schedule refuses nothing), and before 0390 could not end it at all.
    assert.equal((await refusalOf(() => asApp(ids.customer, 'SELECT request_complete($1)', [req]))).constraint, 'request_close_by_both');
    await forget();

    assert.equal((await cancel(ids.customer, req)).rows[0].told, 1);
    assert.deepEqual(await project(req), { status: 'closed', cancelled: true, deleted: false });
    assert.equal((await hire(req)).cancelled, true);
    assert.deepEqual((await db.query('SELECT stage_key, status::text FROM plan_stages WHERE plan_id = $1 ORDER BY ordinal', [req])).rows,
      [{ stage_key: 's1', status: 'paid' }, { stage_key: 's2', status: 'pending' }]);
    assert.equal(await canReview(ids.customer, ids.contractor, req), true);
    assert.equal(await canReview(ids.contractor, ids.customer, req), true);
  });
});

describe('0390 who may cancel what', () => {
  test('the customer only: the hired contractor, a stranger, no session, no project — one answer, nothing written, nobody told', async () => {
    const { req } = await hired();
    for (const who of [ids.contractor, ids.stranger]) {
      assert.deepEqual(await refusalOf(() => cancel(who, req)), { code: '23503', constraint: 'request_is_yours' });
    }
    assert.deepEqual(await refusalOf(() => cancel(ids.customer, NOWHERE)), { code: '23503', constraint: 'request_is_yours' });
    assert.equal((await refusalOf(() => cancel(null, req))).code, '42501');
    assert.deepEqual(await project(req), { status: 'inProgress', cancelled: false, deleted: false });
    assert.equal((await hire(req)).cancelled, false);
    assert.deepEqual([...await notices(ids.contractor), ...await notices(ids.customer)], []);
  });

  test('only a project in progress: open, closed, completed and already cancelled are request_cancellable', async () => {
    const open = await posted();
    const closed = await posted('closed');
    const done = (await hired()).req; await finishAsHistory(db, done);   // ended as history (0491)
    const twice = (await hired()).req; await cancel(ids.customer, twice);
    await forget();
    for (const req of [open, closed, done, twice]) {
      assert.deepEqual(await refusalOf(() => cancel(ids.customer, req)), { code: '23514', constraint: 'request_cancellable' }, req);
    }
    assert.equal((await project(done)).status, 'completed');
    assert.equal((await hire(done)).done, true);
    assert.deepEqual(await notices(ids.contractor), [], 'a refusal told the contractor');
  });

  test('a deleted project is not there', async () => {
    const { req } = await hired();
    await db.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [req]);
    assert.deepEqual(await refusalOf(() => cancel(ids.customer, req)), { code: '23503', constraint: 'request_is_yours' });
  });
});

describe('0390 a cancelled project stays closed', () => {
  test('a reopen is request_cancelled and tells nobody; closing it again is the same state', async () => {
    const { req } = await hired();
    await cancel(ids.customer, req); await forget();
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT request_set_open($1, true)', [req])),
      { code: '23514', constraint: 'request_cancelled' });
    assert.equal((await asApp(ids.customer, 'SELECT request_set_open($1, false) AS s', [req])).rows[0].s, 'closed');
    assert.equal((await project(req)).status, 'closed');
    assert.deepEqual(await notices(ids.contractor), []);
  });
  test('asked before the flip budget: a cancelled project whose hour of flips is spent is told it is cancelled, not to wait', async () => {
    // Four flips while it was on the board — the hour's whole budget (0301) — then the hire and the cancel.
    const req = await posted();
    for (const open of [false, true, false, true]) await asApp(ids.customer, 'SELECT request_set_open($1, $2)', [req, open]);
    assert.equal(Number((await db.query("SELECT window_count FROM rate_limits WHERE scope = 'request_flip' AND key = $1", [req])).rows[0].window_count), 4,
      'CONTROL: the budget is spent');
    const quote = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
      [req, ids.contractor])).rows[0].id;
    await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [quote]);
    await cancel(ids.customer, req);
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT request_set_open($1, true)', [req])),
      { code: '23514', constraint: 'request_cancelled' });
    // CONTROL: a project merely closed, with its budget spent the same way, is the budget's.
    const other = await posted();
    for (const open of [false, true, false, true]) await asApp(ids.customer, 'SELECT request_set_open($1, $2)', [other, open]);
    assert.deepEqual(await refusalOf(() => asApp(ids.customer, 'SELECT request_set_open($1, false)', [other])),
      { code: '54000', constraint: 'toggle_limit' });
  });
});

describe('0390 a hired project is cancelled before it is deleted', () => {
  test('in progress: the delete answers hired and writes nothing; once cancelled it is deleted', async () => {
    const { req } = await hired();
    assert.equal((await asApp(ids.customer, 'SELECT request_withdraw($1) AS o', [req])).rows[0].o, 'hired');
    assert.deepEqual(await project(req), { status: 'inProgress', cancelled: false, deleted: false });
    assert.equal((await hire(req)).cancelled, false);
    await cancel(ids.customer, req);
    assert.equal((await asApp(ids.customer, 'SELECT request_withdraw($1) AS o', [req])).rows[0].o, 'withdrawn');
    assert.equal((await project(req)).deleted, true);
  });
  test('open, closed and completed projects delete as before', async () => {
    const done = (await hired()).req; await finishAsHistory(db, done);   // ended as history (0491)
    for (const req of [await posted(), await posted('closed'), done]) {
      assert.equal((await asApp(ids.customer, 'SELECT request_withdraw($1) AS o', [req])).rows[0].o, 'withdrawn', req);
    }
  });
});

describe('0390 grants', () => {
  test('request_cancel, request_set_open and request_withdraw are the app\'s alone', async () => {
    for (const fn of ['request_cancel(uuid)', 'request_set_open(uuid,boolean)', 'request_withdraw(uuid)']) {
      const { rows } = await db.query(
        `SELECT r.rolname FROM pg_roles r WHERE has_function_privilege(r.oid, $1::regprocedure, 'EXECUTE')
            AND r.rolname IN ('mokawlon_app', 'mokawlon_worker', 'mokawlon_ro', 'public') ORDER BY 1`, [fn]);
      assert.deepEqual(rows.map((x) => x.rolname), ['mokawlon_app'], fn);
      assert.equal((await db.query(
        'SELECT bool_or(a.grantee = 0) AS v FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = $1::regprocedure', [fn])).rows[0].v, false, fn);
    }
  });
  test('cancelled_at: the app reads it and writes it through no grant; the read-only role reads it', async () => {
    const priv = async (role, p) => (await db.query("SELECT has_column_privilege($1, 'requests', 'cancelled_at', $2) AS v", [role, p])).rows[0].v;
    assert.equal(await priv('mokawlon_app', 'SELECT'), true);
    assert.equal(await priv('mokawlon_app', 'UPDATE'), false);
    assert.equal(await priv('mokawlon_app', 'INSERT'), false);
    assert.equal(await priv('mokawlon_ro', 'SELECT'), true);
    const { req } = await hired();
    assert.equal((await refusalOf(() => asApp(ids.customer, 'UPDATE requests SET cancelled_at = now() WHERE id = $1', [req]))).code, '42501');
  });
});
