// منصة مقاولون — 0505: a contractor's rating of the customer scores the customer's own four.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 22 Nov 2026, first-hand: «14-fix it», to the path walk's «rating sheets differ». Each arm reaches review_write the
// way production does (the app role, a signed-in caller, never ETL mode) and reads what was stored and the rated person's inbox.
//
//   S  each side scores its own four: the contractor scores the customer on the customer's four, stored one row each, and the
//      customer is told; the customer scores the contractor on the contractor's four, as before (the CONTROL arm).
//   X  the other side's four are refused by the door's name for a bad criterion, nothing written; the same call without them is
//      taken (CONTROL); a caller who is no party is told `not_hired`, not the criterion (the role is asked once the hire is found).
//   H  a customer's score is one to five in halves, as the contractor's is; an unknown name is still refused.
//   M  the enum ends in the four, in the app's order; the installed review_write is this file's, a definer of the owner, the app's
//      alone; a rated customer still grows no criteria cache (0272).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_rating_of_a_customer_scores_the_customers_own_four.sql'));

const CONTRACTOR_FOUR = ['workmanship', 'punctuality', 'cleanliness', 'priceAccuracy'];
const CUSTOMER_FOUR = ['requirementsClarity', 'paymentCommitment', 'responsiveness', 'agreementCommitment'];

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q505-${process.pid}-`;
let db, app, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params);
    await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
      `DELETE FROM review_criteria_scores WHERE review_id IN (SELECT id FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine}))`,
      `DELETE FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM project_plans WHERE request_id IN (SELECT id FROM requests WHERE customer_id IN (${mine}))`,
      `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
      `DELETE FROM engagements WHERE customer_id IN (${mine}) OR contractor_id IN (${mine})`,
      `DELETE FROM applications WHERE contractor_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM account_ratings WHERE account_id IN (${mine})`,
      `DELETE FROM contractor_criteria_avg WHERE account_id IN (${mine})`,
      `DELETE FROM contractor_profiles WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** A project of `customer`'s, `contractor` hired on it through the customer's own door, and the hire done (0461's way). */
async function endedHire(customer, contractor) {
  const req = (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'ترميم واجهة', 'open', now(), now()) RETURNING id`, [customer, `q505-${process.pid}-${++n}`])).rows[0].id;
  const q = (await inEtl(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 120000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1 AND contractor_id = $2', [req, contractor]);
  return req;
}
const write = (who, subject, req, rate, criteria) =>
  asApp(who, 'SELECT review_write($1, $2, $3, $4, $5::jsonb) AS id', [subject, req, rate, 'تعامل جيد', criteria === null ? null : JSON.stringify(criteria)]);
const refusal = async (fn) => { try { await fn(); } catch (e) { return { code: e.code, constraint: e.constraint }; } return null; };
const scores = async (id) => (await db.query(
  'SELECT criterion::text AS c, score::text AS s FROM review_criteria_scores WHERE review_id = $1 ORDER BY criterion', [id])).rows.map((r) => [r.c, r.s]);
const reviewsOf = async (subject) => Number((await db.query('SELECT count(*)::int AS n FROM reviews WHERE subject_id = $1', [subject])).rows[0].n);
const inbox = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, opens::text AS opens, target_id FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);

describe('S each side scores its own four', () => {
  test('the contractor scores the customer on the customer\'s four: one row each, the customer told', async () => {
    const C = await mk('عميل الواجهة'), K = await mk('مقاول الواجهة', { contractor: true });
    const req = await endedHire(C, K);
    await clear([C, K]);
    const given = { requirementsClarity: 4.5, paymentCommitment: 5, responsiveness: 3, agreementCommitment: 4 };
    const id = (await write(K, C, req, 4.5, given)).rows[0].id;
    assert.deepEqual(await scores(id),
      [['requirementsClarity', '4.5'], ['paymentCommitment', '5.0'], ['responsiveness', '3.0'], ['agreementCommitment', '4.0']]);
    // Told, the way every rating tells (0462's words), after a write made as production makes it.
    assert.deepEqual((await inbox(C)).map((r) => [r.type, r.title, r.body, r.opens, r.target_id]),
      [['newRating', 'تقييم جديد', 'مقاول الواجهة قام بتقييمك بـ 4.5 من 5', 'ratings', id]]);
    assert.deepEqual(await inbox(K), [], 'the rater is told nothing');
    // A rated customer grows no criteria cache (0272): the cache is a contractor's.
    assert.equal(Number((await db.query('SELECT count(*) FROM contractor_criteria_avg WHERE account_id = $1', [C])).rows[0].count), 0);
    // Some of the four, as the contractor's are: each one optional.
    const C2 = await mk('عميل ثان'), req2 = await endedHire(C2, K);
    const id2 = (await write(K, C2, req2, 3, { paymentCommitment: 2 })).rows[0].id;
    assert.deepEqual(await scores(id2), [['paymentCommitment', '2.0']]);
  });
  test('CONTROL: the customer scores the contractor on the contractor\'s four, as before', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    const id = (await write(C, K, req, 4, { workmanship: 5, punctuality: 4, cleanliness: 3.5, priceAccuracy: 4 })).rows[0].id;
    assert.deepEqual(await scores(id), [['workmanship', '5.0'], ['punctuality', '4.0'], ['cleanliness', '3.5'], ['priceAccuracy', '4.0']]);
  });
});

