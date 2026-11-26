// منصة مقاولون — 0510: an offer the customer refused on its own, and an offer its contractor withdrew, are closed for good.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 23 Nov 2026, first-hand: «if the offer is refused the contractor can't edit it anymore and send other offers», and of
// a withdrawal, that the contractor «will not be able to apply again for this». Every decision through the customer's door, every
// withdrawal and re-filing through the contractor's, every edit as the contractor's own UPDATE: the app role, signed in.
//
//   D  the re-file door: a withdrawn quote is `quote_withdrawn`, one refused on its own `quote_refused`, on an open, a closed and
//      a hired project alike (the reason is the quote's own; the door reads no project). The row keeps its status, decided_at,
//      withdrawn_at and terms, and nobody is told.
//   O  the answers it gave before stay: a stranger and the customer `quote_is_yours` (on a withdrawn quote too: the new names are
//      no oracle), a pending or an approved quote `quote_refilable`, a quote a hire turned out `quote_not_picked`.
//   N  the customer's «رفض» tells the contractor the quote is closed, read by value in the contractor's inbox.
//   T  a closed quote's terms do not change: an edit of a withdrawn, a refused or a turned-out quote by its contractor is
//      `quote_closed`. The customer's reconsidering (its status alone) still moves a refused quote, whose terms then change
//      again; a pending quote's terms change; the loader is exempt.
//   I  the owner, the same day: «the user cna't reinvite». request_invite refuses a contractor whose quote on the project is
//      refused (`invitation_quote_refused`) or withdrawn (`invitation_quote_withdrawn`), invited before or not, writing,
//      metering and telling nothing; the project's state is asked first; a live quote, or none, is invited as ever, and so is a
//      quote the customer reconsidered back to pending. The door stays the app's alone. THE RACE: a refusal, a withdrawal or a
//      hire still uncommitted when the invitation comes is waited for (at the project, or at the quote), and then answers the
//      invitation; the other order waits for the invitation; neither deadlocks.
//   R  the door is still the app's alone; the trigger's function is nobody's; the trigger is armed on a closed quote's update;
//      no real constraint carries the three new names.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// No phone at all: the accounts are found by a tag in `legacy_phone`, so no number is written down or built here.
const TAG = `q506-${process.pid}-`;
const NAME = 'سالم العتيبي';
// The refusal's notice in the owner's sense of 23 Nov 2026, written out here apart from the migration.
const REFUSED_BODY = `اعتذار من ${NAME.split(' ')[0]} عن عرضك على هذا الطلب، وأُغلق العرض، فلا يمكن تعديله أو إرسال عرض آخر على هذا الطلب`;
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
/** null when the call went through, else what refused it. */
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
const withdraw = (who, id) => asApp(who, 'SELECT application_withdraw($1)', [id]);
/** The contractor's own edit of a term, as core writes one: the app role's UPDATE, through row security. Returns rows touched. */
const edit = async (who, id, set, params = []) => (await asApp(who, `UPDATE applications SET ${set} WHERE id = $1`, [id, ...params])).rowCount;
/** What a refusal must not move: [status, decided_at, withdrawn_at, turned out by a hire?, price, message]. */
const row = async (id) => {
  const r = (await db.query(
    `SELECT status::text AS s, decided_at, withdrawn_at, lost_to_hire_at IS NOT NULL AS lost, price, message
       FROM applications WHERE id = $1`, [id])).rows[0];
  return [r.s, r.decided_at?.toISOString() ?? null, r.withdrawn_at?.toISOString() ?? null, r.lost, Number(r.price), r.message];
};
const projectState = async (id) => (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [id])).rows[0].s;
const NOTICE = 'type::text AS type, title, body, target_type::text AS target_type, target_id, actor_id, by_system';
const inbox = async (who) => (await db.query(`SELECT ${NOTICE} FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;
const inboxSizes = async (...who) => Promise.all(who.map(async (w) => (await inbox(w)).length));

const WITHDRAWN = { code: '23514', constraint: 'quote_withdrawn' };
const REFUSED = { code: '23514', constraint: 'quote_refused' };
const NOT_PICKED = { code: '23514', constraint: 'quote_not_picked' };
const REFILABLE = { code: '23514', constraint: 'quote_refilable' };
const NOT_YOURS = { code: '23503', constraint: 'quote_is_yours' };
const CLOSED = { code: '23514', constraint: 'quote_closed' };

describe('0510 a refused or withdrawn offer stays closed', () => {
  test('D: a withdrawn quote is quote_withdrawn, a refused one quote_refused, on an open, a closed and a hired project; nothing moves, nobody is told', async () => {
    const customer = await mk(NAME, false), gone = await mk('مقاول أ'), refused = await mk('مقاول ب'), winner = await mk('مقاول ج');
    const req = await project(customer);
    const qg = await quote(gone, req, 9000), qr = await quote(refused, req, 9500), qw = await quote(winner, req);
    await withdraw(gone, qg);
    await decide(customer, qr, 'rejected');
    const kept = { g: await row(qg), r: await row(qr) };
    assert.deepEqual([kept.g[0], kept.r[0]], ['withdrawn', 'rejected'], 'the fixture');
    assert.ok(kept.g[2] && kept.r[1], 'the fixture: the moments a refusal must keep are not set, so «kept» would compare nulls');

    const ask = async (state) => {
      const told = await inboxSizes(customer, gone, refused);
      assert.deepEqual(await refusal(() => requote(gone, qg)), WITHDRAWN, `a withdrawn quote, the project ${state}`);
      assert.deepEqual(await refusal(() => requote(refused, qr)), REFUSED, `a refused quote, the project ${state}`);
      assert.deepEqual([await row(qg), await row(qr)], [kept.g, kept.r], `a refusal moved the quote, the project ${state}`);
      assert.deepEqual(await inboxSizes(customer, gone, refused), told, `a refused re-file told somebody, the project ${state}`);
    };
    await ask('open');
    await db.query("UPDATE requests SET status = 'closed' WHERE id = $1", [req]);
    await ask('closed');
    await db.query("UPDATE requests SET status = 'open' WHERE id = $1", [req]);
    await decide(customer, qw, 'approved');
    assert.equal(await projectState(req), 'inProgress', 'the fixture: the hire did not take the project');
    await ask('hired');
  });

  test('O: the answers it gave before stay: quote_is_yours to a stranger and the customer, quote_refilable, quote_not_picked', async () => {
    const customer = await mk(NAME, false), winner = await mk('مقاول أ'), lost = await mk('مقاول ب');
    const waiting = await mk('مقاول ج'), stranger = await mk('مقاول غريب');
    const req = await project(customer), req2 = await project(customer);
    const qw = await quote(winner, req), ql = await quote(lost, req), qp = await quote(waiting, req2);
    // Pending: nothing to re-file.
    assert.deepEqual(await refusal(() => requote(waiting, qp)), REFILABLE, 'a pending quote');
    await decide(customer, qw, 'approved');
    const lostRow = await row(ql);
    assert.deepEqual([lostRow[0], lostRow[3]], ['rejected', true], 'the fixture: the hire did not turn this quote out');
    // Approved: nothing to re-file either. Turned out by the hire: rejected too, and answered by its mark, asked first.
    assert.deepEqual(await refusal(() => requote(winner, qw)), REFILABLE, 'an approved quote');
    assert.deepEqual(await refusal(() => requote(lost, ql)), NOT_PICKED, 'a quote the hire turned out');
    // Not the caller's: ONE answer, whatever the quote's state, the new ones included.
    await withdraw(waiting, qp);
    for (const [who, id, what] of [[stranger, ql, 'a stranger, a turned-out quote'], [customer, ql, 'the customer, a turned-out quote'],
                                   [stranger, qp, 'a stranger, a withdrawn quote'], [customer, qw, 'the customer, an approved quote'],
                                   [stranger, '01890a5d-ac96-774b-bcce-b30209a00999', 'a stranger, no such quote']]) {
      assert.deepEqual(await refusal(() => requote(who, id)), NOT_YOURS, what);
    }
    assert.deepEqual(await refusal(() => requote(waiting, qp)), WITHDRAWN, 'the control: the withdrawn quote answers its own contractor by name');
    assert.equal((await row(qw))[0], 'approved');
    assert.deepEqual(await row(ql), lostRow, 'a refusal moved the turned-out quote');
  });

  test('N: the customer\'s «رفض» tells the contractor, in the contractor\'s inbox, that the quote is closed and no other is sent', async () => {
    const customer = await mk(NAME, false), c = await mk('مقاول');
    const req = await project(customer);
    const q = await quote(c, req);
    assert.deepEqual(await inbox(c), [], 'the fixture: the contractor\'s inbox is not empty');
    await decide(customer, q, 'rejected');
    assert.deepEqual(await inbox(c), [{
      type: 'applicationUpdate', title: 'لم يتم قبول عرضك', body: REFUSED_BODY,
      target_type: 'request', target_id: req, actor_id: customer, by_system: false,
    }]);
    assert.deepEqual(await inbox(customer), [], 'the customer who refused was told');
  });

  test('T: a closed quote\'s terms do not change: a withdrawn, a refused and a turned-out quote\'s edit by its contractor is quote_closed', async () => {
    const customer = await mk(NAME, false), a = await mk('مقاول أ'), b = await mk('مقاول ب'), c = await mk('مقاول ج'), w = await mk('مقاول د');
    const req = await project(customer);
    const qa = await quote(a, req), qb = await quote(b, req), qc = await quote(c, req), qw = await quote(w, req);
    await withdraw(a, qa);
    await decide(customer, qb, 'rejected');
    await decide(customer, qw, 'approved');
    for (const [who, id, what] of [[a, qa, 'withdrawn'], [b, qb, 'refused on its own'], [c, qc, 'turned out by a hire']]) {
      const was = await row(id);
      assert.deepEqual(await refusal(() => edit(who, id, 'price = $2', [12000])), CLOSED, `the price of a quote ${what}`);
      assert.deepEqual(await refusal(() => edit(who, id, 'message = $2', ['عرض معدّل'])), CLOSED, `the message of a quote ${what}`);
      assert.deepEqual(await row(id), was, `an edit of a quote ${what} moved it`);
    }
  });

  test('T: the customer\'s reconsidering still moves a refused quote, whose terms then change; a pending quote\'s terms change; the loader is exempt', async () => {
    const customer = await mk(NAME, false), b = await mk('مقاول ب'), p = await mk('مقاول ج');
    const req = await project(customer);
    const qb = await quote(b, req), qp = await quote(p, req);
    // The control, and what makes the refusals above more than a row the contractor cannot see: a pending quote's edit lands.
    assert.equal(await edit(p, qp, 'price = $2', [15000]), 1);
    assert.equal((await row(qp))[4], 15000);
    await decide(customer, qb, 'rejected');
    assert.deepEqual(await refusal(() => edit(b, qb, 'price = $2', [11000])), CLOSED, 'the fixture: the refused quote is not closed');
    // A move of the status alone passes the trigger: the customer's reconsidering, the one way back 0510 leaves.
    await decide(customer, qb, 'pending');
    assert.deepEqual((await row(qb)).slice(0, 3), ['pending', null, null]);
    assert.equal(await edit(b, qb, 'price = $2', [11000]), 1, 'a reconsidered quote\'s terms did not change');
    assert.equal((await row(qb))[4], 11000);
    // The loader writes history: a closed quote's terms as they were in Firebase.
    await withdraw(p, qp);
    await inEtl('UPDATE applications SET price = 16000 WHERE id = $1', [qp]);
    assert.deepEqual((await row(qp)).filter((_, i) => i === 0 || i === 4), ['withdrawn', 16000]);
  });

  // 4 (the review of 0510): the app role writes proposed_stages directly; a closed quote's milestones are refused like its terms.
  test('M: a closed quote\'s milestones do not change: added, edited or removed by its contractor on a withdrawn or a refused quote is quote_closed; a pending quote\'s still do', async () => {
    const customer = await mk(NAME, false), a = await mk('مقاول أ'), b = await mk('مقاول ب'), p = await mk('مقاول ج');
    const req = await project(customer);
    const qa = await quote(a, req), qb = await quote(b, req), qp = await quote(p, req);
    const stages = async (id) => Number((await db.query('SELECT count(*) AS n FROM proposed_stages WHERE application_id = $1', [id])).rows[0].n);
    const add = (who, id, k) => asApp(who,
      `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount) VALUES ($1, $2, $3, 'مرحلة', 1000)`, [id, k, `s${k}`]);
    // Each quote starts with one milestone, added while it waits (the control: a pending quote's milestones are its contractor's).
    for (const [who, id] of [[a, qa], [b, qb], [p, qp]]) await add(who, id, 1);
    assert.deepEqual([await stages(qa), await stages(qb), await stages(qp)], [1, 1, 1], 'the fixture: a pending quote\'s milestone was refused');
    await withdraw(a, qa);
    await decide(customer, qb, 'rejected');
    for (const [who, id, what] of [[a, qa, 'withdrawn'], [b, qb, 'refused']]) {
      assert.deepEqual(await refusal(() => add(who, id, 2)), CLOSED, `a milestone added to a ${what} quote`);
      assert.deepEqual(await refusal(() => asApp(who, "UPDATE proposed_stages SET title = 'معدّلة' WHERE application_id = $1", [id])),
        CLOSED, `a milestone of a ${what} quote edited`);
      assert.deepEqual(await refusal(() => asApp(who, 'DELETE FROM proposed_stages WHERE application_id = $1', [id])),
        CLOSED, `a milestone of a ${what} quote removed`);
      assert.equal(await stages(id), 1, `a ${what} quote\'s milestones moved`);
    }
    // The pending one still takes a second.
    await add(p, qp, 2);
    assert.equal(await stages(qp), 2);
  });

  test('R: the door is the app\'s alone, the trigger\'s function nobody\'s; the trigger is armed on a closed quote\'s update; no real constraint has the names', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p
        WHERE p.oid IN ('application_requote(uuid)'::regprocedure, 'trg_applications_closed_terms()'::regprocedure) ORDER BY 1`);
    assert.deepEqual(rows, [
      { sig: 'application_requote(uuid)', definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false },
      { sig: 'trg_applications_closed_terms()', definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: false, ro: false, public: false },
    ]);
    const { rows: triggers } = await db.query(
      `SELECT c.relname AS t, (t.tgtype & 2 = 2) AS before, (t.tgtype & 16 = 16) AS upd, (t.tgtype & 4 = 4) AS ins, (t.tgtype & 1 = 1) AS per_row,
              pg_get_triggerdef(t.oid) AS def
         FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
        WHERE NOT t.tgisinternal AND t.tgfoid = 'trg_applications_closed_terms()'::regprocedure`);
    assert.deepEqual(triggers.map(({ def, ...r }) => r), [{ t: 'applications', before: true, upd: true, ins: false, per_row: true }]);
    assert.match(triggers[0].def, /WHEN \(\(old\.status = ANY \(ARRAY\['rejected'::application_status, 'withdrawn'::application_status\]\)\)\)/);
    for (const name of ['quote_withdrawn', 'quote_refused', 'quote_closed']) {
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0,
        `a real constraint called ${name} exists and would collide with the raise`);
    }
  });
  // I — the invitation of a contractor whose quote is closed. The directory leaves test accounts out, and the door invites only a
  // contractor it shows, so these contractors are not canaries; their tag is still all that names them.
  const shown = async (name) => {
    const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, false) RETURNING id',
      [`${TAG}${++n}`, name])).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    return id;
  };
  const invite = async (who, req, k) => (await asApp(who, 'SELECT request_invite($1, $2) AS v', [req, k])).rows[0].v;
  const invitedAt = async (req, k) => (await db.query(
    'SELECT invited_at FROM request_invitations WHERE request_id = $1 AND contractor_id = $2', [req, k])).rows[0]?.invited_at?.toISOString() ?? null;
  const meter = async (who) => JSON.stringify((await db.query(
    "SELECT window_count, day_count FROM rate_limits WHERE scope = 'invitation' AND key = $1", [who])).rows);
  const INV_REFUSED = { code: '23514', constraint: 'invitation_quote_refused' };
  const INV_WITHDRAWN = { code: '23514', constraint: 'invitation_quote_withdrawn' };

  test('I: a contractor whose quote is refused or withdrawn is not invited again, invited before or not; nothing is written, metered or told; a live quote, or none, is invited as ever', async () => {
    const customer = await mk(NAME, false);
    const kr = await shown('مقاول مرفوض'), kw = await shown('مقاول منسحب'), ki = await shown('مقاول مدعو');
    const kp = await shown('مقاول ينتظر'), kn = await shown('مقاول جديد');
    const req = await project(customer);
    // ki was invited before quoting, the usual way: its pair's row exists, and a refusal must not hide behind "invited already".
    assert.equal(await invite(customer, req, ki), true, 'the fixture: the first invitation');
    const first = await invitedAt(req, ki);
    const qr = await quote(kr, req), qw = await quote(kw, req), qi = await quote(ki, req), qp = await quote(kp, req);
    await decide(customer, qr, 'rejected');
    await withdraw(kw, qw);
    await decide(customer, qi, 'rejected');
    assert.deepEqual([(await row(qr))[0], (await row(qw))[0], (await row(qi))[0], (await row(qp))[0]],
      ['rejected', 'withdrawn', 'rejected', 'pending'], 'the fixture');
    const told = await inboxSizes(kr, kw, ki), spent = await meter(customer);
    assert.notEqual(spent, '[]', 'the fixture: the meter has a row, so «spent nothing» compares counts and not two absences');

    assert.deepEqual(await refusal(() => invite(customer, req, kr)), INV_REFUSED, 'a refused quote\'s contractor');
    assert.deepEqual(await refusal(() => invite(customer, req, kw)), INV_WITHDRAWN, 'a withdrawn quote\'s contractor');
    assert.deepEqual(await refusal(() => invite(customer, req, ki)), INV_REFUSED, 'invited before: refused, not «invited already»');
    assert.deepEqual([await invitedAt(req, kr), await invitedAt(req, kw), await invitedAt(req, ki)], [null, null, first],
      'a refusal writes no invitation and moves none');
    assert.deepEqual(await inboxSizes(kr, kw, ki), told, 'a refusal tells nobody');
    assert.equal(await meter(customer), spent, 'a refusal spends nothing of the meter');
    assert.deepEqual([(await row(qr))[0], (await row(qw))[0]], ['rejected', 'withdrawn'], 'and opens nothing');

    // The controls: a live quote's contractor, and one with no quote, are invited as before, once, and told.
    const toldP = await inboxSizes(kp, kn);
    assert.equal(await invite(customer, req, kp), true, 'a pending quote\'s contractor is invited');
    assert.equal(await invite(customer, req, kn), true, 'a contractor with no quote is invited');
    assert.equal(await invite(customer, req, kn), false, 'and once');
    assert.deepEqual(await inboxSizes(kp, kn), toldP.map((x) => x + 1), 'each told once');
    assert.equal((await inbox(kn)).slice(-1)[0].title, 'دعوة لتقديم عرض');
  });

  test('I: the project\'s state is asked before the quote\'s, the meter after it; a quote the customer reconsidered back to pending is invited; the loader invites nobody', async () => {
    const customer = await mk(NAME, false), stranger = await mk('غريب', false), k = await shown('مقاول'), k2 = await shown('مقاول آخر');
    const req = await project(customer);
    const q = await quote(k, req);
    await decide(customer, q, 'rejected');
    assert.deepEqual(await refusal(() => invite(stranger, req, k)), { code: '23503', constraint: 'invitation_request_yours' },
      'another customer\'s project: one answer, the closed quote not told');
    await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [req]);
    assert.deepEqual(await refusal(() => invite(customer, req, k)), { code: '23514', constraint: 'invitation_request_open' },
      'a closed project answers its own state first');
    await inEtl("UPDATE requests SET status = 'open' WHERE id = $1", [req]);
    assert.equal((await inEtl('SELECT request_invite($1, $2) AS v', [req, k])).rows[0].v, false, 'the loader invites nobody');
    assert.deepEqual(await refusal(() => invite(customer, req, k)), INV_REFUSED, 'the fixture: refused on the open project');
    // Asked before the meter: a customer whose hour is spent is still told the quote is closed, not «too many».
    for (let i = 0; i < 10; i++) await db.query("SELECT rate_limit_take('invitation', $1, 10, interval '1 hour', 30)", [customer]);
    assert.deepEqual(await refusal(() => invite(customer, req, k2)), { code: '54000', constraint: 'invitation_metered' },
      'the control: the hour is spent');
    assert.deepEqual(await refusal(() => invite(customer, req, k)), INV_REFUSED, 'the closed quote is answered before the meter');
    await db.query("DELETE FROM rate_limits WHERE scope = 'invitation' AND key = $1", [customer]);
    // The refusal reads the quote's status now, not its past: the customer's reconsidering (0503's door) opens it again.
    await decide(customer, q, 'pending');
    assert.equal((await row(q))[0], 'pending', 'the fixture: reconsidered');
    assert.equal(await invite(customer, req, k), true, 'a reconsidered quote\'s contractor is invited');
  });

  // I (the race): the project, then the quote, each locked before it is read. Each overlap is MADE and PROVEN: the second door is
  // seen queued on a row lock (pg_locks, not granted) before the first commits, so a pass is the order of the locks and not timing.
  // Read unlocked (the first version), a refusal or a withdrawal still uncommitted when the invitation read the quote let the
  // invitation through; a cycle would end one side in 40P01 (deadlock_timeout), which every `settle` below would show.
  const settle = (promise, ms = 10000) => Promise.race([
    promise.then((r) => ({ ok: true, v: r?.rows?.[0]?.v ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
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
  /** A transaction of `who`'s, signed in on the app's door, started and not finished. */
  const opened = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };
  const INVITE = 'SELECT request_invite($1, $2) AS v';

  test('I (the race): a refusal, a withdrawal, a hire, a close or a delete still uncommitted when the invitation comes: it waits for it, then answers as it would after', async () => {
    const decide = (status) => (c, x) => c.query('SELECT application_decide($1, $2::application_status)', [x.q, status]);
    const cases = [
      { name: 'the refusal', closer: 'customer', close: decide('rejected'), on: 'requests', end: INV_REFUSED },
      { name: 'the withdrawal', closer: 'contractor', close: (c, x) => c.query('SELECT application_withdraw($1)', [x.q]),
        on: 'applications', end: INV_WITHDRAWN },
      { name: 'a hire of another', closer: 'customer', on: 'requests', end: { code: '23514', constraint: 'invitation_request_open' },
        close: (c, x) => c.query('SELECT application_decide($1, \'approved\'::application_status)', [x.qr]) },
      { name: 'the customer closing it', closer: 'customer', on: 'requests', end: { code: '23514', constraint: 'invitation_request_open' },
        close: (c, x) => c.query('SELECT request_set_open($1, false)', [x.req]) },
      // Core's D7, as it deletes: the applicants told, then the project withdrawn (deleted_at), in one transaction.
      { name: 'the customer deleting it', closer: 'customer', on: 'requests', end: { code: '23503', constraint: 'invitation_request_yours' },
        close: async (c, x) => { await c.query('SELECT request_withdraw_tells_applicants($1)', [x.req]); await c.query('SELECT request_withdraw($1)', [x.req]); } },
    ];
    for (const k of cases) {
      const customer = await mk(NAME, false), contractor = await shown('مقاول'), rival = await shown('مقاول آخر');
      const req = await project(customer);
      const q = await quote(contractor, req), qr = await quote(rival, req);
      const closer = await opened(k.closer === 'customer' ? customer : contractor), inviter = await opened(customer);
      let end;
      try {
        await k.close(closer.c, { q, qr, req });                             // done, not committed: it holds its locks
        const inviting = settle(inviter.c.query(INVITE, [req, contractor]));
        assert.equal(await waitBlocked(inviter.pid), true, `${k.name}: the invitation did not wait for it: the window is open`);
        assert.deepEqual(await queuedOn(inviter.pid), [k.on], `${k.name}: the invitation waited somewhere else`);
        await closer.c.query('COMMIT');
        end = await inviting;
        await inviter.c.query('ROLLBACK');
      } finally { await closeAll(closer, inviter); }
      assert.deepEqual(end, k.end, `${k.name}: once it committed, the invitation is refused by name`);
      assert.deepEqual(await refusal(() => invite(customer, req, contractor)), k.end, `${k.name}: the answer an invitation gets after`);
      assert.equal(await invitedAt(req, contractor), null, `${k.name}: no invitation written`);
      assert.equal((await inbox(contractor)).filter((x) => x.title === 'دعوة لتقديم عرض').length, 0, `${k.name}: nobody invited`);
    }
  });

  test('I (the race, the other order): the invitation first, then the refusal or the withdrawal: each waits for it, nothing deadlocks, and the next invitation is refused', async () => {
    for (const k of [
      { name: 'the refusal', closer: 'customer', close: 'SELECT application_decide($1, \'rejected\'::application_status)', on: 'requests',
        status: 'rejected', next: INV_REFUSED },
      { name: 'the withdrawal', closer: 'contractor', close: 'SELECT application_withdraw($1)', on: 'applications', status: 'withdrawn',
        next: INV_WITHDRAWN },
    ]) {
      const customer = await mk(NAME, false), contractor = await shown('مقاول');
      const req = await project(customer);
      const q = await quote(contractor, req);
      const inviter = await opened(customer), closer = await opened(k.closer === 'customer' ? customer : contractor);
      let end;
      try {
        assert.equal((await inviter.c.query(INVITE, [req, contractor])).rows[0].v, true, `${k.name}: invited, not committed`);
        const closing = settle(closer.c.query(k.close, [q]));
        assert.equal(await waitBlocked(closer.pid), true, `${k.name}: it did not wait for the invitation`);
        assert.deepEqual(await queuedOn(closer.pid), [k.on], `${k.name}: it waited somewhere else`);
        await inviter.c.query('COMMIT');
        end = await closing;
        await closer.c.query('COMMIT');
      } finally { await closeAll(inviter, closer); }
      assert.equal(end.ok, true, `${k.name}: it went through after the invitation: ${JSON.stringify(end)}`);
      assert.equal((await row(q))[0], k.status, `${k.name}: the quote is closed`);
      assert.notEqual(await invitedAt(req, contractor), null, `${k.name}: the invitation that came first stands`);
      assert.deepEqual(await refusal(() => invite(customer, req, contractor)), k.next, `${k.name}: and the next one is refused`);
    }
  });

  test('I: request_invite is still the app\'s alone, a definer with its search path', async () => {
    const { rows } = await db.query(
      `SELECT p.prosecdef AS definer, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'request_invite(uuid,uuid)'::regprocedure`);
    assert.deepEqual(rows, [{ definer: true, config: ['search_path=public'], app: true, worker: false, ro: false, public: false }]);
    for (const name of ['invitation_quote_refused', 'invitation_quote_withdrawn']) {
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0,
        `a real constraint called ${name} exists and would collide with the raise`);
    }
  });
});
