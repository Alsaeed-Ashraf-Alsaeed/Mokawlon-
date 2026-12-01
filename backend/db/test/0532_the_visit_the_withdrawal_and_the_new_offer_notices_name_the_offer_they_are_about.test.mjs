// منصة مقاولون — offrw S2: the visit, the withdrawal and the new-offer notices say which offer they are about (`notifications.application_id`; the plan: .git/mokawlon-2a/offrw-plan/small/PLAN.md, section 7).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every write goes through the doors as the app role, signed in, in a transaction of its own (the way production makes it: an offer is filed by the app role's INSERT and then the door, as core files one), and the
// notices are read in the RECEIVER's `notifications` after it (never an ETL write, where every notice is skipped by design and a «tells nobody» or «says this» assertion stays green for the wrong reason). The loader
// is the control, paired with the app write that proves the notice. The words and the other columns are spelled out whole in this file, never built from the migration's pieces: a restated body that drifted would
// otherwise be read back as the answer. A SECOND offer stands on every project, so «the offer's id» cannot be mistaken for the project's or for the rival's.
//
//   AV   application_visit: a proposal, a confirmation and a decline, by each side: the OTHER side's notice carries the offer's id; the mover is told nothing; the rival is told nothing.
//   AW   application_withdraw: the customer's notice carries the offer's id, with and without a live visit; the refusals and a deleted project tell nobody.
//   AF   quote_filed_tells_customer: the customer's «عرض جديد على طلبك» carries the offer's id, with and without a price; the second call tells nobody and writes nothing.
//   AB   the bytes: every other column of each notice is what 0521 and 0308 wrote (title, body, type, target, actor, by_system, opens).
//   AC   the app reads it: the customer's inbox as core serves it names the offer on each of the three notices.
//   AE   the loader's call of each door writes no notice (the control; each is paired with the app write above).
//   F    the three functions: one overload each, owner, SECURITY DEFINER, search_path, the app alone may execute, the comment is the one the last migration left, and the body is the previous definition with
//        exactly the two edits (found by name, so a later restatement moves the installed-body check and not this file).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myNotifications } from '../../core/src/notifications.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `s2off-${process.pid}-`;
let db, app, n = 0;
const session = {};

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** The loader's own call of a door: ETL mode with an account signed in. */
const etlAs = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [who]); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who, session[who] ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const asQueryer = (c) => ({ query: async (sql, params = []) => ({ rows: (await c.query(sql, [...params])).rows }) });
/** The inbox as the app reads it: one transaction of `who`, core's own reader. */
const readAsApp = async (who) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return (await myNotifications(asQueryer(app), { limit: 50 })).items;
  } finally { await app.query('ROLLBACK'); }
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE (scope = 'visit' AND split_part(key, ':', 2) IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine})))
        OR (scope = 'quote_withdraw' AND key IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine})))`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------------
const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;
const CONTRACTOR_NAME = 'مؤسسة البناء الحديث';
const project = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`,
  [customer, `${TAG}${++n}`])).rows[0].id;
const offer = async (req, contractor, price = 150000) => (await db.query(
  `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on) VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, $4, $5) RETURNING id`,
  [req, contractor, price, price > 0 ? await day(10) : null, price > 0 ? await day(40) : null])).rows[0].id;
