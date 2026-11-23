// منصة مقاولون — 0271: a review is written and answered through doors (F1, F3), both are told,
// the app's direct writes are gone, and every refusal is named.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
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
    // The customer is a CUSTOMER — no contractor profile — so the other direction is a real
    // customer being rated (0272), not a second contractor.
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
// The loader says who the rater is (`app.account_id` is honoured for the owner session) and that
// it is the loader (`app.role = 'etl'`): the door derives the rater from the first and skips the
// notices on the second.
const asEtl = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [who]); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
let n = 0;
/** A hire through the doors: the customer's decision, then its end — the customer's completion, or `cancel`, the
 *  un-hire. A hire is rated once it has ended (0389); `live` leaves it running. */
const hired = async ({ cancel = false, live = false } = {}) => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [ids.customer, `f-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
  if (cancel) await asApp(ids.customer, "SELECT application_decide($1, 'pending')", [q]);
  else if (!live) await finishAsHistory(db, req);   // an ended hire, as history (0491)
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
  return req;
};
const write = (who, subject, req, rate, body = '', criteria = null) =>
  asApp(who, 'SELECT review_write($1, $2, $3, $4, $5::jsonb) AS id', [subject, req, rate, body, criteria === null ? null : JSON.stringify(criteria)]);
const reply = (who, review, text) => asApp(who, 'SELECT review_reply($1, $2) AS at', [review, text]);
const told = async (who, type) => (await db.query('SELECT title, body, actor_id, target_type::text AS target_type, target_id, opens::text AS opens FROM notifications WHERE account_id = $1 AND type = $2 ORDER BY created_at', [who, type])).rows;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';

describe('0271 names, oracle, grants', () => {
  test('every refusal in the two doors and the two triggers is named; none is a real constraint', async () => {
    const { rows } = await db.query(`SELECT proname, count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
      FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
      WHERE proname IN ('review_write', 'review_reply', 'trg_reviews_gate', 'trg_reviews_reply') GROUP BY 1 ORDER BY 1`);
    assert.equal(rows.length, 4);
    for (const r of rows) { assert.ok(Number(r.raises) >= 2, `${r.proname}: ${r.raises}`); assert.equal(Number(r.named), Number(r.raises), `${r.proname} has an unnamed raise`); }
    for (const name of ['review_required', 'review_rate', 'review_self', 'criteria_unknown', 'not_hired', 'already_reviewed', 'reply_required', 'review_missing', 'reply_subject', 'reply_once', 'review_rater', 'review_legacy', 'job_not_ended'])
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, `${name} collides with a real constraint`);
  });
  test('no such project, not hired there, and hired somebody else are ONE answer', async () => {
    // A cancelled hire was a fourth arm until 0389: it has ended, so it is rated now (0389's own test).
    const req = await hired();
    const answers = [];
    for (const arm of [
      () => write(ids.stranger, ids.contractor, req, 5),          // not hired there
      () => write(ids.customer, ids.contractor, NOWHERE, 5),      // no such project
      () => write(ids.customer, ids.stranger, req, 5),            // hired somebody else
    ]) answers.push(await refusalOf(arm));
    for (const a of answers) assert.deepEqual(a, { code: '23503', constraint: 'not_hired' });
    assert.equal(Number((await db.query('SELECT count(*) FROM reviews WHERE rater_id = ANY($1)', [Object.values(ids)])).rows[0].count), 0);
    assert.equal((await told(ids.contractor, 'newRating')).length, 0, 'a refusal told somebody');
  });
  test('the doors are the app\'s, and the direct writes are gone', async () => {
    for (const sig of ['review_write(uuid,uuid,numeric,text,jsonb)', 'review_reply(uuid,text)']) {
      const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
      assert.deepEqual(g, { app: true, worker: false, ro: false }, sig);
    }
    const p = (await db.query("SELECT has_any_column_privilege('mokawlon_app','reviews','INSERT') AS ins, has_any_column_privilege('mokawlon_app','reviews','UPDATE') AS upd, has_any_column_privilege('mokawlon_app','review_criteria_scores','INSERT') AS cins")).rows[0];
    assert.deepEqual(p, { ins: false, upd: false, cins: false });
    const req = await hired();
    const eng = (await db.query('SELECT id FROM engagements WHERE request_id = $1', [req])).rows[0].id;
    assert.equal((await refusalOf(() => asApp(ids.customer, "INSERT INTO reviews (subject_id, rater_id, engagement_id, rate) VALUES ($1, $2, $3, 5)", [ids.contractor, ids.customer, eng]))).code, '42501');
    const { rows: [s] } = await db.query("SELECT ins, upd FROM app_write_surface WHERE table_name = 'reviews'");
    assert.deepEqual(s, { ins: false, upd: false });
  });
});

describe('0271 the review, the reply, and who is told', () => {
  test('either party reviews the other once, with criteria; the subject is told in the cubit\'s words; the aggregate moves', async () => {
    const req = await hired();
    const id = (await write(ids.customer, ids.contractor, req, 4.5, '  عمل ممتاز  ', { workmanship: 5, priceAccuracy: 4 })).rows[0].id;
    const r = (await db.query('SELECT rate, body, engagement_id, legacy FROM reviews WHERE id = $1', [id])).rows[0];
    assert.equal(Number(r.rate), 4.5); assert.equal(r.body, 'عمل ممتاز'); assert.ok(r.engagement_id); assert.equal(r.legacy, false);
    assert.deepEqual((await db.query('SELECT criterion::text AS c, score FROM review_criteria_scores WHERE review_id = $1 ORDER BY 1', [id])).rows.map((x) => [x.c, Number(x.score)]), [['priceAccuracy', 4], ['workmanship', 5]]);
    const t = await told(ids.contractor, 'newRating');
    // The tap opens the rated person's ratings page (0410: `opens`, no target type) on THIS review, whose id it carries (0458);
    // 0271 opened the project (target `request`).
    assert.deepEqual(t.map((x) => [x.title, x.body, x.actor_id, x.target_type, x.target_id, x.opens]), [['تقييم جديد', `${NAMES.customer} قام بتقييمك بـ 4.5 من 5`, ids.customer, null, id, 'ratings']]);
    assert.equal(Number((await db.query('SELECT rating_count FROM contractor_profiles WHERE account_id = $1', [ids.contractor])).rows[0].rating_count), 1);
    // Once per job — and the other direction is its own review: the CUSTOMER is rated (0272,
    // Elsaid: both sides rate), written with criteria, told, and feeding no cache — the
    // criteria cache's key references contractor_profiles, and this was a 500 (c8).
    assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req, 3)), { code: '23505', constraint: 'already_reviewed' });
    // 0505: a customer is scored on the customer's own four (the contractor's four are refused for him there).
    const ofCustomer = (await write(ids.contractor, ids.customer, req, 5, 'عميل ممتاز', { paymentCommitment: 5 })).rows[0].id;
    assert.deepEqual((await told(ids.customer, 'newRating')).map((x) => x.body), [`${NAMES.contractor} قام بتقييمك بـ 5.0 من 5`]);
    assert.equal(Number((await db.query('SELECT count(*) FROM review_criteria_scores WHERE review_id = $1', [ofCustomer])).rows[0].count), 1);
    assert.equal(Number((await db.query('SELECT count(*) FROM contractor_criteria_avg WHERE account_id = $1', [ids.customer])).rows[0].count), 0, 'a customer grew a criteria cache');
    assert.equal(Number((await db.query('SELECT count(*) FROM contractor_profiles WHERE account_id = $1', [ids.customer])).rows[0].count), 0, 'the fixture made the customer a contractor');
    // And the contractor's own cache is untouched by the review OF the customer.
    assert.equal(Number((await db.query('SELECT rating_count FROM contractor_profiles WHERE account_id = $1', [ids.contractor])).rows[0].rating_count), 1);
  });
  test('the rating step, self, criteria, and the empty body are each named', async () => {
    const req = await hired();
    for (const [rate, name] of [[0.5, 'review_rate'], [5.5, 'review_rate'], [4.3, 'review_rate'], [null, 'review_required']])
      assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req, rate)), { code: '22023', constraint: name }, String(rate));
    assert.deepEqual(await refusalOf(() => write(ids.customer, ids.customer, req, 5)), { code: '23514', constraint: 'review_self' });
    for (const bad of [{ vibes: 5 }, { workmanship: 6 }, { workmanship: 'x' }, [5]])
      assert.deepEqual(await refusalOf(() => write(ids.customer, ids.contractor, req, 5, '', bad)), { code: '22023', constraint: 'criteria_unknown' }, JSON.stringify(bad));
    const id = (await write(ids.customer, ids.contractor, req, 3, 'x'.repeat(500))).rows[0].id;
    assert.equal((await db.query('SELECT length(body) AS l FROM reviews WHERE id = $1', [id])).rows[0].l, 400);
  });
  test('the reply: the reviewed party, once; the rater is told; the trigger stamps the moment', async () => {
    const req = await hired();
    const id = (await write(ids.customer, ids.contractor, req, 4)).rows[0].id;
    assert.deepEqual(await refusalOf(() => reply(ids.customer, id, 'أرد على نفسي')), { code: '42501', constraint: 'reply_subject' });
    assert.deepEqual(await refusalOf(() => reply(ids.stranger, id, 'غريب')), { code: '42501', constraint: 'reply_subject' });
    assert.deepEqual(await refusalOf(() => reply(ids.contractor, NOWHERE, 'x')), { code: '23503', constraint: 'review_missing' });
    assert.deepEqual(await refusalOf(() => reply(ids.contractor, id, '   ')), { code: '22023', constraint: 'reply_required' });
    const at = (await reply(ids.contractor, id, '  شكرًا لك، سعدت بالعمل معك  ')).rows[0].at;
    const r = (await db.query('SELECT reply, replied_at FROM reviews WHERE id = $1', [id])).rows[0];
    assert.equal(r.reply, 'شكرًا لك، سعدت بالعمل معك'); assert.ok(r.replied_at); assert.equal(new Date(at).toISOString(), new Date(r.replied_at).toISOString());
    // The tap opens THIS review, its reply under it, on the rated person's ratings page (0460: `opens` 'ratingGiven' with the
    // review's id; it was the replier's contractor page, `worker` with their id).
    assert.deepEqual((await told(ids.customer, 'newComment')).map((x) => [x.title, x.body, x.target_type, x.target_id, x.opens]), [['رد على تقييمك', `${NAMES.contractor}: شكرًا لك، سعدت بالعمل معك`, null, id, 'ratingGiven']]);
    assert.deepEqual(await refusalOf(() => reply(ids.contractor, id, 'ورد آخر')), { code: '23505', constraint: 'reply_once' });
    assert.equal((await told(ids.customer, 'newComment')).length, 1);
  });
  test('the loader writes and replies and tells nobody', async () => {
    const req = await hired();
    const id = (await asEtl(ids.customer, 'SELECT review_write($1, $2, 5, $3) AS id', [ids.contractor, req, 'legacy-shaped'])).rows[0].id;
    await asEtl(ids.contractor, 'SELECT review_reply($1, $2)', [id, 'رد']);
    assert.equal((await told(ids.contractor, 'newRating')).length + (await told(ids.customer, 'newComment')).length, 0);
  });
});
