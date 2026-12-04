// منصة مقاولون — 0437 (NOTIFY-ALL item 12, G3): a project that a report takes down, or puts back, tells the contractors with a stake in it.
//
//   T1  through the two doors, as an elevated moderator on the app role (the way the API reaches them): a takedown tells each contractor
//       with a PENDING quote on the open project, once, «لم يعد الطلب متاحًا», and the tap opens their «عروضي» (0452; nothing until then);
//       the restore tells them «عاد الطلب متاحًا», and the tap opens the project. A rejected and a withdrawn quote, a departed contractor, a
//       quote on another of the customer's projects, the customer (told as the owner, 0377) and the moderator hear none of it.
//   T2  the HIRE of a project in progress, and of one completed, is told both ways; the rival the hire rejected is not.
//   T3  only when it changes what they see: a project under review, one turned down and one whose customer is suspended tell nobody
//       either way; a CLOSED project's quotes are told (the board shows a closed project).
//   T4  once: a second report's takedown of a project already down, and a restore that puts nothing back, tell nobody; in ETL mode the
//       helper tells nobody, and the same call out of it does (the control); a LOST FLAG (NULL) is refused before anything is written.
//   T5  the moderator is never among them: Decision W refuses, at both doors, a moderator with a quote on any of the customer's projects,
//       before anything is written.
//   T6  a quote filed while the takedown is open waits at the project and is refused, so the set told is the set with a stake.
//   M   report_tells_owner is 0407's body with TWO counted insertions (0301's method, file against file); the installed text is the last
//       migration's; its statuses are request_shown's; the file says nothing else; the grant is the owner's alone, as installed.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { finishAsHistory } from './finish-as-history.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_project_taken_down_or_put_back_tells_the_contractors_on_it.sql'));
const NUM = FILE?.slice(0, 4);

// No phone at all: the accounts are found by a tag in `legacy_phone`, so no number is written down or built here.
const TAG = `q437-${process.pid}-`;
let db, app, n = 0;
const modSession = new Map();

// The words, written down independently of the migration: they are the contract the apps render (0400 D4's, to the byte).
// Taken down, it opens the contractor's «عروضي» (`myOffers`, 0451; 0452: until then nothing), where the quote is still listed.
const STOPPED = { type: 'moderation', title: 'لم يعد الطلب متاحًا', body: 'لم يعد الطلب الذي قدّمت عليه متاحًا.',
  target_type: null, target_id: null, opens: 'myOffers', actor_id: null, by_system: true };
const AGAIN = (req) => ({ type: 'moderation', title: 'عاد الطلب متاحًا', body: 'عاد الطلب الذي قدّمت عليه متاحًا.',
  target_type: 'request', target_id: req, opens: null, actor_id: null, by_system: true });
// W2 (the owner's words, 30 Nov 2026): a contractor whose offer the cancel closed, once, opening «عروضي».
const CANCELLED = { type: 'moderation', title: 'تم إلغاء المشروع', body: 'تم إلغاء المشروع الذي قدّمت عليه بقرار من المشرف، وأُلغي عرضك.',
  target_type: null, target_id: null, opens: 'myOffers', actor_id: null, by_system: true };
const OWNER_CANCELLED = 'تم إلغاء مشروعك بقرار من المشرف';
const OWNER_DOWN = 'تم إخفاء محتوى لك بعد مراجعة بلاغ';
const OWNER_BACK = 'أُعيد محتواك بعد المراجعة';

const connect = async (url = OWNER_URL) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** As an elevated moderator, on the app role: the way the API reaches a moderator's door. */
const modConfig = "SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)";
const asMod = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query(modConfig, [who, modSession.get(who) ?? '']); const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => { try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${mine})`);
  // A suspension's record names the moderator who made it, and that reference RESTRICTs (an account that decided is never erased).
  await inEtl(`DELETE FROM account_moderation WHERE account_id IN (${mine}) OR by_id IN (${mine})`);
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE $1`, [`${TAG}%`]);
}
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** A listed moderator on a live sign-in who has stepped up for an hour (0400's way). */
const moderator = async (name, opts) => {
  const id = await mk(name, opts);
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id]);
  const s = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id, family_id`, [id])).rows[0];
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [id, s.id, s.family_id]);
  modSession.set(id, s.id);
  return id;
};

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// ---- fixtures ----------------------------------------------------------------------------------------------------------------------
const project = async (customer, { status = 'open', published = true } = {}) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at)
   VALUES ($1, $2, 'ترميم واجهة مبنى', $3::request_status, CASE WHEN $4 THEN now() END, CASE WHEN $3 <> 'pending' THEN now() END, CASE WHEN $3 = 'completed' THEN now() END) RETURNING id`,
  [customer, `q437-${process.pid}-${++n}`, status, published])).rows[0].id;
