// منصة مقاولون — 0486: a project a moderator refused, edited by its customer, goes back to the moderators' queue
// (request_resubmit; the 18 Nov audit of the project journey, lane 1 F1). Run as the app role, the way core's editRequest
// calls it: the customer's own refused project only; the moderators told by 0373's doorbell (on its own since 0507, naming the
// project: a return to the queue no longer rides the quarter hour's digest); nothing else moved.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552190486', stranger: '+966552190487', modA: '+966552190488', modB: '+966552190489' };
const NAMES = { customer: 'عميل إعادة الإرسال', stranger: 'غريب إعادة الإرسال', modA: 'مشرف أ', modB: 'مشرف ب' };
// 0507: a return to the queue is told on its own, under its own title (it was the digest's, «مشاريع جديدة بانتظار المراجعة»).
const DOORBELL = 'مشروع أُعيد إرساله للمراجعة';
const NOTE = 'الوصف لا يذكر المدينة';
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, NAMES[k]])).rows[0].id;
  }
  await db.query('INSERT INTO moderators (account_id) VALUES ($1), ($2)', [ids.modA, ids.modB]);
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** 0511 (L4): request_resubmit and request_edit_tells_applicants have no caller, and EXECUTE is revoked from every app-facing role. What these tests hold is
 *  the BODY, so it is called as the owner role (the definer runs as its owner either way), with the session settings the API gives a request. */
const asBody = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return e.code; } };
const resubmit = async (who, req) => (await asBody(who, 'SELECT request_resubmit($1) AS s', [req])).rows[0].s;
/** 0511 (L4): the function has no caller, and no app-facing role may execute it. */
const execute = async (role) => (await db.query(
  "SELECT has_function_privilege($1, 'request_resubmit(uuid)', 'EXECUTE') AS ok", [role])).rows[0].ok;
const project = async (req) => (await db.query(
  `SELECT status::text, review_note, reviewed_at IS NOT NULL AS reviewed, deleted_at IS NOT NULL AS deleted
     FROM requests WHERE id = $1`, [req])).rows[0];
const told = async () => {
  const { rows } = await db.query(
    "SELECT account_id, title FROM notifications WHERE account_id = ANY($1) AND type = 'system' ORDER BY created_at, id",
    [Object.values(ids)]);
  return Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, rows.filter((r) => r.account_id === v).map((r) => r.title)]));
};
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);

let n = 0;
/** A project as a moderator's decision left it: refused with [NOTE], or on the board. */
const decided = async (status, owner = ids.customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, review_note, reviewed_at, reviewed_by, published_at)
   VALUES ($1, $2, 'ترميم مطبخ شقة في الرياض', $3, $4, now(), $5, CASE WHEN $6 THEN now() END) RETURNING id`,
  [owner, `r486-${process.pid}-${++n}`, status, status === 'rejected' ? NOTE : '', ids.modA, status === 'open'])).rows[0].id;

describe('0486 a refused project edited goes back for review', () => {
  test('the customer\'s refused project: back to pending, the previous note kept for the moderators\' card, each live moderator '
    + 'told once by the doorbell, the customer not', async () => {
    const req = await decided('rejected');
    await forget();
    assert.equal(await resubmit(ids.customer, req), 'pending');
    assert.deepEqual(await project(req), { status: 'pending', review_note: NOTE, reviewed: true, deleted: false });
    const t = await told();
    assert.deepEqual([t.modA, t.modB, t.customer], [[DOORBELL], [DOORBELL], []]);
    // In the queue the moderators read (core's requestQueue: `status = 'pending'`, not deleted).
    const { rows } = await db.query("SELECT id FROM requests WHERE status = 'pending' AND deleted_at IS NULL AND id = $1", [req]);
    assert.equal(rows.length, 1);
  });

  test('called again while it waits: still pending, and nobody told a second time', async () => {
    const req = await decided('rejected');
    assert.equal(await resubmit(ids.customer, req), 'pending');
    await forget();
    assert.equal(await resubmit(ids.customer, req), 'pending');
    assert.deepEqual(Object.values(await told()).flat(), []);
  });

  test('a project on the board keeps its state (an edit never pulls it off the board), and nobody is told', async () => {
    const req = await decided('open');
    await forget();
    assert.equal(await resubmit(ids.customer, req), 'open');
    assert.equal((await project(req)).status, 'open');
    assert.deepEqual(Object.values(await told()).flat(), []);
  });

  test('another account\'s refused project, a deleted one, and one that is not there: one answer, NULL, and nothing moved', async () => {
    const theirs = await decided('rejected');
    assert.equal(await resubmit(ids.stranger, theirs), null);
    assert.equal((await project(theirs)).status, 'rejected');
    const gone = await decided('rejected');
    await db.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
    assert.equal(await resubmit(ids.customer, gone), null);
    assert.equal((await project(gone)).status, 'rejected');
    assert.equal(await resubmit(ids.customer, '01890a5d-ac96-774b-bcce-b30209a00486'), null);
  });

  test('not signed in: 42501, before the project is read', async () => {
    const req = await decided('rejected');
    assert.equal(await refusalOf(() => asBody(null, 'SELECT request_resubmit($1)', [req])), '42501');
    assert.equal((await project(req)).status, 'rejected');
  });

  test('the app role still cannot write the status itself: the door is the only way back to the queue', async () => {
    const req = await decided('rejected');
    assert.equal(await refusalOf(() => asApp(ids.customer, "UPDATE requests SET status = 'pending' WHERE id = $1", [req])), '42501');
    assert.equal((await project(req)).status, 'rejected');
  });
});

test('0511 (L4): request_resubmit is executable by no app-facing role: the app role is refused by Postgres, and the body is still the owner\'s to call', async () => {
  assert.deepEqual([await execute('mokawlon_app'), await execute('mokawlon_worker'), await execute('mokawlon_ro')], [false, false, false]);
  assert.equal(await refusalOf(() => asApp('00000000-0000-4000-8000-000000000000', 'SELECT request_resubmit($1)', ['00000000-0000-4000-8000-000000000000'])), '42501');
});
