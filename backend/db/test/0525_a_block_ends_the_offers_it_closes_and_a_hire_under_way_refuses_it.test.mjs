// منصة مقاولون — 0525 (offrw, the block batch, BL1): a block ends the contractor's waiting offers and tells both, is refused in either direction while a hire is under way, voids the «تم الاتفاق؟»
// question between the pair, and a block-ended offer is closed for good; `application_requote` is gone.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every write goes through the doors as the app role, signed in, in a transaction of its own (the way production makes it); the notices are read in the RECEIVER's inbox after such a write (never an
// ETL write, where every notice is skipped by design and a «tells nobody» assertion stays green for the wrong reason). The loader is the control.
//
//   R3   rule 3: a customer cannot block the contractor of a project under way (`block_hired`); nothing partial, nothing written; every state it refuses can be cancelled (the pair test); the controls.
//   RM   the mirror (`block_working`): the hired contractor cannot block his customer; the label is the project's text only where `request_shown` shows it; a deleted customer's block is allowed;
//        a pair hired both ways is asked the mirror FIRST; a moderator is no exception.
//   R2   rule 2: the customer's block ends the pending offers of the pair, closed for good; each state of the plan's B3..B9; the rivals' and the settled offers untouched.
//   N    the notices: the contractor one per ended offer on a project he may read, the customer ONE per block, both with no actor; the anonymous notice only when no offer notice was written; the visit clause.
//   W8   the contractor's block withdraws his own pending offers, tells the customer in the withdrawal's words and with the anonymous notice.
//   S    the schema: the CHECK, the status trigger, the loader's bypass, an unblock revives nothing.
//   L    the lift's four notices.
//   Q3   the open «تم الاتفاق؟» proposals between the pair, property and goods, both directions: voided, the blocked person told once and only him, the chat woken.
//   RACE the two-connection harness: a hire, a first offer, a project cancel, a withdrawal, a visit, a refusal, the opposite block, an account deletion, the same block twice, the deals' doors.
//   G    the dead door and the grants.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { myNotifications } from '../../core/src/notifications.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p528-${process.pid}-`;
let db, app, n = 0, city;
const session = {};

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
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
const asQueryer = (c) => ({ query: async (sql, params = []) => ({ rows: (await c.query(sql, [...params])).rows }) });
/** K1 as the app reads the inbox: one transaction of `who`, core's own reader (it leaves out a notice whose actor `who` blocked). */
const k1 = async (who) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return (await myNotifications(asQueryer(app), { limit: 50 })).items;
  } finally { await app.query('ROLLBACK'); }
};
const refusal = async (fn) => {
  try { await fn(); return null; } catch (e) {
    let detail = e.detail ?? null;
    try { detail = detail === null ? null : JSON.parse(detail); } catch { /* a CHECK's «Failing row …» is text */ }
    return { code: e.code, constraint: e.constraint ?? null, detail };
  }
};
const named = (code, constraint) => ({ code, constraint });
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key LIKE '%' || (SELECT coalesce(string_agg(id::text, '|'), 'none') FROM (${mine}) m) || '%' AND false`,
    `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM moderators WHERE account_id IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  city = (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------------
const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const DETAILS = 'بناء فيلا دورين مع ملحق';
/** A published project of `customer` (open unless said). */
const project = async (customer, details = DETAILS, status = 'open') => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at) VALUES ($1, $2, $3, $4::request_status, now(), now()) RETURNING id`,
  [customer, `${TAG}${++n}`, details, status])).rows[0].id;
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;
const offer = async (req, contractor, price = 150000) => (await db.query(
  `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on) VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, $4, $5) RETURNING id`,
  [req, contractor, price, price > 0 ? await day(10) : null, price > 0 ? await day(40) : null])).rows[0].id;
/** A customer, a contractor, an open project and the contractor's pending offer. */
async function talk(o = {}) {
  const customer = await mk(o.customerName ?? 'سالم الحربي', false), contractor = await mk(o.contractorName ?? 'مؤسسة البناء الحديث');
  const req = await project(customer, o.details ?? DETAILS);
  return { customer, contractor, req, q: await offer(req, contractor) };
}
const hire = (t) => asApp(t.customer, "SELECT application_decide($1, 'approved') AS v", [t.q]);
const BLOCK = 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)';
const block = (who, whom) => asApp(who, BLOCK, [whom]);
const blockRefused = (who, whom) => refusal(() => asApp(who, BLOCK, [whom]));
const unblock = (who, whom) => asApp(who, 'DELETE FROM blocks WHERE blocker_id = app_account_id() AND blocked_id = $1', [whom]);
const hasBlock = async (a, b) => (await db.query('SELECT count(*)::int AS n FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [a, b])).rows[0].n === 1;
const inbox = async (who) => (await db.query(
  `SELECT title, body, actor_id, target_type::text AS target_type, target_id, application_id, opens::text AS opens, by_system, type::text AS type FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const countOf = async (who) => (await inbox(who)).length;
const row = async (q) => (await db.query(
  `SELECT status::text AS status, decided_at IS NOT NULL AS decided, withdrawn_at IS NOT NULL AS withdrawn_at, closed_by_block_at IS NOT NULL AS closed_by_block, visit_status::text AS visit, lost_to_hire_at IS NOT NULL AS lost
     FROM applications WHERE id = $1`, [q])).rows[0];
const plantVisit = (q, by, status = 'confirmed') => inEtl("UPDATE applications SET visit_status = $2::visit_status, visit_at = now() + interval '3 days', visit_proposed_by = $3 WHERE id = $1", [q, status, by]);
const cancel = (t) => asApp(t.customer, 'SELECT request_cancel($1) AS told', [t.req]);
const CLAUSE = 'وأُلغيت المعاينة';

// S10..S15 as the plan wrote them, built here from their pieces so the test reads the owner's words, never the migration's.
const S10 = 'تم إلغاء عرضك بسبب الحظر', S12 = 'تم إلغاء عرض بسبب الحظر', S13 = 'تم إلغاء عروض بسبب الحظر';
const place = (label) => (label ? `مشروع "${label}"` : 'مشروع');   // 0528: the owner's fallback for a project with no text (30 Nov 2026, «1-a»); it was 'هذا المشروع'
const S11 = (label, first, visit) => `تم إلغاء عرضك على ${place(label)} بسبب حظر ${first} لك${visit ? '، ' + CLAUSE : ''}، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع`;
const S14 = (name, label, visit) => `تم إلغاء عرض ${name} على ${label ? `مشروع "${label}"` : 'أحد مشاريعك'} بسبب حظرك لهذا الحساب${visit ? '، ' + CLAUSE : ''}. لن يعود العرض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذا المشروع مرة أخرى`;
const S15 = (name, visit) => `تم إلغاء عروض ${name} على مشاريعك بسبب حظرك لهذا الحساب${visit ? '، وأُلغيت المعاينات' : ''}. لن تعود العروض إن ألغيت الحظر، ولا يمكن دعوة هذا الحساب إلى هذه المشاريع مرة أخرى`;
const ANON = ['تم حظرك', 'قام أحد المستخدمين بحظرك، فلم يعد بإمكانكما التواصل عبر مقاولون.'];
const WITHDREW = (name, visit) => `تم سحب عرض ${name} على طلبك${visit ? ' ' + CLAUSE : ''}`;

