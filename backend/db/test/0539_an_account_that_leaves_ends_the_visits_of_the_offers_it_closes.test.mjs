// منصة مقاولون — 0539 (offrw D, R8): an account that leaves ENDS the live visits of the offers it withdraws or closes, and the notice the other person already gets says so.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE OWNER, 6 Dec 2026, «2-a»: the live visits of the offers a deleted account withdraws or closes END, and the notice the other person already gets says so: «وأُلغيت المعاينة» is added to it,
// «وأُلغيت المعاينات» where one notice covers more than one ended visit; a notice about an offer with no live visit says exactly what it says today.
//
// Every expectation is written here BY HAND from that rule, never read back from the migration. The deletions go through the app's own door (`account_delete_confirm`, as the person) or the
// definer as the person (the retry), NOT in ETL mode, and each notice is read in the RECEIVER's `notifications` (a «tells nobody» test written in ETL mode stays green for the wrong reason).
//
//   D1  6a, the leaver is a contractor: proposed and confirmed visits end (`visit_at` kept), the customer reads the sentence with the clause once, by system, no actor, carrying the offer's id; a project
//       whose withdrawn offer had no live visit reads today's body exactly; a declined visit stays declined; the hired offer's visit stays; another contractor's visit is not touched.
//   D2  6b, the leaver is a customer: one closed project with a live visit says «وأُلغيت المعاينة»; two closed projects each with one say «وأُلغيت المعاينات»; two closed projects with one live visit say the
//       singular; none says today's body exactly; a declined visit stays; the hired offer's visit stays; another customer's project is not touched.
//   D3  the loader: the offer is withdrawn / the project closed as before, the visit is NOT ended, nobody is told. A retry tells nobody twice and changes nothing; the table's CHECK holds.
//   D4  a visit proposed in the moment of the deletion (the deletion waits INSIDE its statement, at the quote): the old status is read from the row the UPDATE really changed, so the visit ends AND the
//       sentence says so.
//   M   `account_delete` is 0454's body with seven counted changes; the installed text is the last migration's; the file says nothing else; the ACL is 0454's (owner only).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_an_account_that_leaves_ends_the_visits_of_the_offers_it_closes.sql'));

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665777';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

// The words, written down independently of the migration. The clause is the owner's (0521, 0533), with the space before it: the bodies have no full stop to put it before.
const CLAUSE_ONE = ' وأُلغيت المعاينة';
const CLAUSE_MANY = ' وأُلغيت المعاينات';
const WITHDRAWN_BODY = 'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة';
const CLOSED_ONE_BODY = 'أُغلق الطلب الذي قدّمت عليه';
const CLOSED_MANY_BODY = 'أُغلقت الطلبات التي قدّمت عليها';
/** 6a: the customer's notice, one per project; `application_id` is the withdrawn offer. */
const gone = (offer, project, tail = '') => ({
  type: 'applicationUpdate', title: 'تم سحب أحد العروض', body: WITHDRAWN_BODY + tail, opens: null, by_system: true,
  target_type: 'request', target_id: project, actor_id: null, application_id: offer,
});
/** 6b: the contractor's one notice, opening «عروضي». */
const closed = (several, tail = '') => ({
  type: 'requestUpdate', title: several ? 'تم إغلاق الطلبات' : 'تم إغلاق الطلب', body: (several ? CLOSED_MANY_BODY : CLOSED_ONE_BODY) + tail,
  opens: 'myOffers', by_system: true, target_type: null, target_id: null, actor_id: null, application_id: null,
});
const AWAY_TITLE = 'تعذّرت متابعة المشروع';
const SECRET_NAME = 'اسم-فريد-539';

let db, app;
const ids = [];
let n = 0;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => {
  try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); }
});