describe('X the other side\'s four are refused, by the bad criterion\'s name', () => {
  test('each of the other side\'s names, alone and beside the right ones: refused, nothing written; the call without it is taken', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    for (const k of CONTRACTOR_FOUR) {
      assert.deepEqual(await refusal(() => write(K, C, req, 4, { [k]: 4 })), { code: '22023', constraint: 'criteria_unknown' }, `contractor gives ${k}`);
      assert.deepEqual(await refusal(() => write(K, C, req, 4, { paymentCommitment: 5, [k]: 4 })), { code: '22023', constraint: 'criteria_unknown' }, `mixed ${k}`);
    }
    for (const k of CUSTOMER_FOUR) {
      assert.deepEqual(await refusal(() => write(C, K, req, 4, { [k]: 4 })), { code: '22023', constraint: 'criteria_unknown' }, `customer gives ${k}`);
    }
    assert.equal(await reviewsOf(C), 0, 'a refused review was written');
    assert.equal(await reviewsOf(K), 0, 'a refused review was written');
    // CONTROL: the same two hires, each with its own side's names, are taken.
    await write(K, C, req, 4, { paymentCommitment: 5 });
    await write(C, K, req, 4, { workmanship: 5 });
    assert.deepEqual([await reviewsOf(C), await reviewsOf(K)], [1, 1]);
  });
  test('a caller who is no party is told `not_hired`, whichever four he sends', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true }), S = await mk('غريب', { contractor: true });
    const req = await endedHire(C, K);
    for (const criteria of [{ paymentCommitment: 5 }, { workmanship: 5 }, null]) {
      assert.deepEqual(await refusal(() => write(S, C, req, 4, criteria)), { code: '23503', constraint: 'not_hired' }, JSON.stringify(criteria));
    }
  });
});

describe('H a customer\'s score is one to five in halves, as the contractor\'s is', () => {
  test('3.14, 0, 6 and a string are refused; an unknown name is still refused; 1 and 5 are taken', async () => {
    const C = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    for (const bad of [{ responsiveness: 3.14 }, { responsiveness: 0 }, { responsiveness: 6 }, { responsiveness: '4' }, { vibes: 4 }]) {
      assert.deepEqual(await refusal(() => write(K, C, req, 4, bad)), { code: '22023', constraint: 'criteria_unknown' }, JSON.stringify(bad));
    }
    const id = (await write(K, C, req, 4, { responsiveness: 1, agreementCommitment: 5 })).rows[0].id;
    assert.deepEqual(await scores(id), [['responsiveness', '1.0'], ['agreementCommitment', '5.0']]);
  });
});

describe('M the enum, the installed door', () => {
  test('review_criterion is the contractor\'s four, then the customer\'s four, in the app\'s order', async () => {
    const { rows } = await db.query("SELECT enumlabel FROM pg_enum WHERE enumtypid = 'review_criterion'::regtype ORDER BY enumsortorder");
    assert.deepEqual(rows.map((r) => r.enumlabel), [...CONTRACTOR_FOUR, ...CUSTOMER_FOUR]);
  });
  test('the installed review_write is this file\'s; a definer of the owner, the app\'s alone', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const start = sql.indexOf('AS $function$') + 'AS $function$'.length;
    const body = sql.slice(start, sql.indexOf('$function$', start));
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'review_write' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    // A later migration that replaces the door changes this arm's FILE; until then this is the door that runs.
    const later = FILES.filter((f) => f > FILE && /FUNCTION (public\.)?review_write\(/.test(readFileSync(join(MIGRATIONS, f), 'utf8')));
    if (later.length === 0) assert.equal(rows[0].prosrc, body, 'the installed text is not this file\'s');
    const r = (await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'review_write(uuid,uuid,numeric,text,jsonb)'::regprocedure`)).rows[0];
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false });
  });
});
