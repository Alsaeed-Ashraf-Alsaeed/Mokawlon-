// منصة مقاولون — the party check D2 makes off the open board rests on one policy, pinned here (rev, OC-3).
//
// Off the open board a project's free-text answers go only to its parties (the owner, 4 October 2026),
// and core's `requestById` decides who is one with an EXISTS over `applications`, READ AS THE CALLER:
// a contractor is a party if they can see a quote of their own on the project. So it rests on the
// policies a SELECT on `applications` passes through — `applications_read` and `applications_own`,
// both permissive, so either one showing the row is enough — showing a contractor every quote of
// theirs whatever became of it: pending, withdrawn, rejected or hired. A change that one day hid a
// withdrawn or a rejected quote from its own contractor, in both, would drop them from the party
// silently, and the API suite would see it only for the states it happens to build. This holds the
// dependency where it lives, as the app login. (Narrowing `applications_read` alone leaves this green:
// `applications_own` still shows the row, as it must for the narrowing to be safe.)
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = {
  customer: '+966552160304', pending: '+966552160305', withdrawn: '+966552160306',
  rejected: '+966552160307', approved: '+966552160308', stranger: '+966552160309',
};
const STATES = ['pending', 'withdrawn', 'rejected', 'approved'];
let db, app, projectId;
const id = {};

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await etl(() => db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)])); }

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, `حساب ${who}`])).rows[0].id;
    if (who !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  const cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
  projectId = await etl(async () => (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, reviewed_at)
     VALUES ($1, $2, 'مشروع للاختبار', 'open', $3, now(), now()) RETURNING id`,
    [id.customer, `parties-${process.pid}`, cityId])).rows[0].id);
  // One quote in each state, written as the ETL writes history: a decided one carries its decision
  // time, a withdrawn one its withdrawal time, as their CHECKs want.
  await etl(async () => {
    for (const state of STATES) {
      await db.query(
        `INSERT INTO applications (request_id, contractor_id, status, decided_at, withdrawn_at)
         VALUES ($1, $2, $3::application_status,
                 ${['approved', 'rejected'].includes(state) ? 'now()' : 'NULL'},
                 ${state === 'withdrawn' ? 'now()' : 'NULL'})`,
        [projectId, id[state], state]);
    }
  });
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** As the app login, signed in as `who`. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

describe('a contractor reads every quote of theirs, whatever became of it', () => {
  test('THE CONTROL: the fixture holds one quote in each state', async () => {
    const { rows } = await db.query(
      'SELECT status::text AS s FROM applications WHERE request_id = $1 ORDER BY s', [projectId]);
    assert.deepEqual(rows.map((r) => r.s), [...STATES].sort());
  });

  test('EACH CONTRACTOR, AS THE APP LOGIN, sees their own quote in every state — and passes the party check core makes; a contractor with none does not', async () => {
    // The expression `requestById` selects as `is_party`, word for word but for the alias.
    const PARTY = `SELECT (r.customer_id = app_account_id()
                     OR EXISTS (SELECT 1 FROM applications a
                                 WHERE a.request_id = r.id AND a.contractor_id = app_account_id())) AS p
                     FROM requests r WHERE r.id = $1`;
    for (const state of STATES) {
      const own = await asApp(id[state], 'SELECT status::text AS s FROM applications WHERE request_id = $1 AND contractor_id = app_account_id()', [projectId]);
      assert.deepEqual(own.map((r) => r.s), [state], `a ${state} quote's contractor cannot see it`);
      assert.deepEqual((await asApp(id[state], PARTY, [projectId])).map((r) => r.p), [true], `a ${state} quote's contractor is no party`);
    }
    assert.deepEqual((await asApp(id.customer, PARTY, [projectId])).map((r) => r.p), [true], 'the customer is no party');
    assert.deepEqual((await asApp(id.stranger, PARTY, [projectId])).map((r) => r.p), [false], 'a contractor with no quote is a party');
  });
});