// =====================================================================================================================================
describe('0525 R3 rule 3: a customer cannot block the contractor of a project under way', () => {
  test('R3: refused, 23514 `block_hired`, the DETAIL names the project and its text; nothing moved and nobody told (the whole block is refused, nothing partial)', async () => {
    const t = await talk(); await hire(t);
    // The contractor's other offers: on the same customer's other projects, plain and with a live visit.
    const req2 = await project(t.customer, 'مشروع ثان للعميل نفسه'), q2 = await offer(req2, t.contractor);
    await plantVisit(q2, t.contractor);
    const req3 = await project(t.customer, 'مشروع ثالث'), q3 = await offer(req3, t.contractor);
    await plantVisit(t.q, t.contractor);                                  // and a live visit on the hired offer
    const before = [await row(t.q), await row(q2), await row(q3)], told = [await countOf(t.customer), await countOf(t.contractor)];
    const r = await blockRefused(t.customer, t.contractor);
    assert.deepEqual({ code: r.code, constraint: r.constraint }, named('23514', 'block_hired'));
    assert.deepEqual(r.detail, { projectId: t.req, label: DETAILS }, 'the refusal names the customer\'s own project and its text');
    assert.equal(await hasBlock(t.customer, t.contractor), false, 'no blocks row');
    assert.deepEqual([await row(t.q), await row(q2), await row(q3)], before, 'no offer moved, no visit ended');
    assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], told, 'nobody was told');
    // After the cancel the block stands, and ends the two waiting offers that were left (the hired one is not pending).
    await cancel(t);
    await block(t.customer, t.contractor);
    assert.equal((await row(q2)).status, 'rejected'); assert.equal((await row(q3)).closed_by_block, true);
    assert.equal((await row(t.q)).status, 'approved', 'the hired offer stays hired, on a cancelled project (B12)');
  });

  test('R3 (nothing written, locks released): a refused block inside a transaction that goes on leaves no row, no notice, no offer moved, and no lock the pair\'s accounts or projects can be refused by', async () => {
    const t = await talk(); await hire(t);
    const req2 = await project(t.customer, 'مشروع ثان'), q2 = await offer(req2, t.contractor);
    const haveC = await countOf(t.customer), haveK = await countOf(t.contractor);
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [t.customer, session[t.customer] ?? '']);
      await app.query('SAVEPOINT block_one');
      const err = await app.query(BLOCK, [t.contractor]).then(() => null, (e) => e);
      assert.equal(err.constraint, 'block_hired');
      await app.query('ROLLBACK TO SAVEPOINT block_one');
      // Still inside the transaction: the row is not there, the other offer is pending, and the locks the trigger took are let go (a NOWAIT lock from another session succeeds).
      assert.equal((await app.query('SELECT count(*)::int AS n FROM blocks WHERE blocked_id = $1', [t.contractor])).rows[0].n, 0);
      assert.equal((await app.query('SELECT status::text AS s FROM applications WHERE id = $1', [q2])).rows[0].s, 'pending');
      const other = await connect(OWNER_URL);
      try {
        await other.query('BEGIN');
        await other.query('SELECT 1 FROM accounts WHERE id = ANY($1) FOR UPDATE NOWAIT', [[t.customer, t.contractor]]);
        await other.query('SELECT 1 FROM requests WHERE id = ANY($1) FOR UPDATE NOWAIT', [[t.req, req2]]);
        await other.query('ROLLBACK');
      } finally { await other.end(); }
      await app.query('COMMIT');
    } catch (e) { await app.query('ROLLBACK'); throw e; }
    assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], [haveC, haveK], 'no notice in either inbox');
    assert.equal((await row(q2)).status, 'pending');
  });

  test('R3 (B16, B18): several projects, one hired: the whole block is refused; a closing request waiting does not lift it; the DETAIL names the FIRST hire by hired_at, id', async () => {
    const customer = await mk('سارة العتيبي', false), contractor = await mk('مقاول الأعمال');
    const reqs = [await project(customer, 'المشروع الأول'), await project(customer, 'المشروع الثاني')];
    const qs = [await offer(reqs[0], contractor), await offer(reqs[1], contractor)];
    await asApp(customer, "SELECT application_decide($1, 'approved')", [qs[1]]);           // the SECOND project is hired first
    await new Promise((r) => setTimeout(r, 30));
    await asApp(customer, "SELECT application_decide($1, 'approved')", [qs[0]]);
    const r = await blockRefused(customer, contractor);
    assert.equal(r.constraint, 'block_hired');
    assert.deepEqual(r.detail, { projectId: reqs[1], label: 'المشروع الثاني' }, 'the first hire by hired_at');
    // a closing request waiting (the project is still under way: B18)
    await asApp(customer, 'SELECT request_complete($1)', [reqs[1]]).catch(() => {});
    const st = (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [reqs[1]])).rows[0].s;
    assert.ok(['inProgress', 'completed'].includes(st));
    if (st === 'inProgress') assert.equal((await blockRefused(customer, contractor)).constraint, 'block_hired', 'asked to close, not closed: still refused');
  });

  test('R3 controls: a completed project, a cancelled one (B12), a contractor with only pending offers, a rival hired instead, and a loaded hire on a closed project (P8) are not refused; the loader is never refused', async () => {
    // completed: the engagement is done, the project too
    const done = await talk(); await hire(done);
    await inEtl("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [done.req]);
    await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [done.req]);
    assert.equal(await blockRefused(done.customer, done.contractor), null, 'completed (B11)');
    // cancelled: the offer stays approved, the engagement is cancelled
    const cx = await talk(); await hire(cx); await cancel(cx);
    assert.equal((await row(cx.q)).status, 'approved');
    assert.equal(await blockRefused(cx.customer, cx.contractor), null, 'cancelled (B12)');
    assert.equal(await hasBlock(cx.customer, cx.contractor), true);
    // only pending offers: ended, not refused
    const plain = await talk();
    assert.equal(await blockRefused(plain.customer, plain.contractor), null);
    // a rival was hired: the blocked contractor's offer was turned out by that hire, and he holds no hire
    const rv = await talk(); const r2 = await mk('مقاول منافس'); const q2 = await offer(rv.req, r2);
    await asApp(rv.customer, "SELECT application_decide($1, 'approved')", [q2]);
    assert.equal(await blockRefused(rv.customer, rv.contractor), null, 'the blocked contractor holds no hire');
    assert.equal((await row(rv.q)).closed_by_block, false, 'a hire turned his offer out; the block ends nothing that was ended');
    // P8: a live engagement on a project that is closed (a loaded shape): not a hire under way, the block is not refused
    const p8 = await talk(); await hire(p8);
    await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [p8.req]);
    assert.equal(await blockRefused(p8.customer, p8.contractor), null, 'P8');
    // the engagement's own liveness is part of the predicate: a cancelled or a completed engagement on a project the loader left `inProgress` is no hire under way, in either direction (the doors close the project with the engagement,
    // so only a loaded shape can tell the two apart)
    for (const [what, set] of [['cancelled', 'cancelled_at'], ['completed', 'completed_at']]) {
      const odd = await talk(); await hire(odd);
      await inEtl(`UPDATE engagements SET ${set} = now() WHERE request_id = $1`, [odd.req]);
      assert.equal(await blockRefused(odd.customer, odd.contractor), null, `rule 3: a ${what} engagement is not a hire under way`);
      const oddM = await talk(); await hire(oddM);
      await inEtl(`UPDATE engagements SET ${set} = now() WHERE request_id = $1`, [oddM.req]);
      assert.equal(await blockRefused(oddM.contractor, oddM.customer), null, `the mirror: a ${what} engagement is not a hire under way`);
    }
    // the loader: a live hire in place, and the loader's own insert is neither refused nor does it end or tell anything
    const etl = await talk(); await hire(etl);
    const mark = [await countOf(etl.customer), await countOf(etl.contractor)];
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [etl.customer, etl.contractor]);
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [etl.contractor, etl.customer]);
    assert.deepEqual([await countOf(etl.customer), await countOf(etl.contractor)], mark, 'the loader tells nobody');
  });

  test('R3 pair test (L1): every state the block refuses can be cancelled, and once cancelled the block is not refused', async () => {
    for (const shape of ['hired', 'hired with a live visit', 'hired with a rival', 'hired with a closing request']) {
      const t = await talk(); await hire(t);
      if (shape.includes('visit')) await plantVisit(t.q, t.contractor);
      if (shape.includes('rival')) { const r = await mk('منافس'); await offer(t.req, r).catch(() => {}); }
      if (shape.includes('closing')) await asApp(t.customer, 'SELECT request_complete($1)', [t.req]).catch(() => {});
      const st = (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [t.req])).rows[0].s;
      if (st !== 'inProgress') continue;
      assert.equal((await blockRefused(t.customer, t.contractor)).constraint, 'block_hired', `${shape}: refused`);
      await cancel(t);                                                            // `request_cancel` accepts exactly what the block refused
      assert.equal(await blockRefused(t.customer, t.contractor), null, `${shape}: cancelled, then the block stands`);
    }
  });

  test('R3 two hires of one contractor on two projects: both must be cancelled before the block stands', async () => {
    const customer = await mk('عميل كثير المشاريع', false), contractor = await mk('مقاول مشغول');
    const reqs = [await project(customer, 'أول'), await project(customer, 'ثان')];
    for (const r of reqs) await asApp(customer, "SELECT application_decide($1, 'approved')", [await offer(r, contractor)]);
    assert.equal((await blockRefused(customer, contractor)).constraint, 'block_hired');
    await asApp(customer, 'SELECT request_cancel($1)', [reqs[0]]);
    assert.equal((await blockRefused(customer, contractor)).constraint, 'block_hired', 'one still under way');
    await asApp(customer, 'SELECT request_cancel($1)', [reqs[1]]);
    assert.equal(await blockRefused(customer, contractor), null);
  });
});

