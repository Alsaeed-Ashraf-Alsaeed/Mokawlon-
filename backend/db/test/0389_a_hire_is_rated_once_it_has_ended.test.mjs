// منصة مقاولون — 0389: a hire is rated once it has ended, done or cancelled, by either side, and not before
// (owner, 9 Nov, item 13). The door (`review_write`), the button's question (`can_review`) and the table's own gate
// (`trg_reviews_gate`) say it alike; `not_hired` stays the one answer for no hire at all.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552183890', contractor: '+966552183891', stranger: '+966552183892' };
const NAMES = { customer: 'عميل الانتهاء', contractor: 'مقاول الانتهاء', stranger: 'غريب الانتهاء' };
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
const write = (who, subject, req, rate = 5) => asApp(who, 'SELECT review_write($1, $2, $3, $4) AS id', [subject, req, rate, '']);
const canReview = async (who, subject, req) =>
  (await asApp(who, 'SELECT can_review(app_account_id(), $1, $2) AS v', [subject, req])).rows[0].v;
const engagement = async (req) =>
  (await db.query('SELECT id, completed_at IS NOT NULL AS done, cancelled_at IS NOT NULL AS cancelled FROM engagements WHERE request_id = $1', [req])).rows[0];
const reviewsOn = async (req) => Number((await db.query(
  'SELECT count(*) FROM reviews r JOIN engagements e ON e.id = r.engagement_id WHERE e.request_id = $1', [req])).rows[0].count);
