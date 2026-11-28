// منصة مقاولون — 0521: the visit loop and its meter, the six closings that end a visit and say so in the notice already sent, the hire of a suspended contractor, the hire that names the
// offer's steps it read, the customer's first name in every notice that names him, and notices with no verb that must agree with a name (offrw B7, the owner, 23 Nov 2026).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every move through the doors as the app role, signed in, in a transaction of its own; ETL controls; the notices are read in the RECEIVER's inbox after a write made the way production makes
// it (never an ETL write, where every notice is skipped by design and a «tells nobody» assertion stays green for the wrong reason).
//
//   VL-OPEN       DB-VISIT-OPEN: a proposal and a confirmation are refused on a project that takes no visit; a decline passes.
//   VL-BLOCK      DB-VISIT-BLOCK: refused for a blocked pair, both directions; a decline passes.
//   VL-WAITING    a proposer proposes again only after an answer or once the proposal expired; the other side's counter and a no-owner (loaded) proposal pass.
//   VL-EXPIRED    DB-VISIT-EXPIRED: a confirmation after the moment is `visit_in_past`; a decline passes; the loader is not asked.
//   VL-METER      DB-VISIT-METER: four proposals an hour per SIDE and quote; a refusal charges nothing; an answer and a decline are never metered; two callers, two keys.
//   VL-ORDER      DB-VISIT-ORDER: the order of the refusals, one row each.
//   VE            DB-VISIT-ENDS: a refusal, a withdrawal, a closed project, a deleted one, a cancelled one and a block each end the visit and say so in the one notice; controls.
//   FN            DB-FN-*: the customer is named by his first name in the seven functions; the contractor by his name; «العميل» for an unsafe name; the words pinned, verb-free.
//   DC            the hire: contractor_away, offer_moved (seenChanges), the order of its refusals; one function, its grants.
//   G             the restated functions keep their grants.
//   LEG           DB-LEGACY-ETL part 4: a visit as the loader writes it, through every door.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p521-${process.pid}-`;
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
const named = (code, constraint) => ({ code, constraint });

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE (scope = 'visit' AND key ~ '^(contractor|customer):') OR (scope = 'quote_withdraw' AND key IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine})))
        OR (scope = 'request_flip' AND key IN (SELECT id::text FROM requests WHERE customer_id IN (${mine})))`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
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
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const mk = async (name, contractor = true, canary = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, $3) RETURNING id',
    [`${TAG}${++n}`, name, canary])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;
const CONTRACTOR_NAME = 'مؤسسة البناء الحديث';
/** A customer, a contractor, an open project (published) and the contractor's pending offer (150,000, the period day 10..40). o.customerName, o.price (0 for a priceless offer), o.contractorName. */
async function talk(o = {}) {
  const customer = await mk(o.customerName ?? 'سالم الحربي', false), contractor = await mk(o.contractorName ?? CONTRACTOR_NAME);
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
  const price = o.price ?? 150000;
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on) VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, $4, $5) RETURNING id`,
    [req, contractor, price, price > 0 ? await day(10) : null, price > 0 ? await day(40) : null])).rows[0].id;
  return { customer, contractor, req, q };
}
/** Another contractor's offer on the same project. */
async function rival(t) {
  const contractor = await mk('مقاول منافس');
  const q = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض منافس بسعر أقل', 120000) RETURNING id", [t.req, contractor])).rows[0].id;
  return { contractor, q };
}
const hire = (t) => asApp(t.customer, "SELECT application_decide($1, 'approved') AS v", [t.q]);
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const DAY = 86400e3;
const VISIT = 'SELECT application_visit($1, $2::visit_status, $3::timestamptz) AS v';
const visit = (who, t, status, at = null) => asApp(who, VISIT, [t.q, status, at]).then((r) => r.rows[0].v);
const visitRefused = (who, t, status, at = null) => refusal(() => asApp(who, VISIT, [t.q, status, at]));
const propose = (who, t, at = iso(3 * DAY)) => visit(who, t, 'proposed', at);
const visitOf = async (q) => (await db.query("SELECT visit_status::text AS s, visit_at, visit_proposed_by AS by FROM applications WHERE id = $1", [q])).rows[0];
/** A visit as the loader writes it, or as a past state left it: written as the owner in ETL mode, so nothing is told. */
const plant = (t, s, by, at = iso(3 * DAY)) => inEtl("UPDATE applications SET visit_status = $2::visit_status, visit_at = $3::timestamptz, visit_proposed_by = $4 WHERE id = $1", [t.q, s, at, by]);
const inbox = async (who) => (await db.query('SELECT title, body, actor_id, target_type::text AS target_type, target_id, application_id, opens::text AS opens, by_system FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;
const countOf = async (who) => (await inbox(who)).length;
const meterOf = async (key) => (await db.query("SELECT day_count FROM rate_limits WHERE scope = 'visit' AND key = $1", [key])).rows[0]?.day_count ?? 0;
const CLAUSE = 'وأُلغيت المعاينة';
const VERBS = ['يقترح', 'وافق', 'لم يوافق', 'أكد', 'ألغى', 'حذف', 'سحب', 'حدّد', 'اعتذر', 'اختار', 'دعاك', 'أغلق', 'أعاد', 'عدّل'];
const verbNextToName = (body, name) => VERBS.some((v) => body.includes(`${v} ${name}`) || body.includes(`${name} ${v}`));
const label = async (at) => (await db.query('SELECT visit_moment_label($1::timestamptz) AS l', [at])).rows[0].l;

describe('0521 VL the visit loop', () => {
  test('VL-OPEN (DB-VISIT-OPEN): a proposal and a confirmation are refused on a project that takes no visit, by either side; a decline passes', async () => {
    const states = [
      ['closed', "UPDATE requests SET status = 'closed' WHERE id = $1"],
      ['completed', "UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1"],
      ['deleted', 'UPDATE requests SET deleted_at = now() WHERE id = $1'],
      ['hidden from its customer', 'UPDATE requests SET owner_visible = false WHERE id = $1'],
      ['under way with a pending offer', "UPDATE requests SET status = 'inProgress' WHERE id = $1"],
    ];
    for (const [name, sql] of states) {
      const t = await talk();
      await plant(t, 'proposed', t.customer);                                     // an open proposal of the customer's, planted: nothing tells anybody
      await inEtl(sql, [t.req]);
      const before = await visitOf(t.q), told = [await countOf(t.customer), await countOf(t.contractor)];
      assert.deepEqual(await visitRefused(t.contractor, t, 'proposed', iso(2 * DAY)), named('23514', 'project_open'), `a proposal on a project ${name}`);
      assert.deepEqual(await visitRefused(t.customer, t, 'proposed', iso(2 * DAY)), named('23514', 'project_open'), `a proposal by the customer on a project ${name}`);
      assert.deepEqual(await visitRefused(t.contractor, t, 'confirmed'), named('23514', 'project_open'), `a confirmation on a project ${name}`);
      assert.deepEqual(await visitOf(t.q), before, `${name}: a refusal wrote nothing`);
      assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], told, `${name}: a refusal told nobody`);
      assert.equal(await visit(t.contractor, t, 'declined'), 'declined', `${name}: a decline always passes`);
      assert.equal((await visitOf(t.q)).s, 'declined');
      assert.equal(await countOf(t.customer), told[0] + 1, `${name}: and the decline tells the proposer`);
    }
    // controls: a pending offer in an open project, and the hired offer in a project under way, are arranged.
    const open = await talk();
    assert.equal(await propose(open.contractor, open), 'proposed');
    const hired = await talk(); await hire(hired);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [hired.req])).rows[0].s, 'inProgress');
    assert.equal(await propose(hired.customer, hired), 'proposed', 'the hired offer of a project under way');
    assert.equal(await visit(hired.contractor, hired, 'confirmed'), 'confirmed');
    // and the hired offer of a project that was completed or cancelled takes none.
    for (const status of ['completed', 'closed']) {
      const h = await talk(); await hire(h);
      await inEtl("UPDATE requests SET status = $2::request_status, completed_at = CASE WHEN $2 = 'completed' THEN now() END WHERE id = $1", [h.req, status]);
      assert.deepEqual(await visitRefused(h.customer, h, 'proposed', iso(2 * DAY)), named('23514', 'project_open'), `a hired offer of a ${status} project`);
    }
  });

  test('VL-BLOCK (DB-VISIT-BLOCK): a proposal and a confirmation are refused for a blocked pair, whoever blocked; a decline passes', async () => {
    for (const blocker of ['customer', 'contractor']) {
      const t = await talk();
      await plant(t, 'proposed', t.customer);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t[blocker], t[blocker === 'customer' ? 'contractor' : 'customer']]);   // ETL: the trigger ends nothing, so the proposal is still open
      const before = await visitOf(t.q), told = [await countOf(t.customer), await countOf(t.contractor)];
      assert.deepEqual(await visitRefused(t.contractor, t, 'proposed', iso(2 * DAY)), named('23514', 'visit_blocked'), `${blocker} blocked: a proposal`);
      assert.deepEqual(await visitRefused(t.customer, t, 'proposed', iso(2 * DAY)), named('23514', 'visit_blocked'), `${blocker} blocked: a proposal by the other`);
      assert.deepEqual(await visitRefused(t.contractor, t, 'confirmed'), named('23514', 'visit_blocked'), `${blocker} blocked: a confirmation`);
      assert.deepEqual(await visitOf(t.q), before); assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], told);
      assert.equal(await visit(t.contractor, t, 'declined'), 'declined', `${blocker} blocked: a decline passes`);
    }
  });

  test('VL-WAITING: a proposer proposes again only after an answer, or once the proposal expired; the other side may counter; a proposal nobody owns is proposed afresh by either', async () => {
    const t = await talk();
    await propose(t.contractor, t);
    const first = await visitOf(t.q), told = await countOf(t.customer), meter = await meterOf(`contractor:${t.q}`);
    assert.deepEqual(await visitRefused(t.contractor, t, 'proposed', iso(5 * DAY)), named('23514', 'visit_waiting'), 'my own proposal still waits');
    assert.deepEqual(await visitOf(t.q), first, 'nothing moved'); assert.equal(await countOf(t.customer), told, 'nobody was told');
    assert.equal(await meterOf(`contractor:${t.q}`), meter, 'and a refusal charged nothing');
    // the other side counters: its proposal replaces mine, and the notice says whose it is
    assert.equal(await propose(t.customer, t, iso(4 * DAY)), 'proposed');
    assert.equal((await visitOf(t.q)).by, t.customer);
    // and now the contractor, whose proposal was replaced, may propose (it is the customer's that waits)
    assert.equal(await propose(t.contractor, t, iso(5 * DAY)), 'proposed');
    // after an answer: confirmed (the customer's own turn is then free too)
    await visit(t.customer, t, 'confirmed');
    assert.equal(await propose(t.contractor, t, iso(6 * DAY)), 'proposed', 'after an answer (confirmed)');
    // after an answer: declined
    const u = await talk();
    await propose(u.contractor, u, iso(2 * DAY)); await visit(u.customer, u, 'declined');
    assert.equal(await propose(u.contractor, u, iso(3 * DAY)), 'proposed', 'after an answer (declined)');
    // once the proposal has expired, and the same for the customer
    const v = await talk();
    await propose(v.contractor, v, iso(2 * DAY));
    await inEtl("UPDATE applications SET visit_at = now() - interval '1 hour' WHERE id = $1", [v.q]);
    assert.equal(await propose(v.contractor, v, iso(8 * DAY)), 'proposed', 'once it expired');
    assert.deepEqual(await visitRefused(v.contractor, v, 'proposed', iso(9 * DAY)), named('23514', 'visit_waiting'), 'the fresh one waits again');
    await visit(v.customer, v, 'declined');
    assert.equal(await propose(v.customer, v, iso(9 * DAY)), 'proposed');
    assert.deepEqual(await visitRefused(v.customer, v, 'proposed', iso(10 * DAY)), named('23514', 'visit_waiting'), 'the customer\'s own proposal waits too');
    // a proposal with no owner on record (the loader's) is nobody's: either side proposes afresh
    const w = await talk();
    await plant(w, 'proposed', null);
    assert.equal(await propose(w.customer, w, iso(2 * DAY)), 'proposed');
    await plant(w, 'proposed', null);
    assert.equal(await propose(w.contractor, w, iso(2 * DAY)), 'proposed');
  });

  test('VL-EXPIRED (DB-VISIT-EXPIRED): a confirmation after the moment is visit_in_past, a decline of it passes, the loader is not asked, and the order is the owner\'s first', async () => {
    const t = await talk();
    await propose(t.contractor, t);
    await inEtl("UPDATE applications SET visit_at = now() - interval '1 minute' WHERE id = $1", [t.q]);
    const before = await visitOf(t.q), told = await countOf(t.contractor);
    assert.deepEqual(await visitRefused(t.customer, t, 'confirmed'), named('23514', 'visit_in_past'));
    assert.deepEqual(await visitOf(t.q), before); assert.equal(await countOf(t.contractor), told, 'a refusal told nobody');
    assert.deepEqual(await visitRefused(t.contractor, t, 'confirmed'), named('23514', 'visit_answered_by_other'), 'the proposer\'s own: the owner question first');
    assert.equal(await visit(t.customer, t, 'declined'), 'declined', 'a decline of an expired proposal passes');
    // a moment that has NOT passed is confirmed (control)
    const u = await talk(); await propose(u.contractor, u, iso(DAY));
    assert.equal(await visit(u.customer, u, 'confirmed'), 'confirmed');
    // the loader: a loaded confirmation of a past moment is history, not asked
    const v = await talk(); await plant(v, 'proposed', v.contractor, iso(-2 * DAY));
    assert.equal((await etlAs(v.customer, VISIT, [v.q, 'confirmed', null])).rows[0].v, 'confirmed');
  });

  test('VL-METER (DB-VISIT-METER): four proposals an hour per SIDE and quote; a refusal charges nothing; an answer and a decline are never metered; two callers, two keys', async () => {
    const t = await talk(), other = await talk();
    for (let i = 1; i <= 4; i++) { await propose(t.contractor, t, iso((2 + i) * DAY)); await visit(t.customer, t, 'declined'); }
    assert.equal(await meterOf(`contractor:${t.q}`), 4);
    const state = await visitOf(t.q), told = [await countOf(t.customer), await countOf(t.contractor)];
    assert.deepEqual(await visitRefused(t.contractor, t, 'proposed', iso(9 * DAY)), named('54000', 'visit_limit'), 'the fifth proposal in the hour');
    assert.deepEqual(await visitOf(t.q), state); assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], told, 'a refusal wrote and told nothing');
    assert.equal(await meterOf(`contractor:${t.q}`), 4, 'and a refusal charged nothing');
    assert.equal(await meterOf(`customer:${t.q}`), 0, 'the other side\'s count is its own');
    // TWO CALLERS: the customer, whose meter is untouched, proposes; and the contractor, whose is spent, still answers it
    assert.equal(await propose(t.customer, t, iso(9 * DAY)), 'proposed', 'the customer is not locked out by the contractor\'s count');
    assert.equal(await meterOf(`customer:${t.q}`), 1);
    assert.equal(await visit(t.contractor, t, 'declined'), 'declined', 'a decline is never refused by the meter (it is spent)');
    assert.equal(await propose(t.customer, t, iso(9 * DAY)), 'proposed');
    assert.equal(await visit(t.contractor, t, 'confirmed'), 'confirmed', 'a confirmation is not metered either');
    assert.equal(await meterOf(`contractor:${t.q}`), 4, 'answers charged nothing');
    // the count is the quote's: another offer of the same contractor is its own
    assert.equal(await propose(other.contractor, other, iso(3 * DAY)), 'proposed');
    assert.equal(await meterOf(`contractor:${other.q}`), 1);
    // the loader is never metered
    const e = await talk();
    for (let i = 0; i < 6; i++) { await etlAs(e.contractor, VISIT, [e.q, 'proposed', iso((2 + i) * DAY)]); await plant(e, 'declined', e.contractor); }
    assert.equal(await meterOf(`contractor:${e.q}`), 0);
    // the key's shape is the scope's own: letters and underscores for the scope, side:quote for the key
    const keys = (await db.query("SELECT key FROM rate_limits WHERE scope = 'visit' AND key LIKE $1 ORDER BY key", [`%:${t.q}`])).rows.map((r) => r.key);
    assert.deepEqual(keys, [`contractor:${t.q}`, `customer:${t.q}`]);
  });

  test('VL-ORDER (DB-VISIT-ORDER): the refusals in their order, each row the first of two that both hold', async () => {
    const closedOffer = async () => { const t = await talk(); await inEtl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [t.q]); await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); return t; };
    const rows = [
      ['a stranger is not told the offer is there, whatever else holds', async () => { const t = await talk(); const s = await mk('غريب', false); await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); return [s, t, 'proposed', iso(2 * DAY), 'quote_is_yours', '23503']; }],
      ['a closed offer before a closed project', async () => { const t = await closedOffer(); return [t.contractor, t, 'proposed', iso(2 * DAY), 'visit_quote_live', '23514']; }],
      ['a closed project before a block', async () => { const t = await talk(); await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.customer, t.contractor]); return [t.contractor, t, 'proposed', iso(2 * DAY), 'project_open', '23514']; }],
      ['a block before a moment in the past', async () => { const t = await talk(); await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.customer, t.contractor]); return [t.contractor, t, 'proposed', iso(-DAY), 'visit_blocked', '23514']; }],
      ['a moment in the past before a proposal that waits', async () => { const t = await talk(); await propose(t.contractor, t); return [t.contractor, t, 'proposed', iso(-DAY), 'visit_in_future', '23514']; }],
      ['a proposal that waits before a spent meter', async () => {
        const t = await talk(); await propose(t.contractor, t);
        await inEtl("INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count) VALUES ('visit', $1, now(), 4, (now() AT TIME ZONE 'Asia/Riyadh')::date, 4) ON CONFLICT (scope, key) DO UPDATE SET window_count = 4, day_count = 4", [`contractor:${t.q}`]);
        return [t.contractor, t, 'proposed', iso(2 * DAY), 'visit_waiting', '23514']; }],
      ['a spent meter', async () => {
        const t = await talk();
        await inEtl("INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count) VALUES ('visit', $1, now(), 4, (now() AT TIME ZONE 'Asia/Riyadh')::date, 4)", [`contractor:${t.q}`]);
        return [t.contractor, t, 'proposed', iso(2 * DAY), 'visit_limit', '54000']; }],
      ['a confirmation: a closed project before nothing proposed', async () => { const t = await talk(); await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); return [t.customer, t, 'confirmed', null, 'project_open', '23514']; }],
      ['a confirmation: a block before nothing proposed', async () => { const t = await talk(); await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.contractor, t.customer]); return [t.customer, t, 'confirmed', null, 'visit_blocked', '23514']; }],
      ['a confirmation: nothing proposed', async () => { const t = await talk(); return [t.customer, t, 'confirmed', null, 'visit_proposed', '23514']; }],
      ['a confirmation: the proposer\'s own, before an expired moment', async () => { const t = await talk(); await plant(t, 'proposed', t.contractor, iso(-DAY)); return [t.contractor, t, 'confirmed', null, 'visit_answered_by_other', '23514']; }],
      ['a confirmation: the other side\'s, past its moment', async () => { const t = await talk(); await plant(t, 'proposed', t.contractor, iso(-DAY)); return [t.customer, t, 'confirmed', null, 'visit_in_past', '23514']; }],
    ];
    for (const [name, build] of rows) {
      const [who, t, status, at, constraint, code] = await build();
      assert.deepEqual(await visitRefused(who, t, status, at), named(code, constraint), name);
    }
  });
});

