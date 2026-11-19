// منصة مقاولون — 0383 (G2, the old stars): the reviews a customer received in the old app — loaded `legacy`, with no hire
// to decide the role by — count in their rating as a customer when the account signed up as a customer, as the old
// app's number counted them; an old contractor's do not. Old reviews are written as the ETL writes them; hires and new
// reviews through the doors, as the app writes them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt: an old customer, an old contractor who now posts a project, and
// two contractors who rated them.
const PH = { customer: '+966552183716', oldContractor: '+966552183717', a: '+966552183718', b: '+966552183719' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  const role = { customer: 'customer', oldContractor: 'contractor', a: 'contractor', b: 'contractor' };
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary, signed_up_as) VALUES ($1, $2, true, $3) RETURNING id',
      [phone, `g2 old ${k}`, role[k]])).rows[0].id;
    if (role[k] === 'contractor') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
async function cleanup() { await asEtl('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); }
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
let n = 0;
const project = async (customer) => (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
  VALUES ($1, $2, 'ترميم واجهة', 'open', now(), now()) RETURNING id`, [customer, `g2-old-${process.pid}-${++n}`])).rows[0].id;
/** A review as the ETL's reviews loader writes one: legacy, no hire. */
const old = (rater, subject, rate, deleted = false) => asEtl(`INSERT INTO reviews (subject_id, rater_id, legacy, rate, body, written_at, deleted_at)
  VALUES ($1, $2, true, $3, '', now(), CASE WHEN $4 THEN now() END)`, [subject, rater, rate, deleted]);
/** What D2's caller reads: a guest. */
const rating = async (req) => {
  const r = (await asApp(null, 'SELECT average, ratings FROM request_poster_rating($1)', [req])).rows;
  return { average: r[0].average === null ? null : Number(r[0].average), ratings: r[0].ratings };
};

describe('0383 an old customer\'s stars', () => {
  let first;
  test('a customer whose stars all came from the old app shows them: two old reviews, averaged and counted', async () => {
    first = await project(ids.customer);
    assert.deepEqual(await rating(first), { average: null, ratings: 0 });
    await old(ids.a, ids.customer, 4);
    await old(ids.b, ids.customer, 5);
    assert.deepEqual(await rating(first), { average: 4.5, ratings: 2 });
  });

  test('a review on a hire joins them, and both projects carry the same pair', async () => {
    const second = await project(ids.customer);
    const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`,
      [second, ids.a])).rows[0].id;
    await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
    await finishAsHistory(db, second);   // a hire is rated once it has ended (0389); ended as history (0491)
    await asApp(ids.a, 'SELECT review_write($1, $2, $3, $4, NULL)', [ids.customer, second, 3, '']);
    assert.deepEqual(await rating(first), { average: 4, ratings: 3 });
    assert.deepEqual(await rating(second), { average: 4, ratings: 3 });
  });

  test('an old review taken down does not count', async () => {
    await old(ids.b, ids.customer, 1, true);
    assert.deepEqual(await rating(first), { average: 4, ratings: 3 });
  });

  test('an account that signed up as a contractor: its old reviews are its contractor rating, not its rating as a customer', async () => {
    await old(ids.a, ids.oldContractor, 5);
    const job = await project(ids.oldContractor);
    assert.deepEqual(await rating(job), { average: null, ratings: 0 });
  });

  test('the door is still a stable definer with a fixed path, the app\'s alone', async () => {
    const f = (await db.query(`SELECT p.prosecdef, p.provolatile, p.proconfig,
        has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
        has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
        has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
        has_function_privilege('public', p.oid, 'EXECUTE') AS everyone
      FROM pg_proc p WHERE p.proname = 'request_poster_rating'`)).rows;
    assert.equal(f.length, 1);
    assert.deepEqual({ ...f[0] }, { prosecdef: true, provolatile: 's', proconfig: ['search_path=public'], app: true, worker: false, ro: false, everyone: false });
  });
});
