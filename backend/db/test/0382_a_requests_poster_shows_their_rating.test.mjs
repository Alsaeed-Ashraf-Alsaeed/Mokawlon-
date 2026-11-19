// منصة مقاولون — 0382 (G2, owner 6 Nov: shown to "Everyone"): a project's page shows its customer's rating — the live
// reviews contractors wrote of them as a customer, averaged and counted, computed per read and never stored, and never
// who the customer is. Reviews are written through the door, as the app writes them.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt. The customer also works as a contractor: a review received in
// that role is the contractor rating, and must not count here.
const PH = { customer: '+966552183709', a: '+966552183710', b: '+966552183711', hirer: '+966552183712' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, `g2 ${k}`])).rows[0].id;
    if (k !== 'hirer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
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
let n = 0;
/** `customer` posts a project, hires `contractor` through the doors and completes it: a hire is rated once it has
 *  ended (0389). */
const hired = async (customer, contractor) => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'ترميم واجهة', 'open', now(), now()) RETURNING id`, [customer, `g2-${process.pid}-${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`, [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await finishAsHistory(db, req);   // an ended hire, as history (0491)
  return req;
};
const write = (who, subject, req, rate) => asApp(who, "SELECT review_write($1, $2, $3, $4, NULL) AS id", [subject, req, rate, '']);
/** What D2's caller reads: a guest by default. */
const rating = async (req, who = null) => {
  const r = (await asApp(who, 'SELECT average, ratings FROM request_poster_rating($1)', [req])).rows;
  assert.equal(r.length, 1);
  return { average: r[0].average === null ? null : Number(r[0].average), ratings: r[0].ratings };
};

describe('0382 the customer\'s rating on their project', () => {
  let first, second;
  test('unrated: no average and a count of 0; a project that is no project answers the same', async () => {
    first = await hired(ids.customer, ids.a);
    assert.deepEqual(await rating(first), { average: null, ratings: 0 });
    assert.deepEqual(await rating('01890a5d-ac96-774b-bcce-b30209a00999'), { average: null, ratings: 0 });
  });

  test('two contractors\' reviews of the customer, averaged and counted — to a guest and a signed-in reader alike', async () => {
    second = await hired(ids.customer, ids.b);
    await write(ids.a, ids.customer, first, 4);
    await write(ids.b, ids.customer, second, 4.5);
    assert.deepEqual(await rating(first), { average: 4.25, ratings: 2 });
    assert.deepEqual(await rating(second, ids.hirer), { average: 4.25, ratings: 2 });
    // The other direction on the same hires — the customer rating the contractors — is theirs, not the customer's.
    await write(ids.customer, ids.a, first, 1);
    assert.deepEqual(await rating(first), { average: 4.25, ratings: 2 });
  });

  test('a review the customer received as a contractor is the contractor rating, and is not counted', async () => {
    const job = await hired(ids.hirer, ids.customer);
    await write(ids.hirer, ids.customer, job, 1);
    assert.deepEqual(await rating(first), { average: 4.25, ratings: 2 });
    // …and the hirer's own project shows the hirer's rating as a customer: none yet, since the review above was the
    // hirer's of the customer, not of the hirer.
    assert.deepEqual(await rating(job), { average: null, ratings: 0 });
  });

  test('a review taken down no longer counts', async () => {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('UPDATE reviews SET deleted_at = now() WHERE subject_id = $1 AND rater_id = $2', [ids.customer, ids.b]);
    await db.query('COMMIT');
    assert.deepEqual(await rating(first), { average: 4, ratings: 1 });
  });

  test('the door: a stable definer with a fixed path, the app\'s alone; the answer names nobody', async () => {
    const f = (await db.query(`SELECT p.prosecdef, p.provolatile, p.proconfig,
        has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
        has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
        has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
        pg_get_function_result(p.oid) AS result
      FROM pg_proc p WHERE p.proname = 'request_poster_rating'`)).rows;
    assert.equal(f.length, 1);
    assert.deepEqual({ ...f[0] }, { prosecdef: true, provolatile: 's', proconfig: ['search_path=public'], app: true, worker: false, ro: false,
      result: 'record' });
    const cols = (await asApp(null, 'SELECT * FROM request_poster_rating($1)', [first])).fields.map((c) => c.name);
    assert.deepEqual(cols, ['average', 'ratings']);
  });
});