describe('0521 VE a closing ends the visit it closes, and says so in the one notice', () => {
  /** A talk with a live visit (proposed by the contractor, or confirmed), the closing's own actor and read. `after` runs the closing; the receiver's notices are read before and after. */
  const closings = [
    { name: 'a refusal', title: 'لم يتم قبول عرضك', receiver: 'contractor', exact: 'وأُغلق العرض وأُلغيت المعاينة، فلا يمكن تعديله', go: (t) => asApp(t.customer, "SELECT application_decide($1, 'rejected')", [t.q]), etl: (t) => etlAs(t.customer, "SELECT application_decide($1, 'rejected')", [t.q]) },
    { name: 'a withdrawal', title: 'تم سحب أحد العروض', receiver: 'customer', exact: 'على طلبك وأُلغيت المعاينة', go: (t) => asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]), etl: (t) => etlAs(t.contractor, 'SELECT application_withdraw($1)', [t.q]) },
    { name: 'closing the project', title: 'تم إغلاق الطلب', receiver: 'contractor', exact: 'الذي قدّمت عليه، وأُلغيت المعاينة', go: (t) => asApp(t.customer, 'SELECT request_set_open($1, false)', [t.req]), etl: (t) => etlAs(t.customer, 'SELECT request_set_open($1, false)', [t.req]) },
    { name: 'deleting the project', title: 'تم حذف الطلب', receiver: 'contractor', exact: 'الذي قدّمت عليه، وأُلغيت المعاينة', go: (t) => asApp(t.customer, 'SELECT request_withdraw_tells_applicants($1)', [t.req]), etl: (t) => etlAs(t.customer, 'SELECT request_withdraw_tells_applicants($1)', [t.req]) },
    { name: 'cancelling the hired project', title: 'تم إلغاء المشروع', receiver: 'contractor', hired: true, exact: 'الذي تعمل عليه، وأُلغيت المعاينة، ويمكنك الآن تقييمه', go: (t) => asApp(t.customer, 'SELECT request_cancel($1)', [t.req]), etl: (t) => etlAs(t.customer, 'SELECT request_cancel($1)', [t.req]) },
  ];
  for (const c of closings) {
    test(`VE (DB-VISIT-ENDS): ${c.name} ends a proposed or a confirmed visit, keeps its moment, and the notice already sent says so — one notice, no second`, async () => {
      for (const state of ['proposed', 'confirmed']) {
        const t = await talk();
        if (c.hired) await hire(t);
        const at = iso(3 * DAY);
        await plant(t, state, t.contractor, at);
        const before = await visitOf(t.q), recv = t[c.receiver], have = await inbox(recv);
        await c.go(t);
        const after = await visitOf(t.q), now = await inbox(recv), fresh = now.slice(have.length);
        assert.equal(after.s, 'none', `${c.name}: a ${state} visit ended`);
        assert.equal(new Date(after.visit_at ?? (await visitOf(t.q)).visit_at).toISOString(), new Date(before.visit_at).toISOString(), 'its moment is kept'); // visit_at kept
        assert.equal(after.by, before.by, 'and its proposer');
        const told = fresh.filter((x) => x.title === c.title);
        assert.equal(told.length, 1, `${c.name}: the receiver has the closing's notice once`);
        assert.ok(told[0].body.includes(CLAUSE), `${c.name}: it says the visit was cancelled: ${told[0].body}`);
        // the owner's words (27 Nov 2026): the clause is joined by a comma after a cancel, a deletion or a closing («عليه، وأُلغيت») and by a space after a refusal or a withdrawal
        assert.ok(told[0].body.includes(c.exact), `${c.name}: the clause is joined as the owner worded it («${c.exact}»): ${told[0].body}`);
        assert.equal(fresh.length, 1, `${c.name}: and nothing else was written to the receiver (no second notice)`);
        assert.equal(fresh.filter((x) => x.body.includes(CLAUSE)).length, 1);
      }
      // controls: no visit, a declined one and a none leave the notice without the clause
      for (const state of ['none', 'declined']) {
        const t = await talk();
        if (c.hired) await hire(t);
        if (state === 'declined') await plant(t, 'declined', t.contractor);
        const have = await inbox(t[c.receiver]);
        await c.go(t);
        const fresh = (await inbox(t[c.receiver])).slice(have.length);
        assert.equal(fresh.length, 1, `${c.name} (${state}): one notice`);
        assert.ok(!fresh[0].body.includes(CLAUSE), `${c.name} (${state}): no clause: ${fresh[0].body}`);
        assert.equal((await visitOf(t.q)).s, state);
      }
      // the loader: a loaded closing keeps what the source says and tells nobody
      const e = await talk();
      if (c.hired) await hire(e);
      await plant(e, 'confirmed', e.contractor);
      const mark = [await countOf(e.customer), await countOf(e.contractor)];
      await c.etl(e);
      assert.equal((await visitOf(e.q)).s, 'confirmed', 'ETL: a row keeps its source state');
      // request_cancel (0390) has never had a bypass for its notice: a loaded cancellation tells the hire. Not this batch's to change; every other closing here tells nobody in ETL.
      if (!c.hired) assert.deepEqual([await countOf(e.customer), await countOf(e.contractor)], mark, 'ETL: nobody was told (the proof of a notice is elsewhere: it is read after a non-ETL write above)');
    });
  }

  test('VE: a closing leaves the visits of OTHER offers alone, and a rival\'s visit is ended by the hire (0479) while the winner\'s stays', async () => {
    const t = await talk(), r = await rival(t);
    await plant(t, 'confirmed', t.contractor);
    await inEtl("UPDATE applications SET visit_status = 'proposed', visit_at = now() + interval '3 days', visit_proposed_by = $2 WHERE id = $1", [r.q, r.contractor]);
    await asApp(t.customer, "SELECT application_decide($1, 'rejected')", [r.q]);          // the rival's refusal ends the RIVAL's visit only
    assert.equal((await visitOf(r.q)).s, 'none'); assert.equal((await visitOf(t.q)).s, 'confirmed');
    const u = await talk(), ru = await rival(u);
    await plant(u, 'proposed', u.contractor);
    await inEtl("UPDATE applications SET visit_status = 'confirmed', visit_at = now() + interval '3 days', visit_proposed_by = $2 WHERE id = $1", [ru.q, ru.contractor]);
    await hire(u);
    assert.equal((await visitOf(u.q)).s, 'proposed', 'the hire keeps the hired offer\'s own visit');
    assert.equal((await visitOf(ru.q)).s, 'none', 'and ends the rival\'s (0479)');
    assert.ok((await inbox(ru.contractor)).some((x) => x.body.includes(CLAUSE)), 'which says so');
  });

  test('VE: reopening a project ends nothing: a live visit on its offer (planted on a closed project) is still live, and says nothing of one', async () => {
    const t = await talk();
    await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]);
    await plant(t, 'confirmed', t.contractor);
    const have = await inbox(t.contractor);
    await asApp(t.customer, 'SELECT request_set_open($1, true)', [t.req]);
    assert.equal((await visitOf(t.q)).s, 'confirmed', 'a reopen is not a closing');
    const fresh = (await inbox(t.contractor)).slice(have.length);
    assert.equal(fresh.length, 1); assert.ok(!fresh[0].body.includes(CLAUSE), fresh[0].body);
  });

  test('VE-BLOCK: a block ends every live visit between the pair, either direction, WITH the pending offer it was on (0525: the customer\'s block rejects the blocked contractor\'s offer and the contractor\'s block withdraws his own); the ended offer\'s notice says «وأُلغيت المعاينة»; other pairs and closed offers are left alone; a lift tells', async () => {
    for (const blocker of ['customer', 'contractor']) {
      const t = await talk();
      // a second project of the same customer with the same contractor, and the reverse pair: the contractor ALSO has a project, on which the customer made an offer
      const req2 = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, 'مشروع ثان للعميل نفسه', 'open', now(), now()) RETURNING id`, [t.customer, `${TAG}${++n}`])).rows[0].id;
      const q2 = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض على المشروع الثاني', 90000) RETURNING id", [req2, t.contractor])).rows[0].id;
      await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [t.customer]);
      const reqR = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, 'مشروع المقاول نفسه', 'open', now(), now()) RETURNING id`, [t.contractor, `${TAG}${++n}`])).rows[0].id;
      const qR = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض العميل على مشروع المقاول', 70000) RETURNING id", [reqR, t.customer])).rows[0].id;
      const strangerT = await talk();
      await plant(t, 'proposed', t.contractor);
      await inEtl("UPDATE applications SET visit_status = 'confirmed', visit_at = now() + interval '4 days', visit_proposed_by = $2 WHERE id = $1", [q2, t.customer]);
      await inEtl("UPDATE applications SET visit_status = 'proposed', visit_at = now() + interval '5 days', visit_proposed_by = $2 WHERE id = $1", [qR, t.customer]);
      await plant(strangerT, 'confirmed', strangerT.contractor);
      const blocked = blocker === 'customer' ? t.contractor : t.customer, who = t[blocker];
      const closed = await talk(); await inEtl("UPDATE applications SET status = 'rejected', decided_at = now(), visit_status = 'confirmed', visit_at = now() + interval '2 days', visit_proposed_by = $2 WHERE id = $1", [closed.q, closed.contractor]);
      const have = await inbox(blocked);
      await asApp(who, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [blocked]);
      for (const q of [t.q, q2, qR]) assert.equal((await visitOf(q)).s, 'none', `${blocker} blocks: the live visit of ${q} ended`);
      assert.equal((await visitOf(strangerT.q)).s, 'confirmed', 'another pair is left alone');
      // 0525: the offers the live visits were on are ended with them, by whoever the blocker is on that project
      const status = async (q) => (await db.query('SELECT status::text AS s, closed_by_block_at IS NOT NULL AS blocked FROM applications WHERE id = $1', [q])).rows[0];
      if (blocker === 'customer') {
        assert.deepEqual([(await status(t.q)).s, (await status(q2)).s, (await status(qR)).s], ['rejected', 'rejected', 'withdrawn'], 'the customer\'s block rejects the contractor\'s two offers and withdraws his own offer on the contractor\'s project');
      } else {
        assert.deepEqual([(await status(t.q)).s, (await status(q2)).s, (await status(qR)).s], ['withdrawn', 'withdrawn', 'rejected'], 'the contractor\'s block withdraws his two offers and rejects the customer\'s offer on his own project');
      }
      assert.equal((await status(strangerT.q)).s, 'pending');
      const fresh = (await inbox(blocked)).slice(have.length);
      // The notice of an offer whose visit was live says so in the same line (S11 for the contractor of an ended offer, the withdrawal's words for the customer of a withdrawn one).
      // EXACT (the review's N2): each of the three offers had a live visit, so the blocked person reads three notices and every one says so, and no anonymous notice stands beside them (an offer notice was written).
      const OFFER_ENDED = 'تم إلغاء عرضك بسبب الحظر', OFFER_WITHDRAWN = 'تم سحب أحد العروض';
      assert.deepEqual(fresh.map((x) => x.title).sort(), (blocker === 'customer' ? [OFFER_ENDED, OFFER_ENDED, OFFER_WITHDRAWN] : [OFFER_ENDED, OFFER_WITHDRAWN, OFFER_WITHDRAWN]).sort(),
        `${blocker} blocks: two offers ended and one withdrawn, or the other way round: ${JSON.stringify(fresh.map((x) => x.title))}`);
      assert.equal(fresh.filter((x) => x.body.includes(CLAUSE)).length, 3, `${blocker} blocks: all three notices say the visit ended: ${JSON.stringify(fresh.map((x) => x.body))}`);
      for (const x of fresh) assert.equal(x.actor_id, null, 'every notice of a block carries no actor');
      // a block of a pair with no pending offer: the notice is 0467's own
      const u = await talk(), have2 = await inbox(u.contractor);
      await inEtl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [u.q]);
      await asApp(u.customer, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [u.contractor]);
      assert.equal((await inbox(u.contractor)).slice(have2.length)[0].body, 'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.');
      // twice is once: no second notice, nothing moves
      const again = (await inbox(u.contractor)).length;
      await asApp(u.customer, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1) ON CONFLICT DO NOTHING', [u.contractor]);
      assert.equal((await inbox(u.contractor)).length, again);
      // the lift tells (it brings no visit back, and no offer)
      const hv = await inbox(blocked).then((x) => x.length);
      await asApp(who, 'DELETE FROM blocks WHERE blocker_id = app_account_id() AND blocked_id = $1', [blocked]);
      const lift = (await inbox(blocked)).slice(hv);
      // EXACT (the review's N2): the contractor of two ended offers reads that they do not return (plural), the customer of the one the contractor's block ended reads the singular; the other direction's block does not stand.
      assert.equal(lift.length, 1);
      assert.equal(lift[0].body, blocker === 'customer'
        ? 'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد. أما العروض التي أُلغيت بسبب الحظر فلا تعود.'
        : 'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد. أما العرض الذي أُلغي بسبب الحظر فلا يعود.');
      assert.equal((await visitOf(t.q)).s, 'none');
      assert.equal((await visitOf(closed.q)).s, 'confirmed', 'a closed offer\'s visit was not live and is not touched');
    }
  });

  test('VE-BLOCK (hired): while the hire is under way a block of the pair is REFUSED either way (0525: `block_hired`, `block_working`) and the hired offer\'s live visit stands; once the project is over the block is not refused and ends that visit (a hired offer holds an APPROVED offer, not a pending one); the notice is the anonymous one', async () => {
    for (const blocker of ['customer', 'contractor']) {
      const t = await talk();
      await hire(t);
      await plant(t, 'confirmed', t.contractor);
      assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [t.q])).rows[0].s, 'approved', 'CONTROL: the offer is hired');
      assert.equal((await visitOf(t.q)).s, 'confirmed', 'CONTROL: the hired offer holds a live visit');
      const blocked = blocker === 'customer' ? t.contractor : t.customer, who = t[blocker];
      const refused = await refusal(() => asApp(who, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [blocked]));
      assert.deepEqual(refused, named('23514', blocker === 'customer' ? 'block_hired' : 'block_working'), `${blocker}: refused while the hire is under way`);
      assert.equal((await visitOf(t.q)).s, 'confirmed', 'a refused block ended nothing');
      // The project is over (completed): the block is allowed and ends the visit of the hired offer.
      await inEtl("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [t.req]);
      await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [t.req]);
      const have = await inbox(blocked);
      await asApp(who, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [blocked]);
      assert.equal((await visitOf(t.q)).s, 'none', `${blocker} blocks: the live visit on the hired offer ended`);
      const fresh = (await inbox(blocked)).slice(have.length);
      assert.equal(fresh.length, 1, 'one notice');
      assert.equal(fresh[0].title, 'تم حظرك');
      assert.equal(fresh[0].body, 'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.', 'the block notice is 0467\'s own');
      assert.ok(!fresh[0].body.includes('المعاينة'), `the block notice says nothing of the visit: ${fresh[0].body}`);
    }
  });

  test('VE-BLOCK: the loader\'s blocks end nothing and tell nobody; a block never waits for or is refused by a visit', async () => {
    const t = await talk(); await plant(t, 'confirmed', t.contractor);
    const mark = await countOf(t.contractor);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.customer, t.contractor]);
    assert.equal((await visitOf(t.q)).s, 'confirmed'); assert.equal(await countOf(t.contractor), mark);
  });

  test('VE-RACE: a visit being proposed while the pair is blocked: the block waits for the visit\'s project lock and ends the visit it wrote WITH the offer (0525); block first, the visit door is refused `visit_quote_live`; whichever commits first, no live visit stands', async () => {
    for (const order of ['visit first', 'block first']) {
      const t = await talk();
      const a = new pg.Client({ connectionString: APP_URL }), b = new pg.Client({ connectionString: APP_URL });
      await a.connect(); await b.connect();
      const begin = async (c, who) => { await c.query('BEGIN'); await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who, session[who] ?? '']); };
      try {
        if (order === 'visit first') {
          await begin(a, t.contractor); await a.query(VISIT, [t.q, 'proposed', iso(3 * DAY)]);       // holds the project's row
          await begin(b, t.customer);
          const bPid = (await b.query('SELECT pg_backend_pid() AS p')).rows[0].p;
          const blocking = b.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [t.contractor]).then(() => 'done', (e) => e);
          let queued = false;
          for (let i = 0; i < 100 && !queued; i++) {
            await new Promise((r) => setTimeout(r, 40));
            queued = (await db.query("SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND pid = $1", [bPid])).rows[0].n > 0;
          }
          assert.ok(queued, 'the block is queued behind the visit\'s project lock');
          await a.query('COMMIT');
          assert.equal(await blocking, 'done'); await b.query('COMMIT');
        } else {
          await begin(b, t.customer); await b.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [t.contractor]);
          await begin(a, t.contractor);
          // the block committed? not yet: the visit door reads the project (waits only if the block locked it; here there is no offer visit, so the block holds the project row)
          const going = a.query(VISIT, [t.q, 'proposed', iso(3 * DAY)]).then((r) => r.rows[0].v, (e) => ({ code: e.code, constraint: e.constraint }));
          await new Promise((r) => setTimeout(r, 300));
          await b.query('COMMIT');
          const out = await going; await a.query(out === 'proposed' ? 'COMMIT' : 'ROLLBACK');
          assert.deepEqual(out, named('23514', 'visit_quote_live'), 'the visit door, queued behind the block, reads the offer the block ended (0525; the block pending-ended it, so «visit_blocked» is the loader\'s zombie)');
        }
      } finally { await a.query('ROLLBACK').catch(() => {}); await b.query('ROLLBACK').catch(() => {}); await a.end(); await b.end(); }
      assert.equal((await visitOf(t.q)).s, 'none', `${order}: no live visit stands on a blocked pair`);
      assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [t.q])).rows[0].s, 'rejected', `${order}: the block ended the offer`);
      const told = (await inbox(t.contractor)).filter((x) => x.title === 'تم إلغاء عرضك بسبب الحظر');
      assert.equal(told.length, 1, `${order}: the contractor was told his offer was ended, once`);
      assert.equal(told[0].body.includes(CLAUSE), order === 'visit first', `${order}: the notice says the visit ended only when the block found it live`);
      assert.ok(!(await inbox(t.contractor)).some((x) => x.title === 'تم حظرك'), `${order}: and no anonymous notice beside an offer notice`);
    }
  });

  test('VE-RACE (withdrawal): a withdrawal and a block of the same pair queue on the offer row (a withdrawal does not lock the project); the visit ends ONCE, by the first of them: withdrawal first, the block skips the offer and the contractor reads only the anonymous notice; block first (0525), the block ends the offer and the withdrawal is refused `quote_undecided`', async () => {
    for (const order of ['withdrawal first', 'block first']) {
      const t = await talk(); await plant(t, 'confirmed', t.contractor);
      const haveCustomer = await countOf(t.customer), haveContractor = await countOf(t.contractor);
      const a = new pg.Client({ connectionString: APP_URL }), b = new pg.Client({ connectionString: APP_URL });
      await a.connect(); await b.connect();
      const begin = async (c, who) => { await c.query('BEGIN'); await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who, session[who] ?? '']); };
      const pidOf = async (c) => (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p;     // asked BEFORE the statement that waits: a client runs one statement at a time
      const queued = async (pid) => {
        for (let i = 0; i < 100; i++) {
          await new Promise((r) => setTimeout(r, 40));
          if ((await db.query('SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND pid = $1', [pid])).rows[0].n > 0) return true;
        }
        return false;
      };
      const WITHDRAW = 'SELECT application_withdraw($1)', BLOCK = 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)';
      try {
        if (order === 'withdrawal first') {
          await begin(a, t.contractor); await a.query(WITHDRAW, [t.q]);                  // holds the OFFER's row (a withdrawal does not lock the project), so the block waits at its UPDATE of that row
          await begin(b, t.customer);
          const bPid = await pidOf(b);
          const blocking = b.query(BLOCK, [t.contractor]).then(() => 'done', (e) => e);
          assert.ok(await queued(bPid), 'the block is queued behind the withdrawal');
          await a.query('COMMIT');
          assert.equal(await blocking, 'done'); await b.query('COMMIT');
        } else {
          await begin(b, t.customer); await b.query(BLOCK, [t.contractor]);              // holds the pair's projects and the offer's row
          await begin(a, t.contractor);
          const aPid = await pidOf(a);
          const withdrawing = a.query(WITHDRAW, [t.q]).then(() => 'done', (e) => e);
          assert.ok(await queued(aPid), 'the withdrawal is queued behind the block');
          await b.query('COMMIT');
          const out = await withdrawing;
          assert.equal(out.constraint, 'quote_undecided', 'the withdrawal reads the offer the block ended (0525)');
          await a.query('ROLLBACK');
        }
      } finally { await a.query('ROLLBACK').catch(() => {}); await b.query('ROLLBACK').catch(() => {}); await a.end(); await b.end(); }
      assert.equal((await visitOf(t.q)).s, 'none', `${order}: no live visit stands`);
      const forCustomer = (await inbox(t.customer)).slice(haveCustomer), forContractor = (await inbox(t.contractor)).slice(haveContractor);
      const saying = [...forCustomer, ...forContractor].filter((x) => x.body.includes(CLAUSE));
      if (order === 'withdrawal first') {
        assert.deepEqual(forContractor.map((x) => [x.title, x.body]), [['تم حظرك', 'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.']], `${order}: the blocked contractor got the anonymous notice and nothing else (the block found no pending offer)`);
        assert.deepEqual(forCustomer.map((x) => x.title), ['تم سحب أحد العروض'], `${order}: the customer got the withdrawal's notice once`);
        assert.deepEqual(saying.map((x) => x.title), ['تم سحب أحد العروض'], 'exactly one notice carries the clause, and it is the withdrawal\'s: it found the visit live');
      } else {
        assert.deepEqual(forContractor.map((x) => x.title), ['تم إلغاء عرضك بسبب الحظر'], `${order}: the contractor was told his offer was ended, and nothing else`);
        assert.deepEqual(forCustomer.map((x) => x.title), ['تم إلغاء عرض بسبب الحظر'], `${order}: the customer got the block's one notice, and no withdrawal notice: the withdrawal was refused`);
        assert.deepEqual(saying.length, 2, 'the block found the visit live and says so in both notices (S11, S14)');
      }
    }
  });
});

