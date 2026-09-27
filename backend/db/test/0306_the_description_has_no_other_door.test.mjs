// منصة مقاولون — 0306: the description has no other door (rev's H5-0a findings).
// A quote is a contractor's, in the database too (F2); the free-text narrowing keeps only the kinds
// known to be bounded, so a new kind fails closed (F3); and a completed job's default title is the
// project's first trade, never its description (latent). The address (F1) and D19 (F2) are core's,
// held over HTTP in backend/api's request-brief suite.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { customer: '+966552160036', contractor: '+966552160037', customer2: '+966552160038' };
const DETAILS = 'ترميم الحمام الرئيسي وتغيير الأدوات الصحية — الوصف الذي لا يظهر لغير المقاولين';
let db, app, cityId, tradeId, tradeLabel;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, `حساب ${who}`])).rows[0].id;
  }
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
  ({ id: tradeId, label: tradeLabel } = (await db.query('SELECT id, label FROM trades ORDER BY id LIMIT 1')).rows[0]);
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

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params); await db.query('COMMIT'); return r.rows;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const codeOf = async (run) => { try { await run(); return null; } catch (e) { return e.code; } };

/** A project of the customer's in [status], with [trades] in order. */
const project = async (status, trades = [], customer = id.customer) => {
  const p = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, reviewed_at)
     VALUES ($1, $2, $3, $4::request_status, $5, now(), now()) RETURNING id`,
    [customer, `door-${process.pid}-${++seq}`, DETAILS, status, cityId])).rows[0].id;
  for (const [i, t] of trades.entries()) {
    await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, $3)', [p, t, i + 1]);
  }
  return p;
};

describe('0306 the description has no other door', () => {
  test('F2: A QUOTE IS A CONTRACTOR\'S — an account with no contractor profile cannot file one, as the app', async () => {
    const p = await project('open');
    const insert = (who) => asApp(who,
      "INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id", [p, who]);
    assert.equal(await codeOf(() => insert(id.customer2)), '42501', 'a customer filed a quote');
    // The control, the same statement: a contractor files one.
    assert.equal((await insert(id.contractor)).length, 1);
  });

  test('…and THE LOAD still carries an old offer from a non-contractor — Firebase never asked', async () => {
    const p = await project('open');
    const rows = await asEtl(
      "INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض قديم', 500) RETURNING id",
      [p, id.customer2]);
    assert.equal(rows.length, 1, 'the ETL was refused an offer the source holds');
  });

  test('…and a contractor whose profile is gone cannot file a NEW one either', async () => {
    const p = await project('open');
    await db.query('DELETE FROM contractor_profiles WHERE account_id = $1', [id.contractor]);
    try {
      assert.equal(await codeOf(() => asApp(id.contractor,
        "INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000)", [p, id.contractor])), '42501');
    } finally {
      await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
    }
  });

  test('F3: THE NARROWING IS AN ALLOWLIST OF KINDS — a kind nobody has judged is withheld, not published', async () => {
    // Rev's mutant, run here as the property: a new kind added to spec_fields, a key of it declared
    // under SITE, and the narrowing asked about it. Inside one transaction, rolled back.
    await db.query('BEGIN');
    try {
      const { rows: [c] } = await db.query(
        "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'spec_fields_kind_check'");
      assert.ok(c, 'spec_fields_kind_check is gone — this test would add a kind to nothing');
      await db.query('ALTER TABLE spec_fields DROP CONSTRAINT spec_fields_kind_check');
      await db.query(
        `INSERT INTO spec_fields (catalogue, owner_key, key, label, kind, ordinal)
         VALUES ('project', 'SITE', 'c8Note', 'ملاحظة', 'note', 900)`);
      const { rows: [r] } = await db.query(
        `SELECT request_specs_without_text('{"c8Note": "C8NOTEMARK", "hasElevator": true}'::jsonb) AS s`);
      assert.deepEqual(r.s, { hasElevator: true }, 'a value of an unjudged kind reached a non-reader');
    } finally { await db.query('ROLLBACK'); }
    // And after the rollback the catalogue is as it was.
    assert.equal((await db.query("SELECT count(*)::int AS n FROM spec_fields WHERE key = 'c8Note'")).rows[0].n, 0);
  });

  test('LATENT: a completed job\'s DEFAULT title is the project\'s first trade — never its description — and «مشروع» without one', async () => {
    const titleOf = async (trades, title) => {
      const p = await project('inProgress', trades);
      await db.query('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)',
        [p, id.customer, id.contractor]);
      await asApp(id.customer, 'SELECT request_complete($1, $2)', [p, title]);
      return (await db.query(
        'SELECT title FROM contractor_jobs_done WHERE account_id = $1 AND legacy_job_id = job_key($2)', [id.contractor, p]))
        .rows[0]?.title;
    };
    assert.equal(await titleOf([tradeId], null), tradeLabel);
    assert.equal(await titleOf([], null), 'مشروع');
    // The control: a title the customer typed is the title.
    assert.equal(await titleOf([tradeId], 'بناء الملحق'), 'بناء الملحق');
    // And no row written here carries the description.
    assert.equal((await db.query('SELECT count(*)::int AS n FROM contractor_jobs_done WHERE account_id = $1 AND title = left($2, 200)',
      [id.contractor, DETAILS])).rows[0].n, 0);
  });

  test('the grants each replace restated are the grants each function held — read back from the catalogue', async () => {
    const acl = async (sig) => (await db.query(
      `SELECT has_function_privilege('public', $1::regprocedure, 'EXECUTE') AS pub,
              has_function_privilege('mokawlon_app', $1::regprocedure, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', $1::regprocedure, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', $1::regprocedure, 'EXECUTE') AS ro`, [sig])).rows[0];
    assert.deepEqual(await acl('trg_applications_gate()'), { pub: false, app: false, worker: false, ro: false });
    assert.deepEqual(await acl('plan_recount(uuid)'), { pub: false, app: false, worker: false, ro: false });
    assert.deepEqual(await acl('request_complete(uuid,text)'), { pub: false, app: true, worker: false, ro: false });
    assert.deepEqual(await acl('request_specs_without_text(jsonb)'), { pub: false, app: true, worker: true, ro: true });
  });
});
