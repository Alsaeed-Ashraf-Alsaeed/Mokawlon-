// منصة مقاولون — 0466, two of request_review's notices (the owner's 16 Nov end-to-end check of notifications). Through the door,
// as an elevated moderator on the app role, never in ETL mode; the receivers' inboxes read.
//
//   T  told once per decision: approved, then approved again, tells the customer once; refused, refused again with the same
//      note tells nothing more; refused with a NEW note is news. Each first decision is told (the CONTROL arms).
//   O  «لم يعد الطلب متاحًا» to a pending applicant opens «عروضي» (no target, the place), as after a report's takedown; put
//      back, «عاد الطلب متاحًا» still opens the project.
//   M  the grants: the app may call it, nobody else.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_a_project_decision_is_told_once_and_a_turned_out_quote_opens_my_offers.sql'));
const TAG = `q466-${process.pid}-`;
let db, app, n = 0;
const modSession = new Map();

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asMod = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [who, modSession.get(who) ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM applications WHERE contractor_id IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM moderator_elevations WHERE account_id IN (${mine})`,
    `DELETE FROM moderators WHERE account_id IN (${mine})`,
    `DELETE FROM sessions WHERE account_id IN (${mine})`,
    `DELETE FROM contractor_profiles WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour (0437's way, as 0454's test). */
const moderator = async (name) => {
  const id = await mk(name);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};
const project = async (customer, status) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين', $3::request_status, CASE WHEN $3 = 'open' THEN now() END, CASE WHEN $3 = 'open' THEN now() END) RETURNING id`,
  [customer, `${TAG}${++n}`, status])).rows[0].id;
const decide = (mod, req, status, note = null) => asMod(mod, 'SELECT request_review($1, $2::request_status, $3)', [req, status, note]);
const told = async (who, title) => (await db.query(
  'SELECT target_type::text AS t, target_id::text AS id, opens::text AS opens FROM notifications WHERE account_id = $1 AND title = $2 ORDER BY created_at',
  [who, title])).rows;

let M, C, K;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  M = await moderator('مشرف 466'); C = await mk('عميل 466'); K = await mk('مقاول 466', { contractor: true });
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

describe('T: told once per decision', () => {
  test('approved twice: the customer is told once', async () => {
    const req = await project(C, 'pending');
    await decide(M, req, 'open');
    assert.equal((await told(C, 'تم نشر مشروعك')).length, 1, 'CONTROL: the first approval is told');
    await decide(M, req, 'open');
    assert.equal((await told(C, 'تم نشر مشروعك')).length, 1, 'approved again: no second notice');
  });

  test('refused, refused again with the same note: told once; a new note is news', async () => {
    const req = await project(C, 'pending');
    await decide(M, req, 'rejected', 'الصور غير واضحة');
    assert.equal((await told(C, 'لم يتم نشر مشروعك')).length, 1, 'CONTROL: the first refusal is told');
    await decide(M, req, 'rejected', 'الصور غير واضحة');
    assert.equal((await told(C, 'لم يتم نشر مشروعك')).length, 1, 'the same refusal again: nothing more');
    await decide(M, req, 'rejected', 'أضف وصفًا للمطلوب');
    assert.equal((await told(C, 'لم يتم نشر مشروعك')).length, 2, 'a new note: told');
  });
});

describe('O: the turned-out notice opens «عروضي»', () => {
  // 0534 (MOD-CANCEL): refusing an open project CANCELS it, and the pending applicant is told by the cancel's own notice (W2: «تم إلغاء المشروع», opens «عروضي»), not by «لم يعد الطلب متاحًا»;
  // only the PUT-BACK of a legacy refusal (rejected with `published_at` set, made before 0534: planted) still tells «عاد الطلب متاحًا», opening the project.
  test('an open project refused tells its pending applicant with «عروضي» (the cancel\'s notice); a legacy refusal put back, the project', async () => {
    const req = await project(C, 'open');
    await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 50000)", [req, K]);
    await decide(M, req, 'rejected', 'مخالف للشروط');
    assert.deepEqual(await told(K, 'تم إلغاء المشروع'), [{ t: null, id: null, opens: 'myOffers' }]);
    assert.deepEqual(await told(K, 'لم يعد الطلب متاحًا'), [], 'the old notice is not written beside the cancel\'s');
    const legacy = await project(C, 'open');
    await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 50000)", [legacy, K]);
    await inEtl("UPDATE requests SET status = 'rejected', review_note = 'مخالف للشروط' WHERE id = $1", [legacy]);
    await decide(M, legacy, 'open');
    assert.deepEqual(await told(K, 'عاد الطلب متاحًا'), [{ t: 'request', id: legacy, opens: null }]);
  });
});

describe('M: the grants', () => {
  test('the app may call it, no other role', async () => {
    for (const [role, can] of [['mokawlon_app', true], ['mokawlon_worker', false], ['mokawlon_ro', false]]) {
      assert.equal((await db.query("SELECT has_function_privilege($1, 'request_review(uuid, request_status, text)', 'EXECUTE') AS c", [role])).rows[0].c, can, role);
    }
  });
});