const told = async (who) => (await db.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND type = 'newRating'", [who])).rows[0].count;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00389';
let n = 0;
/** A hire through the customer's door, live: `{ req, quote }`. */
const hired = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'ترميم واجهة منزل', 'open', now(), now()) RETURNING id`, [ids.customer, `e389-${++n}-${Date.now()}`])).rows[0].id;
  const quote = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [quote]);
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
  return { req, quote };
};
/** A live hire ended when both agree (0481), as production ends one while the contractor can answer (0491): the customer's
 *  close request in the hire's chat, the contractor's yes. The close's own notices are cleared, as the hire's are. */
const closedByBoth = async (req) => {
  const chat = (await db.query('SELECT engagement_chat(e.id) AS id FROM engagements e WHERE e.request_id = $1', [req])).rows[0].id;
  const asked = (await asApp(ids.customer, 'SELECT outcome, ask::text AS ask FROM project_close_ask($1)', [chat])).rows[0];
  assert.equal(asked.outcome, 'asked');
  assert.equal((await asApp(ids.contractor, 'SELECT outcome FROM project_ask_answer($1, true, NULL, NULL)', [asked.ask])).rows[0].outcome,
    'accepted');
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
};

describe('0389 a live hire is not rated yet', () => {
  test('either side, before the end: job_not_ended, nothing written, nobody told, and the button says no', async () => {
    const { req } = await hired();
    assert.deepEqual(await engagement(req).then(({ done, cancelled }) => ({ done, cancelled })), { done: false, cancelled: false });
    assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req)), { code: '23514', constraint: 'job_not_ended' });
    assert.deepEqual(await refusalOf(() => write(ids.contractor, ids.customer, req)), { code: '23514', constraint: 'job_not_ended' });
    assert.equal(await canReview(ids.customer, ids.contractor, req), false);
    assert.equal(await canReview(ids.contractor, ids.customer, req), false);
    assert.equal(await reviewsOn(req), 0);
    assert.equal(Number(await told(ids.contractor)) + Number(await told(ids.customer)), 0, 'a refusal told somebody');
  });
  test('no hire at all is still the one not_hired, and is answered before the hire\'s state', async () => {
    const { req } = await hired();
    for (const arm of [
      () => write(ids.stranger, ids.contractor, req),   // not hired there: the live hire is not theirs to be told about
      () => write(ids.customer, ids.contractor, NOWHERE), // no such project
      () => write(ids.customer, ids.stranger, req),     // hired somebody else
    ]) assert.deepEqual(await refusalOf(arm), { code: '23503', constraint: 'not_hired' });
    assert.equal(await canReview(ids.stranger, ids.contractor, req), false);
  });
});

describe('0389 an ended hire is rated by both sides', () => {
  test('done: closed when both agree (the customer\'s door finishes alone only for a contractor gone, 0491), each side rates '
    + 'the other once', async () => {
    const { req } = await hired();
    await closedByBoth(req);
    assert.deepEqual(await engagement(req).then(({ done, cancelled }) => ({ done, cancelled })), { done: true, cancelled: false });
    assert.equal(await canReview(ids.customer, ids.contractor, req), true);
    assert.equal(await canReview(ids.contractor, ids.customer, req), true);
    assert.ok((await write(ids.customer, ids.contractor, req, 4.5)).rows[0].id);
    assert.ok((await write(ids.contractor, ids.customer, req, 5)).rows[0].id);
    assert.equal(await reviewsOn(req), 2);
    assert.equal(Number(await told(ids.contractor)), 1); assert.equal(Number(await told(ids.customer)), 1);
    assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req)), { code: '23505', constraint: 'already_reviewed' });
    assert.equal(await canReview(ids.customer, ids.contractor, req), false);
    assert.equal(await canReview(ids.contractor, ids.customer, req), false);
  });
  test('cancelled: an un-hire ends the hire, and each side rates the other', async () => {
    const { req, quote } = await hired();
    await asApp(ids.customer, "SELECT application_decide($1, 'pending')", [quote]);
    assert.deepEqual(await engagement(req).then(({ done, cancelled }) => ({ done, cancelled })), { done: false, cancelled: true });
    assert.equal(await canReview(ids.customer, ids.contractor, req), true);
    assert.equal(await canReview(ids.contractor, ids.customer, req), true);
    assert.ok((await write(ids.customer, ids.contractor, req, 2)).rows[0].id);
    assert.ok((await write(ids.contractor, ids.customer, req, 3)).rows[0].id);
    assert.equal(await reviewsOn(req), 2);
  });
  test('a re-hire of the same contractor makes the hire live again: not rated until it ends', async () => {
    const { req, quote } = await hired();
    await asApp(ids.customer, "SELECT application_decide($1, 'pending')", [quote]);
    await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [quote]);
    assert.deepEqual(await engagement(req).then(({ done, cancelled }) => ({ done, cancelled })), { done: false, cancelled: false });
    assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req)), { code: '23514', constraint: 'job_not_ended' });
    assert.equal(await canReview(ids.customer, ids.contractor, req), false);
  });
  test('rated while cancelled, then re-hired: the door says the hire has not ended before it says the review exists', async () => {
    // The one state where the door's own end check and the table's gate answer differently: the hire is live again
    // and a review of it already stands, so without the door's check `already_reviewed` would answer first.
    const { req, quote } = await hired();
    await asApp(ids.customer, "SELECT application_decide($1, 'pending')", [quote]);
    assert.ok((await write(ids.customer, ids.contractor, req)).rows[0].id);
    await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [quote]);
    assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req)), { code: '23514', constraint: 'job_not_ended' });
    assert.equal(await canReview(ids.customer, ids.contractor, req), false);
    assert.equal(await reviewsOn(req), 1);
  });
});

describe('0389 the table\'s own gate', () => {
  // The owner session, as a user: past the grants (the app has no INSERT on reviews), so only the trigger answers.
  const insertAs = async (role, who, eng) => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true)", [role, who]);
      await db.query('INSERT INTO reviews (subject_id, rater_id, engagement_id, rate) VALUES ($1, $2, $3, 5)', [ids.contractor, who, eng]);
      return { code: null, constraint: null };
    } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
    finally { await db.query('ROLLBACK'); }
  };
  test('an insert on a live hire is refused job_not_ended; on an ended one it passes; the loader\'s passes', async () => {
    const live = await hired();
    const done = await hired(); await closedByBoth(done.req);
    const cancelled = await hired(); await asApp(ids.customer, "SELECT application_decide($1, 'pending')", [cancelled.quote]);
    assert.deepEqual(await insertAs('user', ids.customer, (await engagement(live.req)).id), { code: '23514', constraint: 'job_not_ended' });
    assert.deepEqual(await insertAs('user', ids.customer, (await engagement(done.req)).id), { code: null, constraint: null });
    assert.deepEqual(await insertAs('user', ids.customer, (await engagement(cancelled.req)).id), { code: null, constraint: null });
    assert.deepEqual(await insertAs('etl', ids.customer, (await engagement(live.req)).id), { code: null, constraint: null });
  });
});

describe('0389 names and grants', () => {
  test('hire_cancelled is gone from every function; job_not_ended is no real constraint', async () => {
    // The code, not its comments: the gate's comment says what it replaced, by name.
    const code = "regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g')";
    const { rows } = await db.query(`SELECT proname FROM pg_proc WHERE ${code} LIKE '%hire_cancelled%' ORDER BY 1`);
    assert.deepEqual(rows.map((r) => r.proname), []);
    const { rows: raised } = await db.query(`SELECT proname FROM pg_proc WHERE ${code} LIKE '%CONSTRAINT = ''job_not_ended''%' ORDER BY 1`);
    assert.deepEqual(raised.map((r) => r.proname), ['review_write', 'trg_reviews_gate']);
    assert.equal(Number((await db.query("SELECT count(*) FROM pg_constraint WHERE conname = 'job_not_ended'")).rows[0].count), 0);
  });
  test('the door is the app\'s after its replace, and the button\'s question kept its grants', async () => {
    const g = async (sig) => (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
    assert.deepEqual(await g('review_write(uuid,uuid,numeric,text,jsonb)'), { app: true, worker: false, ro: false });
    assert.equal((await g('can_review(uuid,uuid,uuid)')).app, true);
  });
});