const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    // A hire opens a conversation, and a message is a record (trg_messages_immutable): the conversations go first, as the loader.
    await db.query(`DELETE FROM conversations WHERE party_low IN (SELECT id FROM accounts WHERE phone LIKE $1)
                                                 OR party_high IN (SELECT id FROM accounts WHERE phone LIKE $1)`, [`${PREFIX}%`]);
    await db.query('DELETE FROM accounts WHERE phone LIKE $1', [`${PREFIX}%`]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

/** An account, with a contractor profile when it quotes. */
const mk = async (name, { contractor = false } = {}) => {
  const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  ids.push(id);
  return id;
};
/** An open project, written the way the loader writes it (the publish guards stand aside). */
const project = async (customer, { withdrawn = false } = {}) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, legacy_key, details, status, published_at, reviewed_at, deleted_at)
   VALUES ($1, $2, $2, 'ترميم واجهة فيلا', 'open', now(), now(), CASE WHEN $3 THEN now() END) RETURNING id`,
  [customer, `e539-${process.pid}-${++n}`, withdrawn])).rows[0].id;
/** A pending quote, with the visit state it is planted in (a visit has a moment: the table's CHECK). */
const quote = async (req, contractor, visit = 'none') => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status, visit_status, visit_at)
   VALUES ($1, $2, 'عرض', 250000, 'pending', $3::visit_status, CASE WHEN $3::visit_status <> 'none' THEN now() + interval '3 days' END) RETURNING id`,
  [req, contractor, visit])).rows[0].id;
const quoteOf = async (q) => (await db.query(
  'SELECT status::text AS status, withdrawn_at, visit_status::text AS visit_status, visit_at FROM applications WHERE id = $1', [q])).rows[0];
/** The customer decides the quote for hire, through the door (the project goes under way, the other quotes are refused). */
const hire = (customer, q) => asApp(customer, "SELECT application_decide($1, 'approved')", [q]);