// 0533 (MOD-CANCEL, MC-S2): a report's takedown of a project that was PUBLISHED and is open, closed or in progress CANCELS it: its offers are rejected and marked, its hire cancelled, and the
// contractors are told by the cancel's own words (W2, below; 0533's test holds the whole cancel). A cancelled project is never put back (`restore_cancelled`). What G3 (0437) holds is the set of
// contractors with a stake, told in today's words when a project is only HIDDEN: a COMPLETED one, which a cancel does not take. So the fixtures that are taken down AND put back are completed ones,
// and one test per door keeps the cancel's side of the same matrix.
const HIDDEN_ONLY = { status: 'completed' };
/** A quote as the loader writes it (any state, no gate but the customer's own). */
const quote = async (req, contractor, status = 'pending') => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
   VALUES ($1, $2, 'عرض', 250000, $3::application_status, CASE WHEN $3 = 'rejected' THEN now() END, CASE WHEN $3 = 'withdrawn' THEN now() END) RETURNING id`,
  [req, contractor, status])).rows[0].id;
/** A report on a project, as O1 files it: the id minted here, as core mints it. */
const report = async (reporter, customer, req) => {
  const id = randomUUID();
  await asApp(reporter, `INSERT INTO reports (id, reporter_id, reported_id, kind, reason, content_id, content_summary)
    VALUES ($1, app_account_id(), $2, 'askedService', 'offensive', $3, 'محتوى مسيء')`, [id, customer, req]);
  return id;
};
const takeDown = (mod, rep) => asMod(mod, "SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rep]);
const putBack = (mod, rep) => asMod(mod, 'SELECT report_restore($1)', [rep]);
const isDown = async (req) => (await db.query('SELECT deleted_at IS NOT NULL AS d FROM requests WHERE id = $1', [req])).rows[0].d;
const COLS = 'type::text AS type, title, body, target_type::text AS target_type, target_id, opens::text AS opens, actor_id, by_system';
/** What G3 writes, read in the inbox: the two titles, in the order they were written. */
const G3_TITLES = [STOPPED.title, AGAIN(null).title, CANCELLED.title];
assert.ok(G3_TITLES.every((t) => typeof t === 'string' && t.length > 0), 'CONTROL: the two titles the inbox is read by are words');
const told = async (who) => (await db.query(
  `SELECT ${COLS} FROM notifications WHERE account_id = $1 AND title = ANY($2) ORDER BY created_at, title`, [who, G3_TITLES])).rows;
const titles = async (who) => (await db.query('SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at, title', [who])).rows.map((r) => r.title);
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);

// ======================================================================================================================================
describe('T1 the two doors: the pending quotes of a project a takedown only HIDES are told it left, and that it came back', () => {
  test('told once each way, by value; the answered, the departed, another project\'s, the customer and the moderator are not', async () => {
    const mod = await moderator('مشرف البلاغات'), customer = await mk('عميل'), reporter = await mk('مُبلِّغ');
    const contractors = [];   // one at a time: mk opens a transaction on the shared connection
    for (const name of ['مقاول أ', 'مقاول ب', 'مقاول مرفوض', 'مقاول سحب', 'مقاول غادر', 'مقاول آخر']) contractors.push(await mk(name, { contractor: true }));
    const [A, B, R, W, D, E] = contractors;
    const req = await project(customer, HIDDEN_ONLY), other = await project(customer);
    await quote(req, A); await quote(req, B); await quote(req, R, 'rejected'); await quote(req, W, 'withdrawn'); await quote(req, D);
    await quote(other, E);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [D]);
    const rep = await report(reporter, customer, req);
    const everyone = [mod, customer, reporter, A, B, R, W, D, E];
    await clear(everyone);

    await takeDown(mod, rep);
    assert.equal(await isDown(req), true, 'CONTROL: the takedown hid the project');
    for (const who of [A, B]) assert.deepEqual(await told(who), [STOPPED], 'a pending quote was not told, once, that the project left');
    for (const who of [R, W, D, E, customer, mod, reporter]) assert.deepEqual(await told(who), [], 'somebody without a pending quote on it was told');
    assert.deepEqual(await titles(customer), [OWNER_DOWN], 'CONTROL: the customer is told as the owner (0377), and only that');

    await clear(everyone);
    await putBack(mod, rep);
    assert.equal(await isDown(req), false, 'CONTROL: the restore put the project back');
    for (const who of [A, B]) assert.deepEqual(await told(who), [AGAIN(req)], 'a pending quote was not told, once, that the project came back');
    for (const who of [R, W, D, E, customer, mod, reporter]) assert.deepEqual(await told(who), [], 'somebody without a pending quote on it was told');
    assert.deepEqual(await titles(customer), [OWNER_BACK], 'CONTROL: the customer is told as the owner (0377), and only that');
  });
});

describe('T1b (0533) the same matrix when the takedown CANCELS an open project: told once, in W2; never told it came back, because it does not', () => {
  test('each pending quote\'s contractor is told W2 once; the answered, the withdrawn, the departed, another project\'s, the moderator and the reporter are not; the customer is told W1; the restore is refused and tells nobody', async () => {
    const mod = await moderator('مشرف البلاغات'), customer = await mk('عميل'), reporter = await mk('مُبلِّغ');
    const cs = [];
    for (const name of ['مقاول أ', 'مقاول ب', 'مقاول مرفوض', 'مقاول سحب', 'مقاول غادر', 'مقاول آخر']) cs.push(await mk(name, { contractor: true }));
    const [a, b, r, w, d, e] = cs;
    const req = await project(customer), other = await project(customer);
    await quote(req, a); await quote(req, b); await quote(req, r, 'rejected'); await quote(req, w, 'withdrawn'); await quote(req, d);
    await quote(other, e);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [d]);
    const rep = await report(reporter, customer, req);
    const everyone = [mod, customer, reporter, a, b, r, w, d, e];
    await clear(everyone);
    await takeDown(mod, rep);
    assert.equal(await isDown(req), true, 'CONTROL: the takedown hid the project');
    for (const who of [a, b]) assert.deepEqual(await told(who), [CANCELLED], 'a pending quote was not told, once, that the project was cancelled');
    for (const who of [r, w, d, e, mod, reporter]) assert.deepEqual(await told(who), [], 'somebody without a pending quote on it was told');
    assert.deepEqual(await titles(customer), [OWNER_CANCELLED], 'the customer is told W1, and only that');
    await clear(everyone);
    assert.deepEqual(await refusalOf(() => putBack(mod, rep)), { code: '23514', constraint: 'restore_cancelled' });
    assert.equal(await isDown(req), true, 'the refused restore put the project back');
    for (const who of everyone) assert.deepEqual(await titles(who), [], 'the refused restore told somebody');
  });
});

describe('T2 the hire is told both ways, in progress and completed; the rival the hire rejected is not', () => {
  for (const done of [false, true]) {
    test(done ? 'a completed project' : 'a project in progress', async () => {
      const mod = await moderator('مشرف'), customer = await mk('عميل'), reporter = await mk('مُبلِّغ');
      const H = await mk('المقاول المختار', { contractor: true }), X = await mk('منافس', { contractor: true });
      const req = await project(customer);
      const q = await quote(req, H); await quote(req, X);
      await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
      if (done) await finishAsHistory(db, req);   // an ended hire, as history (0491)
      const st = (await db.query(`SELECT r.status::text AS s, (SELECT status::text FROM applications WHERE request_id = r.id AND contractor_id = $2) AS rival
        FROM requests r WHERE r.id = $1`, [req, X])).rows[0];
      assert.deepEqual(st, { s: done ? 'completed' : 'inProgress', rival: 'rejected' }, 'CONTROL: the hire is made and the rival rejected');
      const rep = await report(reporter, customer, req);
      await clear([H, X, customer]);
      await takeDown(mod, rep);
      if (!done) {
        // 0533: a project in progress is CANCELLED with its hire: the hired contractor is told W2 (his offer is the one cancelled), and the restore is refused.
        assert.deepEqual(await told(H), [CANCELLED]);
        assert.deepEqual(await refusalOf(() => putBack(mod, rep)), { code: '23514', constraint: 'restore_cancelled' });
        assert.deepEqual(await told(H), [CANCELLED], 'the refused restore told the hire it came back');
      } else {
        assert.deepEqual(await told(H), [STOPPED]);
        await putBack(mod, rep);
        assert.deepEqual(await told(H), [STOPPED, AGAIN(req)]);
      }
      assert.deepEqual(await told(X), [], 'a rejected rival was told');
    });
  }
});

describe('T3 only when it changes what they see', () => {
  test('under review or turned down: nobody is told either way, though the takedown and the restore happen', async () => {
    const mod = await moderator('مشرف'), reporter = await mk('مُبلِّغ');
    const cases = [];
    for (const [label, status, published] of [['under review', 'pending', false], ['turned down', 'rejected', true]]) {
      const customer = await mk('عميل'), Q = await mk('مقاول', { contractor: true });
      const req = await project(customer, { status, published });
      await quote(req, Q);
      cases.push({ label, customer, Q, req, rep: await report(reporter, customer, req) });
    }
    for (const c of cases) {
      await clear([c.Q, c.customer]);
      await takeDown(mod, c.rep);
      assert.equal(await isDown(c.req), true, `${c.label}: CONTROL: the takedown hid it`);
      assert.deepEqual(await titles(c.customer), [OWNER_DOWN], `${c.label}: CONTROL: the owner is told`);
      assert.deepEqual(await told(c.Q), [], `${c.label}: a quote on a project out of view was told it left`);
      await putBack(mod, c.rep);
      assert.equal(await isDown(c.req), false, `${c.label}: CONTROL: the restore put it back`);
      assert.deepEqual(await told(c.Q), [], `${c.label}: a quote on a project still out of view was told it came back`);
    }
  });

  test('0533: a customer SUSPENDED first (the project is already out of view for the contractors): the takedown still CANCELS it and tells the pending quote, which a takedown that only hid it would not (case 12: the set is not gated by owner_visible); the restore is refused', async () => {
    const mod = await moderator('مشرف'), reporter = await mk('مُبلِّغ');
    const customer = await mk('عميل موقوف'), Q = await mk('مقاول', { contractor: true });
    const req = await project(customer);
    await quote(req, Q);
    const rep = await report(reporter, customer, req);
    await asMod(mod, "SELECT account_suspend($1, 'مخالفة', now() + interval '7 days')", [customer]);
    assert.equal((await db.query('SELECT owner_visible FROM requests WHERE id = $1', [req])).rows[0].owner_visible, false, 'CONTROL: the suspension hid the project');
    await clear([Q, customer]);
    await takeDown(mod, rep);
    assert.deepEqual(await told(Q), [CANCELLED]);
    assert.deepEqual(await refusalOf(() => putBack(mod, rep)), { code: '23514', constraint: 'restore_cancelled' });
    assert.deepEqual(await told(Q), [CANCELLED], 'the refused restore told them it came back');
  });

  test('a CLOSED project is on the board: its pending quote is told it was CANCELLED (0533; a takedown used to hide it and tell both ways), and the restore is refused', async () => {
    const mod = await moderator('مشرف'), customer = await mk('عميل'), reporter = await mk('مُبلِّغ'), Q = await mk('مقاول', { contractor: true });
    const req = await project(customer);
    await quote(req, Q);
    assert.equal((await asApp(customer, 'SELECT request_set_open($1, false) AS s', [req])).rows[0].s, 'closed', 'CONTROL: the customer closed it');
    const rep = await report(reporter, customer, req);
    await clear([Q]);
    await takeDown(mod, rep);
    assert.deepEqual(await refusalOf(() => putBack(mod, rep)), { code: '23514', constraint: 'restore_cancelled' });
    assert.deepEqual(await told(Q), [CANCELLED]);
  });
});

describe('T4 once', () => {
  test('a second report\'s takedown of a project already down, and a restore that puts nothing back, tell nobody', async () => {
    const mod = await moderator('مشرف'), customer = await mk('عميل'), Q = await mk('مقاول', { contractor: true });
    const req = await project(customer, HIDDEN_ONLY);
    await quote(req, Q);
    const first = await report(await mk('مُبلِّغ أول'), customer, req), second = await report(await mk('مُبلِّغ ثانٍ'), customer, req);
    await clear([Q]);
    await takeDown(mod, first);
    await takeDown(mod, second);
    assert.deepEqual(await told(Q), [STOPPED], 'a takedown that hid nothing told them again');
    // Somebody else has acted on the project since: the takedown's timestamp is no longer the one it wrote, so the restore puts nothing back.
    await inEtl("UPDATE requests SET deleted_at = deleted_at + interval '1 second' WHERE id = $1", [req]);
    await putBack(mod, first);
    assert.equal(await isDown(req), true, 'CONTROL: the restore put nothing back');
    assert.deepEqual(await told(Q), [STOPPED], 'a restore that put nothing back told them it came back');
  });

  /** The helper itself, as the owner under `role`: the doors call it with a literal true or false. 0533: a takedown's cancel names the moderator who made it, so the call is made as one (the account only; the helper is the owner's). */
  const helper = async (role, rep, flag) => {
    const mod = await moderator('مشرف مساعد');
    await db.query('BEGIN');
    try { await db.query("SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true)", [role, mod]); await db.query('SELECT report_tells_owner($1, $2)', [rep, flag]); await db.query('COMMIT'); }
    catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const fixture = async () => {
    const customer = await mk('عميل'), Q = await mk('مقاول', { contractor: true });
    const req = await project(customer, HIDDEN_ONLY);
    await quote(req, Q);
    const rep = await report(await mk('مُبلِّغ'), customer, req);
    await clear([Q, customer]);
    return { customer, Q, rep };
  };

  test('in ETL mode the helper tells nobody; the same call out of it does (the control)', async () => {
    const { customer, Q, rep } = await fixture();
    await helper('etl', rep, false);
    assert.deepEqual([await told(Q), await titles(customer)], [[], []], 'the loader told somebody');
    await helper('user', rep, false);
    assert.deepEqual(await told(Q), [STOPPED], 'CONTROL: out of ETL mode the same call tells the quote');
  });

  test('a LOST FLAG is refused before anything is written, in and out of ETL mode; the same call with false writes (the control)', async () => {
    const { customer, Q, rep } = await fixture();
    for (const role of ['user', 'etl']) {
      assert.deepEqual(await refusalOf(() => helper(role, rep, null)), { code: '22023', constraint: 'restored_required' }, `${role}: a NULL flag was not refused`);
    }
    assert.deepEqual([await told(Q), await titles(customer)], [[], []], 'a NULL flag wrote a notice');
    await helper('user', rep, false);
    assert.deepEqual([await told(Q), await titles(customer)], [[STOPPED], [OWNER_DOWN]], 'CONTROL: the same call with false tells both');
  });
});

describe('T5 the moderator is never among them: Decision W refuses one with a quote on any of the customer\'s projects', () => {
  test('at the takedown and at the restore, before anything is written', async () => {
    const free = await moderator('مشرف حر'), tied = await moderator('مشرف مقاول', { contractor: true });
    const customer = await mk('عميل'), Q = await mk('مقاول', { contractor: true });
    const req = await project(customer), elsewhere = await project(customer);
    await quote(req, Q);
    await quote(elsewhere, tied);           // a quote on ANOTHER of the customer's projects ties them (accounts_related's applications arm)
    const rep = await report(await mk('مُبلِّغ'), customer, req);
    await clear([Q, tied, customer]);
    assert.deepEqual(await refusalOf(() => takeDown(tied, rep)), { code: '42501', constraint: 'report_routed' });
    assert.equal(await isDown(req), false, 'the refused takedown hid the project');
    assert.deepEqual(await told(Q), [], 'the refused takedown told somebody');
    await takeDown(free, rep);
    await clear([Q, tied, customer]);
    assert.deepEqual(await refusalOf(() => putBack(tied, rep)), { code: '42501', constraint: 'report_routed' });
    assert.equal(await isDown(req), true, 'the refused restore put the project back');
    assert.deepEqual([await told(Q), await told(tied)], [[], []], 'the refused restore told somebody');
  });
});

// ======================================================================================================================================
// A quote in the same moment. The overlap is MADE and PROVEN: the quote is seen queued on the project's row (pg_locks, not granted) before
// the takedown commits, so a pass is the order of the locks and not the timing. The timer does not hold the process open.
const settle = (promise, ms = 10000) => Promise.race([promise.then((r) => ({ ok: true, row: r.rows?.[0] ?? null }), (e) => ({ code: e.code, message: e.message })),
  sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
const waitBlocked = async (pid) => {
  for (let i = 0; i < 200; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
const queuedOn = async (pid) => (await db.query(
  `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);