describe('0525 RM the mirror: a hired contractor cannot block the customer who hired him', () => {
  test('RM: refused, 23514 `block_working`, with the project and its text; nothing moved', async () => {
    const t = await talk(); await hire(t);
    const before = await row(t.q), told = [await countOf(t.customer), await countOf(t.contractor)];
    const r = await blockRefused(t.contractor, t.customer);
    assert.deepEqual({ code: r.code, constraint: r.constraint }, named('23514', 'block_working'));
    assert.deepEqual(r.detail, { projectId: t.req, label: DETAILS });
    assert.equal(await hasBlock(t.contractor, t.customer), false);
    assert.deepEqual(await row(t.q), before);
    assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], told);
    await cancel(t);
    assert.equal(await blockRefused(t.contractor, t.customer), null, 'after the cancel he may block');
  });

  test('RM label rule: the text is given only where `request_shown` shows the project; a project its suspended customer hides gives an empty label, still refused', async () => {
    const t = await talk(); await hire(t);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM request_shown WHERE id = $1', [t.req])).rows[0].n, 1, 'CONTROL: the project is shown');
    assert.equal((await blockRefused(t.contractor, t.customer)).detail.label, DETAILS, 'CONTROL: and then the label is given');
    await inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '7 days' WHERE id = $1", [t.customer]);
    await inEtl('UPDATE requests SET owner_visible = false WHERE id = $1', [t.req]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM request_shown WHERE id = $1', [t.req])).rows[0].n, 0, 'CONTROL: the project is hidden now');
    const r = await blockRefused(t.contractor, t.customer);
    assert.equal(r.constraint, 'block_working', 'a suspended customer is still refused (the suspension can end)');
    assert.deepEqual(r.detail, { projectId: t.req, label: '' }, 'the project\'s text is not given');
  });

  test('RM: a deleted customer\'s block is allowed (nobody reads it); a deleted customer is no hire to protect', async () => {
    const t = await talk(); await hire(t);
    await inEtl("UPDATE accounts SET deleted_at = now() WHERE id = $1", [t.customer]);
    assert.equal(await blockRefused(t.contractor, t.customer), null);
    assert.equal(await hasBlock(t.contractor, t.customer), true);
  });

  test('RM (L3): a pair hired BOTH ways is asked the mirror FIRST: A\'s first block answers block_working, never block_hired', async () => {
    const A = await mk('عميل ومقاول أ'), B = await mk('عميل ومقاول ب');
    const X = await project(A, 'مشروع أ'), Y = await project(B, 'مشروع ب');
    await asApp(A, "SELECT application_decide($1, 'approved')", [await offer(X, B)]);       // A hired B on X
    await asApp(B, "SELECT application_decide($1, 'approved')", [await offer(Y, A)]);       // B hired A on Y
    const a = await blockRefused(A, B), b = await blockRefused(B, A);
    assert.equal(a.constraint, 'block_working', 'A is hired on Y: the mirror is asked first');
    assert.deepEqual(a.detail, { projectId: Y, label: 'مشروع ب' }, 'and names the project A works on');
    assert.equal(b.constraint, 'block_working'); assert.deepEqual(b.detail, { projectId: X, label: 'مشروع أ' });
    // Y is cancelled by B: A is no longer hired, and now A's block meets rule 3 (he hired B on X)
    await asApp(B, 'SELECT request_cancel($1)', [Y]);
    assert.equal((await blockRefused(A, B)).constraint, 'block_hired', 'the mirror lifted, rule 3 remains');
  });

  test('RM: a contractor who is also a moderator is refused like any other (no exemption)', async () => {
    const t = await talk(); await hire(t);
    await inEtl('INSERT INTO moderators (account_id) VALUES ($1)', [t.contractor]);
    assert.equal((await blockRefused(t.contractor, t.customer)).constraint, 'block_working');
  });
});