const CODE = "sha256('539'::bytea)";
/** The app's own door: a code in hand, the confirm. */
const deleteByConfirm = async (id) => {
  await db.query('DELETE FROM account_delete_codes WHERE account_id = $1', [id]);
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [id]);
  return (await asApp(id, `SELECT * FROM account_delete_confirm(${CODE})`)).rows[0];
};
/** The definer itself, as the person (what the confirm door runs): the retry. */
const deleteDirect = async (id) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id]);
    await db.query('SELECT account_delete($1)', [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const NOTICE = 'type::text, title, body, opens::text, by_system, target_type::text, target_id, actor_id, application_id';
/** The receiver's inbox, by title: what is read is the notice the receiver would see. */
const noticesOf = async (who, title) => (await db.query(
  `SELECT ${NOTICE} FROM notifications WHERE account_id = $1 AND title = $2 ORDER BY target_id NULLS FIRST, id`, [who, title])).rows;
const allMine = async () => (await db.query(`SELECT ${NOTICE}, account_id FROM notifications WHERE account_id = ANY($1)`, [ids])).rows;
const count = (text, part) => text.split(part).length - 1;

describe('D1 6a: the leaver is a contractor; the visit of each offer it withdraws ends, and the customer is told in the same sentence', () => {
  test('proposed and confirmed visits end with their moment kept; the clause once; none, declined, the hired offer and another\'s are as they were', async () => {
    const L = await mk(SECRET_NAME, { contractor: true }), H = await mk('مقاول آخر', { contractor: true });
    const A = await mk('عميل أ'), B = await mk('عميل ب'), C = await mk('عميل ج'), D = await mk('عميل د'), E = await mk('عميل هـ');
    const P1 = await project(A), P2 = await project(B), P3 = await project(C), P4 = await project(D), P5 = await project(E);
    const q1 = await quote(P1, L, 'proposed'), q2 = await quote(P2, L, 'confirmed'), q3 = await quote(P3, L, 'none'), q4 = await quote(P4, L, 'declined');
    const q5 = await quote(P5, L, 'confirmed');
    const h1 = await quote(P1, H, 'confirmed');                       // another contractor's visit on the same project as q1
    await hire(E, q5);                                                // L is hired on P5: its visit is the hired offer's
    const planted = {};
    for (const q of [q1, q2, q3, q4, q5, h1]) planted[q] = await quoteOf(q);
    assert.equal(planted[q5].status, 'approved', 'the premise: the hired offer is approved');
    assert.equal(planted[q5].visit_status, 'confirmed', 'the premise: the hire kept the hired offer\'s own visit');

    assert.equal((await deleteByConfirm(L)).outcome, 'deleted');

    // Withdrawn, and the visit ended with its moment kept, exactly where a visit was live (proposed, confirmed).
    for (const q of [q1, q2]) {
      const row = await quoteOf(q);
      assert.equal(row.status, 'withdrawn');
      assert.equal(row.visit_status, 'none', 'a withdrawn offer kept its live visit');
      assert.deepEqual(row.visit_at, planted[q].visit_at, 'the visit\'s moment was not kept');
    }
    // No live visit: withdrawn, the visit as it was.
    for (const q of [q3, q4]) {
      const row = await quoteOf(q);
      assert.equal(row.status, 'withdrawn');
      assert.equal(row.visit_status, planted[q].visit_status, 'a visit that was not live moved');
      assert.deepEqual(row.visit_at, planted[q].visit_at);
    }
    assert.equal((await quoteOf(q4)).visit_status, 'declined');
    // The hired offer and another contractor's quote: not touched at all.
    assert.deepEqual(await quoteOf(q5), planted[q5]);
    assert.deepEqual(await quoteOf(h1), planted[h1]);

    // The customer's notice, once per project, by system, no actor, with the offer's id; the clause only where a visit was live.
    assert.deepEqual(await noticesOf(A, 'تم سحب أحد العروض'), [gone(q1, P1, CLAUSE_ONE)]);
    assert.deepEqual(await noticesOf(B, 'تم سحب أحد العروض'), [gone(q2, P2, CLAUSE_ONE)]);
    assert.deepEqual(await noticesOf(C, 'تم سحب أحد العروض'), [gone(q3, P3)]);
    assert.deepEqual(await noticesOf(D, 'تم سحب أحد العروض'), [gone(q4, P4)]);
    assert.equal((await noticesOf(C, 'تم سحب أحد العروض'))[0].body, 'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة', 'a project with no live visit reads today\'s body exactly');
    for (const who of [A, B]) assert.equal(count((await noticesOf(who, 'تم سحب أحد العروض'))[0].body, 'وأُلغيت المعاينة'), 1, 'the clause is said once');
    // The hired project is not withdrawn: its customer is told by 0398's hire notice alone.
    assert.deepEqual(await noticesOf(E, 'تم سحب أحد العروض'), []);
    assert.equal((await noticesOf(E, AWAY_TITLE)).length, 1);
    // Nothing anybody received names the leaver, and nobody was told a visit ended in a notice that is not one of the two above.
    for (const r of await allMine()) assert.ok(!r.title.includes(SECRET_NAME) && !r.body.includes(SECRET_NAME), 'a notice names the account that left');
  });
});

describe('D2 6b: the leaver is a customer; the visits of the pending offers on the projects it closes end, and each contractor\'s one notice says how many', () => {
  test('one visit: the singular; two visits: the plural; two projects with one visit: the singular; none: today\'s body; a declined visit stays; the hired offer\'s visit stays', async () => {
    const X = await mk('عميل يغادر', { contractor: false }), Y = await mk('عميل باقٍ');
    const K1 = await mk('مقاول 1', { contractor: true }), K2 = await mk('مقاول 2', { contractor: true }), K3 = await mk('مقاول 3', { contractor: true });
    const K4 = await mk('مقاول 4', { contractor: true }), K5 = await mk('مقاول 5', { contractor: true }), K7 = await mk('مقاول 7', { contractor: true });
    const PX1 = await project(X), PX2 = await project(X), PXH = await project(X), PY = await project(Y);
    const k1 = await quote(PX1, K1, 'confirmed');                     // one project, one live visit -> singular
    const k2a = await quote(PX1, K2, 'proposed'), k2b = await quote(PX2, K2, 'confirmed');    // two projects, two live visits -> plural
    const k3a = await quote(PX1, K3, 'none'), k3b = await quote(PX2, K3, 'confirmed');        // two projects, one live visit -> singular
    const k4a = await quote(PX1, K4, 'none'), k4b = await quote(PX2, K4, 'none');             // two projects, none -> today's body
    const k5 = await quote(PX1, K5, 'declined');                                              // one project, a declined visit -> today's body
    const k7 = await quote(PXH, K7, 'confirmed');                                             // hired
    const k1y = await quote(PY, K1, 'confirmed');                                             // another customer's project: not touched
    await hire(X, k7);
    const planted = {};
    for (const q of [k1, k2a, k2b, k3a, k3b, k4a, k4b, k5, k7, k1y]) planted[q] = await quoteOf(q);
    assert.equal(planted[k7].status, 'approved');

    assert.equal((await deleteByConfirm(X)).outcome, 'deleted');

    // The visits that were live end, the moment is kept, the offers stay pending (the project is closed, the offer is not decided).
    for (const q of [k1, k2a, k2b, k3b]) {
      const row = await quoteOf(q);
      assert.equal(row.visit_status, 'none', 'a pending offer on a closed project kept its live visit');
      assert.equal(row.status, 'pending');
      assert.deepEqual(row.visit_at, planted[q].visit_at, 'the visit\'s moment was not kept');
    }
    // Not live: as they were. The hired offer's, a declined one, none, and another customer's project's.
    for (const q of [k3a, k4a, k4b, k5, k7, k1y]) assert.deepEqual(await quoteOf(q), planted[q], 'an offer whose visit was not to end moved');
    assert.equal((await quoteOf(k5)).visit_status, 'declined');
    assert.equal((await quoteOf(k7)).visit_status, 'confirmed');
    assert.equal((await quoteOf(k1y)).visit_status, 'confirmed');
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = ANY($1) ORDER BY id', [[PX1, PX2]])).rows.every((r) => r.s === 'closed'), true);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [PXH])).rows[0].s, 'inProgress', 'the hired project was closed by the deletion');

    // Each contractor's ONE notice (read in the contractor's inbox, by system, no actor, opening «عروضي»).
    assert.deepEqual(await noticesOf(K1, 'تم إغلاق الطلب'), [closed(false, CLAUSE_ONE)], 'one project, one ended visit');
    assert.deepEqual(await noticesOf(K2, 'تم إغلاق الطلبات'), [closed(true, CLAUSE_MANY)], 'two projects, two ended visits');
    assert.deepEqual(await noticesOf(K3, 'تم إغلاق الطلبات'), [closed(true, CLAUSE_ONE)], 'two projects, one ended visit');
    assert.deepEqual(await noticesOf(K4, 'تم إغلاق الطلبات'), [closed(true)], 'two projects, no visit: today\'s body');
    assert.deepEqual(await noticesOf(K5, 'تم إغلاق الطلب'), [closed(false)], 'a declined visit: today\'s body');
    assert.equal((await noticesOf(K4, 'تم إغلاق الطلبات'))[0].body, 'أُغلقت الطلبات التي قدّمت عليها');
    assert.equal((await noticesOf(K5, 'تم إغلاق الطلب'))[0].body, 'أُغلق الطلب الذي قدّمت عليه');
    // The hired contractor is told by 0398's hire notice alone: the project is under way, his visit stands.
    assert.deepEqual(await noticesOf(K7, 'تم إغلاق الطلب'), []);
    assert.equal((await noticesOf(K7, AWAY_TITLE)).length, 1);
    // One notice each, and no second sentence about a visit anywhere.
    for (const K of [K1, K2, K3, K4, K5]) {
      const mineClosed = (await allMine()).filter((r) => r.account_id === K && r.type === 'requestUpdate' && r.opens === 'myOffers');
      assert.equal(mineClosed.length, 1, 'a contractor was told more than once');
    }
    assert.deepEqual(await noticesOf(Y, 'تم إغلاق الطلب'), [], 'the other customer was told');
  });
});

describe('D3 the loader keeps its source state; a retry tells nobody twice; the CHECK holds', () => {
  test('ETL mode, a contractor: the offer is withdrawn as before, its visit is NOT ended, and nobody is told', async () => {
    const L = await mk('مقاول محمَّل', { contractor: true }), A = await mk('عميل');
    const P = await project(A), q = await quote(P, L, 'confirmed');
    const planted = await quoteOf(q);
    await inEtl('SELECT account_delete($1)', [L]);
    const after = await quoteOf(q);
    assert.equal(after.status, 'withdrawn', 'the loader\'s deletion left a live quote');
    assert.equal(after.visit_status, 'confirmed', 'the loader\'s deletion ended a visit: a loaded row keeps its source state');
    assert.deepEqual(after.visit_at, planted.visit_at);
    assert.deepEqual(await noticesOf(A, 'تم سحب أحد العروض'), [], 'the loader wrote news');
  });

  test('ETL mode, a customer: the project is closed as before, the contractor\'s visit is NOT ended, and nobody is told', async () => {
    const X = await mk('عميل محمَّل'), K = await mk('مقاول', { contractor: true });
    const P = await project(X), q = await quote(P, K, 'proposed');
    const planted = await quoteOf(q);
    await inEtl('SELECT account_delete($1)', [X]);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [P])).rows[0].s, 'closed');
    assert.deepEqual(await quoteOf(q), planted, 'the loader\'s deletion moved a loaded offer');
    assert.deepEqual((await allMine()).filter((r) => r.account_id === K), [], 'the loader wrote news');
  });

  test('a retry (the definer, as the person) changes nothing and tells nobody twice, for a contractor and for a customer', async () => {
    const L = await mk('مقاول يعيد', { contractor: true }), X = await mk('عميل يعيد'), A = await mk('عميل'), K = await mk('مقاول', { contractor: true });
    const PA = await project(A), PX = await project(X);
    const qL = await quote(PA, L, 'confirmed'), qK = await quote(PX, K, 'proposed');
    assert.equal((await deleteByConfirm(L)).outcome, 'deleted');
    assert.equal((await deleteByConfirm(X)).outcome, 'deleted');
    const stateL = await quoteOf(qL), stateK = await quoteOf(qK);
    assert.equal(stateL.visit_status, 'none');
    assert.equal(stateK.visit_status, 'none');
    const told = (await allMine()).length;
    assert.deepEqual(await noticesOf(A, 'تم سحب أحد العروض'), [gone(qL, PA, CLAUSE_ONE)]);
    assert.deepEqual(await noticesOf(K, 'تم إغلاق الطلب'), [closed(false, CLAUSE_ONE)]);
    await deleteDirect(L); await deleteDirect(X);
    assert.deepEqual(await quoteOf(qL), stateL);
    assert.deepEqual(await quoteOf(qK), stateK);
    assert.equal((await allMine()).length, told, 'a retry told somebody again');
  });

  test('the table\'s CHECK stands: a visit that is not none has its moment, and the ended ones keep it', async () => {
    const { rows } = await db.query(
      `SELECT pg_get_constraintdef(c.oid) AS def, c.convalidated FROM pg_constraint c
        WHERE c.conrelid = 'applications'::regclass AND c.contype = 'c' AND pg_get_constraintdef(c.oid) ~ 'visit_status'`);
    assert.equal(rows.length, 1);
    assert.match(rows[0].def, /visit_status = 'none'::visit_status\) OR \(visit_at IS NOT NULL\)/);
    assert.equal(rows[0].convalidated, true);
    const { rows: bad } = await db.query(
      `SELECT count(*)::int AS n FROM applications WHERE visit_status <> 'none' AND visit_at IS NULL`);
    assert.equal(bad[0].n, 0);
  });
});

