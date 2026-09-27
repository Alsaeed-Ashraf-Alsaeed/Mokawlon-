// منصة مقاولون — 0308: a quote remembers that its customer was told (rev, H5-1b-1 F1).
// The answer is the quote's, not the inbox's: another door's notice of the same type about the
// same pair does not stop a first filing's announcement; the quote is stamped when told and the
// next call reads the stamp; a quote this backend never announced is told once; the app role
// cannot write the stamp and no function but the door does; and 0307's probe index is gone.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552160044', first: '+966552160045', second: '+966552160046' };
const NAMES = { customer: 'سالم العتيبي', first: 'مقاول أول', second: 'مقاول ثان' };
const FILED = 'عرض جديد على طلبك';
let db, app, cityId;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, NAMES[who]])).rows[0].id;
    if (who !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, fn) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await fn(app); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const project = async () => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at)
   VALUES ($1, $2, 'تركيب مظلة سيارات من الحديد المجلفن أمام المنزل', 'open', $3, now()) RETURNING id`,
  [id.customer, `quote-told-${process.pid}-${++seq}`, cityId])).rows[0].id;
/** A quote filed as core files one: the app role's INSERT, then the door, in one transaction. */
const file = (who, p, price) => asApp(id[who], async (c) => {
  const a = (await c.query(
    'INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, app_account_id(), $2) RETURNING id',
    [p, price])).rows[0].id;
  const told = (await c.query('SELECT quote_filed_tells_customer($1) AS told', [a])).rows[0].told;
  return { a, told };
});
const tell = async (who, a) => (await asApp(id[who], (c) => c.query('SELECT quote_filed_tells_customer($1) AS told', [a]))).rows[0].told;
const told = async (p) => (await db.query(
  `SELECT title, actor_id FROM notifications WHERE account_id = $1 AND target_id = $2 AND type = 'serviceRequested' ORDER BY created_at, id`,
  [id.customer, p])).rows;
const stamp = async (a) => (await db.query('SELECT customer_told_at FROM applications WHERE id = $1', [a])).rows[0].customer_told_at;

describe('the answer is the quote\'s, not the inbox\'s', () => {
  test('ANOTHER DOOR\'S notice of the same type, from the same contractor, about the same project, does not stop the first filing\'s announcement', async () => {
    const p = await project();
    // Written as the plan's acceptance writes one (0267): `serviceRequested`, the contractor to the
    // customer, about the project, not by the system — the shape 0307's probe mistook for "told".
    await db.query(`INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
      VALUES ($1, 'serviceRequested', 'تمت الموافقة على الخطة', 'وافق مقاول أول على خطة الدفعات', 'request', $2, $3, false)`,
      [id.customer, p, id.first]);
    const { a, told: n } = await file('first', p, 5000);
    assert.equal(n, 1, 'the first quote went unannounced because another door had written the same type');
    assert.deepEqual((await told(p)).map((r) => r.title), ['تمت الموافقة على الخطة', FILED]);
    assert.ok(await stamp(a) instanceof Date, 'the quote does not remember it was told');
  });

  test('the quote is stamped when told, and the next call reads the stamp: once per quote, for ever', async () => {
    const p = await project();
    const { a } = await file('first', p, 5000);
    const at = await stamp(a);
    assert.ok(at instanceof Date);
    assert.equal(await tell('first', a), 0, 'a second announcement of the same quote');
    assert.equal((await stamp(a)).getTime(), at.getTime(), 'a call that told nobody moved the stamp');
    assert.deepEqual((await told(p)).map((r) => r.title), [FILED]);
  });

  test('a quote this backend never announced — the ETL\'s — is told once, if anything ever asks', async () => {
    const p = await project();
    const a = (await asEtl('INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, $2, 900) RETURNING id',
      [p, id.second])).rows[0].id;
    assert.equal(await stamp(a), null, 'a loaded quote arrived stamped');
    assert.equal(await tell('second', a), 1);
    assert.equal(await tell('second', a), 0);
    assert.deepEqual((await told(p)).map((r) => r.actor_id), [id.second]);
  });
});

describe('two callers at once', () => {
  test('the second waits on the quote\'s lock and reads the first one\'s stamp — one announcement, not two', async () => {
    const p = await project();
    // A quote nobody has announced yet, so both callers could tell it.
    const a = (await asEtl('INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, $2, 700) RETURNING id',
      [p, id.second])).rows[0].id;
    const b = new pg.Client({ connectionString: APP_URL }); await b.connect();
    try {
      await app.query('BEGIN');
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id.second]);
      assert.equal((await app.query('SELECT quote_filed_tells_customer($1) AS told', [a])).rows[0].told, 1);
      const bPid = (await b.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
      await b.query('BEGIN');
      await b.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id.second]);
      const second = b.query('SELECT quote_filed_tells_customer($1) AS told', [a]);
      // PROVE THE SECOND CALLER IS INSIDE THE WINDOW — waiting on a lock while the first holds
      // the quote — before letting the first commit. Without this the test could pass by running
      // the two calls one after the other.
      let waiting = false;
      for (let i = 0; i < 150 && !waiting; i++) {
        // pg_locks, not pg_stat_activity: the latter hides another role's wait from a non-superuser,
      // and read NULL — never "waiting" — on the first run of this test.
      waiting = (await db.query('SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS w', [bPid])).rows[0].w === true;
        if (!waiting) await new Promise((r) => setTimeout(r, 20));
      }
      assert.ok(waiting, 'the second caller never waited, so the race was not run');
      await app.query('COMMIT');
      const n = (await second).rows[0].told;
      await b.query('COMMIT');
      assert.equal(n, 0, 'the second caller told the customer again');
      assert.equal((await told(p)).length, 1);
    } finally {
      await app.query('ROLLBACK').catch(() => {}); await b.query('ROLLBACK').catch(() => {}); await b.end();
    }
  });
});

describe('who writes the answer', () => {
  test('the app role reads the stamp and cannot write it — a new column on a table granted column by column is granted nothing', async () => {
    const { rows: [g] } = await db.query(
      `SELECT has_column_privilege('mokawlon_app', 'applications', 'customer_told_at', 'SELECT') AS sel,
              has_column_privilege('mokawlon_app', 'applications', 'customer_told_at', 'INSERT') AS ins,
              has_column_privilege('mokawlon_app', 'applications', 'customer_told_at', 'UPDATE') AS upd,
              has_column_privilege('mokawlon_app', 'applications', 'price', 'UPDATE') AS control`);
    assert.deepEqual(g, { sel: true, ins: false, upd: false, control: true },
      'the control says the app role writes a quote\'s price; the stamp must not be writable the same way');
    // And the refusal is real on the wire: the contractor cannot mark their own quote as announced.
    const p = await project();
    const a = (await asEtl('INSERT INTO applications (request_id, contractor_id) VALUES ($1, $2) RETURNING id', [p, id.first])).rows[0].id;
    await assert.rejects(() => asApp(id.first, (c) => c.query('UPDATE applications SET customer_told_at = now() WHERE id = $1', [a])),
      (e) => e.code === '42501', 'the app role stamped a quote itself');
  });

  test('no function but the door so much as names the stamp', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'public'
        WHERE p.prosrc LIKE '%customer_told_at%' ORDER BY 1`);
    assert.deepEqual(rows.map((r) => r.sig), ['quote_filed_tells_customer(uuid)']);
  });

  test('0307\'s probe index is gone: nothing asks the inbox any more', async () => {
    assert.equal((await db.query("SELECT to_regclass('public.notifications_quote_told') AS i")).rows[0].i, null);
    // The control: the lookup names a real index when there is one.
    assert.equal((await db.query("SELECT to_regclass('public.notifications_request_told')::text AS i")).rows[0].i, 'notifications_request_told');
  });
});