describe('0521 FN the customer is named by his first name, the contractor by his name, in words with no verb for a name', () => {
  const NAMES = [['محمد القحطاني', 'محمد', 'القحطاني'], ['أم خالد الشمري', 'أم خالد', 'الشمري'], ['١٢٣ للمقاولات', 'العميل', '١٢٣'], ['\u2003سارة العتيبي', 'العميل', 'العتيبي']];
  /** `go(t, name)` runs the door as the customer, `title` the notice's title, `receiver` who reads it, `want(first)` the exact body. */
  const doors = [
    { id: 'DB-FN-VISIT', title: 'طلب معاينة للموقع', receiver: 'contractor', go: (t) => asApp(t.customer, VISIT, [t.q, 'proposed', t.at]), want: async (f, t) => `موعد المعاينة المقترح من ${f}: ${await label(t.at)}` },
    { id: 'DB-FN-VISIT (confirmed)', title: 'تم تأكيد موعد المعاينة', receiver: 'contractor', pre: async (t) => { await plant(t, 'proposed', t.contractor, t.at); }, go: (t) => asApp(t.customer, VISIT, [t.q, 'confirmed', null]), want: async (f, t) => `تأكيد من ${f} لموعد المعاينة: ${await label(t.at)}` },
    { id: 'DB-FN-VISIT (declined)', title: 'تعذر موعد المعاينة', receiver: 'contractor', pre: async (t) => { await plant(t, 'proposed', t.contractor, t.at); }, go: (t) => asApp(t.customer, VISIT, [t.q, 'declined', null]), want: async (f) => `اعتذار من ${f} عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر` },
    { id: 'DB-FN-DECIDE (winner)', title: 'تم قبول عرضك', receiver: 'contractor', go: (t) => hire(t), want: async (f) => `تم قبول عرضك على مشروع "بناء فيلا دورين مع ملحق" من قبل ${f}، ابدأ المراسلة الآن` },
    { id: 'DB-FN-DECIDE (refused)', title: 'لم يتم قبول عرضك', receiver: 'contractor', go: (t) => asApp(t.customer, "SELECT application_decide($1, 'rejected')", [t.q]), want: async (f) => `اعتذار من ${f} عن عرضك على هذا الطلب، وأُغلق العرض، فلا يمكن تعديله أو إرسال عرض آخر على هذا الطلب` },
    { id: 'DB-FN-DECIDE (rival)', title: 'لم يتم اختيار عرضك', receiver: 'rival', go: (t) => hire(t), want: async (f) => `تم اختيار عرض آخر لمشروع "بناء فيلا دورين مع ملحق" من قبل ${f}، شكرًا لك على عرضك` },
    { id: 'DB-FN-DECIDE (invited)', title: 'تم اختيار مقاول للمشروع', receiver: 'invited', go: (t) => hire(t), want: async (f) => `تم اختيار مقاول من قبل ${f} لمشروع "بناء فيلا دورين مع ملحق" الذي دُعيت إليه، ولم يعد يستقبل عروضًا` },
    { id: 'DB-FN-INVITE', title: 'دعوة لتقديم عرض', receiver: 'invited', go: (t) => asApp(t.customer, 'SELECT request_invite($1, $2)', [t.req, t.invited]), want: async (f, t) => `دعوة من ${f} لتقديم عرض على مشروع: بناء فيلا دورين مع ملحق`, prep: async (t) => { await inEtl('DELETE FROM request_invitations WHERE request_id = $1', [t.req]); } },
    { id: 'DB-FN-CANCEL', title: 'تم إلغاء المشروع', receiver: 'contractor', pre: async (t) => { await hire(t); }, go: (t) => asApp(t.customer, 'SELECT request_cancel($1)', [t.req]), want: async (f) => `تم إلغاء مشروع ${f} الذي تعمل عليه، ويمكنك الآن تقييمه` },
    { id: 'DB-FN-COMPLETE', title: 'تم إنجاز المشروع', receiver: 'contractor', pre: async (t) => { await hire(t); await inEtl("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [t.req]); }, go: (t) => asApp(t.customer, 'SELECT request_complete_tells_contractor($1)', [t.req]), want: async (f) => `تأكيد من ${f} لإنجاز المشروع الذي عملت عليه، وأضيف إلى أعمالك المنجزة` },
    { id: 'DB-FN-WITHDRAWREQ (quote holder)', title: 'تم حذف الطلب', receiver: 'contractor', go: (t) => asApp(t.customer, 'SELECT request_withdraw_tells_applicants($1)', [t.req]), want: async (f) => `تم حذف طلب ${f} الذي قدّمت عليه` },
    { id: 'DB-FN-WITHDRAWREQ (invited)', title: 'تم حذف الطلب', receiver: 'invited', go: (t) => asApp(t.customer, 'SELECT request_withdraw_tells_applicants($1)', [t.req]), want: async (f) => `تم حذف طلب ${f} الذي دُعيت إليه` },
    { id: 'DB-FN-SETOPEN (closed)', title: 'تم إغلاق الطلب', receiver: 'contractor', go: (t) => asApp(t.customer, 'SELECT request_set_open($1, false)', [t.req]), want: async (f) => `تم إغلاق طلب ${f} الذي قدّمت عليه` },
    { id: 'DB-FN-SETOPEN (reopened)', title: 'تم إعادة فتح الطلب', receiver: 'contractor', pre: async (t) => { await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); }, go: (t) => asApp(t.customer, 'SELECT request_set_open($1, true)', [t.req]), want: async (f) => `تمت إعادة فتح طلب ${f} الذي قدّمت عليه` },
    { id: 'DB-FN-SETOPEN (closed, invited)', title: 'تم إغلاق الطلب', receiver: 'invited', go: (t) => asApp(t.customer, 'SELECT request_set_open($1, false)', [t.req]), want: async (f) => `تم إغلاق طلب ${f} الذي دُعيت إليه` },
    { id: 'DB-FN-SETOPEN (reopened, invited)', title: 'تم إعادة فتح الطلب', receiver: 'invited', pre: async (t) => { await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); }, go: (t) => asApp(t.customer, 'SELECT request_set_open($1, true)', [t.req]), want: async (f) => `تمت إعادة فتح طلب ${f} الذي دُعيت إليه` },
  ];
  for (const d of doors) {
    test(`${d.id}: the contractor reads the customer by his first name («محمد», «أم خالد», «العميل» for an unsafe name, a name led by U+2003), in words with no verb beside it`, async () => {
      for (const [full, first, rest] of NAMES) {
        const t = await talk({ customerName: full });
        t.at = iso(3 * DAY); t.invited = await mk('مقاول مدعو', true, false); t.rival = await rival(t);   // the directory leaves a test account out, and the door invites only a contractor it shows
        await inEtl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [t.req, t.invited]);
        if (d.prep) await d.prep(t);
        if (d.pre) await d.pre(t);
        const recvId = d.receiver === 'rival' ? t.rival.contractor : d.receiver === 'invited' ? t.invited : t.contractor;
        const have = await inbox(recvId);
        await d.go(t);
        const fresh = (await inbox(recvId)).slice(have.length).filter((x) => x.title === d.title);
        assert.equal(fresh.length, 1, `${d.id} (${full}): the receiver is told once`);
        const body = fresh[0].body, want = await d.want(first, t);
        assert.equal(body, want, `${d.id} (${full})`);
        assert.ok(!body.includes(rest), `${d.id}: the family name «${rest}» does not reach the contractor`);
        assert.ok(!verbNextToName(body, first), `${d.id}: no verb beside the name: ${body}`);
      }
    });
  }

  test('FN: the contractor is named to the customer by his full name, in words with no verb beside it; the customer\'s own notices keep what they named', async () => {
    for (const cname of ['مؤسسة البناء الحديث', 'نورة المطيري', 'محمد القحطاني']) {
      const t = await talk({ contractorName: cname });
      const have = await inbox(t.customer);
      await propose(t.contractor, t);
      const v = (await inbox(t.customer)).slice(have.length)[0];
      assert.equal(v.body, `موعد المعاينة المقترح من ${cname}: ${await label((await visitOf(t.q)).visit_at)}`);
      await visit(t.customer, t, 'declined');
      const have2 = await inbox(t.customer);
      await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
      const w = (await inbox(t.customer)).slice(have2.length)[0];
      assert.equal(w.body, `تم سحب عرض ${cname} على طلبك`, 'a withdrawal: «عرض X», the offer\'s owner by his name');
      assert.ok(!verbNextToName(w.body, cname) && !verbNextToName(v.body, cname));
    }
  });
});