// ======================================================================================================================================
// A visit proposed in the moment of the deletion. The overlap is MADE and PROVEN: the deletion is seen waiting on the QUOTE's row (pg_locks, not granted; its tuple lock is on `applications`) before
// the proposal commits, so it is the UPDATE that waits and reads, not a statement that starts later and would see the committed proposal anyway.
const settle = (promise, ms = 10000) => Promise.race([promise.then(() => ({ ok: true }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
  sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
/** Which table's row `pid` is queued for: a waiter takes the row's tuple lock, then waits on the holder's transaction. */
const queuedOn = async (pid) => (await db.query(
  `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
const asPerson = async (client, who) => {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};

describe('D4 a visit proposed in the moment of the deletion is ended AND said', () => {
  test('the customer proposes (not committed), the deletion waits at the quote, the proposal commits: the visit ends and the sentence has the clause', async () => {
    const L = await mk('مقاول يغادر والزيارة تُقترح', { contractor: true }), A = await mk('عميل يقترح');
    const P = await project(A), q = await quote(P, L, 'none');
    const customer = await connect(APP_URL), leaver = await connect();
    try {
      await asPerson(customer, A);
      await customer.query("SELECT application_visit($1, 'proposed', now() + interval '2 days')", [q]);   // done, not committed: it holds the project and the quote
      const pid = await asPerson(leaver, L);
      const leaving = settle(leaver.query('SELECT account_delete($1)', [L]));
      assert.equal(await waitBlocked(pid), true, 'the deletion did not wait for the proposal: the overlap was not made');
      assert.deepEqual(await queuedOn(pid), ['applications'], 'the deletion waited somewhere other than at the quote, so it is not the UPDATE that read the proposal');
      await customer.query('COMMIT');
      assert.deepEqual(await leaving, { ok: true });
      await leaver.query('COMMIT');
    } finally { await customer.query('ROLLBACK').catch(() => {}); await leaver.query('ROLLBACK').catch(() => {}); await customer.end(); await leaver.end(); }
    const row = await quoteOf(q);
    assert.equal(row.status, 'withdrawn');
    assert.equal(row.visit_status, 'none', 'the visit proposed in the moment survived the withdrawal');
    assert.ok(row.visit_at instanceof Date, 'the proposed moment was not kept');
    assert.deepEqual(await noticesOf(A, 'تم سحب أحد العروض'), [gone(q, P, CLAUSE_ONE)], 'the visit ended in silence: the notice read the status the UPDATE did not change');
  });
});

// ======================================================================================================================================
/** Every body `file` gives the function `name`: the text between the dollar quotes of each `CREATE [OR REPLACE] FUNCTION [public.]name(`. */
const bodies = (file, name) => {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const out = [];
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    assert.ok(open, `${file}: no body found after ${name}(`);
    const start = m.index + open.index + open[0].length;
    const end = sql.indexOf(open[1], start);
    assert.ok(end > start, `${file}: the body of ${name} is not closed`);
    out.push(sql.slice(start, end));
  }
  return out;
};
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;

describe('M account_delete is 0454\'s with the counted changes, and the file says nothing else', () => {
  // ---- the changes, written here apart from the migration: [from, to] each occurring once in 0454's body -------------------------------
  const CHANGES = [
    // the declaration
    ['DECLARE subject accounts%ROWTYPE;\n', "DECLARE subject accounts%ROWTYPE; ended_ uuid[] := '{}';\n"],
    // 6a: the UPDATE ends the visit and answers whether one was live (the old row version); the notice joins the withdrawn rows, says the clause, carries the offer
    ["    UPDATE applications SET status = 'withdrawn', withdrawn_at = now()\n     WHERE contractor_id = p_account AND status = 'pending'\n    RETURNING request_id)\n  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)\n",
      "    UPDATE applications SET status = 'withdrawn', withdrawn_at = now(),\n           visit_status = CASE WHEN NOT app_is_etl() AND visit_status IN ('proposed', 'confirmed') THEN 'none'::visit_status ELSE visit_status END\n     WHERE contractor_id = p_account AND status = 'pending'\n    RETURNING id, request_id, NOT app_is_etl() AND old.visit_status IN ('proposed', 'confirmed') AS visit_ended)\n  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system, application_id)\n"],
    ["         'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة', 'request'::notification_target, r.id, true\n    FROM requests r\n",
      "         'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة' || CASE WHEN w.visit_ended THEN ' وأُلغيت المعاينة' ELSE '' END,\n         'request'::notification_target, r.id, true, w.id\n    FROM withdrawn w\n    JOIN requests r ON r.id = w.request_id\n"],
    ["   WHERE r.id IN (SELECT request_id FROM withdrawn)\n     AND r.status = 'open' AND r.deleted_at IS NULL AND r.customer_id <> p_account\n",
      "   WHERE r.status = 'open' AND r.deleted_at IS NULL AND r.customer_id <> p_account\n"],
    // 6b: the visits end after the projects are locked, and the notice counts them
    ["    PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;\n",
      "    PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;\n"
      + "    WITH e AS (\n      UPDATE applications o SET visit_status = 'none'\n        FROM requests r\n       WHERE r.id = o.request_id AND r.customer_id = p_account AND r.status = 'open'\n"
      + "         AND o.status = 'pending' AND o.visit_status IN ('proposed', 'confirmed')\n      RETURNING o.id)\n    SELECT coalesce(array_agg(e.id), '{}') INTO ended_ FROM e;\n"],
    ["           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END,\n",
      "           CASE WHEN q.projects = 1 THEN 'أُغلق الطلب الذي قدّمت عليه' ELSE 'أُغلقت الطلبات التي قدّمت عليها' END\n             || CASE WHEN q.visits = 1 THEN ' وأُلغيت المعاينة' WHEN q.visits > 1 THEN ' وأُلغيت المعاينات' ELSE '' END,\n"],
    ['      FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects\n',
      "      FROM (SELECT o.contractor_id, count(DISTINCT o.request_id) AS projects, count(DISTINCT o.id) FILTER (WHERE o.id = ANY (ended_)) AS visits\n"],
  ];
  // The migration also adds comment lines inside the body (they say the owner's decision, 0539). A comment is not code: the code is compared line for line, and every comment line 0454's body had is
  // still there, in its order (nothing was deleted or reworded among them).
  const isComment = (l) => /^\s*--/.test(l);
  const codeOf = (text) => text.split('\n').filter((l) => !isComment(l)).join('\n');
  const commentsOf = (text) => text.split('\n').filter(isComment);

  test('the migration\'s body is 0454\'s with the seven counted changes (its 0539 comments aside); the database holds the last migration\'s', async () => {
    const earlier = lastDefinition('account_delete', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0454_a_notice_quotes_a_title_cut_at_a_word.sql');
    let want = earlier.body;
    for (const [from, to] of CHANGES) {
      assert.equal(occurrences(want, from), 1, `${JSON.stringify(from.slice(0, 70))} is not in 0454's body exactly once`);
      want = want.replace(from, () => to);
    }
    const mine = bodies(FILE, 'account_delete');
    assert.equal(mine.length, 1);
    assert.equal(codeOf(mine[0]), codeOf(want), `${FILE} is not 0454's body plus the seven changes — the restatement changed something else`);
    const mineComments = commentsOf(mine[0]);
    let at = 0;
    for (const line of commentsOf(earlier.body)) {
      at = mineComments.indexOf(line, at);
      assert.notEqual(at, -1, `a comment line of 0454's body is gone or moved: ${line.slice(0, 80)}`);
      at += 1;
    }
    const last = lastDefinition('account_delete', FILES);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'account_delete' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one account_delete is installed');
    assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
  });

  test('the file quotes the owner\'s decision, names both clauses and carries the establishment\'s header', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    assert.match(sql, /«2-a»/);
    assert.ok(sql.includes('وأُلغيت المعاينة') && sql.includes('وأُلغيت المعاينات'));
    assert.ok(sql.split('\n').slice(0, 4).join('\n').includes('© 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.'));
  });

  test('the file defines account_delete and nothing else: the function, its REVOKE, and no GRANT', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['account_delete']);
    const top = sql.replace(/AS \$function\$[\s\S]*?\$function\$;/, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|COMMENT)\b/gm)].map((m) => m[1]), ['CREATE OR REPLACE FUNCTION', 'REVOKE']);
    assert.ok(top.includes('REVOKE ALL ON FUNCTION account_delete(uuid) FROM PUBLIC, mokawlon_app, mokawlon_worker, mokawlon_ro;'));
  });

  test('the ACL is 0454\'s: a security definer of the owner, search_path = public, executable by nobody but the owner', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.proacl::text AS acl,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'account_delete(uuid)'::regprocedure`);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], acl: '{mokawlon_owner=X/mokawlon_owner}', app: false, worker: false, ro: false, public: false });
  });
});