// =====================================================================================================================================
describe('0525 R2 rule 2: the customer\'s block ends the pending offers of the pair, closed for good', () => {
  test('R2 (B3..B9, B19): every state in one project set: the pending ones are ended, rounds and counts kept; the settled, the rivals\' and another customer\'s are untouched', async () => {
    const customer = await mk('نورة الشمري', false), contractor = await mk('مؤسسة الإنشاءات'), rivalC = await mk('مقاول منافس'), strangerC = await mk('عميل آخر', false);
    const P = {};
    P.plain = await project(customer, 'مشروع عادي');
    P.counter = await project(customer, 'مشروع فيه مفاوضة سعر');
    P.schedule = await project(customer, 'مشروع فيه موعد');
    P.visit = await project(customer, 'مشروع فيه معاينة');
    P.priceless = await project(customer, 'مشروع بلا سعر');
    P.closed = await project(customer, 'مشروع أغلقه العميل');
    P.deleted = await project(customer, 'مشروع محذوف');
    P.hidden = await project(customer, 'مشروع مخفي');
    P.taken = await project(customer, 'مشروع أنزله المشرف');
    P.done = await project(customer, 'مشروع منته');
    P.refused = await project(customer, 'مشروع رُفض عرضه');
    P.withdrawn = await project(customer, 'مشروع سُحب عرضه');
    const Q = {};
    for (const k of ['plain', 'counter', 'schedule', 'visit', 'closed', 'deleted', 'hidden', 'taken', 'done', 'refused', 'withdrawn']) Q[k] = await offer(P[k], contractor);
    Q.priceless = await offer(P.priceless, contractor, 0);
    await inEtl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [Q.counter]);
    await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note) VALUES ($1, 1, $2, 'customer', 'counter', 140000, 0, 'سعر أقل')`, [Q.counter, customer]);
    await inEtl(`INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, starts_on, ends_on, note, at) VALUES ($1, 1, 'proposed', 'customer', $2::date, $3::date, 'موعد مقترح', now())`, [Q.schedule, await day(12), await day(45)]);
    await plantVisit(Q.visit, contractor, 'proposed');
    await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [P.closed]);
    await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [P.deleted]);
    await inEtl('UPDATE requests SET owner_visible = false WHERE id = $1', [P.hidden]);
    await inEtl("UPDATE requests SET status = 'rejected' WHERE id = $1", [P.taken]);
    // the settled ones: hired (project completed), refused, withdrawn
    await inEtl("UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1", [Q.done]);
    await inEtl("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [P.done]);
    await inEtl("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [Q.refused]);
    await inEtl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [Q.withdrawn]);
    // the rivals: another contractor's pending offer on a project of this customer, and the blocked contractor's offer on ANOTHER customer's project
    const rivalQ = await offer(P.plain, rivalC), strangerP = await project(strangerC, 'مشروع عميل آخر'), strangerQ = await offer(strangerP, contractor);
    const counts = (await db.query('SELECT id, applications_count FROM requests WHERE id = ANY($1)', [Object.values(P)])).rows.map((r) => r.applications_count).join();
    const rounds = (await db.query('SELECT count(*)::int AS n FROM negotiation_rounds WHERE application_id = $1', [Q.counter])).rows[0].n;

    await block(customer, contractor);

    for (const k of ['plain', 'counter', 'schedule', 'visit', 'priceless', 'closed', 'deleted', 'hidden', 'taken']) {
      const r = await row(Q[k]);
      assert.deepEqual([r.status, r.decided, r.closed_by_block, r.lost], ['rejected', true, true, false], `${k}: ended, closed by the block`);
    }
    assert.equal((await row(Q.visit)).visit, 'none', 'a live visit ended');
    assert.equal((await row(Q.counter)).visit, 'none');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM negotiation_rounds WHERE application_id = $1', [Q.counter])).rows[0].n, rounds, 'rounds kept as history');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM schedule_rounds WHERE application_id = $1', [Q.schedule])).rows[0].n, 1, 'schedule talk kept');
    assert.deepEqual([(await row(Q.done)).status, (await row(Q.refused)).status, (await row(Q.withdrawn)).status], ['approved', 'rejected', 'withdrawn']);
    for (const k of ['done', 'refused', 'withdrawn']) assert.equal((await row(Q[k])).closed_by_block, false, `${k}: not marked`);
    assert.equal((await row(rivalQ)).status, 'pending', 'a rival\'s offer is untouched (B19)');
    assert.equal((await row(strangerQ)).status, 'pending', 'the blocked contractor\'s offer on another customer\'s project is untouched');
    assert.equal((await db.query('SELECT id, applications_count FROM requests WHERE id = ANY($1)', [Object.values(P)])).rows.map((r) => r.applications_count).join(), counts, 'applications_count unchanged');
  });

  test('R2: the reverse direction does not end the customer\'s own offers: the contractor\'s block of the customer is step 8, not rule 2', async () => {
    const A = await mk('أ'), B = await mk('ب');
    const onB = await project(B, 'مشروع ب'), qA = await offer(onB, A);          // A offered on B's project
    const onA = await project(A, 'مشروع أ'), qB = await offer(onA, B);          // B offered on A's project
    await block(A, B);                                                          // A blocks B
    assert.deepEqual([(await row(qB)).status, (await row(qB)).closed_by_block], ['rejected', true], 'B\'s offer on A\'s project: ended by A\'s block (A is the customer there)');
    assert.deepEqual([(await row(qA)).status, (await row(qA)).closed_by_block], ['withdrawn', false], 'A\'s own offer on B\'s project: withdrawn (A is the contractor there)');
  });
});

describe('0525 N the notices', () => {
  test('N: the contractor is told ONCE PER ENDED OFFER, with no actor, in the owner\'s words, opening that offer\'s project; no anonymous notice; the customer ONE notice, and his own inbox shows it', async () => {
    const customer = await mk('محمد القحطاني', false), contractor = await mk('مؤسسة البناء الحديث');
    const r1 = await project(customer, 'ترميم مطبخ وحمامين'), r2 = await project(customer, 'ترميم مطبخ وحمامين');
    const q1 = await offer(r1, contractor), q2 = await offer(r2, contractor);
    await plantVisit(q2, contractor);
    const haveC = await countOf(contractor), haveCust = await countOf(customer);
    await block(customer, contractor);
    const got = (await inbox(contractor)).slice(haveC);
    assert.equal(got.length, 2, 'one per ended offer, and no anonymous notice');
    const byApp = Object.fromEntries(got.map((x) => [x.application_id, x]));
    assert.equal(byApp[q1].title, S10); assert.equal(byApp[q1].body, S11('ترميم مطبخ وحمامين', 'محمد', false));
    assert.equal(byApp[q2].title, S10); assert.equal(byApp[q2].body, S11('ترميم مطبخ وحمامين', 'محمد', true));
    for (const x of got) {
      assert.equal(x.actor_id, null, 'no actor'); assert.equal(x.by_system, true); assert.equal(x.type, 'applicationUpdate');
      assert.equal(x.target_type, 'request'); assert.ok([r1, r2].includes(x.target_id));
    }
    assert.equal(byApp[q1].target_id, r1); assert.equal(byApp[q2].target_id, r2);
    assert.ok(!got.some((x) => x.title === ANON[0]), 'no anonymous notice to a contractor told of his offers');
    // the customer: ONE notice for the whole block, no actor, with the plural visit clause
    const mine = (await inbox(customer)).slice(haveCust);
    assert.equal(mine.length, 1, 'ONE notice per block');
    assert.equal(mine[0].title, S13); assert.equal(mine[0].body, S15('مؤسسة البناء الحديث', true));
    assert.equal(mine[0].actor_id, null); assert.equal(mine[0].by_system, true); assert.equal(mine[0].type, 'applicationUpdate');
    assert.equal(mine[0].opens, 'myRequests'); assert.equal(mine[0].target_type, null); assert.equal(mine[0].application_id, null);
    // and it is VISIBLE in his own inbox through core's reader, which leaves out a notice whose actor the reader blocked
    const items = await k1(customer);
    assert.ok(items.some((x) => x.title === S13), 'the customer\'s notice is in his own inbox (an actor naming the blocked contractor would have vanished)');
  });

  test('N: ONE offer: the customer\'s notice is S12/S14, for that project and that offer, with no visit clause when none was live; a project with no text says «مشروع» to the contractor (0528) and «أحد مشاريعك» to the customer', async () => {
    const t = await talk({ customerName: 'سارة العتيبي', contractorName: 'مقاول الأعمال', details: 'هذه الوصف طويل جداً ' + 'كلمة '.repeat(20) });
    const haveCust = await countOf(t.customer), haveK = await countOf(t.contractor);
    await block(t.customer, t.contractor);
    const label = (await db.query("SELECT notice_cut(app_trim(details), 40) AS l FROM requests WHERE id = $1", [t.req])).rows[0].l;
    assert.ok(label.endsWith('…') && label.length <= 41, `CONTROL: the label is cut at a word: ${label}`);
    const mine = (await inbox(t.customer)).slice(haveCust);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].title, S12); assert.equal(mine[0].body, S14('مقاول الأعمال', label, false));
    assert.equal(mine[0].target_type, 'request'); assert.equal(mine[0].target_id, t.req); assert.equal(mine[0].application_id, t.q); assert.equal(mine[0].actor_id, null);
    assert.equal((await inbox(t.contractor)).slice(haveK)[0].body, S11(label, 'سارة', false));
    // a project with no text
    const u = await talk({ details: '   ' });
    await block(u.customer, u.contractor);
    assert.equal((await inbox(u.contractor))[0].body, S11('', 'سالم', false), 'the contractor reads «مشروع» (0528)');
    assert.equal((await inbox(u.customer))[0].body, S14('مؤسسة البناء الحديث', '', false), 'the customer reads «أحد مشاريعك»');
  });

  test('N (B9): an offer on a project the contractor cannot read (taken down, deleted, its customer hidden) is ended and told nobody: the contractor gets the anonymous notice only, the customer nothing', async () => {
    for (const [name, sql] of [['deleted', 'UPDATE requests SET deleted_at = now() WHERE id = $1'], ['taken down', "UPDATE requests SET status = 'rejected' WHERE id = $1"], ['customer hidden', 'UPDATE requests SET owner_visible = false WHERE id = $1']]) {
      const t = await talk(); await inEtl(sql, [t.req]);
      await block(t.customer, t.contractor);
      assert.equal((await row(t.q)).closed_by_block, true, `${name}: ended`);
      assert.deepEqual((await inbox(t.contractor)).map((x) => [x.title, x.body]), [ANON], `${name}: the contractor is told nothing of the offer, only the anonymous notice`);
      assert.equal(await countOf(t.customer), 0, `${name}: the customer is told nothing`);
    }
  });

  test('N: no ended offer: the anonymous notice only, exactly 0467\'s text, no actor; a deleted contractor is written nothing (0464)', async () => {
    const customer = await mk('عميل بلا عروض', false), contractor = await mk('مقاول بلا عروض');
    await block(customer, contractor);
    const got = await inbox(contractor);
    assert.deepEqual(got.map((x) => [x.title, x.body, x.actor_id, x.by_system]), [[...ANON, null, true]]);
    assert.equal(await countOf(customer), 0, 'the customer who acted is told nothing when nothing ended');
    const t = await talk(); await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [t.contractor]);
    await block(t.customer, t.contractor);
    assert.equal(await countOf(t.contractor), 0, 'a deleted contractor is written nothing');
  });

  test('N (K6 both orders): the customer blocks first, then the contractor blocks back: each inbox still holds its notice (no actor, so neither block hides the other\'s notice)', async () => {
    const t = await talk(); const haveK = await countOf(t.contractor), haveC = await countOf(t.customer);
    await block(t.customer, t.contractor);
    await block(t.contractor, t.customer);                                  // nothing is under way: the contractor's block is not refused
    const kItems = await k1(t.contractor), cItems = await k1(t.customer);
    assert.ok(kItems.some((x) => x.title === S10), 'the contractor still reads that his offer was ended, though he blocked the customer back');
    assert.ok(cItems.some((x) => x.title === S12), 'the customer still reads his notice');
    assert.equal((await inbox(t.contractor)).length - haveK, 1, 'and the contractor was not told «تم حظرك» twice over: one offer notice (the second block ended nothing: the customer got the anonymous notice)');
    assert.ok((await inbox(t.customer)).slice(haveC).some((x) => x.title === ANON[0]), 'the customer got the anonymous notice of the contractor\'s block');
    // the other order: the contractor blocks first (withdraws nothing here), then the customer
    const u = await talk(); await block(u.contractor, u.customer);          // withdraws his pending offer
    assert.equal((await row(u.q)).status, 'withdrawn');
    await block(u.customer, u.contractor);
    assert.ok((await k1(u.customer)).some((x) => x.title === 'تم سحب أحد العروض'), 'the customer reads the withdrawal notice though he blocked the contractor');
  });
});

describe('0525 W8 the contractor\'s block withdraws his own pending offers (the owner, 28 Nov, 1a = a)', () => {
  test('W8: pending offers on the blocked customer\'s projects become `withdrawn` (withdrawn_at, visit none, no meter); the customer is told in the withdrawal\'s words, once per offer, with no actor, AND with the anonymous notice; nothing else is touched', async () => {
    const customer = await mk('خالد المطيري', false), contractor = await mk('مؤسسة الحلول');
    const r1 = await project(customer, 'مشروع أول'), r2 = await project(customer, 'مشروع ثان'), r3 = await project(customer, 'مشروع ثالث');
    const q1 = await offer(r1, contractor), q2 = await offer(r2, contractor), q3 = await offer(r3, contractor);
    await plantVisit(q2, contractor);
    await inEtl("UPDATE applications SET status = 'rejected', decided_at = now() WHERE id = $1", [q3]);
    const other = await mk('عميل آخر', false), rOther = await project(other, 'مشروع آخر'), qOther = await offer(rOther, contractor);
    const meters = (await db.query("SELECT count(*)::int AS n FROM rate_limits WHERE scope = 'quote_withdraw'")).rows[0].n;
    const haveCust = await countOf(customer);
    await block(contractor, customer);
    for (const q of [q1, q2]) { const r = await row(q); assert.deepEqual([r.status, r.withdrawn_at, r.closed_by_block], ['withdrawn', true, false]); }
    assert.equal((await row(q2)).visit, 'none');
    assert.equal((await row(q3)).status, 'rejected', 'a refused offer is untouched');
    assert.equal((await row(qOther)).status, 'pending', 'another customer\'s project is untouched');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM rate_limits WHERE scope = 'quote_withdraw'")).rows[0].n, meters, 'no withdrawal meter');
    const got = (await inbox(customer)).slice(haveCust);
    const w = got.filter((x) => x.title === 'تم سحب أحد العروض');
    assert.equal(w.length, 2, 'once per offer');
    assert.deepEqual(w.map((x) => x.body).sort(), [WITHDREW('مؤسسة الحلول', false), WITHDREW('مؤسسة الحلول', true)].sort());
    for (const x of w) { assert.equal(x.actor_id, null); assert.equal(x.by_system, true); assert.equal(x.type, 'applicationUpdate'); assert.equal(x.target_type, 'request'); }
    assert.deepEqual(new Set(w.map((x) => x.application_id)), new Set([q1, q2]));
    assert.ok(got.some((x) => x.title === ANON[0] && x.body === ANON[1]), 'and the anonymous notice too: the customer can tell who blocked him, which the owner accepted (1a = a)');
    assert.equal(got.length, 3);
    assert.equal(await countOf(contractor), 0, 'the contractor who acted is told nothing');
  });

  test('W8 (L2, the review\'s RV1): a project the customer DELETED (`request_withdraw` leaves its offers pending, P14) is not told of the withdrawal: the offer is withdrawn all the same, and the customer reads only the anonymous notice', async () => {
    const t = await talk();
    await asApp(t.customer, 'SELECT request_withdraw($1)', [t.req]);                 // the customer deletes his project through his own door
    assert.deepEqual([(await db.query('SELECT deleted_at IS NOT NULL AS gone FROM requests WHERE id = $1', [t.req])).rows[0].gone, (await row(t.q)).status], [true, 'pending'], 'CONTROL: the project is deleted and the offer still waits on it (P14)');
    const have = await countOf(t.customer);
    await block(t.contractor, t.customer);
    assert.equal((await row(t.q)).status, 'withdrawn', 'the contractor\'s block withdrew his offer');
    const got = (await inbox(t.customer)).slice(have);
    assert.deepEqual(got.map((x) => [x.title, x.body]), [ANON], 'the customer is told nothing about an offer on a project he deleted: only «تم حظرك»');
  });

  test('W8 (L2, the review\'s RV3): the contractor withdraws from one device while he blocks from another: the block waits on the offer row, finds it no longer pending, and the customer is told «تم سحب أحد العروض» ONCE', async () => {
    const t = await talk();
    const have = await countOf(t.customer);
    const r = await race({ who: t.contractor, sql: 'SELECT application_withdraw($1)', params: [t.q] }, { who: t.contractor, sql: BLOCK, params: [t.customer] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.equal((await row(t.q)).status, 'withdrawn');
    const got = (await inbox(t.customer)).slice(have);
    assert.equal(got.filter((x) => x.title === 'تم سحب أحد العروض').length, 1, `the withdrawal is told once, not twice: ${JSON.stringify(got.map((x) => x.title))}`);
    assert.deepEqual(got.map((x) => x.title).sort(), ['تم حظرك', 'تم سحب أحد العروض'].sort(), 'and the anonymous notice beside it');
  });

  test('W8: a hired offer of a COMPLETED project with a live visit: the block is not refused and the visit ends (0521); the offer stays hired', async () => {
    const t = await talk(); await hire(t); await plantVisit(t.q, t.contractor);
    await inEtl("UPDATE requests SET status = 'completed', completed_at = now() WHERE id = $1", [t.req]);
    await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [t.req]);
    await block(t.contractor, t.customer);
    assert.deepEqual([(await row(t.q)).status, (await row(t.q)).visit], ['approved', 'none']);
  });
});

describe('0525 S the schema', () => {
  test('S: the CHECK: a mark only ever stands on a rejected offer no hire turned out (a direct UPDATE of a pending, a withdrawn or a lost-to-hire offer is refused)', async () => {
    const t = await talk(), w = await talk(), l = await talk();
    await inEtl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [w.q]);
    await inEtl("UPDATE applications SET status = 'rejected', decided_at = now(), lost_to_hire_at = now() WHERE id = $1", [l.q]);
    for (const q of [t.q, w.q, l.q]) {
      assert.equal((await refusal(() => inEtl('UPDATE applications SET closed_by_block_at = now() WHERE id = $1', [q]))).constraint, 'applications_closed_by_block_rejected', `offer ${q}`);
    }
    await inEtl("UPDATE applications SET status = 'rejected', decided_at = now(), closed_by_block_at = now() WHERE id = $1", [t.q]);   // a rejected one takes it
    assert.equal((await row(t.q)).closed_by_block, true);
  });

  test('S: the app role can read the mark and never write it (a new column has no UPDATE grant)', async () => {
    const t = await talk();
    const r = await refusal(() => asApp(t.contractor, 'UPDATE applications SET closed_by_block_at = now() WHERE id = $1', [t.q]));
    assert.equal(r.code, '42501');
    assert.equal((await asApp(t.contractor, 'SELECT closed_by_block_at FROM applications WHERE id = $1', [t.q])).rows[0].closed_by_block_at, null);
  });

  test('S: a block-ended offer stays closed: no status moves out of rejected (`block_closed`), whoever moves it: the customer\'s reconsider, a direct UPDATE; the loader passes; an unblock revives nothing', async () => {
    const t = await talk(); await block(t.customer, t.contractor);
    assert.deepEqual(named('23514', 'block_closed'), (({ code, constraint }) => ({ code, constraint }))(await refusal(() => asApp(t.customer, "SELECT application_decide($1, 'pending')", [t.q]))), 'the customer\'s reconsider');
    // the loader passes the trigger (it returns under ETL), and the CHECK then speaks for the mark that stays: the trigger is not what stopped it
    const viaEtl = await refusal(() => inEtl("UPDATE applications SET status = 'pending' WHERE id = $1", [t.q]));
    assert.equal(viaEtl.constraint, 'applications_closed_by_block_rejected', 'CONTROL: under ETL the trigger lets go and the CHECK holds the mark');
    // the owner outside ETL: the trigger names it before the CHECK would
    const r = await refusal(() => db.query("UPDATE applications SET status = 'pending' WHERE id = $1", [t.q]));
    assert.deepEqual({ code: r.code, constraint: r.constraint }, named('23514', 'block_closed'));
    // the lift writes one notice and updates nothing
    const was = await row(t.q);
    await unblock(t.customer, t.contractor);
    assert.deepEqual(await row(t.q), was, 'an unblock revives nothing');
    // the loader passes the trigger (the CHECK then speaks for its own terms)
    await inEtl("UPDATE applications SET status = 'pending', decided_at = NULL, closed_by_block_at = NULL WHERE id = $1", [t.q]);
    assert.equal((await row(t.q)).status, 'pending', 'the loader writes a row at its final state');
  });
});

describe('0525 L the lift\'s notices (K7)', () => {
  const lift = async (who, whom) => { const have = await countOf(whom); await unblock(who, whom); const got = (await inbox(whom)).slice(have); assert.equal(got.length, 1); return got[0]; };
  const S16 = 'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد.', S17 = 'ألغى أحد المستخدمين حظرك.';
  const S16a = 'أما العرض الذي أُلغي بسبب الحظر فلا يعود.', S16b = 'أما العروض التي أُلغيت بسبب الحظر فلا تعود.';

  test('L: a pair with no block-ended offer gets 0467\'s text (S16); the title is «أُلغي حظرك», no actor', async () => {
    const A = await mk('أ'), B = await mk('ب');
    await block(A, B);
    const x = await lift(A, B);
    assert.equal(x.title, 'أُلغي حظرك'); assert.equal(x.body, S16); assert.equal(x.actor_id, null); assert.equal(x.by_system, true);
  });

  test('L: the contractor of ONE block-ended offer reads S16 + S16a, of several S16 + S16b; the CUSTOMER lifting nothing of his own gets S16 alone', async () => {
    const customer = await mk('عميل', false), contractor = await mk('مقاول');
    const reqs = [await project(customer, 'أول'), await project(customer, 'ثان')];
    await offer(reqs[0], contractor);
    await block(customer, contractor);
    assert.equal((await lift(customer, contractor)).body, `${S16} ${S16a}`);
    await offer(reqs[1], contractor);
    await block(customer, contractor);
    assert.equal((await lift(customer, contractor)).body, `${S16} ${S16b}`, 'two block-ended offers now');
    // the contractor lifting HIS block of the customer: the customer holds no offer of that contractor's that a block ended (the contractor owns no project): S16 alone
    await block(contractor, customer);
    assert.equal((await lift(contractor, customer)).body, S16, 'a lift by the contractor tells the customer nothing about an offer');
  });

  test('L: while the OTHER direction\'s block stands the notice is S17 (no «ويمكنكما التواصل من جديد»); S16a is added after it when it applies', async () => {
    const customer = await mk('عميل', false), contractor = await mk('مقاول');
    const req = await project(customer, 'مشروع'); await offer(req, contractor);
    await block(customer, contractor);          // ends the offer (S11 to the contractor)
    await block(contractor, customer);          // the contractor blocks back
    const x = await lift(customer, contractor);
    assert.equal(x.body, `${S17} ${S16a}`, 'the contractor still blocks the customer: no «ويمكنكما…»; and his ended offer does not return');
    const y = await lift(contractor, customer);
    assert.equal(y.body, S16, 'the last lift: no block stands either way');
    // two blocks, no offers: S17 alone
    const A = await mk('أ'), B = await mk('ب'); await block(A, B); await block(B, A);
    assert.equal((await lift(A, B)).body, S17);
  });
});

describe('0525 L1 (the review\'s P13): the lift names an offer only to a contractor who was TOLD of it (one «told» predicate, request_shown)', () => {
  test('L1: C\'s project is taken down while K\'s offer waits on it; C blocks K (K is told only «تم حظرك», B9) and lifts: K\'s lift notice does NOT say an offer does not return; a second contractor whose offer is on a SHOWN project reads S16a', async () => {
    const customer = await mk('سالم الحربي', false), k = await mk('مؤسسة البناء الحديث'), k2 = await mk('مقاول آخر');
    const hidden = await project(customer, 'مشروع أنزله المشرف'), shown = await project(customer, 'مشروع ظاهر');
    const q = await offer(hidden, k), q2 = await offer(shown, k2);
    await inEtl("UPDATE requests SET status = 'rejected' WHERE id = $1", [hidden]);        // taken down: the contractor can no longer read it
    assert.equal((await db.query('SELECT count(*)::int AS n FROM request_shown WHERE id = $1', [hidden])).rows[0].n, 0, 'CONTROL: K cannot read the project');
    await block(customer, k); await block(customer, k2);
    assert.equal((await row(q)).closed_by_block, true, 'the offer was ended');
    assert.deepEqual((await inbox(k)).map((x) => [x.title, x.body]), [ANON], 'B9: K was told nothing of it, only the anonymous notice');
    const S16 = 'ألغى أحد المستخدمين حظرك، ويمكنكما التواصل من جديد.', S16a = 'أما العرض الذي أُلغي بسبب الحظر فلا يعود.';
    const have = await countOf(k), have2 = await countOf(k2);
    await unblock(customer, k); await unblock(customer, k2);
    assert.deepEqual((await inbox(k)).slice(have).map((x) => x.body), [S16], 'K is not told about an offer nobody told him of');
    assert.deepEqual((await inbox(k2)).slice(have2).map((x) => x.body), [`${S16} ${S16a}`], 'CONTROL: K2, told of his offer on a shown project, reads that it does not return');
    assert.equal((await row(q2)).closed_by_block, true);
  });
});

describe('0525 ETL the loader\'s blocks', () => {
  test('ETL: a loaded block ends nothing, tells nobody and is never refused, even with a hire under way and a pending offer', async () => {
    const t = await talk(); const r2 = await project(t.customer, 'ثان'), q2 = await offer(r2, t.contractor);
    await hire(t);
    const mark = [await countOf(t.customer), await countOf(t.contractor)];
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.customer, t.contractor]);
    assert.equal((await row(q2)).status, 'pending', 'history keeps its state (0261)');
    assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], mark);
    await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [t.customer, t.contractor]);
    assert.deepEqual([await countOf(t.customer), await countOf(t.contractor)], mark, 'a loaded lift tells nobody either');
  });
});

describe('0525 G the dead door', () => {
  test('G: `application_requote` is gone; the trigger function and its grants say what they mean', async () => {
    assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'application_requote'")).rows[0].n, 0, 'the function is gone');
    for (const fn of ['trg_blocks_tell', 'trg_applications_block_closed_stays']) {
      const acl = (await db.query('SELECT proacl::text AS a FROM pg_proc WHERE proname = $1', [fn])).rows[0].a;
      assert.ok(!/mokawlon_app=|mokawlon_worker=|mokawlon_ro=|^\{=/.test(acl) && !acl.includes(',=X'), `${fn}: only its owner may execute it: ${acl}`);
    }
    const trg = (await db.query("SELECT pg_get_triggerdef(oid) AS d FROM pg_trigger WHERE tgname = 'applications_block_closed_stays'")).rows[0].d;
    assert.match(trg, /BEFORE UPDATE OF status ON public\.applications/); assert.match(trg, /closed_by_block_at IS NOT NULL/);
  });
});

// =====================================================================================================================================
// Q3 (a), the owner, 28 Nov 2026: the property or goods question «تم الاتفاق؟» between a blocked pair is cancelled by the block, and the person who was BLOCKED is told, in neutral words.
// Fixtures are 0520's way: a live ad, the advert's own chat, the contact, then the proposal through its door.
async function property(owner, title) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400)) RETURNING id`,
      [owner, `${TAG}${++n}`, title, city])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`, [owner, `${TAG}${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/p528-' || $2 || '.webp')`, [id, tag]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const MAKE = { property, listing };
/** `who` contacts the advert as J2 by advert does: the advert's own chat, then the contact. */
const chatAbout = async (kind, ad, owner, who) => {
  const id = (await asApp(who, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', kind, ad])).rows[0].id;
  assert.equal((await asApp(who, 'SELECT advert_contact_note($1, $2) AS v', [kind, ad])).rows[0].v, true);
  return id;
};
const proposeDeal = async (board, owner, ad, thread) => (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
const dealState = async (board, id) => (await db.query(`SELECT state::text AS state, answered_at IS NOT NULL AS answered, proposal_notice_id FROM ${board}_deals WHERE id = $1`, [id])).rows[0];
const noRate = () => inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
const S25 = (t) => `أُلغي طلب تأكيد أخذ «${t}». يمكنك اختيار شخص آخر.`, S26 = (t) => `لم يعد مطلوبًا منك تأكيد أخذ «${t}».`;
const VOID_TITLE = 'أُلغي طلب التأكيد';

for (const board of ['property', 'listing']) {
  const AD = board === 'property' ? 'عقار' : 'سلعة';
  describe(`0525 Q3 a ${board} deal between a blocked pair`, () => {
    for (const direction of ['the buyer blocks the owner', 'the owner blocks the buyer']) {
      test(`Q3: ${direction}: the open question is voided, the BLOCKED person is told once (neutral words), the other is told nothing, the proposal's notice is read, and the ad is free for another proposal`, async () => {
        await noRate();
        const X = await mk('ناشر الإعلان', false), Y = await mk('مشتري', false), Z = await mk('مشتر آخر', false);
        const title = `${AD} في حي الملقا`, ad = await MAKE[board](X, title);
        const tY = await chatAbout(board, ad, X, Y), tZ = await chatAbout(board, ad, X, Z);
        const p = await proposeDeal(board, X, ad, tY);
        assert.equal(p.outcome, 'proposed');
        const ownerBlocks = direction === 'the owner blocks the buyer';
        const [blocker, blocked] = ownerBlocks ? [X, Y] : [Y, X];
        const haveBlocker = await countOf(blocker), haveBlocked = await countOf(blocked);
        const proposalNotice = (await dealState(board, p.deal_id)).proposal_notice_id;
        assert.equal((await db.query('SELECT read FROM notifications WHERE id = $1', [proposalNotice])).rows[0].read, false, 'CONTROL: the proposal\'s notice is unread');
        await block(blocker, blocked);
        const d = await dealState(board, p.deal_id);
        assert.deepEqual([d.state, d.answered], ['voided', true]);
        assert.equal((await db.query('SELECT read FROM notifications WHERE id = $1', [proposalNotice])).rows[0].read, true, '0520\'s trigger on the state change read the question');
        const told = (await inbox(blocked)).slice(haveBlocked), void_ = told.filter((x) => x.title === VOID_TITLE);
        assert.equal(void_.length, 1, 'the blocked person is told once, per ad');
        assert.equal(void_[0].body, ownerBlocks ? S26(title) : S25(title));
        assert.equal(void_[0].actor_id, null); assert.equal(void_[0].by_system, true); assert.equal(void_[0].type, 'system');
        assert.equal(void_[0].target_type, 'chat', 'a tap opens the chat the deal is shown in');
        assert.ok(told.some((x) => x.title === ANON[0]), 'and the usual «تم حظرك», as an offer-less block always does');
        assert.equal((await inbox(blocker)).slice(haveBlocker).length, 0, 'the one who pressed block is told nothing');
        // the ad is free: the owner may ask somebody else at once
        if (!ownerBlocks) { /* the buyer blocked the owner: the owner proposes to Z */ }
        const again = await proposeDeal(board, X, ad, tZ);
        assert.equal(again.outcome, 'proposed', 'the one open proposal per ad is free again');
      });
    }

    test('Q3: only a PROPOSED question is voided (a confirmed, declined or withdrawn deal, another pair\'s proposal and a proposal on a second ad are as they were / counted once per ad); the title is cut at a word at 40; the loader voids nothing', async () => {
      await noRate();
      const X = await mk('ناشر', false), Y = await mk('مشتري', false), W = await mk('مشتر ثالث', false);
      const long = `${AD} فاخر جداً في حي الملقا بالرياض قرب الطريق الدائري الشمالي`, ad1 = await MAKE[board](X, long), ad2 = await MAKE[board](X, `${AD} ثان`), ad3 = await MAKE[board](X, `${AD} ثالث`);
      const tY1 = await chatAbout(board, ad1, X, Y), tY2 = await chatAbout(board, ad2, X, Y), tY3 = await chatAbout(board, ad3, X, Y), tW1 = await chatAbout(board, ad3, X, W);
      const d1 = await proposeDeal(board, X, ad1, tY1), d2 = await proposeDeal(board, X, ad2, tY2);
      const d3 = await proposeDeal(board, X, ad3, tY3); await asApp(X, `SELECT outcome FROM ${board}_deal_withdraw($1)`, [d3.deal_id]);    // withdrawn: not proposed
      const dW = await proposeDeal(board, X, ad3, tW1);                                                         // another pair's proposal, on ad3
      const have = await countOf(Y);
      await block(Y, X);
      assert.deepEqual([(await dealState(board, d1.deal_id)).state, (await dealState(board, d2.deal_id)).state], ['voided', 'voided']);
      assert.equal((await dealState(board, d3.deal_id)).state, 'withdrawn'); assert.equal((await dealState(board, dW.deal_id)).state, 'proposed', 'another pair\'s proposal is not touched');
      const void_ = (await inbox(X)).filter((x) => x.title === VOID_TITLE);
      assert.equal(void_.length, 2, 'once per ad');
      const cut = (await db.query('SELECT notice_cut($1, 40) AS c', [long.slice(0, 80)])).rows[0].c;
      assert.ok(void_.some((x) => x.body === S25(cut)) || void_.some((x) => x.body.includes('…')), 'the long title is cut at a word with «…»');
      // the loader: a proposal and a block loaded in ETL mode void nothing
      const etl = await mk('ناشر آخر', false), etlBuyer = await mk('مشتري آخر', false), adE = await MAKE[board](etl, `${AD} للتحميل`), tE = await chatAbout(board, adE, etl, etlBuyer);
      const dE = await proposeDeal(board, etl, adE, tE);
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [etlBuyer, etl]);
      assert.equal((await dealState(board, dE.deal_id)).state, 'proposed', 'history keeps its state');
    });
  });
}

// =====================================================================================================================================
// The two-connection harness: `a` runs first and stays open, `b` is started and must QUEUE behind it, then `a` commits and `b` settles. Both orders are run by the caller.
const begin = async (c, who) => { await c.query('BEGIN'); await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who, session[who] ?? '']); };
const pidOf = async (c) => (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p;       // asked BEFORE the statement that waits: a client runs one statement at a time
const queued = async (pid) => {
  for (let i = 0; i < 125; i++) {
    await sleep(40);
    if ((await db.query('SELECT count(*)::int AS n FROM pg_locks WHERE NOT granted AND pid = $1', [pid])).rows[0].n > 0) return true;
  }
  return false;
};
const failed = (e) => ({ code: e.code, constraint: e.constraint ?? null });
/** `first` = {who, sql, params}; `second` likewise. Returns how each ended and whether the second queued. A statement that failed rolls its transaction back. */
async function race(first, second, { expectQueue = true } = {}) {
  // `owner: true` runs a statement as the owner's session signed in as `who` (account_delete is the owner's alone; the app reaches it through account_delete_confirm, 0224).
  const ca = await connect(first.owner ? OWNER_URL : APP_URL), cb = await connect(second.owner ? OWNER_URL : APP_URL);
  try {
    await begin(ca, first.who);
    const outA = await ca.query(first.sql, first.params ?? []).then(() => 'ok', failed);
    await begin(cb, second.who);
    const bPid = await pidOf(cb);
    const going = cb.query(second.sql, second.params ?? []).then(() => 'ok', failed);
    const wasQueued = await queued(bPid);
    if (expectQueue) assert.ok(wasQueued, 'the second statement queued behind the first\'s locks');
    await ca.query(outA === 'ok' ? 'COMMIT' : 'ROLLBACK');
    const outB = await going;
    await cb.query(outB === 'ok' ? 'COMMIT' : 'ROLLBACK');
    return { outA, outB, wasQueued };
  } finally { await ca.query('ROLLBACK').catch(() => {}); await cb.query('ROLLBACK').catch(() => {}); await ca.end(); await cb.end(); }
}
const NO_DEADLOCK = (x) => assert.notEqual(`${x.outA?.code}${x.outB?.code}`.includes('40P01'), true, 'no deadlock');
const HIRE = "SELECT application_decide($1, 'approved')";

describe('0525 RACE the lock order holds against the doors\' in-flight writes (F1..F10)', () => {
  test('F1 a hire and a block of the same pair: hire first: the block waits, then is refused `block_hired`; block first: the hire waits, then is refused (hire_blocked), and the offer the block ended stays ended: never a hire and a block together', async () => {
    let t = await talk();
    let r = await race({ who: t.customer, sql: HIRE, params: [t.q] }, { who: t.customer, sql: BLOCK, params: [t.contractor] });
    assert.equal(r.outA, 'ok'); assert.equal(r.outB.constraint, 'block_hired', 'hire first');
    assert.equal(await hasBlock(t.customer, t.contractor), false);
    assert.equal((await row(t.q)).status, 'approved');
    t = await talk();
    r = await race({ who: t.customer, sql: BLOCK, params: [t.contractor] }, { who: t.customer, sql: HIRE, params: [t.q] });
    assert.equal(r.outA, 'ok'); assert.ok(['hire_blocked', 'quote_move'].includes(r.outB.constraint), `block first: the hire is refused, ${JSON.stringify(r.outB)}`);
    assert.equal(await hasBlock(t.customer, t.contractor), true);
    assert.deepEqual([(await row(t.q)).status, (await row(t.q)).closed_by_block], ['rejected', true]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM engagements WHERE request_id = $1', [t.req])).rows[0].n, 0, 'no hire');
  });

  test('F1 mirrored: a hire and the HIRED CONTRACTOR\'s block of that customer: hire first: refused `block_working`; block first (his offer is withdrawn): the hire is refused', async () => {
    let t = await talk();
    let r = await race({ who: t.customer, sql: HIRE, params: [t.q] }, { who: t.contractor, sql: BLOCK, params: [t.customer] });
    assert.equal(r.outA, 'ok'); assert.equal(r.outB.constraint, 'block_working');
    assert.equal(await hasBlock(t.contractor, t.customer), false);
    t = await talk();
    r = await race({ who: t.contractor, sql: BLOCK, params: [t.customer] }, { who: t.customer, sql: HIRE, params: [t.q] });
    assert.equal(r.outA, 'ok'); assert.ok(['hire_blocked', 'quote_move'].includes(r.outB.constraint), JSON.stringify(r.outB));
    assert.equal((await row(t.q)).status, 'withdrawn', 'his block withdrew the offer the hire then met');
  });

  test('F2 a first offer in flight (the caller\'s account FOR SHARE, the project FOR NO KEY UPDATE) and a block, in BOTH id orders of the pair: the block waits for the offer, then ends it; no pending offer is left beside a block', async () => {
    for (const idOrder of ['contractor first', 'customer first']) {
      let customer, contractor;
      if (idOrder === 'contractor first') { contractor = await mk('مقاول أول'); customer = await mk('عميل ثان', false); } else { customer = await mk('عميل أول', false); contractor = await mk('مقاول ثان'); }
      const req = await project(customer, 'مشروع للعرض');
      const send = "SELECT quote_send_lock($1)";
      const ca = await connect(APP_URL), cb = await connect(APP_URL);
      try {
        await begin(ca, contractor); await ca.query(send, [req]);
        await ca.query("INSERT INTO applications (request_id, contractor_id, message, price, filed_price) VALUES ($1, app_account_id(), 'عرض قيد الإرسال', 1000, 1000)", [req]);
        await begin(cb, customer); const bPid = await pidOf(cb);
        const blocking = cb.query(BLOCK, [contractor]).then(() => 'ok', failed);
        assert.ok(await queued(bPid), `${idOrder}: the block waits for the offer in flight (the account lock)`);
        await ca.query('COMMIT');
        assert.equal(await blocking, 'ok', idOrder); await cb.query('COMMIT');
      } finally { await ca.query('ROLLBACK').catch(() => {}); await cb.query('ROLLBACK').catch(() => {}); await ca.end(); await cb.end(); }
      const q = (await db.query('SELECT id FROM applications WHERE request_id = $1', [req])).rows[0].id;
      assert.deepEqual([(await row(q)).status, (await row(q)).closed_by_block], ['rejected', true], `${idOrder}: the offer the block could not see was ended too`);
      assert.equal(await hasBlock(customer, contractor), true);
    }
  });

  test('F2 (block first; finished by BL2, migration 0526): an offer sent after the block waits for it (the gate\'s own FOR SHARE on the contractor\'s account queues behind the trigger\'s lock) and is REFUSED `apply_blocked`, leaving no row; no deadlock, no 500', async () => {
    const customer = await mk('عميل', false), contractor = await mk('مقاول'), req = await project(customer);
    const r = await race({ who: customer, sql: BLOCK, params: [contractor] },
      { who: contractor, sql: "INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, app_account_id(), 'عرض بعد الحظر', 1000)", params: [req] });
    assert.equal(r.outA, 'ok'); assert.deepEqual(r.outB, named('23514', 'apply_blocked'));
    assert.equal((await db.query('SELECT count(*)::int AS n FROM applications WHERE request_id = $1', [req])).rows[0].n, 0, 'no offer row');
  });

  test('F3 a project cancel and a block: cancel first: the block waits for the project, reads the cancel, and stands (ending the pending offers); a refused block lets the cancel through', async () => {
    const t = await talk(); await hire(t);
    const req2 = await project(t.customer, 'مشروع ثان'), q2 = await offer(req2, t.contractor);
    const r = await race({ who: t.customer, sql: 'SELECT request_cancel($1)', params: [t.req] }, { who: t.customer, sql: BLOCK, params: [t.contractor] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.equal(await hasBlock(t.customer, t.contractor), true);
    assert.deepEqual([(await row(q2)).status, (await row(q2)).closed_by_block], ['rejected', true]);
    const u = await talk(); await hire(u);
    assert.equal((await blockRefused(u.customer, u.contractor)).constraint, 'block_hired');
    assert.equal((await asApp(u.customer, 'SELECT request_cancel($1) AS told', [u.req])).rows[0].told, 1, 'block first: the cancel is not held up by the refused block');
  });

  test('F4 a withdrawal and a block: withdrawal first: the block waits on the offer row and skips it (withdrawn stays withdrawn, not closed by the block); block first: the withdrawal is refused `quote_undecided`', async () => {
    let t = await talk();
    let r = await race({ who: t.contractor, sql: 'SELECT application_withdraw($1)', params: [t.q] }, { who: t.customer, sql: BLOCK, params: [t.contractor] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.deepEqual([(await row(t.q)).status, (await row(t.q)).closed_by_block], ['withdrawn', false]);
    t = await talk();
    r = await race({ who: t.customer, sql: BLOCK, params: [t.contractor] }, { who: t.contractor, sql: 'SELECT application_withdraw($1)', params: [t.q] });
    assert.equal(r.outA, 'ok'); assert.equal(r.outB.constraint, 'quote_undecided');
    assert.deepEqual([(await row(t.q)).status, (await row(t.q)).closed_by_block], ['rejected', true]);
  });

  test('F5 a visit proposal and a block: visit first: the block waits for the project and ends the visit with the offer; block first: the visit door is refused `visit_quote_live`', async () => {
    const at = new Date(Date.now() + 3 * 86400e3).toISOString();
    let t = await talk();
    let r = await race({ who: t.contractor, sql: 'SELECT application_visit($1, $2::visit_status, $3::timestamptz)', params: [t.q, 'proposed', at] }, { who: t.customer, sql: BLOCK, params: [t.contractor] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.deepEqual([(await row(t.q)).status, (await row(t.q)).visit], ['rejected', 'none'], 'no live visit stands on a block-ended offer');
    t = await talk();
    r = await race({ who: t.customer, sql: BLOCK, params: [t.contractor] }, { who: t.contractor, sql: 'SELECT application_visit($1, $2::visit_status, $3::timestamptz)', params: [t.q, 'proposed', at] });
    assert.equal(r.outA, 'ok'); assert.equal(r.outB.constraint, 'visit_quote_live');
  });

  test('F6 a refusal by the customer and a block: refusal first: the block skips the offer (refused, not closed by the block); block first: the refusal is refused (a rejected offer moves nowhere)', async () => {
    let t = await talk();
    let r = await race({ who: t.customer, sql: "SELECT application_decide($1, 'rejected')", params: [t.q] }, { who: t.customer, sql: BLOCK, params: [t.contractor] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.deepEqual([(await row(t.q)).status, (await row(t.q)).closed_by_block], ['rejected', false]);
    t = await talk();
    r = await race({ who: t.customer, sql: BLOCK, params: [t.contractor] }, { who: t.customer, sql: "SELECT application_decide($1, 'rejected')", params: [t.q] });
    assert.equal(r.outA, 'ok'); assert.equal(r.outB.constraint, 'quote_move');
  });

  test('F7 the block in the OTHER direction at the same moment: serialised by the accounts (id order), no deadlock; both blocks stand; six rounds fired together with no staging', async () => {
    const A = await mk('أ'), B = await mk('ب');
    const r = await race({ who: A, sql: BLOCK, params: [B] }, { who: B, sql: BLOCK, params: [A] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.deepEqual([await hasBlock(A, B), await hasBlock(B, A)], [true, true]);
    for (let i = 0; i < 6; i++) {
      const t = await talk();
      const ca = await connect(APP_URL), cb = await connect(APP_URL);
      try {
        await begin(ca, t.customer); await begin(cb, t.contractor);
        // each connection commits as soon as ITS statement is done (a statement that has to wait for the other's locks waits for that commit)
        const go = async (c, whom) => { const o = await c.query(BLOCK, [whom]).then(() => 'ok', failed); await c.query(o === 'ok' ? 'COMMIT' : 'ROLLBACK'); return o; };
        const [x, y] = await Promise.all([go(ca, t.contractor), go(cb, t.customer)]);
        for (const o of [x, y]) assert.equal(o, 'ok', `round ${i}: no deadlock, nothing refused: ${JSON.stringify(o)}`);
      } finally { await ca.end(); await cb.end(); }
      assert.deepEqual([await hasBlock(t.customer, t.contractor), await hasBlock(t.contractor, t.customer)], [true, true], `round ${i}: both stand`);
      assert.ok(['rejected', 'withdrawn'].includes((await row(t.q)).status), `round ${i}: the offer is closed either way`);
    }
  });

  test('F8 an account\'s deletion and a block of it: serialised on the account, no deadlock, both orders', async () => {
    for (const order of ['deletion first', 'block first']) {
      const t = await talk();
      const del = { who: t.contractor, owner: true, sql: 'SELECT account_delete($1)', params: [t.contractor] }, blk = { who: t.customer, sql: BLOCK, params: [t.contractor] };
      const r = order === 'deletion first' ? await race(del, blk) : await race(blk, del);
      assert.deepEqual([r.outA, r.outB], ['ok', 'ok'], order);
      assert.equal(await hasBlock(t.customer, t.contractor), true, order);
      assert.notEqual((await row(t.q)).status, 'pending', `${order}: the offer is closed`);
    }
  });

  test('F10 the same block from two devices: the second waits on the key, then does nothing: one set of notices', async () => {
    const t = await talk(); const have = await countOf(t.contractor);
    const ON = `${BLOCK} ON CONFLICT DO NOTHING`;
    const r = await race({ who: t.customer, sql: ON, params: [t.contractor] }, { who: t.customer, sql: ON, params: [t.contractor] });
    assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
    assert.equal((await inbox(t.contractor)).length - have, 1, 'one notice for one ended offer, not two');
  });

  for (const board of ['property', 'listing']) {
    test(`F-deal (${board}) the deal's doors against a block (Q3): an answer, a withdrawal and a proposal in flight, both orders: serialised, no deadlock, no deal left proposed beside a block`, async () => {
      for (const door of ['answer', 'withdraw']) {
        for (const order of ['door first', 'block first']) {
          await noRate();
          const X = await mk('ناشر', false), Y = await mk('مشتري', false), ad = await MAKE[board](X, `${board} للسباق`), tY = await chatAbout(board, ad, X, Y);
          const p = await proposeDeal(board, X, ad, tY);
          const DOOR = door === 'answer' ? { who: Y, sql: `SELECT outcome FROM ${board}_deal_answer($1, true)`, params: [p.deal_id] } : { who: X, sql: `SELECT outcome FROM ${board}_deal_withdraw($1)`, params: [p.deal_id] };
          const BLK = { who: Y, sql: BLOCK, params: [X] };
          const r = order === 'door first' ? await race(DOOR, BLK) : await race(BLK, DOOR);
          NO_DEADLOCK(r);
          const state = (await dealState(board, p.deal_id)).state;
          assert.notEqual(state, 'proposed', `${door}, ${order}: no deal is left proposed beside a block`);
          assert.equal(await hasBlock(Y, X), true);
          if (order === 'door first') assert.equal(state, door === 'answer' ? 'confirmed' : 'withdrawn', `${door} committed first and stands`);
          else assert.equal(state, 'voided', `${door}, block first: the block voided it; the door found nothing open`);
        }
      }
      // a proposal in flight (the owner proposes while the buyer blocks him): the account lock serialises them
      for (const order of ['proposal first', 'block first']) {
        await noRate();
        const X = await mk('ناشر', false), Y = await mk('مشتري', false), ad = await MAKE[board](X, `${board} للاقتراح`), tY = await chatAbout(board, ad, X, Y);
        const PROP = { who: X, sql: `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, params: [ad, tY] }, BLK = { who: Y, sql: BLOCK, params: [X] };
        const r = order === 'proposal first' ? await race(PROP, BLK) : await race(BLK, PROP);
        NO_DEADLOCK(r);
        assert.deepEqual([r.outA, r.outB], ['ok', 'ok']);
        const open = (await db.query(`SELECT count(*)::int AS n FROM ${board}_deals WHERE owner_id = $1 AND state = 'proposed'`, [X])).rows[0].n;
        assert.equal(open, 0, `${order}: no proposal stands beside the block (voided by it, or refused 'blocked' by the door)`);
      }
    });
  }
});
