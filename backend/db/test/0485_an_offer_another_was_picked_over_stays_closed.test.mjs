// منصة مقاولون — 0485: an offer a hire of another offer turned out is closed for good (the owner, 18 Nov 2026, first-hand: «if the
// user picked another offer all the other offers should be closed and can't be modified»). Every decision through the customer's
// door and every re-filing through the contractor's, as the app role, signed in.
//
//   N  a turned-out quote is refused `quote_not_picked` while the hire stands AND after an un-hire puts the project back to open;
//      its mark and its terms stay. Beside it, a quote refused on its own and a withdrawn one: 0485 kept them re-fileable while the
//      project was open (the owner's pick of 18 Nov); since 0510 (the owner, 23 Nov 2026) they are closed too, and answer by their
//      own names, `quote_refused` and `quote_withdrawn`, on the hired project and the reopened one alike.
//   C  the customer bringing the quote back themselves clears the mark (0479's follower), and a pending quote is then simply
//      pending: the refusal is the contractor's door only.
//   O  the order of the three refusals a turned-out quote could meet: a stranger is answered `quote_is_yours` (one answer, no
//      oracle), a pending or approved quote `quote_refilable`, a turned-out one `quote_not_picked`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q485-${process.pid}-`;
let db, app, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${mine}) m)`,
    // The withdrawal meter (0307) is keyed by the QUOTE.
    `DELETE FROM rate_limits WHERE scope = 'quote_withdraw' AND key IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine}))`,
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
const project = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'تشطيب شقة من ثلاث غرف', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
const quote = async (who, req, price = 10000) => (await db.query(
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', $3) RETURNING id`,
  [req, who, price])).rows[0].id;
const decide = (who, id, status) => asApp(who, 'SELECT application_decide($1, $2::application_status)', [id, status]);
const requote = (who, id) => asApp(who, 'SELECT application_requote($1)', [id]);
/** [status, turned out by a hire?, price] of a quote. */
const row = async (id) => {
  const r = (await db.query(
    'SELECT status::text AS s, lost_to_hire_at IS NOT NULL AS lost, price FROM applications WHERE id = $1', [id])).rows[0];
  return [r.s, r.lost, Number(r.price)];
};
const projectState = async (id) => (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s;
const NOT_PICKED = { code: '23514', constraint: 'quote_not_picked' };
const REFUSED = { code: '23514', constraint: 'quote_refused' };
const WITHDRAWN = { code: '23514', constraint: 'quote_withdrawn' };

describe('0485 an offer another was picked over stays closed', () => {
  test('N: refused while the hire stands and after an un-hire; a quote refused alone, and a withdrawn one, are closed too (0510)', async () => {
    const customer = await mk('عميل', false), winner = await mk('مقاول أ'), lost = await mk('مقاول ب');
    const alone = await mk('مقاول ج'), gone = await mk('مقاول د');
    const req = await project(customer);
    const qw = await quote(winner, req, 42000), ql = await quote(lost, req, 9000);
    const qa = await quote(alone, req), qg = await quote(gone, req);
    await decide(customer, qa, 'rejected');                       // «رفض» on its own: no mark
    await asApp(gone, 'SELECT application_withdraw($1)', [qg]);   // taken back by its contractor
    await decide(customer, qw, 'approved');
    assert.deepEqual(await row(ql), ['rejected', true, 9000], 'the fixture: the hire did not turn this quote out');
    assert.equal(await projectState(req), 'inProgress');

    // While the hire stands: the quote's own reason, not the project's.
    assert.deepEqual(await refusal(() => requote(lost, ql)), NOT_PICKED);
    // An unmarked quote on the same hired project meets its own answer too (0510 reads no project).
    assert.deepEqual(await refusal(() => requote(alone, qa)), REFUSED);
    assert.deepEqual(await refusal(() => requote(gone, qg)), WITHDRAWN);

    // The un-hire puts the project back to open. The turned-out quote is still closed, its mark and terms kept.
    await decide(customer, qw, 'pending');
    assert.equal(await projectState(req), 'open', 'the fixture: the un-hire did not reopen the project');
    assert.deepEqual(await refusal(() => requote(lost, ql)), NOT_PICKED);
    assert.deepEqual(await row(ql), ['rejected', true, 9000]);

    // 0510 (the owner, 23 Nov 2026), over the pick of 18 Nov: a quote refused on its own, and a withdrawn one, stay closed while
    // the project is open again.
    assert.deepEqual(await refusal(() => requote(alone, qa)), REFUSED);
    assert.deepEqual(await refusal(() => requote(gone, qg)), WITHDRAWN);
    assert.deepEqual([await row(qa), await row(qg)], [['rejected', false, 10000], ['withdrawn', false, 10000]]);
  });

  test('C: the customer bringing it back clears the mark; the refusal is the contractor\'s door only', async () => {
    const customer = await mk('عميل', false), winner = await mk('مقاول أ'), lost = await mk('مقاول ب');
    const req = await project(customer);
    const qw = await quote(winner, req), ql = await quote(lost, req);
    await decide(customer, qw, 'approved');
    await decide(customer, qw, 'pending');
    await decide(customer, ql, 'pending');
    assert.deepEqual((await row(ql)).slice(0, 2), ['pending', false]);
    // Pending again by the customer's hand: nothing to re-file (the door's own first answer, as for any pending quote).
    assert.deepEqual(await refusal(() => requote(lost, ql)), { code: '23514', constraint: 'quote_refilable' });
  });

  test('O: a stranger is answered as for any quote not theirs; a pending or approved one by its status; a turned-out one by its mark', async () => {
    const customer = await mk('عميل', false), winner = await mk('مقاول أ'), lost = await mk('مقاول ب'), stranger = await mk('مقاول غريب');
    const req = await project(customer);
    const qw = await quote(winner, req), ql = await quote(lost, req);
    await decide(customer, qw, 'approved');
    assert.deepEqual(await refusal(() => requote(stranger, ql)), { code: '23503', constraint: 'quote_is_yours' });
    assert.deepEqual(await refusal(() => requote(customer, ql)), { code: '23503', constraint: 'quote_is_yours' });
    assert.deepEqual(await refusal(() => requote(winner, qw)), { code: '23514', constraint: 'quote_refilable' });
    assert.deepEqual(await refusal(() => requote(lost, ql)), NOT_PICKED);
  });
});