describe('T6 a quote filed while the takedown is open', () => {
  test('waits at the project, is refused once the takedown commits, and the set told is the quotes that were there', async () => {
    const mod = await moderator('مشرف'), customer = await mk('عميل');
    const Q = await mk('مقاول قديم', { contractor: true }), late = await mk('مقاول متأخر', { contractor: true });
    const req = await project(customer);
    await quote(req, Q);
    const rep = await report(await mk('مُبلِّغ'), customer, req);
    await clear([Q, late]);
    const moderating = await connect(APP_URL), quoting = await connect();
    try {
      await moderating.query('BEGIN');
      await moderating.query(modConfig, [mod, modSession.get(mod)]);
      await moderating.query("SELECT report_resolve($1, 'resolved'::report_status, NULL, true)", [rep]);   // done, not committed
      await quoting.query('BEGIN');
      await quoting.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [late]);
      const pid = (await quoting.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const filing = settle(quoting.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض متأخر', 200000)`, [req, late]));
      assert.equal(await waitBlocked(pid), true, 'the quote did not wait for the takedown: the overlap was not made');
      assert.deepEqual(await queuedOn(pid), ['requests'], 'the quote waited somewhere other than at the project');
      await moderating.query('COMMIT');
      const end = await filing;
      assert.deepEqual(end, { code: '23514', message: 'that project is not open for quotes' });
    } finally {
      await moderating.query('ROLLBACK').catch(() => {}); await quoting.query('ROLLBACK').catch(() => {});
      await moderating.end(); await quoting.end();
    }
    assert.deepEqual(await told(Q), [CANCELLED], 'the quote that was there is told W2 once (0533: the takedown cancels the project)');
    assert.deepEqual(await told(late), [], 'the refused quote was told');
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

describe('M report_tells_owner is 0407\'s with two counted insertions, and the file says nothing else', () => {
  // ---- the insertion, written here apart from the generator: after 0400's line for a review, at the end of the body ------------------
  const AFTER = "  IF r.kind = 'review' THEN PERFORM review_tells_subject(r.content_id, p_restored); END IF;\n";
  const TOP = 'BEGIN\n  IF app_is_etl() THEN RETURN; END IF;\n';
  const guard = () => `  -- ${NUM}: a caller that lost the flag must not write the takedown's words by default. A NULL reads as «hidden» (a CASE on NULL takes
  -- its ELSE) and would tell the owner, and now the contractors on a project, that something left which did not (the one-NULL probe:
  -- a definer handed NULL in a required position changes nothing; review_tells_subject refuses it the same way, 0400).
  IF p_restored IS NULL THEN
    RAISE EXCEPTION 'a report notice says whether the content was hidden or put back' USING ERRCODE = '22023', CONSTRAINT = 'restored_required';
  END IF;
`;
  const STATUSES = "q.status IN ('open', 'closed', 'inProgress', 'completed') AND q.owner_visible";
  const block = () => `  -- ${NUM} (NOTIFY-ALL item 12, G3): a PROJECT taken down or put back is the business of the contractors with a stake in it too, a
  -- pending quote or the hire (the set the customer's own closing and deletion tell; a rejected or a withdrawn quote has been answered).
  -- Each is told once, in D4's words and type (0400, 0408), by the system: taken down, the tap opens nothing, as the page is not there
  -- for them; put back, it opens the project. Only while the project is on the board apart from this report (the statuses and the
  -- customer's visibility \`request_shown\` asks for): one already out of their view was not taken from them here, and is not given back
  -- here. Not a contractor whose account is deleted. Never the moderator: Decision W has refused, at both doors, a moderator with a
  -- quote on any of the customer's projects (accounts_related).
  IF r.kind = 'askedService' THEN
    INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
    SELECT o.contractor_id, 'moderation'::notification_type,
           CASE WHEN p_restored THEN 'عاد الطلب متاحًا' ELSE 'لم يعد الطلب متاحًا' END,
           CASE WHEN p_restored THEN 'عاد الطلب الذي قدّمت عليه متاحًا.' ELSE 'لم يعد الطلب الذي قدّمت عليه متاحًا.' END,
           CASE WHEN p_restored THEN 'request'::notification_target END,
           CASE WHEN p_restored THEN q.id END,
           true
      FROM requests q
      JOIN applications o ON o.request_id = q.id AND o.status IN ('pending', 'approved')
      JOIN accounts c ON c.id = o.contractor_id AND c.deleted_at IS NULL
     WHERE q.id = r.content_id AND ${STATUSES};
  END IF;
`;

  test('the migration\'s body is 0407\'s with the two insertions; the database holds the last migration\'s', async () => {
    const earlier = lastDefinition('report_tells_owner', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0407_a_decision_on_a_report_a_review_a_complaint_or_an_account_is_a_moderation_notice.sql');
    assert.equal(occurrences(earlier.body, AFTER), 1, 'the place of the block is not in 0407\'s body exactly once');
    assert.equal(occurrences(earlier.body, TOP), 1, 'the place of the refusal is not in 0407\'s body exactly once');
    const minebody = bodies(FILE, 'report_tells_owner');
    assert.equal(minebody.length, 1);
    const expected = earlier.body.replace(AFTER, AFTER + block()).replace(TOP, 'BEGIN\n' + guard() + '  IF app_is_etl() THEN RETURN; END IF;\n');
    assert.equal(minebody[0], expected, `${FILE} is not 0407's body plus the two insertions — the restatement changed something else`);
    const last = lastDefinition('report_tells_owner', FILES);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'report_tells_owner' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one report_tells_owner is installed');
    assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
  });

  test('the statuses the block tells over are the ones the board shows, with the customer\'s visibility (request_shown)', async () => {
    // The block cannot read request_shown (the project is out of it at a takedown), so it repeats the view's list. If the board's list
    // changes, this says the block's must be looked at too.
    const view = (await db.query("SELECT pg_get_viewdef('request_shown'::regclass) AS v")).rows[0].v;
    assert.ok(view.includes("WHERE ((r.status = ANY (ARRAY['open'::request_status, 'closed'::request_status, 'inProgress'::request_status, 'completed'::request_status])) AND (r.deleted_at IS NULL) AND r.owner_visible)"),
      'request_shown no longer shows these four statuses, with the customer visible: the block\'s list says what the board shows');
  });

  test('the file defines report_tells_owner and nothing else, and says two things besides: its grant and its comment', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['report_tells_owner']);
    const top = sql.replace(/AS \$function\$[\s\S]*?\$function\$;/, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|COMMENT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'COMMENT']);
  });

  test('the grant is as installed: a security definer of the owner, search_path = public, executable by nobody but the owner', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public,
              obj_description(p.oid, 'pg_proc') LIKE '%G3 (' || $1 || '): for a project it also tells the contractors%' AS commented
         FROM pg_proc p WHERE p.oid = 'report_tells_owner(uuid,boolean)'::regprocedure`, [NUM]);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: false, ro: false, public: false, commented: true });
  });
});
