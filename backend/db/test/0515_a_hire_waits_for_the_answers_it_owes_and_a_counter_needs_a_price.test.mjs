// منصة مقاولون — 0515: «answer first» (the hire waits for the answers the customer owes), a counter needs a price on the table, a parts price's lines add up, the customer is
// named to a contractor by his first name in the price talk, and «حدد السعر» sets what an offer is missing, its price or its period, whatever steps it already has (offrw B3, the owner, 23 Nov 2026).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every move goes through its door as the app role, signed in, in a transaction of its own; the ETL controls say what the loader may do; the race tests MAKE each overlap and
// PROVE it (the second door seen queued, not granted, in pg_locks before the first commits), both orders.
//
//   AF-PRICE / AF-SCHEDULE   the hire is refused `answer_first` while the contractor's counter (below the 20th round) or the contractor's schedule proposal waits; each answer frees it.
//   HIRE-OWN-WAITING         the customer's OWN waiting price or schedule does not block (H2): the hire goes on at the current price and schedule.
//   HIRE-LEGACY-20TH         a loaded 20-round talk ending in the contractor's counter does not block (H5); the 19th does.
//   HIRE-VISIT-WAITING       a contractor's waiting visit proposal does not block.
//   AF-CLOSED                a schedule proposal the customer could not accept (other milestones, no price, no dates) reads closed and blocks nothing.
//   HIRE-REFUSAL-ORDER       already hired, project_open, hire_blocked and quote_move are asked before answer_first, each pair.
//   AF-ONLY-THE-HIRE         the trigger fires only when a quote BECOMES approved: a refusal, a visit, a withdrawal, a details save pass with a waiting item.
//   AF-ETL / AF-TRIGGER      the loader's hire is not asked; the trigger's shape and grants.
//   AF-RACE                  a hire against a counter, both orders: the project's lock queues them, no 40P01, the answer is by name.
//   PN                       a counter on a priceless offer is `price_not_set` from either side; an answer to a legacy waiting counter still passes; the loader is not asked.
//   PL / TOTAL               a contractor's counter or accept on a parts price must add up to its price (since 0545 a total's too); a customer, a decline and an old cost_* offer are not asked.
//   FN                       the customer is named to the contractor by his FIRST name (incl. «أم خالد»), the contractor to the customer by his name; the actor and ETL are told nothing.
//   PS-REPRICE               «حدد السعر» sets what an offer is missing after a priced step, the price or the period (another row, at most two), and is already_priced only where the price AND the period both stand.
//   G                        grants; the five-argument call of the previous API still resolves.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p515-${process.pid}-`;
let db, app, n = 0;
const session = {};

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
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
    `DELETE FROM rate_limits WHERE scope IN ('schedule', 'offer_details', 'quote_withdraw') AND (key IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine})) OR key ~ '^(contractor|customer):')`,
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

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;

/** A customer, a contractor, an open project and the contractor's pending offer (o.price, default 150,000; o.dates false for none; o.stages for three milestones; o.parts for a parts price of two lines). */
async function talk(o = {}) {
  const customer = await mk(o.customerName ?? 'سالم الحربي', false), contractor = await mk('مؤسسة البناء الحديث');
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
  const price = o.price ?? 150000;
  const hasDates = o.dates !== false;
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on, price_mode) VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, $4, $5, $6) RETURNING id`,
    [req, contractor, price, hasDates ? await day(10) : null, hasDates ? await day(40) : null, o.parts ? 'parts' : 'total'])).rows[0].id;
  if (o.stages) {
    const ends = [await day(20), await day(30), await day(40)];
    await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
                 SELECT $1, w.n::smallint, w.v->>'k', w.v->>'title', (w.v->>'amount')::numeric, (w.v->>'d')::smallint, '', ($2::jsonb->>(w.n::int - 1))::date
                   FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS w(v, n)`,
      [q, JSON.stringify(ends), JSON.stringify([{ k: 'a', title: 'الأساسات', amount: 60000, d: 10 }, { k: 'b', title: 'الهيكل', amount: 50000, d: 20 }, { k: 'c', title: 'التشطيب', amount: 40000, d: 30 }])]);
  }
  if (o.parts || o.lines) {
    for (const [i, amount] of (o.lines ?? [100000, 50000]).entries()) {
      await inEtl('INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, $2, $3, $4)', [q, i + 1, `بند ${i + 1}`, amount]);
    }
  }
  return { customer, contractor, req, q };
}
const ROUND = 'SELECT application_round($1, $2::round_kind, $3, $4, $5, $6::jsonb, $7::jsonb, $8::int) AS n';
const roundArgs = (q, kind, o = {}) => [q, kind, o.price ?? 0, 0, o.note ?? '', o.stages === undefined ? null : JSON.stringify(o.stages), o.lines === undefined ? null : JSON.stringify(o.lines), o.seen ?? null];
const round = (who, t, kind, o = {}) => asApp(who, ROUND, roundArgs(t.q, kind, o)).then((r) => r.rows[0].n);
const roundRefused = (who, t, kind, o = {}) => refusal(() => asApp(who, ROUND, roundArgs(t.q, kind, o)));
const counter = (who, t, price, note = 'سعر أنسب لي') => round(who, t, 'counter', { price, note });
const SCHED = 'SELECT application_schedule($1, $2, $3::date, $4::date, $5::jsonb, $6, $7::int) AS n';
const sched = (who, t, kind, o = {}) => asApp(who, SCHED, [t.q, kind, o.start ?? null, o.end ?? null, o.stages === undefined ? null : JSON.stringify(o.stages), o.note ?? null, o.seen ?? null]).then((r) => r.rows[0].n);
const hire = (t) => asApp(t.customer, "SELECT application_decide($1, 'approved') AS v", [t.q]);
const hireRefused = (t) => refusal(() => hire(t));
const AF = named('23514', 'answer_first');
/** The loader's own call of the round door: ETL mode with an account signed in (as the 0512 control does). */
const etlRound = async (who, q, kind, price, note) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [who]);
    const r = await db.query("SELECT application_round($1, $2::round_kind, $3, 0, $4) AS n", [q, kind, price, note]);
    await db.query('COMMIT'); return r.rows[0].n;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const status = async (t) => (await db.query('SELECT a.status::text AS a, r.status::text AS r, a.price::float AS price FROM applications a JOIN requests r ON r.id = a.request_id WHERE a.id = $1', [t.q])).rows[0];