describe('0521 DC the hire: a suspended contractor, the steps the page read, and the order of its refusals', () => {
  const HIRE_SQL = "SELECT application_decide($1, 'approved', $2::int) AS v";
  const hireSeen = (t, seen) => asApp(t.customer, HIRE_SQL, [t.q, seen]);
  const hireRefused = (t, seen = null) => refusal(() => hireSeen(t, seen));
  const status = async (t) => (await db.query('SELECT a.status::text AS a, r.status::text AS r FROM applications a JOIN requests r ON r.id = a.request_id WHERE a.id = $1', [t.q])).rows[0];
  const away = (t) => inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [t.contractor]);

  test('DC-AWAY: the hire of a suspended contractor is refused contractor_away, writes and tells nothing, and a refusal passes; the loader is not asked', async () => {
    const t = await talk(); await away(t);
    const told = [await countOf(t.customer), await countOf(t.contractor)];
    assert.deepEqual(await hireRefused(t), named('23514', 'contractor_away'));
    assert.deepEqual(await status(t), { a: 'pending', r: 'open' }); assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], told);
    assert.equal((await asApp(t.customer, "SELECT application_decide($1, 'rejected') AS v", [t.q])).rows[0].v, 'rejected', 'a refusal of a suspended contractor\'s offer passes');
    const u = await talk(); await away(u);
    assert.equal((await etlAs(u.customer, "SELECT application_decide($1, 'approved') AS v", [u.q])).rows[0].v, 'approved', 'the loader\'s hire is history');
    const w = await talk(); await away(w);
    await inEtl('UPDATE accounts SET suspended_until = now() - interval \'1 minute\' WHERE id = $1', [w.contractor]);
    assert.equal((await hire(w)).rows[0].v, 'approved', 'the day it ends, the hire goes on');
  });

  test('DC-ORDER (the hire\'s refusal order): not yours, already hired, project_open, hire_blocked, contractor_away, quote_move, offer_moved, then the Nafath gate and answer_first; each row the first of two that both hold', async () => {
    const waiting = async (t) => { await asApp(t.contractor, "SELECT application_round($1, 'counter', 140000, 0, 'سعر أنسب') AS n", [t.q]); };
    const priceless = async (t) => { await inEtl("UPDATE applications SET price = 0, starts_on = NULL, ends_on = NULL WHERE id = $1", [t.q]); await asApp(t.contractor, "SELECT quote_price_set($1, 150000, 'total', NULL, $2::date, $3::date, NULL)", [t.req, await day(10), await day(40)]); };
    const rows = [
      ['not yours', async () => { const t = await talk(); const s = await mk('غريب', false); await away(t); t.customer = s; return [t, null, '23503', 'quote_is_yours']; }],
      ['already hired, before a closed project', async () => { const t = await talk(), r = await rival(t); await asApp(t.customer, "SELECT application_decide($1, 'approved')", [r.q]); await away(t); return [t, null, '23505', 'request_already_hired']; }],
      ['project_open, before a block', async () => { const t = await talk(); await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.contractor, t.customer]); await away(t); return [t, null, '23514', 'project_open']; }],
      ['hire_blocked, before contractor_away', async () => { const t = await talk(); await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.contractor, t.customer]); await away(t); return [t, null, '23514', 'hire_blocked']; }],
      ['contractor_away, before quote_move', async () => { const t = await talk(); await inEtl("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [t.q]); await away(t); return [t, null, '23514', 'contractor_away']; }],
      ['contractor_away, before offer_moved', async () => { const t = await talk({ price: 0 }); await priceless(t); await away(t); return [t, 0, '23514', 'contractor_away']; }],
      ['quote_move, before offer_moved', async () => { const t = await talk({ price: 0 }); await priceless(t); await inEtl("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [t.q]); return [t, 0, '23514', 'quote_move']; }],
      ['offer_moved, before answer_first', async () => { const t = await talk({ price: 0 }); await priceless(t); await waiting(t).catch(() => {}); await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, note) VALUES ($1, 1, $2, 'contractor', 'counter', 140000, 'سعر أنسب') ON CONFLICT DO NOTHING", [t.q, t.contractor]); return [t, 0, '23514', 'offer_moved']; }],
      ['answer_first, once nothing before it holds', async () => { const t = await talk({ price: 0 }); await priceless(t); await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, note) VALUES ($1, 1, $2, 'contractor', 'counter', 140000, 'سعر أنسب') ON CONFLICT DO NOTHING", [t.q, t.contractor]); return [t, 1, '23514', 'answer_first']; }],
    ];
    for (const [name, build] of rows) {
      const [t, seen, code, constraint] = await build();
      assert.deepEqual(await hireRefused(t, seen), named(code, constraint), name);
      assert.notEqual((await status(t)).a, 'approved', `${name}: nothing was hired`);
    }
    // the Nafath gate is the trigger's, after every question the door asks, and before answer_first (0515)
    const prior = (await db.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0]?.value ?? null;
    const switchTo = async (v) => { await db.query("DELETE FROM app_config WHERE key = 'nafath'"); if (v !== null) await db.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1::jsonb)", [JSON.stringify(v)]); };
    const a = await talk(); await waiting(a);                                          // built before the gate is on: the contractor's counter is filed as a verified account
    const b = await talk(); await away(b);
    try {
      await switchTo({ requiredForPublishers: true });
      assert.deepEqual(await hireRefused(a), named('42501', 'nafath_required'), 'an unverified customer is told Nafath, not that an answer waits');
      assert.deepEqual(await hireRefused(b), named('23514', 'contractor_away'), 'at the database the door\'s own questions come first; the route asks Nafath before it reads the pair');
      await db.query('UPDATE accounts SET nafath_verified_at = now() WHERE id = ANY($1::uuid[])', [[a.customer]]);
      assert.deepEqual(await hireRefused(a), named('23514', 'answer_first'));
    } finally { await switchTo(prior); }
  });

  test('DC-MOVED (LOW-3, seenChanges): a «حدد السعر» that landed after the page read is offer_moved; the count the page read is hired; an older caller that sends none is hired as before; the loader is not asked', async () => {
    const t = await talk({ price: 0 });
    const changes = async () => (await db.query('SELECT count(*)::int AS n FROM offer_changes WHERE application_id = $1', [t.q])).rows[0].n;
    assert.equal(await changes(), 0);
    // the page read the offer priceless (0 steps); then the contractor set the price and the period
    await asApp(t.contractor, "SELECT quote_price_set($1, 180000, 'total', NULL, $2::date, $3::date, NULL)", [t.req, await day(10), await day(40)]);
    assert.equal(await changes(), 1);
    const told = [await countOf(t.customer), await countOf(t.contractor)];
    assert.deepEqual(await hireRefused(t, 0), named('23514', 'offer_moved'));
    assert.deepEqual(await status(t), { a: 'pending', r: 'open' }); assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], told, 'a refusal wrote and told nothing');
    assert.equal((await hireSeen(t, 1)).rows[0].v, 'approved', 'the page that read the one step hires');
    // an older caller (two arguments) is not asked, and resolves to the same function
    const u = await talk({ price: 0 });
    await asApp(u.contractor, "SELECT quote_price_set($1, 180000, 'total', NULL, $2::date, $3::date, NULL)", [u.req, await day(10), await day(40)]);
    assert.equal((await hire(u)).rows[0].v, 'approved', 'a caller that sends no count: today\'s behaviour');
    // a details step after the page read moves the count (a new row beyond the merge window), a merged one does not
    const w = await talk();
    await asApp(w.contractor, "SELECT quote_details_set($1, 'رسالة محدثة للعميل عن العرض') AS v", [w.req]);
    assert.equal(await changes.call(null) >= 0, true);
    const wn = (await db.query('SELECT count(*)::int AS n FROM offer_changes WHERE application_id = $1', [w.q])).rows[0].n;
    assert.equal(wn, 1);
    await asApp(w.contractor, "SELECT quote_details_set($1, 'رسالة ثانية محدثة للعميل') AS v", [w.req]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM offer_changes WHERE application_id = $1', [w.q])).rows[0].n, 1, 'a details save inside the merge window UPDATEs its row: the count did not move (it says words only)');
    assert.equal((await hireSeen(w, 1)).rows[0].v, 'approved');
    const x = await talk();
    await asApp(x.contractor, "SELECT quote_details_set($1, 'رسالة محدثة للعميل عن العرض') AS v", [x.req]);
    await inEtl("UPDATE offer_changes SET at = now() - interval '1 hour' WHERE application_id = $1", [x.q]);
    await asApp(x.contractor, "SELECT quote_details_set($1, 'رسالة ثالثة محدثة للعميل') AS v", [x.req]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM offer_changes WHERE application_id = $1', [x.q])).rows[0].n, 2, 'beyond the window: a new row');
    assert.deepEqual(await hireRefused(x, 1), named('23514', 'offer_moved'));
    // a step a CHANGE BACK made void is carried by no reader, so the page never counted it: the count the page read is the visible one (zero here), and it hires
    const y = await talk();
    await asApp(y.contractor, "SELECT quote_details_set($1, 'رسالة أولى محدثة للعميل') AS v", [y.req]);
    await asApp(y.contractor, "SELECT quote_details_set($1, 'عرض بسعر مناسب وتنفيذ متقن') AS v", [y.req]);        // the first message again: the merged row is void
    assert.deepEqual((await db.query('SELECT count(*)::int AS n, count(*) FILTER (WHERE void)::int AS v FROM offer_changes WHERE application_id = $1', [y.q])).rows[0], { n: 1, v: 1 }, 'the fixture: one row, void');
    assert.equal((await hireSeen(y, 0)).rows[0].v, 'approved', 'a void step is not one the page read');
    // the loader is not asked
    const e = await talk(); await asApp(e.contractor, "SELECT quote_details_set($1, 'رسالة محدثة للعميل عن العرض') AS v", [e.req]);
    assert.equal((await etlAs(e.customer, HIRE_SQL, [e.q, 7])).rows[0].v, 'approved');
    // a refusal is not asked
    const f = await talk(); await asApp(f.contractor, "SELECT quote_details_set($1, 'رسالة محدثة للعميل عن العرض') AS v", [f.req]);
    assert.equal((await asApp(f.customer, "SELECT application_decide($1, 'rejected', 0) AS v", [f.q])).rows[0].v, 'rejected');
  });

  test('DC: one application_decide, with the third argument defaulted, the app\'s alone', async () => {
    const { rows } = await db.query("SELECT p.oid::regprocedure::text AS f, p.prosecdef AS d, p.proconfig AS c FROM pg_proc p WHERE p.proname = 'application_decide' AND p.pronamespace = 'public'::regnamespace");
    assert.deepEqual(rows, [{ f: 'application_decide(uuid,application_status,integer)', d: true, c: ['search_path=public'] }]);
    assert.equal((await db.query("SELECT pronargdefaults AS n FROM pg_proc WHERE proname = 'application_decide'")).rows[0].n, 1);
  });
});

describe('0521 G the restated functions keep their grants', () => {
  const app_ = ['application_decide(uuid,application_status,integer)', 'application_visit(uuid,visit_status,timestamptz)', 'request_invite(uuid,uuid)', 'request_cancel(uuid)',
    'request_complete_tells_contractor(uuid)', 'request_withdraw_tells_applicants(uuid)', 'request_set_open(uuid,boolean)', 'application_withdraw(uuid)',
    'application_round(uuid,round_kind,numeric,integer,text,jsonb,jsonb,integer)', 'application_schedule(uuid,text,date,date,jsonb,text,integer)', 'quote_price_set(uuid,numeric,text,jsonb,date,date,jsonb)',
    'request_replace(uuid,text,jsonb,smallint[],jsonb,jsonb)'];
  test('G: the twelve definers are the app\'s alone, and the trigger\'s function is nobody\'s', async () => {
    for (const f of app_) {
      const g = (await db.query(`SELECT r AS role, has_function_privilege(r, $1, 'EXECUTE') AS can FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro','public']) r ORDER BY r`, [f])).rows;
      assert.deepEqual(g.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:true', 'mokawlon_ro:false', 'mokawlon_worker:false', 'public:false'], f);
      assert.equal((await db.query('SELECT p.prosecdef AS d, p.proconfig AS c FROM pg_proc p WHERE p.oid = $1::regprocedure', [f])).rows[0].d, true, f);
    }
    const g = (await db.query(`SELECT r AS role, has_function_privilege(r, 'trg_blocks_tell()', 'EXECUTE') AS can FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro','public']) r ORDER BY r`)).rows;
    assert.deepEqual(g.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:false', 'mokawlon_ro:false', 'mokawlon_worker:false', 'public:false']);
  });
  test('G: the previous API\'s call shapes still resolve (OLDCALL): the visit door, the decision door in two arguments', async () => {
    const t = await talk();
    assert.equal((await asApp(t.contractor, 'SELECT application_visit($1, $2::visit_status, $3::timestamptz) AS v', [t.q, 'proposed', iso(2 * DAY)])).rows[0].v, 'proposed');
    assert.equal((await asApp(t.customer, 'SELECT application_decide($1, $2::application_status) AS v', [t.q, 'approved'])).rows[0].v, 'approved');
  });
});

describe('0521 LEG a visit as the loader writes it is driven through every door', () => {
  test('LEG, DB-LEGACY-ETL part 4: a proposal with no proposer, a confirmed visit with none, and a visit on a closed offer — loaded, then every door as the app role', async () => {
    // a proposal whose proposer Firebase never recorded: either side proposes afresh (not `visit_waiting`: it is nobody's), neither answers it
    const t = await talk(); await plant(t, 'proposed', null);
    assert.deepEqual(await visitRefused(t.customer, t, 'confirmed'), named('23514', 'visit_answered_by_other'));
    assert.deepEqual(await visitRefused(t.contractor, t, 'declined'), named('23514', 'visit_answered_by_other'));
    assert.equal(await propose(t.contractor, t, iso(2 * DAY)), 'proposed'); assert.equal((await visitOf(t.q)).by, t.contractor);
    assert.equal(await visit(t.customer, t, 'confirmed'), 'confirmed');
    // a confirmed visit with no proposer: either side may propose a new moment; a closing ends it, and says so
    const u = await talk(); await plant(u, 'confirmed', null);
    assert.equal(await propose(u.customer, u, iso(2 * DAY)), 'proposed');
    const v = await talk(); await plant(v, 'confirmed', null);
    const have = await inbox(v.contractor);
    await asApp(v.customer, "SELECT application_decide($1, 'rejected')", [v.q]);
    assert.equal((await visitOf(v.q)).s, 'none');
    assert.ok((await inbox(v.contractor)).slice(have.length)[0].body.includes(CLAUSE));
    // a loaded visit on a rejected offer is history: a block ends nothing there and does not claim to
    const w = await talk(); await inEtl("UPDATE applications SET status = 'rejected', decided_at = now(), visit_status = 'confirmed', visit_at = now() + interval '2 days' WHERE id = $1", [w.q]);
    const have2 = await inbox(w.contractor);
    await asApp(w.customer, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [w.contractor]);
    assert.ok(!(await inbox(w.contractor)).slice(have2.length)[0].body.includes(CLAUSE));
    assert.equal((await visitOf(w.q)).s, 'confirmed');
    // and the door refuses to arrange a visit on it by its state
    assert.deepEqual(await visitRefused(w.customer, w, 'proposed', iso(2 * DAY)), named('23514', 'visit_quote_live'));
  });
});