/** A customer, a contractor, an open project, the contractor's pending offer `q`, and a RIVAL's pending offer `rq` on the same project (told nothing in any case below). */
async function talk(o = {}) {
  const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME), rival = await mk('مقاول منافس');
  const req = await project(customer);
  const q = await offer(req, contractor, o.price ?? 150000), rq = await offer(req, rival, 120000);
  return { customer, contractor, rival, req, q, rq };
}
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const DAY = 86400e3;
const VISIT = 'SELECT application_visit($1, $2::visit_status, $3::timestamptz) AS v';
const visit = (who, t, status, at = null) => asApp(who, VISIT, [t.q, status, at]).then((r) => r.rows[0].v);
const plantVisit = (t, s, by, at = iso(3 * DAY)) => inEtl('UPDATE applications SET visit_status = $2::visit_status, visit_at = $3::timestamptz, visit_proposed_by = $4 WHERE id = $1', [t.q, s, at, by]);
const inbox = async (who) => (await db.query(
  `SELECT title, body, type::text AS type, target_type::text AS target_type, target_id, actor_id, by_system, application_id, opens::text AS opens
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;
const label = async (at) => (await db.query('SELECT visit_moment_label($1::timestamptz) AS l', [at])).rows[0].l;
/** An offer filed as core files one: the app role's INSERT, then the door, in ONE transaction. */
const file = (who, req, price) => asApp(who, 'WITH a AS (INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, app_account_id(), $2) RETURNING id) SELECT id, quote_filed_tells_customer(id) AS told FROM a', [req, price])
  .then((r) => r.rows[0]);

/** After one move: the receiver holds exactly ONE new notice and it names the offer; the mover and the rival hold none. */
async function oneNotice(t, receiver, before) {
  const rows = await inbox(receiver);
  assert.equal(rows.length, before + 1, 'exactly one notice reached the receiver');
  const row = rows[rows.length - 1];
  assert.equal(row.application_id, t.q, 'it names the OFFER');
  assert.notEqual(row.application_id, t.req, 'not the project');
  assert.notEqual(row.application_id, t.rq, 'not the rival\'s offer');
  assert.equal(row.target_type, 'request'); assert.equal(row.target_id, t.req, 'target_id stays the PROJECT, as every client opens it');
  assert.equal(row.by_system, false);
  assert.equal(row.type, 'applicationUpdate');
  assert.equal((await inbox(t.rival)).length, 0, 'the rival is told nothing');
  return row;
}

const T_PROPOSED = 'طلب معاينة للموقع', T_CONFIRMED = 'تم تأكيد موعد المعاينة', T_DECLINED = 'تعذر موعد المعاينة';
const B_DECLINED = (who) => `اعتذار من ${who} عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر`;
const CUSTOMER_TO_CONTRACTOR = 'سالم';            // the customer is named to a contractor by his FIRST name (0521, Q12): «سالم الحربي» is «سالم»

describe('AV the visit door: the other side\'s notice names the offer', () => {
  test('AV-1: the contractor proposes: the CUSTOMER reads the proposal, and it names the offer', async () => {
    const t = await talk(), at = iso(3 * DAY);
    await visit(t.contractor, t, 'proposed', at);
    const row = await oneNotice(t, t.customer, 0);
    assert.equal(row.title, T_PROPOSED);
    assert.equal(row.body, `موعد المعاينة المقترح من ${CONTRACTOR_NAME}: ${await label(at)}`);
    assert.equal(row.actor_id, t.contractor);
    assert.equal((await inbox(t.contractor)).length, 0, 'the mover is told nothing');
  });

  test('AV-2: the customer confirms the contractor\'s proposal: the CONTRACTOR reads the confirmation, and it names the offer', async () => {
    const t = await talk(), at = iso(3 * DAY);
    await visit(t.contractor, t, 'proposed', at);
    await visit(t.customer, t, 'confirmed');
    const row = await oneNotice(t, t.contractor, 0);
    assert.equal(row.title, T_CONFIRMED);
    assert.equal(row.body, `تأكيد من ${CUSTOMER_TO_CONTRACTOR} لموعد المعاينة: ${await label(at)}`);
    assert.equal(row.actor_id, t.customer);
    assert.equal((await inbox(t.customer)).length, 1, 'the customer holds only the proposal he answered');
  });

  test('AV-3: the customer declines the contractor\'s proposal: the CONTRACTOR reads the decline, and it names the offer', async () => {
    const t = await talk();
    await visit(t.contractor, t, 'proposed', iso(3 * DAY));
    await visit(t.customer, t, 'declined');
    const row = await oneNotice(t, t.contractor, 0);
    assert.equal(row.title, T_DECLINED);
    assert.equal(row.body, B_DECLINED(CUSTOMER_TO_CONTRACTOR));
    assert.equal(row.actor_id, t.customer);
  });

  test('AV-4: the customer proposes: the CONTRACTOR reads the proposal, and it names the offer', async () => {
    const t = await talk(), at = iso(2 * DAY);
    await visit(t.customer, t, 'proposed', at);
    const row = await oneNotice(t, t.contractor, 0);
    assert.equal(row.title, T_PROPOSED);
    assert.equal(row.body, `موعد المعاينة المقترح من ${CUSTOMER_TO_CONTRACTOR}: ${await label(at)}`);
    assert.equal(row.actor_id, t.customer);
    assert.equal((await inbox(t.customer)).length, 0, 'the mover is told nothing');
  });

  test('AV-5: the contractor confirms the customer\'s proposal: the CUSTOMER reads the confirmation, and it names the offer', async () => {
    const t = await talk(), at = iso(2 * DAY);
    await visit(t.customer, t, 'proposed', at);
    await visit(t.contractor, t, 'confirmed');
    const row = await oneNotice(t, t.customer, 0);
    assert.equal(row.title, T_CONFIRMED);
    assert.equal(row.body, `تأكيد من ${CONTRACTOR_NAME} لموعد المعاينة: ${await label(at)}`);
    assert.equal(row.actor_id, t.contractor);
  });

  test('AV-6: the contractor declines the customer\'s proposal: the CUSTOMER reads the decline, and it names the offer', async () => {
    const t = await talk();
    await visit(t.customer, t, 'proposed', iso(2 * DAY));
    await visit(t.contractor, t, 'declined');
    const row = await oneNotice(t, t.customer, 0);
    assert.equal(row.title, T_DECLINED);
    assert.equal(row.body, B_DECLINED(CONTRACTOR_NAME));
    assert.equal(row.actor_id, t.contractor);
  });

  test('AV-7 (the offer, not the project, on a SECOND offer too): the rival\'s own visit names the rival\'s offer, and the first offer\'s notices still name the first', async () => {
    const t = await talk();
    await visit(t.contractor, t, 'proposed', iso(3 * DAY));
    await asApp(t.rival, VISIT, [t.rq, 'proposed', iso(4 * DAY)]);
    const rows = await inbox(t.customer);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((r) => r.application_id), [t.q, t.rq], 'each notice names ITS offer, in the order written');
  });

  test('AV-8 (DENIAL): a refused move writes nothing and tells nobody, whoever it was', async () => {
    const t = await talk();
    assert.deepEqual(await refusal(() => visit(t.rival, t, 'proposed', iso(3 * DAY))), { code: '23503', constraint: 'quote_is_yours' }, 'a stranger to the offer');
    assert.deepEqual(await refusal(() => visit(t.customer, t, 'confirmed')), { code: '23514', constraint: 'visit_proposed' }, 'nothing to answer');
    assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length, (await inbox(t.rival)).length], [0, 0, 0]);
  });
});

describe('AW the withdrawal door: the customer\'s notice names the offer', () => {
  test('AW-1: the contractor withdraws his pending offer: the CUSTOMER reads «تم سحب أحد العروض», and it names the offer', async () => {
    const t = await talk();
    await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    const row = await oneNotice(t, t.customer, 0);
    assert.equal(row.title, 'تم سحب أحد العروض');
    assert.equal(row.body, `تم سحب عرض ${CONTRACTOR_NAME} على طلبك`);
    assert.equal(row.actor_id, t.contractor);
    assert.equal((await inbox(t.contractor)).length, 0, 'the contractor who acted is told nothing');
  });

  test('AW-2: a withdrawal that ends a live visit says so in the same notice, and the same notice names the offer', async () => {
    const t = await talk();
    await plantVisit(t, 'confirmed', t.contractor);
    await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    const row = await oneNotice(t, t.customer, 0);
    assert.equal(row.body, `تم سحب عرض ${CONTRACTOR_NAME} على طلبك وأُلغيت المعاينة`);
    assert.equal((await db.query('SELECT visit_status::text AS s FROM applications WHERE id = $1', [t.q])).rows[0].s, 'none');
  });

  test('AW-3 (DENIAL): a refused withdrawal (another contractor\'s offer, a decided one) writes nothing and tells nobody', async () => {
    const t = await talk();
    assert.deepEqual(await refusal(() => asApp(t.rival, 'SELECT application_withdraw($1)', [t.q])), { code: '23503', constraint: 'quote_is_yours' });
    await asApp(t.customer, "SELECT application_decide($1, 'rejected')", [t.q]);               // the customer turns the offer down: the CONTRACTOR is told, once
    const told = (await inbox(t.contractor)).length;
    assert.deepEqual(await refusal(() => asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q])), { code: '23514', constraint: 'quote_undecided' });
    assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length, (await inbox(t.rival)).length], [0, told, 0], 'the refusal wrote nothing and told nobody');
  });

  test('AW-4 (DENIAL, the set told is unchanged): the customer of a deleted project is told nothing of a withdrawal', async () => {
    const t = await talk();
    await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [t.req]);
    await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [t.q])).rows[0].s, 'withdrawn', 'the withdrawal happened');
    assert.equal((await inbox(t.customer)).length, 0, 'a deleted project\'s customer is not told');
  });
});

describe('AF the filing door: the customer\'s «عرض جديد على طلبك» names the offer', () => {
  test('AF-1: a filed offer WITH a price: the CUSTOMER reads the price, and the notice names the offer', async () => {
    const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME), rival = await mk('مقاول منافس');
    const req = await project(customer);
    const rq = await offer(req, rival);                                           // a rival's offer stands first, so a notice naming «the latest offer on the project» would name the wrong one
    const { id: q, told } = await file(contractor, req, 420000);
    assert.equal(told, 1);
    const rows = await inbox(customer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].title, 'عرض جديد على طلبك');
    assert.equal(rows[0].body, `${CONTRACTOR_NAME} قدّم عرضًا بـ 420,000 ريال على طلبك`);
    assert.equal(rows[0].type, 'serviceRequested');
    assert.equal(rows[0].application_id, q); assert.notEqual(rows[0].application_id, rq); assert.notEqual(rows[0].application_id, req);
    assert.equal(rows[0].target_type, 'request'); assert.equal(rows[0].target_id, req);
    assert.equal(rows[0].actor_id, contractor); assert.equal(rows[0].by_system, false);
    assert.equal((await inbox(contractor)).length, 0, 'the contractor who filed is told nothing');
    assert.equal((await inbox(rival)).length, 0);
  });

  test('AF-2: a filed offer with NO price: the invitation to look, and the notice names the offer', async () => {
    const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME);
    const req = await project(customer);
    const { id: q, told } = await file(contractor, req, 0);
    assert.equal(told, 1);
    const rows = await inbox(customer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].body, `${CONTRACTOR_NAME} قدّم عرضًا على طلبك، اطّلع عليه الآن`);
    assert.equal(rows[0].application_id, q);
  });

  test('AF-3 (DENIAL, once for ever): the second call tells nobody and writes nothing, and the first notice still names the offer', async () => {
    const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME);
    const req = await project(customer);
    const { id: q } = await file(contractor, req, 90000);
    const again = (await asApp(contractor, 'SELECT quote_filed_tells_customer($1) AS told', [q])).rows[0].told;
    assert.equal(again, 0, 'the offer remembers it was told (0308)');
    const rows = await inbox(customer);
    assert.equal(rows.length, 1, 'nothing new was written');
    assert.equal(rows[0].application_id, q);
  });

  test('AF-4 (DENIAL): the door tells nobody of an offer on a deleted project, and a stranger\'s call is refused; a contractor\'s own project takes no offer at all', async () => {
    const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME);
    const own = await project(contractor);
    await assert.rejects(file(contractor, own, 1000), /a contractor cannot quote on their own project/);
    assert.equal((await inbox(contractor)).length, 0);
    const gone = await project(customer), g = await offer(gone, contractor);
    await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
    assert.equal((await asApp(contractor, 'SELECT quote_filed_tells_customer($1) AS told', [g])).rows[0].told, 0, 'a deleted project: nobody told');
    assert.equal((await inbox(customer)).length, 0);
    const q = await offer(await project(customer), contractor);
    const stranger = await mk('غريب', false);
    assert.deepEqual(await refusal(() => asApp(stranger, 'SELECT quote_filed_tells_customer($1)', [q])), { code: '23503', constraint: 'quote_is_yours' });
    assert.equal((await inbox(customer)).length, 0);
  });
});

describe('AB the bytes: nothing but the offer\'s id was added', () => {
  test('AB: the three notices read exactly as 0521 and 0308 wrote them (every other column, and the whole row\'s shape)', async () => {
    const t = await talk(), at = iso(3 * DAY);
    await visit(t.contractor, t, 'proposed', at);
    await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME);
    const req = await project(customer);
    const { id: fq } = await file(contractor, req, 150000);
    const [proposed, withdrawn] = await inbox(t.customer);
    const [filed] = await inbox(customer);
    // the WHOLE row, key for key: `opens` is NULL on all three (a visit, a withdrawal and a filing open the project by `target_id`, as before)
    assert.deepEqual(proposed, {
      title: T_PROPOSED, body: `موعد المعاينة المقترح من ${CONTRACTOR_NAME}: ${await label(at)}`, type: 'applicationUpdate', target_type: 'request', target_id: t.req,
      actor_id: t.contractor, by_system: false, application_id: t.q, opens: null });
    assert.deepEqual(withdrawn, {
      title: 'تم سحب أحد العروض', body: `تم سحب عرض ${CONTRACTOR_NAME} على طلبك وأُلغيت المعاينة`, type: 'applicationUpdate', target_type: 'request', target_id: t.req,
      actor_id: t.contractor, by_system: false, application_id: t.q, opens: null });
    assert.deepEqual(filed, {
      title: 'عرض جديد على طلبك', body: `${CONTRACTOR_NAME} قدّم عرضًا بـ 150,000 ريال على طلبك`, type: 'serviceRequested', target_type: 'request', target_id: req,
      actor_id: contractor, by_system: false, application_id: fq, opens: null });
  });
});

describe('AC the app reads it', () => {
  test('AC: the customer\'s inbox as core serves it names the offer on the visit, the withdrawal and the filing notices', async () => {
    const t = await talk();
    await visit(t.contractor, t, 'proposed', iso(3 * DAY));
    await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    const items = await readAsApp(t.customer);
    const visitItem = items.find((x) => x.title === T_PROPOSED), withdrawItem = items.find((x) => x.title === 'تم سحب أحد العروض');
    assert.equal(visitItem?.applicationId, t.q); assert.equal(withdrawItem?.applicationId, t.q);
    assert.equal(visitItem?.targetId, t.req);
    const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME);
    const req = await project(customer);
    const { id: q } = await file(contractor, req, 150000);
    const filed = (await readAsApp(customer)).find((x) => x.title === 'عرض جديد على طلبك');
    assert.equal(filed?.applicationId, q); assert.equal(filed?.targetId, req);
  });
});

describe('AE the loader tells nobody (the control; each is paired with the app write above)', () => {
  test('AE: the loader\'s call of the visit door, the withdrawal door and the filing door writes no notice, and the offer is still moved where the loader moves it', async () => {
    const t = await talk();
    await etlAs(t.contractor, VISIT, [t.q, 'proposed', iso(3 * DAY)]);
    assert.equal((await db.query('SELECT visit_status::text AS s FROM applications WHERE id = $1', [t.q])).rows[0].s, 'proposed', 'the loader moved the visit');
    await etlAs(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [t.q])).rows[0].s, 'withdrawn', 'and withdrew the offer');
    const customer = await mk('سالم الحربي', false), contractor = await mk(CONTRACTOR_NAME);
    const req = await project(customer);
    const q = await offer(req, contractor);
    const told = (await etlAs(contractor, 'SELECT quote_filed_tells_customer($1) AS told', [q])).rows[0].told;
    assert.equal(told, 0, 'the loader\'s call announces nothing');
    assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length, (await inbox(customer)).length], [0, 0, 0], 'ETL mode: every notice is skipped by design');
  });
});

// ---- F: the functions -------------------------------------------------------------------------------------------------------------------
const MIGRATIONS = new URL('../migrations/', import.meta.url);
const FILES = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
const ME = FILES.find((f) => f.endsWith('_the_visit_the_withdrawal_and_the_new_offer_notices_name_the_offer_they_are_about.sql'));
const textOf = (f) => readFileSync(new URL(f, MIGRATIONS), 'utf8');
/** The body of the LAST `CREATE [OR REPLACE] FUNCTION [public.]name(` in a file, or null. */
function bodyOf(file, name) {
  const src = textOf(file), re = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'g');
  let at = -1, m;
  while ((m = re.exec(src))) at = m.index;
  if (at < 0) return null;
  const open = /\bAS\s+(\$[A-Za-z_]*\$)/g; open.lastIndex = at;
  const o = open.exec(src), start = o.index + o[0].length;
  return src.slice(start, src.indexOf(o[1], start));
}
const definers = (name) => FILES.filter((f) => bodyOf(f, name) !== null);
/** The text of the last `COMMENT ON FUNCTION name(...) IS '...'` in any migration, or null. */
function lastComment(name) {
  let found = null;
  for (const f of FILES) {
    // adjacent literals concatenate in SQL: 'a' 'b' is «ab»
    const re = new RegExp(`COMMENT ON FUNCTION (?:public\\.)?${name}\\([^)]*\\) IS\\s*((?:'(?:[^']|'')*'\\s*)+);`, 'g'); let m;
    while ((m = re.exec(textOf(f)))) found = [...m[1].matchAll(/'((?:[^']|'')*)'/g)].map((x) => x[1].replaceAll("''", "'")).join('');
  }
  return found;
}
const once = (s, from, to) => { const p = s.split(from); assert.equal(p.length, 2, `expected exactly one «${from.slice(0, 60)}…» in the previous body, found ${p.length - 1}`); return p.join(to); };
const COLS_OLD = 'INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)';
const COLS_NEW = 'INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system, application_id)';
/** The previous body with the migration's two declared edits, spelled here. */
const EDITS = {
  application_visit: (b) => once(once(b, COLS_OLD, COLS_NEW), "'request', r.id, me, false);\n  RETURN p_status;", "'request', r.id, me, false, a.id);\n  RETURN p_status;"),
  application_withdraw: (b) => once(once(b, COLS_OLD, COLS_NEW), "'request', a.request_id, a.contractor_id, false\n    FROM requests r JOIN accounts c", "'request', a.request_id, a.contractor_id, false, a.id\n    FROM requests r JOIN accounts c"),
  quote_filed_tells_customer: (b) => once(once(b, COLS_OLD, COLS_NEW), "'request', a.request_id, me, false\n    FROM requests r\n   WHERE", "'request', a.request_id, me, false, a.id\n    FROM requests r\n   WHERE"),
};
const SIGS = { application_visit: 'application_visit(uuid,visit_status,timestamptz)', application_withdraw: 'application_withdraw(uuid)', quote_filed_tells_customer: 'quote_filed_tells_customer(uuid)' };