const inbox = async (who) => (await db.query('SELECT title, body, actor_id, application_id FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;
const roundsOf = async (q) => (await db.query('SELECT ordinal, kind::text AS kind, by_role::text AS by, price::float AS price FROM negotiation_rounds WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
/** A talk of `count` rounds written as the loader would, alternating, the FIRST by `first`; the last is always a counter (an acceptance would end the talk). */
async function loadTalk(t, count, first) {
  const sides = first === 'contractor' ? [t.contractor, t.customer] : [t.customer, t.contractor];
  const roles = first === 'contractor' ? ['contractor', 'customer'] : ['customer', 'contractor'];
  for (let i = 1; i <= count; i++) {
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, note, at)
                 VALUES ($1, $2, $3, $4::party_role, 'counter', $5, 'ملاحظة', now() - ($6 || ' minutes')::interval)`,
      [t.q, i, sides[(i - 1) % 2], roles[(i - 1) % 2], 100000 + i * 100, String(60 - i)]);
  }
}

describe('0515 AF «answer first»: the hire waits for the answers the customer owes', () => {
  test('AF-PRICE: a contractor\'s counter waits -> the hire is refused answer_first, nothing moves and nobody is told; each answer frees it', async () => {
    const t = await talk();
    await counter(t.contractor, t, 140000);
    const before = [(await inbox(t.customer)).length, (await inbox(t.contractor)).length];
    assert.deepEqual(await hireRefused(t), AF);
    assert.deepEqual(await status(t), { a: 'pending', r: 'open', price: 140000 }, 'the refused hire moved nothing');
    assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length], before, 'a refused hire tells nobody');
    assert.equal((await db.query('SELECT 1 FROM engagements WHERE application_id = $1', [t.q])).rowCount, 0, 'no engagement was made');
    assert.equal(await round(t.customer, t, 'declined'), 'declined');
    assert.equal((await hire(t)).rows[0].v, 'approved', 'a declined counter is answered: the hire goes on at the standing price');
    assert.equal((await status(t)).a, 'approved');
  });
  test('AF-PRICE: an ACCEPTED counter is answered too (the agreed price is hired)', async () => {
    const t = await talk();
    await counter(t.contractor, t, 140000);
    assert.deepEqual(await hireRefused(t), AF);
    assert.equal(await round(t.customer, t, 'accepted'), 'agreed');
    assert.equal((await hire(t)).rows[0].v, 'approved');
    assert.equal((await status(t)).price, 140000);
  });
  test('AF-PRICE: the customer counters back (which answers the contractor\'s): his OWN counter waits on the contractor and does not block (H2)', async () => {
    const t = await talk();
    await counter(t.contractor, t, 140000);
    await counter(t.customer, t, 130000, 'هذا ما أستطيعه');
    assert.deepEqual((await roundsOf(t.q)).map((r) => [r.by, r.kind]), [['contractor', 'counter'], ['customer', 'counter']]);
    assert.equal((await hire(t)).rows[0].v, 'approved', 'the customer\'s own waiting counter does not block');
    assert.equal((await status(t)).price, 140000, 'the hire is at the CURRENT price: the offer\'s, not the waiting counter\'s');
  });
  test('AF-PRICE: a latest round that is an ANSWER waits on nobody: the contractor declined, or accepted, the customer\'s counter -> the hire goes on', async () => {
    const t = await talk();
    await counter(t.customer, t, 120000, 'أريده أقل');
    assert.equal(await round(t.contractor, t, 'declined'), 'declined');
    assert.deepEqual((await roundsOf(t.q)).map((r) => [r.by, r.kind]), [['customer', 'counter'], ['contractor', 'declined']]);
    assert.equal((await hire(t)).rows[0].v, 'approved', 'the contractor\'s own decline is not an item waiting on the customer');
    const u = await talk();
    await counter(u.customer, u, 120000, 'أريده أقل');
    assert.equal(await round(u.contractor, u, 'accepted'), 'agreed');
    assert.equal((await hire(u)).rows[0].v, 'approved', 'the contractor\'s own acceptance is not an item waiting on the customer');
    assert.equal((await status(u)).price, 120000);
  });
  // The schedule twin of the test above (review A, LOW-1): the trigger asks `ls.kind = 'proposed'` and nothing else about the latest schedule row's KIND, so a contractor's
  // ANSWER (a refusal or an acceptance of the customer's proposal) as the latest row leaves the hire free. Without the kind test the hire answered answer_first and the app
  // drew no answer to give: a dead end.
  const schedOf = async (q) => (await db.query('SELECT ordinal, kind, by_role AS by FROM schedule_rounds WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
  test('AF-SCHEDULE: a latest schedule row that is an ANSWER waits on nobody: the contractor refused, or accepted, the customer\'s proposal -> the hire goes on', async () => {
    const t = await talk();
    await sched(t.customer, t, 'proposed', { start: await day(11), end: await day(41), note: 'موعد يناسبني' });
    await sched(t.contractor, t, 'refused', { note: 'لا يناسبني' });
    assert.deepEqual((await schedOf(t.q)).map((r) => [r.by, r.kind]), [['customer', 'proposed'], ['contractor', 'refused']]);
    assert.equal((await hire(t)).rows[0].v, 'approved', 'the contractor\'s own refusal is not an item waiting on the customer');
    const u = await talk();
    await sched(u.customer, u, 'proposed', { start: await day(11), end: await day(41), note: 'موعد يناسبني' });
    await sched(u.contractor, u, 'accepted');
    assert.deepEqual((await schedOf(u.q)).map((r) => [r.by, r.kind]), [['customer', 'proposed'], ['contractor', 'accepted']]);
    assert.equal((await hire(u)).rows[0].v, 'approved', 'the contractor\'s own acceptance is not an item waiting on the customer');
  });
  test('AF-PRICE: the contractor\'s counter AT the nineteenth round blocks; a loaded one AT the twentieth does not (H5, DB-HIRE-LEGACY-20TH), and then the hire is at the standing price', async () => {
    const t19 = await talk();
    await loadTalk(t19, 19, 'contractor');           // 1, 3, … 19 are the contractor's: the nineteenth is his counter
    assert.deepEqual((await roundsOf(t19.q)).at(-1), { ordinal: 19, kind: 'counter', by: 'contractor', price: 101900 });
    assert.deepEqual(await hireRefused(t19), AF, 'a counter at the nineteenth round can be answered at the twentieth');
    const t20 = await talk();
    await loadTalk(t20, 20, 'customer');             // 2, 4, … 20 are the contractor's: the twentieth is his counter
    assert.deepEqual((await roundsOf(t20.q)).at(-1), { ordinal: 20, kind: 'counter', by: 'contractor', price: 102000 });
    assert.deepEqual(await roundRefused(t20.customer, t20, 'accepted'), named('23514', 'rounds_full'), 'such a counter can never be answered: the twenty-first round of any kind is refused');
    assert.equal((await hire(t20)).rows[0].v, 'approved', 'a legacy twentieth counter is the standing price and does not block');
  });
  test('AF-SCHEDULE: a contractor\'s schedule proposal waits -> answer_first; «رفض» frees it, and so does «قبول»', async () => {
    const t = await talk({ stages: false });
    await sched(t.contractor, t, 'proposed', { start: await day(12), end: await day(42), note: 'أحتاج وقتًا إضافيًا' });
    assert.deepEqual(await hireRefused(t), AF);
    assert.equal((await status(t)).a, 'pending');
    await sched(t.customer, t, 'refused', { note: 'لا' });
    assert.equal((await hire(t)).rows[0].v, 'approved');
    const u = await talk();
    await sched(u.contractor, u, 'proposed', { start: await day(12), end: await day(42), note: 'أحتاج وقتًا إضافيًا' });
    assert.deepEqual(await hireRefused(u), AF);
    await sched(u.customer, u, 'accepted');
    assert.equal((await hire(u)).rows[0].v, 'approved');
  });
  test('AF-SCHEDULE: a proposal with milestones blocks too, and the customer\'s OWN schedule proposal does not (H2), the hire keeping the current dates', async () => {
    const t = await talk({ stages: true });
    const stages = [{ stageKey: 'a', endsOn: await day(22) }, { stageKey: 'b', endsOn: await day(32) }, { stageKey: 'c', endsOn: await day(42) }];
    await sched(t.contractor, t, 'proposed', { start: await day(12), end: await day(42), stages, note: 'مراحل أطول' });
    assert.deepEqual(await hireRefused(t), AF);
    await sched(t.customer, t, 'proposed', { start: await day(11), end: await day(41), note: 'موعدي أنا' });   // answers the waiting one: now the customer's own proposal is the latest
    const dates = (await db.query('SELECT starts_on::text AS s, ends_on::text AS e FROM applications WHERE id = $1', [t.q])).rows[0];
    assert.equal((await hire(t)).rows[0].v, 'approved', 'the customer\'s own waiting schedule does not block');
    assert.deepEqual((await db.query('SELECT starts_on::text AS s, ends_on::text AS e FROM applications WHERE id = $1', [t.q])).rows[0], dates, 'the hire goes on at the current schedule');
  });
  test('HIRE-OWN-WAITING: both of the customer\'s own items waiting (a price and a schedule) -> the hire goes on, the price and the dates as they stand', async () => {
    const t = await talk();
    await counter(t.customer, t, 120000, 'أريده أقل');
    await sched(t.customer, t, 'proposed', { start: await day(11), end: await day(41), note: 'موعد يناسبني' });
    const before = (await status(t)).price;
    assert.equal((await hire(t)).rows[0].v, 'approved');
    assert.equal((await status(t)).price, before);
    assert.deepEqual((await roundsOf(t.q)).map((r) => r.by), ['customer'], 'the waiting proposal stays unanswered');
  });
  test('HIRE-VISIT-WAITING: a contractor\'s waiting VISIT proposal does not block the hire (LOW-9)', async () => {
    const t = await talk();
    await asApp(t.contractor, "SELECT application_visit($1, 'proposed', now() + interval '3 days') AS v", [t.q]);
    assert.equal((await db.query('SELECT visit_status::text AS v FROM applications WHERE id = $1', [t.q])).rows[0].v, 'proposed');
    assert.equal((await hire(t)).rows[0].v, 'approved');
  });
  test('AF-CLOSED: a contractor\'s proposal the customer could not accept reads closed and does not block (other milestones; no price; no dates)', async () => {
    // Other milestones: the proposal dated a, b, c; the offer now has a, b, d.
    const t = await talk({ stages: true });
    await sched(t.contractor, t, 'proposed', { start: await day(12), end: await day(42), stages: [{ stageKey: 'a', endsOn: await day(22) }, { stageKey: 'b', endsOn: await day(32) }, { stageKey: 'c', endsOn: await day(42) }], note: 'مراحل أطول' });
    assert.deepEqual(await hireRefused(t), AF, 'control: while its milestones are the offer\'s, it blocks');
    await inEtl("UPDATE proposed_stages SET stage_key = 'd' WHERE application_id = $1 AND stage_key = 'c'", [t.q]);
    assert.equal((await hire(t)).rows[0].v, 'approved', 'a proposal for other milestones can no longer be accepted (stages_changed), so it blocks nothing');
    // A proposal that dated none, on an offer that has milestones now.
    const u = await talk();
    await sched(u.contractor, u, 'proposed', { start: await day(12), end: await day(42), note: 'بلا مراحل' });
    assert.deepEqual(await hireRefused(u), AF);
    await inEtl("INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on) VALUES ($1, 1, 'z', 'مرحلة', 150000, 30, '', $2)", [u.q, await day(40)]);
    assert.equal((await hire(u)).rows[0].v, 'approved');
    // No price, no dates: «رفض» is still possible, but the acceptance is `schedule_needs_terms`, as the app draws it.
    const v = await talk();
    await sched(v.contractor, v, 'proposed', { start: await day(12), end: await day(42), note: 'موعد أطول' });
    await inEtl('UPDATE applications SET starts_on = NULL, ends_on = NULL WHERE id = $1', [v.q]);
    assert.equal((await hire(v)).rows[0].v, 'approved', 'an offer with no dates: its proposal reads closed');
    const w = await talk();
    await sched(w.contractor, w, 'proposed', { start: await day(12), end: await day(42), note: 'موعد أطول' });
    await inEtl('UPDATE applications SET price = 0 WHERE id = $1', [w.q]);
    assert.equal((await hire(w)).rows[0].v, 'approved', 'an offer with no price: its proposal reads closed');
  });
  test('HIRE-REFUSAL-ORDER: with a contractor\'s counter waiting, each question the decision door asks first is answered first (already hired, project_open, hire_blocked, quote_move)', async () => {
    const mkWaiting = async () => { const t = await talk(); await counter(t.contractor, t, 140000); return t; };
    // already hired: a rival's hire first.
    const a = await mkWaiting();
    const rival = await mk('مقاول منافس');
    const qr = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 180000) RETURNING id", [a.req, rival])).rows[0].id;
    await asApp(a.customer, "SELECT application_decide($1, 'approved')", [qr]);
    assert.deepEqual(await hireRefused(a), named('23505', 'request_already_hired'));
    // the project is not open.
    const b = await mkWaiting();
    await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [b.req]);
    assert.deepEqual(await hireRefused(b), named('23514', 'project_open'));
    // a block between the pair.
    const c = await mkWaiting();
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [c.contractor, c.customer]);
    assert.deepEqual(await hireRefused(c), named('23514', 'hire_blocked'));
    // a quote that cannot move (refused earlier).
    const d = await mkWaiting();
    await inEtl("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [d.q]);
    assert.deepEqual(await hireRefused(d), named('23514', 'quote_move'));
    // and with none of them, the counter is what refuses.
    const e = await mkWaiting();
    assert.deepEqual(await hireRefused(e), AF);
  });
  test('AF-ONLY-THE-HIRE: with a counter AND a schedule proposal waiting, only a quote BECOMING approved is asked: a refusal, a visit, a withdrawal, a details save and a project edit pass', async () => {
    const t = await talk();
    await counter(t.contractor, t, 140000);
    await sched(t.contractor, t, 'proposed', { start: await day(12), end: await day(42), note: 'موعد أطول' });
    await asApp(t.contractor, "SELECT application_visit($1, 'proposed', now() + interval '3 days') AS v", [t.q]);
    await asApp(t.contractor, "SELECT quote_details_set($1, 'رسالة محدثة للعميل عن العرض') AS v", [t.req]);
    assert.deepEqual(await hireRefused(t), AF, 'control: the hire is what is asked');
    assert.equal((await asApp(t.customer, "SELECT application_decide($1, 'rejected') AS v", [t.q])).rows[0].v, 'rejected', 'a refusal is not a hire');
    const u = await talk();
    await counter(u.contractor, u, 140000);
    await asApp(u.contractor, 'SELECT application_withdraw($1)', [u.q]);
    assert.equal((await status(u)).a, 'withdrawn', 'a withdrawal is not a hire');
    // an UPDATE of the quote's other columns: the loader's own touch, and the owner's touch of the row, under no ETL mode.
    const w = await talk();
    await counter(w.contractor, w, 140000);
    await db.query("UPDATE applications SET message = 'عرض بنص جديد وتنفيذ متقن' WHERE id = $1", [w.q]);
    await db.query("UPDATE applications SET status = 'pending' WHERE id = $1", [w.q]);
    assert.equal((await status(w)).a, 'pending', 'an update that does not make the quote approved is not asked');
  });
  test('AF-ETL: the loader\'s hire of a quote with a waiting counter is history and passes; so does its un-hire and re-hire', async () => {
    const t = await talk();
    await counter(t.contractor, t, 140000);
    await inEtl("SELECT application_decide($1, 'approved')", [t.q]);
    assert.equal((await status(t)).a, 'approved');
  });
  test('AF-TRIGGER: one BEFORE UPDATE OF status trigger, only when the status becomes approved, a definer nobody may call', async () => {
    const trg = (await db.query(`SELECT pg_get_triggerdef(t.oid) AS def, t.tgenabled AS en, p.prosecdef AS secdef, pg_get_userbyid(p.proowner) AS owner, p.proacl::text AS acl
      FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid WHERE t.tgrelid = 'applications'::regclass AND t.tgname = 'applications_answer_first'`)).rows[0];
    assert.match(trg.def, /BEFORE UPDATE OF status ON public\.applications FOR EACH ROW WHEN \(\(\(new\.status = 'approved'::application_status\) AND \(old\.status IS DISTINCT FROM 'approved'::application_status\)\)\)/);
    assert.equal(trg.en, 'O');
    assert.equal(trg.secdef, true);
    assert.equal(trg.owner, 'mokawlon_owner');
    assert.doesNotMatch(trg.acl ?? '', /\{=X|,=X|mokawlon_app=|mokawlon_worker=|mokawlon_ro=/, 'nobody but the owner may call the trigger function');
    assert.equal((await db.query("SELECT count(*)::int AS c FROM pg_trigger WHERE tgrelid = 'applications'::regclass AND NOT tgisinternal AND tgname = 'applications_answer_first'")).rows[0].c, 1);
  });
});

describe('0515 AF-RACE a hire against a counter', () => {
  const settle = (promise, ms = 15000) => Promise.race([
    promise.then((r) => ({ ok: true, v: r?.rows?.[0]?.n ?? r?.rows?.[0]?.v ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
    sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
  const waitBlocked = async (pid) => {
    for (let i = 0; i < 200; i++) {
      if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
      await sleep(50);
    }
    return false;
  };
  const opened = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };
  test('AF-RACE: the counter first (uncommitted), the hire second: the hire queues behind the project, reads the committed counter and is refused answer_first; no 40P01', async () => {
    const t = await talk();
    const first = await opened(t.contractor), second = await opened(t.customer);
    let end;
    try {
      assert.equal((await settle(first.c.query(ROUND, roundArgs(t.q, 'counter', { price: 140000, note: 'أقل' })))).ok, true);
      const going = settle(second.c.query("SELECT application_decide($1, 'approved') AS v", [t.q]));
      assert.equal(await waitBlocked(second.pid), true, 'the hire did not wait for the counter');
      await first.c.query('COMMIT');
      end = await going;
      await second.c.query('COMMIT').catch(() => {});
    } finally { await closeAll(first, second); }
    assert.notEqual(end.code, '40P01');
    assert.deepEqual({ code: end.code, constraint: end.constraint }, AF, JSON.stringify(end));
    assert.equal((await status(t)).a, 'pending');
  });
  test('AF-RACE, the other order: the hire first (uncommitted), the counter second: the counter queues, reads a quote that is hired and is refused by name, nothing written; no 40P01', async () => {
    const t = await talk();
    const first = await opened(t.customer), second = await opened(t.contractor);
    let end;
    try {
      assert.equal((await settle(first.c.query("SELECT application_decide($1, 'approved') AS v", [t.q]))).ok, true);
      const going = settle(second.c.query(ROUND, roundArgs(t.q, 'counter', { price: 140000, note: 'أقل' })));
      assert.equal(await waitBlocked(second.pid), true, 'the counter did not wait for the hire');
      await first.c.query('COMMIT');
      end = await going;
    } finally { await closeAll(first, second); }
    assert.notEqual(end.code, '40P01');
    assert.deepEqual({ code: end.code, constraint: end.constraint }, named('23514', 'quote_negotiable'), JSON.stringify(end));
    assert.equal((await roundsOf(t.q)).length, 0, 'the counter wrote nothing');
    assert.equal((await status(t)).a, 'approved');
  });
});

describe('0515 PN «price_not_set»: a counter needs a price on the table', () => {
  const NOT_SET = named('23514', 'price_not_set');
  test('PN: on a priceless offer a counter is price_not_set from EITHER side, and nothing is written or told', async () => {
    const t = await talk({ price: 0 });
    assert.deepEqual(await roundRefused(t.contractor, t, 'counter', { price: 90000, note: 'سعري' }), NOT_SET);
    assert.deepEqual(await roundRefused(t.customer, t, 'counter', { price: 80000, note: 'سعري' }), NOT_SET);
    assert.equal((await roundsOf(t.q)).length, 0);
    assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length], [0, 0]);
  });
  test('PN: the same counter on a priced offer passes (control)', async () => {
    const t = await talk();
    assert.equal(await counter(t.customer, t, 120000), 'countered');
  });
  test('PN: a legacy waiting counter on a priceless offer is still ANSWERED: an acceptance prices the offer, a decline passes (not asked of answers)', async () => {
    const t = await talk({ price: 0 });
    await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, note) VALUES ($1, 1, $2, 'customer', 'counter', 90000, 'سعري')", [t.q, t.customer]);
    assert.equal(await round(t.contractor, t, 'accepted'), 'agreed');
    assert.equal((await status(t)).price, 90000, 'the acceptance is what gives the offer its price');
    const u = await talk({ price: 0 });
    await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, note) VALUES ($1, 1, $2, 'customer', 'counter', 90000, 'سعري')", [u.q, u.customer]);
    assert.equal(await round(u.contractor, u, 'declined'), 'declined');
  });
  test('PN: the loader is not asked (a loaded counter on a priceless offer)', async () => {
    const t = await talk({ price: 0 });
    assert.equal(await etlRound(t.customer, t.q, 'counter', 90000, 'سعري'), 'countered', 'the loader is not refused price_not_set');
    assert.equal((await roundsOf(t.q)).length, 1, 'the control: the round was recorded, so the silence below proves something');
    assert.equal((await inbox(t.contractor)).length, 0);
  });
});

describe('0515 PL / TOTAL a parts price\'s lines add up', () => {
  const MISMATCH = named('23514', 'lines_mismatch');
  const lines = (a, b) => [{ ordinal: 1, amount: a }, { ordinal: 2, amount: b }];
  const sumLines = async (q) => Number((await db.query('SELECT coalesce(sum(amount), 0)::float AS s FROM quote_price_lines WHERE application_id = $1', [q])).rows[0].s);
  test('PL: a contractor\'s counter in parts mode without line amounts is lines_mismatch; with lines that add up to the new price it passes and the lines are re-split', async () => {
    const t = await talk({ parts: true });
    assert.deepEqual(await roundRefused(t.contractor, t, 'counter', { price: 140000, note: 'أقل' }), MISMATCH);
    assert.deepEqual(await roundRefused(t.contractor, t, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 40000) }), MISMATCH, 'lines that do not add up to the new price');
    assert.equal((await roundsOf(t.q)).length, 0, 'a refused counter wrote nothing');
    assert.equal(await round(t.contractor, t, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 50000) }), 'countered');
    assert.equal(await sumLines(t.q), 140000);
  });
  test('PL: a contractor\'s ACCEPTANCE of the customer\'s counter in parts mode: lines_mismatch without lines, passes with lines that add up to the accepted price', async () => {
    const t = await talk({ parts: true });
    await counter(t.customer, t, 120000);
    assert.deepEqual(await roundRefused(t.contractor, t, 'accepted'), MISMATCH);
    assert.equal(await round(t.contractor, t, 'accepted', { lines: lines(70000, 50000) }), 'agreed');
    assert.equal(await sumLines(t.q), 120000);
  });
  test('PL: the CUSTOMER is never asked: he accepts a contractor\'s counter whose lines do not add up (not his to mend), and a decline passes', async () => {
    const t = await talk({ parts: true });
    await round(t.contractor, t, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 50000) });
    await inEtl('UPDATE quote_price_lines SET amount = amount + 5 WHERE application_id = $1 AND ordinal = 1', [t.q]);
    assert.equal(await round(t.customer, t, 'accepted'), 'agreed');
    const u = await talk({ parts: true });
    await round(u.contractor, u, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 50000) });
    await inEtl('UPDATE quote_price_lines SET amount = amount + 5 WHERE application_id = $1 AND ordinal = 1', [u.q]);
    assert.equal(await round(u.customer, u, 'declined'), 'declined');
    const v = await talk({ parts: true });
    await counter(v.customer, v, 120000);
    assert.equal(await round(v.contractor, v, 'declined'), 'declined', 'the contractor\'s decline carries no number and is not asked of lines');
  });
  test('TOTAL: since 0545 a TOTAL price\'s lines are asked too (the owner, 7 Dec 2026; 0545\'s own suite holds every case); a parts offer with NO line rows (the old cost_* shape) is not', async () => {
    const t = await talk({ lines: [100000, 30000] });     // price_mode total, lines explain 130,000 of 150,000
    assert.deepEqual(await roundRefused(t.contractor, t, 'counter', { price: 140000, note: 'سعر أنسب لي' }), MISMATCH, 'until 0545 a total\'s lines were held to nothing');
    const u = await talk();
    await db.query("UPDATE applications SET price_mode = 'parts', cost_labour = 90000, cost_materials = 60000 WHERE id = $1", [u.q]);
    assert.equal(await counter(u.contractor, u, 140000), 'countered', 'no line rows: nothing to add up');
  });
  test('PL: the check reads the lines AFTER the call\'s own amounts were written (the sheet\'s lines are what is held to the price)', async () => {
    const t = await talk({ parts: true });
    assert.equal(await round(t.contractor, t, 'counter', { price: 150000, note: 'نفس المبلغ', lines: lines(100000, 50000) }).catch((e) => e.constraint), 'same_price', 'control: a counter at the standing price is its own refusal');
    assert.equal(await round(t.contractor, t, 'counter', { price: 160000, note: 'أعلى', lines: lines(110000, 50000) }), 'countered');
    assert.equal(await sumLines(t.q), 160000);
  });
});

describe('0515 FN the customer is named to the contractor by his first name', () => {
  const bodyOf = async (who) => (await inbox(who)).map((r) => r.body).join(' | ');
  test('FN-ROUND: a customer «محمد القحطاني» counters, accepts and declines: the contractor reads «محمد» and never «القحطاني»; the contractor is named in full to the customer', async () => {
    const t = await talk({ customerName: 'محمد القحطاني' });
    await counter(t.customer, t, 140000, 'أقل');                      // customer counter -> contractor
    await round(t.contractor, t, 'counter', { price: 145000, note: 'سعر وسط' });   // contractor -> customer (also answers the customer's)
    await round(t.customer, t, 'declined');                          // customer's decline -> contractor
    const mine_ = await bodyOf(t.contractor);
    assert.match(mine_, /محمد/);
    assert.doesNotMatch(mine_, /القحطاني/, 'the family name never reaches the contractor');
    assert.equal((await inbox(t.contractor)).length, 2, 'the counter and the decline, each once');
    assert.match(await bodyOf(t.customer), /مؤسسة البناء الحديث/, 'the contractor keeps his name to the customer');
    const u = await talk({ customerName: 'محمد القحطاني' });
    await counter(u.contractor, u, 140000);
    await round(u.customer, u, 'accepted');
    assert.doesNotMatch(await bodyOf(u.contractor), /القحطاني/);
    assert.match(await bodyOf(u.contractor), /محمد/);
  });
  test('FN-UMM: «أم خالد الحربي» is «أم خالد», not «أم» and not the family name; a name with no first name to publish is «العميل»', async () => {
    const t = await talk({ customerName: 'أم خالد الحربي' });
    await counter(t.customer, t, 140000, 'أقل');
    const b = await bodyOf(t.contractor);
    assert.match(b, /أم خالد/);
    assert.doesNotMatch(b, /الحربي/);
    assert.doesNotMatch(b, /أم يقترح/, 'not cut to «أم» alone');
    const u = await talk({ customerName: '٣٣٣ شركة' });
    await counter(u.customer, u, 140000, 'أقل');
    assert.match(await bodyOf(u.contractor), /العميل/);
  });
  test('FN-ROUND: the actor is told nothing; a notice carries the offer\'s id; the loader tells nobody', async () => {
    const t = await talk({ customerName: 'محمد القحطاني' });
    await counter(t.customer, t, 140000, 'أقل');
    assert.equal((await inbox(t.customer)).length, 0, 'the person who acted is told nothing');
    assert.equal((await inbox(t.contractor))[0].application_id, t.q);
    const u = await talk({ customerName: 'محمد القحطاني' });
    assert.equal(await etlRound(u.customer, u.q, 'counter', 140000, 'سعر'), 'countered');
    assert.equal((await roundsOf(u.q)).length, 1, 'the control: the loader\'s round was recorded');
    assert.equal((await inbox(u.contractor)).length, 0, 'ETL mode tells nobody');
  });
});

describe('0515 PS-REPRICE «حدد السعر» sets what an offer is missing, whatever steps it has', () => {
  const PRICE = "SELECT quote_price_set($1, $2, NULL, NULL, $3::date, $4::date, NULL) AS id";
  const priceSet = (t, price, s, e) => asApp(t.contractor, PRICE, [t.req, price, s, e]);
  const changes = async (q) => (await db.query("SELECT ordinal, kind, changed, price::float AS price FROM offer_changes WHERE application_id = $1 ORDER BY ordinal", [q])).rows;
  test('PS-REPRICE: priced, then put back to zero (the deployed re-file could), then priced AGAIN: a second priced row, the customer told; then already_priced for good', async () => {
    const t = await talk({ price: 0, dates: false });
    await priceSet(t, 150000, await day(10), await day(40));
    assert.deepEqual((await changes(t.q)).map((c) => [c.ordinal, c.kind, c.price]), [[1, 'priced', 150000]]);
    await inEtl('UPDATE applications SET price = 0 WHERE id = $1', [t.q]);            // what a re-file at no price did
    const told = (await inbox(t.customer)).length;
    const [d10, d40] = [await day(10), await day(40)];
    assert.deepEqual(await refusal(() => priceSet(t, 120000, d10, d40)), named('23514', 'already_priced'), 'the dates stand: a value that exists is never changed here');
    await asApp(t.contractor, 'SELECT quote_price_set($1, $2, NULL, NULL, NULL, NULL, NULL) AS id', [t.req, 120000]);
    assert.deepEqual((await changes(t.q)).map((c) => [c.ordinal, c.kind, c.price]), [[1, 'priced', 150000], [2, 'priced', 120000]]);
    assert.equal((await status(t)).price, 120000);
    assert.equal((await inbox(t.customer)).length, told + 1, 'the customer is told once more');
    assert.deepEqual(await refusal(() => asApp(t.contractor, 'SELECT quote_price_set($1, $2, NULL, NULL, NULL, NULL, NULL)', [t.req, 90000])), named('23514', 'already_priced'),
      'the price and the period stand: the door is closed again');
  });
  test('PS-REPRICE: a priced step, a price that STANDS and the dates gone (the deployed re-file cleared them): «حدد السعر» sets the PERIOD, a second priced row, the customer told; then already_priced for good', async () => {
    const t = await talk({ price: 0, dates: false });
    await priceSet(t, 150000, await day(10), await day(40));
    await inEtl('UPDATE applications SET starts_on = NULL, ends_on = NULL WHERE id = $1', [t.q]);   // what a re-file at no dates did
    const told = (await inbox(t.customer)).length;
    const [d12, d42] = [await day(12), await day(42)];
    assert.deepEqual(await refusal(() => priceSet(t, 90000, d12, d42)), named('23514', 'already_priced'), 'the price stands: a value that exists is never changed here');
    assert.equal((await changes(t.q)).length, 1, 'the refusal wrote nothing');
    await priceSet(t, null, d12, d42);
    assert.deepEqual((await changes(t.q)).map((c) => [c.ordinal, c.kind, c.changed, c.price]), [[1, 'priced', ['price', 'period'], 150000], [2, 'priced', ['period'], null]]);
    const row = (await db.query('SELECT price::float AS price, starts_on::text AS s, ends_on::text AS e FROM applications WHERE id = $1', [t.q])).rows[0];
    assert.deepEqual(row, { price: 150000, s: d12, e: d42 }, 'the price is as it was and the period is the one sent');
    assert.equal((await inbox(t.customer)).length, told + 1, 'the customer is told once more');
    assert.deepEqual(await refusal(() => priceSet(t, null, d12, d42)), named('23514', 'already_priced'), 'the price AND the period stand: the door is closed');
  });
  test('PS-REPRICE: the price AND the period both set is already_priced, whatever the steps; one half sent while that half stands is already_priced too', async () => {
    const t = await talk({ price: 0, dates: false });
    await priceSet(t, 150000, await day(10), await day(40));
    assert.deepEqual(await refusal(() => asApp(t.contractor, 'SELECT quote_price_set($1, NULL, NULL, NULL, NULL, NULL, NULL)', [t.req])), named('23514', 'already_priced'), 'nothing sent, nothing missing');
    const [d12, d42] = [await day(12), await day(42)];
    assert.deepEqual(await refusal(() => priceSet(t, null, d12, d42)), named('23514', 'already_priced'), 'the period stands');
    assert.equal((await changes(t.q)).length, 1);
    // a price at zero with the dates standing: dates sent are refused, the price alone is taken (the first test's mirror)
    const u = await talk({ price: 0 });
    assert.deepEqual(await refusal(() => priceSet(u, 120000, d12, d42)), named('23514', 'already_priced'), 'the dates stand: a value that exists is never changed here');
    await asApp(u.contractor, 'SELECT quote_price_set($1, $2, NULL, NULL, NULL, NULL, NULL)', [u.req, 120000]);
    assert.equal((await status(u)).price, 120000);
  });
  test('PS-REPRICE: a waiting counter on the zero-priced offer still holds the price (round_open)', async () => {
    const t = await talk({ price: 0, dates: false });
    await priceSet(t, 150000, await day(10), await day(40));
    await inEtl('UPDATE applications SET price = 0 WHERE id = $1', [t.q]);
    await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, note) VALUES ($1, 1, $2, 'customer', 'counter', 90000, 'سعري')", [t.q, t.customer]);
    assert.deepEqual(await refusal(() => asApp(t.contractor, 'SELECT quote_price_set($1, $2, NULL, NULL, NULL, NULL, NULL)', [t.req, 120000])), named('23514', 'round_open'));
  });
});

describe('0515 G grants and the previous API', () => {
  test('G: the two restated definers are the app\'s alone, once each, and carry their comments', async () => {
    const rows = (await db.query(`SELECT proname, proacl::text AS acl, obj_description(oid, 'pg_proc') AS c FROM pg_proc WHERE proname IN ('application_round', 'quote_price_set') ORDER BY 1`)).rows;
    assert.deepEqual(rows.map((r) => r.proname), ['application_round', 'quote_price_set'], 'one overload each');
    for (const r of rows) assert.match(r.acl, /^\{mokawlon_owner=X\/mokawlon_owner,mokawlon_app=X\/mokawlon_owner\}$/, `${r.proname}: the app alone may execute it`);
    assert.match(rows[0].c, /0515/);
    assert.match(rows[1].c, /0515/);
  });
  test('G (API-OLDCALL-ROUND): the five-argument call of the first API still resolves to the same door', async () => {
    const t = await talk();
    const r = await asApp(t.customer, 'SELECT application_round($1, $2::round_kind, $3, $4, $5) AS n', [t.q, 'counter', 120000, 0, 'سعري']);
    assert.equal(r.rows[0].n, 'countered');
  });
});
