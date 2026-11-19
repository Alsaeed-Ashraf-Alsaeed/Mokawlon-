// منصة مقاولون — 0313: the button's question sees what the door sees (rev, H6-1 MEDIUM).
//
// A review a moderator took down (deleted_at) is still the job's one review. `review_written_by_me`
// answers for the CALLER, taken down or not; `can_review` asks it whenever the rater is the caller;
// `review_write` refuses by it. Checked AS mokawlon_app, because row security is what hid the
// taken-down row from its rater — the 0070 test that `can_review` answers the button's question
// runs as the owner, where the row is never hidden and the two could not disagree.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt; shared with 0271's test — the suite runs one
// file at a time, and each removes its own accounts by phone.
const PH = { customer: '+966552180084', contractor: '+966552180085', stranger: '+966552180086' };
const NAMES = { customer: 'سالم العتيبي', contractor: 'مقاول الشرق', stranger: 'غريب' };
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
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
let n = 0;
/** A hire through the door: the customer's decision, then the customer's completion — a hire is rated once it has
 *  ended (0389). */
const hired = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'ترميم واجهة المنزل', 'open', now(), now()) RETURNING id`, [ids.customer, `t-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  await finishAsHistory(db, req);   // an ended hire, as history (0491)
  return req;
};
const write = (who, subject, req, rate) => asApp(who, 'SELECT review_write($1, $2, $3, $4, NULL::jsonb) AS id', [subject, req, rate, '']);
/** The state O3's takedown leaves (`review_delete`, 0070): the row kept, `deleted_at` set. */
const takeDown = async (review) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('UPDATE reviews SET deleted_at = now(), deleted_by = $2 WHERE id = $1', [review, ids.stranger]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const canReview = async (rater, subject, req) => (await asApp(rater, 'SELECT can_review($1, $2, $3) AS v', [rater, subject, req])).rows[0].v;

test('THE CATALOGUE: the helper is a stable definer with its search path, runnable by the app alone (the worker asks no can_review); can_review stays an invoker; review_write keeps the app\'s grant through its replace', async () => {
  const { rows: [h] } = await db.query(`SELECT prosecdef, provolatile, proconfig, proacl::text AS acl FROM pg_proc WHERE proname = 'review_written_by_me'`);
  assert.deepEqual([h.prosecdef, h.provolatile, h.proconfig], [true, 's', ['search_path=public']]);
  assert.equal(h.acl, '{mokawlon_owner=X/mokawlon_owner,mokawlon_app=X/mokawlon_owner}');
  const { rows: [c] } = await db.query(`SELECT prosecdef, proacl::text AS acl FROM pg_proc WHERE proname = 'can_review'`);
  assert.equal(c.prosecdef, false, 'a definer can_review would answer about any rater');
  // The replace KEPT can_review's grants — that is what this pins. The worker's EXECUTE among them is
  // unusable (can_review reads engagement_parties, which the worker cannot: 42501), not a need.
  assert.equal(c.acl, '{mokawlon_owner=X/mokawlon_owner,mokawlon_app=X/mokawlon_owner,mokawlon_worker=X/mokawlon_owner}');
  const { rows: [w] } = await db.query(`SELECT proacl::text AS acl FROM pg_proc WHERE proname = 'review_write'`);
  assert.equal(w.acl, '{mokawlon_owner=X/mokawlon_owner,mokawlon_app=X/mokawlon_owner}', 'the event trigger takes a replaced definer\'s grants; 0313 gives the door back');
});

test('A TAKEN-DOWN REVIEW is still the job\'s one review — asked as the app, the question and the door agree', async () => {
  const req = await hired();
  assert.equal(await canReview(ids.customer, ids.contractor, req), true, 'CONTROL: hired and not reviewed, the question says yes');
  const rid = (await write(ids.customer, ids.contractor, req, 4)).rows[0].id;
  assert.equal(await canReview(ids.customer, ids.contractor, req), false, 'written: no');
  await takeDown(rid);
  assert.equal((await asApp(ids.customer, 'SELECT count(*)::int AS n FROM reviews WHERE id = $1', [rid])).rows[0].n, 0,
    'CONTROL: row security hides the taken-down row from its own rater — the state the question used to misread');
  assert.equal(await canReview(ids.customer, ids.contractor, req), false, 'taken down: still no');
  assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req, 5)), { code: '23505', constraint: 'already_reviewed' },
    'and the door refuses by the same rule');
});

test('THE HELPER answers for the caller only: of an engagement the customer reviewed (then saw taken down), the customer is told yes and the other party and a stranger no — and the other party may still write theirs', async () => {
  const req = await hired();
  const eng = (await db.query('SELECT id FROM engagements WHERE request_id = $1', [req])).rows[0].id;
  const rid = (await write(ids.customer, ids.contractor, req, 3)).rows[0].id;
  await takeDown(rid);
  const helper = async (who) => (await asApp(who, 'SELECT review_written_by_me($1) AS v', [eng])).rows[0].v;
  assert.deepEqual([await helper(ids.customer), await helper(ids.contractor), await helper(ids.stranger)], [true, false, false]);
  assert.equal(await canReview(ids.contractor, ids.customer, req), true, 'the contractor has not reviewed the customer, so the question says yes to them');
});