describe('F the three functions are the previous definitions with the offer\'s id added, and nothing else', () => {
  test('F-1: the migration is found by name, defines exactly these three functions and the grants, and nothing else', () => {
    assert.ok(ME, 'the migration file is there');
    const src = textOf(ME);
    assert.deepEqual([...src.matchAll(/^CREATE OR REPLACE FUNCTION (?:public\.)?([a-z_]+)\(/gm)].map((m) => m[1]), Object.keys(EDITS));
    const stray = src.split('\n').filter((l) => /^(ALTER|DROP|CREATE (?!OR REPLACE FUNCTION)|COMMENT|INSERT|UPDATE|DELETE|TRUNCATE)\b/.test(l));
    assert.deepEqual(stray, [], 'no table, column, index, trigger, comment or data statement at the top level');
    assert.equal((src.match(/^REVOKE ALL ON FUNCTION /gm) ?? []).length, 3);
    assert.equal((src.match(/^GRANT EXECUTE ON FUNCTION [a-z_]+\([^)]*\) TO mokawlon_app;$/gm) ?? []).length, 3);
    assert.ok(!/COMMENT ON/.test(src), 'no COMMENT is restated (they survive CREATE OR REPLACE; 0452 and 0437 pin comments)');
  });

  for (const name of Object.keys(EDITS)) {
    test(`F-2 ${name}: this migration's body is the previous definition with exactly the two edits, and the live body is the last migration's`, async () => {
      const mineBody = bodyOf(ME, name), before = definers(name).filter((f) => f < ME);
      assert.ok(mineBody, 'the migration defines it');
      assert.ok(before.length > 0, 'there is a previous definition');
      const previous = bodyOf(before[before.length - 1], name);
      assert.ok(!previous.includes('application_id'), 'the previous definition does not name the column');
      assert.equal(mineBody, EDITS[name](previous), 'the restated body differs from the previous only by the declared edits');
      assert.equal((mineBody.match(/application_id/g) ?? []).length, 1, 'the column is named once');
      const all = definers(name), last = all[all.length - 1];
      const live = (await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [name])).rows;
      assert.equal(live.length, 1, 'ONE overload');
      assert.equal(live[0].prosrc, bodyOf(last, name), 'the installed body is the last migration\'s');
    });

    test(`F-3 ${name}: owner, SECURITY DEFINER, search_path, the app alone may execute, and the comment is the one the last migration left`, async () => {
      const p = (await db.query(
        `SELECT pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig, p.proacl::text AS acl, p.provolatile::text AS vol, l.lanname, p.oid::regprocedure::text AS sig,
                obj_description(p.oid, 'pg_proc') AS comment,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS pub
           FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.proname = $1`, [name])).rows;
      assert.equal(p.length, 1);
      assert.equal(p[0].owner, 'mokawlon_owner'); assert.equal(p[0].prosecdef, true); assert.deepEqual(p[0].proconfig, ['search_path=public']);
      assert.equal(p[0].vol, 'v'); assert.equal(p[0].lanname, 'plpgsql');
      assert.equal(p[0].sig.replace('timestamp with time zone', 'timestamptz').replaceAll(', ', ','), SIGS[name]);
      assert.equal(p[0].acl, '{mokawlon_owner=X/mokawlon_owner,mokawlon_app=X/mokawlon_owner}', 'the owner and the app, and nobody else');
      assert.deepEqual([p[0].app, p[0].worker, p[0].ro, p[0].pub], [true, false, false, false]);
      assert.equal(p[0].comment, lastComment(name), 'the comment is the last COMMENT ON a migration wrote');
    });
  }
});
