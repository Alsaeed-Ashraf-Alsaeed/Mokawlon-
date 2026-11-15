// منصة مقاولون — 0414 (S2): a suspension tells the applicants of the suspended customer's projects, and its end tells the counterparties.
//
// THE OWNER'S ANSWER (11 Nov 2026, «3 yes», read by the server lane as): at the START of a suspension tell the contractors with a pending quote on the
// suspended customer's open projects (as 0398 does for a deletion, but nothing is closed); at its END tell the other side of each live hire and those same
// applicants. Nobody is told who or why. The person is told by 0211 and does not change. This file holds what 0414 did.
//   S1  the start: one notice each, singular or plural, only a pending quote on an open shown project; nothing closed; no name, reason or moderator;
//       an amendment tells nobody again, a new suspension after an unswept lapse does.
//   S2  the end by a moderator's lift: the other side of each live hire (the customer's place opens for the customer), the applicants; not a finished hire,
//       not a deleted person; a lift of an account deleted meanwhile tells nobody.
//   S3  the end by the sweep: what has lapsed is told, what is running is not, a second run tells nobody again; two accounts in one run tell a shared
//       counterparty ONCE.
//   S4  the facts: the two helpers are granted to no role; the three definers keep who may call them.
//   S5  the three definers are their previous bodies with the COUNTED changes (0301's method, file against file), and the installed text is the last word.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_suspension_tells_the_applicants_and_its_end_tells_the_counterparties.sql'));

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665703';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

// THE WORDS THE PEOPLE READ, written down apart from the migration: they are the contract the apps render. Editing these changes a notification.
// A contractor is sent to their own quotes, «عروضي» (`myOffers`, 0451; 0452: until then a contractor's notice opened nothing), and one
// project back opens that project; a customer is sent to their list of projects.
const BASE = { type: 'requestUpdate', opens: 'myOffers', by_system: true, target_type: null, target_id: null, actor_id: null };
const AWAY_ONE = { ...BASE, title: 'الطلب غير متاح حاليًا', body: 'الطلب الذي قدّمت عليه غير متاح حاليًا وقد يعود لاحقًا' };
const AWAY_MANY = { ...BASE, title: 'الطلبات غير متاحة حاليًا', body: 'الطلبات التي قدّمت عليها غير متاحة حاليًا وقد تعود لاحقًا' };
const BACK_HIRE = { ...BASE, title: 'عاد الطرف الآخر', body: 'يمكنك متابعة المشروع من جديد' };
const BACK_HIRE_TO_CUSTOMER = { ...BACK_HIRE, opens: 'myRequests' };
const BACK_ONE = (req) => ({ ...BASE, title: 'عاد الطلب', body: 'الطلب الذي قدّمت عليه متاح من جديد', opens: null, target_type: 'request', target_id: req });
const BACK_MANY = { ...BASE, title: 'عادت الطلبات', body: 'الطلبات التي قدّمت عليها متاحة من جديد' };
const AWAY_HIRE = { ...BASE, title: 'تعذّرت متابعة المشروع', body: 'لم يعد الطرف الآخر متاحًا على المنصة' };   // 0398's, unchanged
const AWAY_HIRE_TO_CUSTOMER = { ...AWAY_HIRE, opens: 'myRequests' };
const SECRET_REASON = 'سبب-سري-413-للإيقاف';
const SECRET_NAME = 'اسم-فريد-413';

// ---- the counted changes: [from, to] — each `from` is in the previous body exactly once. Written here apart from the generator. -----------------
const S2 = {
  account_suspend: [[
`  -- 0398 (NOTIFY-ALL C): the other side of each live hire is told, in the words a deletion uses (the receiver cannot tell the
  -- two apart, and no reason, name or moderator travels). The applicants of this account's open projects are NOT told: nothing
  -- is closed, the projects come back when the suspension ends, and the end tells the counterparties nothing either.
  IF NOT was_suspended THEN
    PERFORM account_away_tells_hires(p_account);
  END IF;
`,
`  -- 0398 (NOTIFY-ALL C): the other side of each live hire is told, in the words a deletion uses (the receiver cannot tell the
  -- two apart, and no reason, name or moderator travels). 0414 (S2): and the applicants of this account's open projects are told
  -- that the projects are unavailable for now. Nothing is closed: the projects come back when the suspension ends, and the end
  -- tells these people, and the other side of each live hire, so.
  IF NOT was_suspended THEN
    PERFORM account_away_tells_hires(p_account);
    PERFORM account_suspended_tells_applicants(p_account);
  END IF;
`]],
  account_unsuspend: [[
`    VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true);
  END IF;
`,
`    VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك', 'يمكنك استخدام حسابك من جديد.', true);
    -- 0414 (S2): and the other side of each live hire, and the applicants of their open projects, are told they are back.
    PERFORM account_back_tells_counterparties(ARRAY[p_account]);
  END IF;
`]],
  suspension_end_sweep: [
    ['DECLARE ended int;\n', 'DECLARE ended int; ids uuid[];\n'],
    [`    RETURNING 1
  )
  SELECT count(*) INTO ended FROM told;
  RETURN ended;
`,
`    RETURNING account_id
  )
  SELECT count(*), array_agg(account_id) INTO ended, ids FROM told;
  -- 0414 (S2): and the other side of each live hire, and the applicants of the open projects, of every account it cleared.
  IF ids IS NOT NULL THEN
    PERFORM account_back_tells_counterparties(ids);
  END IF;
  RETURN ended;
`]],
};
const HELPERS = ['account_suspended_tells_applicants(uuid)', 'account_back_tells_counterparties(uuid[])'];
const DOORS = { 'account_suspend(uuid,text,timestamp with time zone)': [true, false], 'account_unsuspend(uuid,text)': [true, false], 'suspension_end_sweep(integer)': [false, true] };

// ---- reading the migrations ---------------------------------------------------------------------------------------------------------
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
const apply = (name, body, subs) => {
  let out = body;
  for (const [from, to] of subs) {
    assert.equal(occurrences(out, from), 1, `${name}: «${from.slice(0, 70)}» is in the previous body ${occurrences(out, from)} time(s), the list says 1`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, `${name}: the changes changed nothing`);
  return out;
};

let db, app, worker;
const ids = [];
const sessionOf = new Map();
let n = 0;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.deepEqual([(await app.query('SELECT current_user AS u')).rows[0].u, (await worker.query('SELECT current_user AS u')).rows[0].u], ['mokawlon_app', 'mokawlon_worker']);
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = '(SELECT id FROM accounts WHERE phone LIKE $1)';
  const like = [`${PREFIX}%`];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM account_moderation WHERE account_id IN ${mine} OR by_id IN ${mine}`, like);
    await db.query('DELETE FROM accounts WHERE phone LIKE $1', like);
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
const refusalOf = async (run) => { try { await run(); return { code: null }; } catch (e) { return { code: e.code }; } };
const mk = async (name, { contractor = false } = {}) => {
  const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  ids.push(id);
  return id;
};
// With its Firebase id, as the loader always writes one: a contractor's project is Firebase history only (0457).
const project = async (customer, { status = 'open', withdrawn = false } = {}) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, legacy_key, details, status, published_at, reviewed_at, completed_at, deleted_at)
   VALUES ($1, $2, $2, 'ترميم حمامات شقة', $3::request_status, CASE WHEN $4 THEN now() END, CASE WHEN $5 THEN now() END,
           CASE WHEN $6 THEN now() END, CASE WHEN $7 THEN now() END) RETURNING id`,
  [customer, `s2-${process.pid}-${++n}`, status, ['open', 'closed', 'inProgress', 'completed'].includes(status), status !== 'pending',
   status === 'completed', withdrawn])).rows[0].id;
const quote = async (req, contractor, status = 'pending') => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
   VALUES ($1, $2, 'عرض', 300000, $3::application_status, CASE WHEN $4 THEN now() END, CASE WHEN $5 THEN now() END) RETURNING id`,
  [req, contractor, status, status === 'rejected', status === 'withdrawn'])).rows[0].id;
/** A LIVE hire, made through the customer's own door. Returns the project. */
const hire = async (customer, contractor) => {
  const req = await project(customer);
  const q = await quote(req, contractor);
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  return req;
};
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
const notices = async (who) => (await db.query(
  `SELECT type::text, title, body, opens::text, by_system, target_type::text, target_id, actor_id
     FROM notifications WHERE account_id = $1 AND type = 'requestUpdate' ORDER BY title, id`, [who])).rows;
const byTitle = (rows) => [...rows].sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
const statusOf = async (req) => (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s;
const deleteDirect = async (id) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id]);
    await db.query('SELECT account_delete($1)', [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** A moderator with a live elevation on a live session (0165's own fixture). */
const elevate = async () => {
  const mod = await mk('مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
};
const asModerator = async (mod, sql, params) => {
  await db.query('BEGIN');
  try {
    await db.query(`SELECT set_config('app.account_id', $1, true), set_config('app.role', 'moderator', true), set_config('app.session_id', $2, true)`, [mod, sessionOf.get(mod)]);
    await db.query(sql, params);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
};
const suspend = (mod, target, reason = 'سلوك مخالف للشروط', until = null) => asModerator(mod, 'SELECT account_suspend($1, $2, $3)', [target, reason, until]);
const unsuspend = (mod, target, reason = 'انتهى السبب') => asModerator(mod, 'SELECT account_unsuspend($1, $2)', [target, reason]);
/** The suspension's term has run out, and the sweep has not yet written it down. */
const lapse = (id) => db.query(`UPDATE accounts SET suspended_at = now() - interval '2 hours', suspended_until = now() - interval '1 hour' WHERE id = $1`, [id]);
const sweep = async () => (await worker.query('SELECT suspension_end_sweep(200) AS v')).rows[0].v;
const suspendedAt = async (id) => (await db.query('SELECT suspended_at FROM accounts WHERE id = $1', [id])).rows[0].suspended_at;

// ======================================================================================================================================
describe('S1 the start of a suspension tells the applicants of the customer\'s open projects', () => {
  test('one notice each, singular or plural; only a pending quote on an open, shown project; nothing is closed; nothing travels', async () => {
    const mod = await elevate();
    const C = await mk(SECRET_NAME), C2 = await mk('عميل آخر');
    const K1 = await mk('مقاول أول', { contractor: true }), K2 = await mk('مقاول ثان', { contractor: true }), K3 = await mk('مقاول لا يُخبَر', { contractor: true });
    const K4 = await mk('مقاول عند غيره', { contractor: true }), K5 = await mk('مقاول محذوف', { contractor: true }), K6 = await mk('مقاول معيَّن وله عرض', { contractor: true });
    const P1 = await project(C), P2 = await project(C), P3 = await project(C, { withdrawn: true });
    const P4 = await project(C, { status: 'closed' }), P5 = await project(C, { status: 'pending' }), Q1 = await project(C2);
    await quote(P1, K1); await quote(P2, K1); await quote(P1, K2); await quote(P1, K5);
    // Everything that must NOT tell K3: answered quotes on the open projects, and pending ones on every project that is not an open, shown one of C's.
    await quote(P1, K3, 'withdrawn'); await quote(P2, K3, 'rejected');
    for (const p of [P3, P4, P5]) await quote(p, K3);
    await quote(Q1, K4);                       // another customer's project
    const P6 = await hire(C, K6);              // a live hire ...
    await quote(P2, K6);                       // ... and a pending quote on another open project of C's
    await deleteDirect(K5);
    await forget();

    await suspend(mod, C, SECRET_REASON);

    assert.deepEqual(await notices(K1), [AWAY_MANY], 'two projects, ONE notice, in the plural');
    assert.deepEqual(await notices(K2), [AWAY_ONE]);
    assert.deepEqual(await notices(K3), [], 'no pending quote on an open, shown project of the customer\'s');
    assert.deepEqual(await notices(K4), [], 'a quote on somebody else\'s project');
    assert.deepEqual(await notices(K5), [], 'a deleted applicant is not written to');
    assert.deepEqual(byTitle(await notices(K6)), byTitle([AWAY_HIRE, AWAY_ONE]), 'the hired contractor is told as 0398 tells them, and as an applicant too');
    assert.deepEqual(await notices(C), [], 'the person is told by 0211 at the END, and nothing now');
    assert.deepEqual(await notices(C2), []);
    const states = [];
    for (const p of [P1, P2, P3, P4, P5, P6, Q1]) states.push(await statusOf(p));
    assert.deepEqual(states, ['open', 'open', 'open', 'closed', 'pending', 'inProgress', 'open'], 'a suspension closed something');
    const leaks = (await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1) AND (title || ' ' || body) LIKE ANY($2)`,
      [[K1, K2, K6], [`%${SECRET_REASON}%`, `%${SECRET_NAME}%`, '%مشرف%', '%إيقاف%', '%حذف%']])).rows[0].n;
    assert.equal(leaks, 0, 'a notice carries the reason, the name, the moderator or the act');
  });

  test('an amendment tells nobody again; a new suspension after a lapse the sweep has not written down does', async () => {
    const mod = await elevate();
    const C = await mk('عميل يُمدَّد'), K = await mk('مقاول مقدِّم', { contractor: true });
    await quote(await project(C), K);
    await forget();
    await suspend(mod, C);
    assert.deepEqual(await notices(K), [AWAY_ONE]);
    await suspend(mod, C, 'سبب آخر', new Date(Date.now() + 86400000).toISOString());
    assert.deepEqual(await notices(K), [AWAY_ONE], 'an amendment of a running suspension told them again');
    await lapse(C);
    await suspend(mod, C);
    assert.deepEqual(await notices(K), [AWAY_ONE, AWAY_ONE], 'a new suspension after a lapse is told');
  });

  test('a suspended contractor with open projects of their own as a customer tells THEIR applicants; one with none tells only the hires\' customers', async () => {
    const mod = await elevate();
    const K = await mk('مقاول موقوف', { contractor: true }), CA = await mk('عميل حي'), A = await mk('مقاول متقدّم', { contractor: true });
    await hire(CA, K);
    await quote(await project(K), A);                // the contractor is also a customer of one project
    await forget();
    await suspend(mod, K);
    assert.deepEqual(await notices(CA), [AWAY_HIRE_TO_CUSTOMER]);
    assert.deepEqual(await notices(A), [AWAY_ONE]);
  });
});

// ======================================================================================================================================
describe('S2 the end by a moderator\'s lift tells the counterparties', () => {
  test('the other side of each live hire and the applicants are told, once each; a finished hire\'s and a deleted person\'s are not; the person is told as before', async () => {
    const mod = await elevate();
    const C = await mk('عميل يعود'), K = await mk('مقاول معيَّن', { contractor: true }), KDone = await mk('مقاول منتهٍ', { contractor: true });
    const KA = await mk('مقاول مقدِّم', { contractor: true }), KGone = await mk('مقاول محذوف', { contractor: true }), KMany = await mk('مقاول على اثنين', { contractor: true });
    const KHireGone = await mk('مقاول معيَّن ثم محذوف', { contractor: true }), KAns = await mk('مقاول رُفض عرضه', { contractor: true });
    const KClosed = await mk('مقاول على طلب مغلق', { contractor: true });
    await hire(C, K); const done = await hire(C, KDone); await hire(C, KHireGone);
    await db.query('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [done]);
    const P1 = await project(C), P2 = await project(C);
    await quote(P1, KA); await quote(P1, KMany); await quote(P2, KMany); await quote(P1, KGone); await quote(P1, KAns, 'rejected'); await quote(await project(C, { status: 'closed' }), KClosed);
    await deleteDirect(KGone); await deleteDirect(KHireGone);
    await suspend(mod, C, SECRET_REASON);
    await forget();

    await unsuspend(mod, C, SECRET_REASON);

    assert.deepEqual(await notices(K), [BACK_HIRE], 'the contractor of a live hire is told the customer is back (their «عروضي», not the customer\'s place)');
    assert.deepEqual(await notices(KDone), [], 'a finished hire');
    assert.deepEqual(await notices(KA), [BACK_ONE(P1)], 'one project: the tap opens it');
    assert.deepEqual(await notices(KMany), [BACK_MANY], 'two projects, ONE notice, in the plural');
    assert.deepEqual(await notices(KGone), [], 'a deleted applicant');
    assert.deepEqual(await notices(KHireGone), [], 'the other side of a live hire who has been deleted');
    assert.deepEqual(await notices(KAns), [], 'an answered quote');
    assert.deepEqual(await notices(KClosed), [], 'a pending quote on a project that is not open');
    const own = (await db.query(`SELECT type::text, title, body FROM notifications WHERE account_id = $1`, [C])).rows;
    assert.deepEqual(own, [{ type: 'moderation', title: 'انتهى إيقاف حسابك', body: 'يمكنك استخدام حسابك من جديد.' }], 'the person is told as 0211 told them and nothing else');
    const leaks = (await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1) AND (title || ' ' || body) LIKE ANY($2)`,
      [[K, KA, KMany], [`%${SECRET_REASON}%`, `%مشرف%`, '%إيقاف%']])).rows[0].n;
    assert.equal(leaks, 0);
  });

  test('a suspended CONTRACTOR who is back: each customer of a live hire is told, and the customer\'s place opens', async () => {
    const mod = await elevate();
    const K = await mk('مقاول يعود', { contractor: true }), CA = await mk('عميل حي'), CB = await mk('عميل منتهٍ');
    await hire(CA, K); const done = await hire(CB, K);
    await db.query('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [done]);
    await suspend(mod, K);
    await forget();
    await unsuspend(mod, K);
    assert.deepEqual(await notices(CA), [BACK_HIRE_TO_CUSTOMER]);
    assert.deepEqual(await notices(CB), []);
  });

  test('a lift of an account that was deleted meanwhile tells nobody (nobody is there to tell, and nobody to come back to)', async () => {
    const mod = await elevate();
    const C = await mk('عميل يُحذف'), K = await mk('مقاول معيَّن', { contractor: true }), KA = await mk('مقاول مقدِّم', { contractor: true });
    await hire(C, K); await quote(await project(C), KA);
    await suspend(mod, C);
    await deleteDirect(C);
    await forget();
    await unsuspend(mod, C);
    assert.deepEqual([await notices(K), await notices(KA), await notices(C)], [[], [], []]);
  });
});

// ======================================================================================================================================
describe('S3 the end by the sweep tells the counterparties', () => {
  test('a lapsed suspension is cleared and its counterparties told; a running one is not; a second run tells nobody again', async () => {
    const mod = await elevate();
    const C = await mk('عميل انتهى إيقافه'), Crun = await mk('عميل ما زال موقوفًا');
    const K = await mk('مقاول معيَّن', { contractor: true }), KA = await mk('مقاول مقدِّم', { contractor: true }), KR = await mk('مقاول عند الموقوف', { contractor: true });
    const PA = await project(C);
    await hire(C, K); await quote(PA, KA); await quote(await project(Crun), KR);
    await suspend(mod, C); await suspend(mod, Crun, 'سبب', new Date(Date.now() + 5 * 86400000).toISOString());
    await forget();
    await lapse(C);

    assert.ok(await sweep() >= 1, 'the sweep cleared nothing');
    assert.equal(await suspendedAt(C), null, 'the suspension was not cleared');
    assert.deepEqual(await notices(K), [BACK_HIRE]);
    assert.deepEqual(await notices(KA), [BACK_ONE(PA)]);
    assert.deepEqual(await notices(KR), [], 'a running suspension\'s counterparties are not told');
    const before_ = (await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1)', [ids])).rows[0].n;
    await sweep();
    assert.equal((await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1)', [ids])).rows[0].n, before_, 'a second run told somebody again');
  });

  test('two accounts cleared in one run: a counterparty of both is told ONCE, an applicant of both gets ONE notice in the plural', async () => {
    const mod = await elevate();
    const C1 = await mk('عميل أول'), C2 = await mk('عميل ثان');
    const Z = await mk('مقاول مع الاثنين', { contractor: true }), KA = await mk('مقاول متقدّم على الاثنين', { contractor: true });
    await hire(C1, Z); await hire(C2, Z);
    await quote(await project(C1), KA); await quote(await project(C2), KA);
    await suspend(mod, C1); await suspend(mod, C2);
    await forget();
    await lapse(C1); await lapse(C2);
    assert.ok(await sweep() >= 2);
    assert.deepEqual(await notices(Z), [BACK_HIRE], 'a counterparty of two accounts that return together was told twice');
    assert.deepEqual(await notices(KA), [BACK_MANY]);
  });
});

// ======================================================================================================================================
describe('S4 the facts', () => {
  test('the helpers answer how many notices they wrote (called as the owner, which is how the definers call them)', async () => {
    const C = await mk('عميل يُحسب'), K = await mk('مقاول معيَّن', { contractor: true }), KA = await mk('مقاول مقدِّم', { contractor: true });
    await hire(C, K); await quote(await project(C), KA);
    await forget();
    assert.equal((await db.query('SELECT account_suspended_tells_applicants($1) AS v', [C])).rows[0].v, 1);
    assert.equal((await db.query('SELECT account_back_tells_counterparties(ARRAY[$1::uuid]) AS v', [C])).rows[0].v, 2);
    assert.equal((await db.query('SELECT account_back_tells_counterparties(ARRAY[]::uuid[]) AS v')).rows[0].v, 0);
  });

  test('the two helpers are granted to no role, and the application role cannot call them', async () => {
    for (const sig of HELPERS) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: false, ro: false, public: false }, sig);
    }
    assert.equal((await refusalOf(() => app.query('SELECT account_suspended_tells_applicants(gen_random_uuid())'))).code, '42501');
    assert.equal((await refusalOf(() => app.query('SELECT account_back_tells_counterparties(ARRAY[gen_random_uuid()])'))).code, '42501');
  });

  test('the three definers are security definers of the owner with search_path = public, callable by the role they were', async () => {
    for (const [sig, [app_, worker_]] of Object.entries(DOORS)) {
      const { rows: [r] } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig]);
      assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: app_, worker: worker_, ro: false, public: false }, sig);
    }
  });
});

// ======================================================================================================================================
describe('S5 the three definers are their previous bodies with the counted changes, and the installed text is the migrations\' last word', () => {
  test('the migration defines the two helpers and the three definers, and nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
    assert.deepEqual(defined.sort(), [...Object.keys(S2), 'account_back_tells_counterparties', 'account_suspended_tells_applicants'].sort());
  });

  for (const [name, subs] of Object.entries(S2)) {
    test(`${name}: the migration's body is the previous one with the changes; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `${name} has no earlier definition in the migrations`);
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], apply(name, earlier.body, subs), `${name}: ${FILE} is not ${earlier.file}'s body plus the listed changes — the restatement changed something else`);
      const last = lastDefinition(name, FILES);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
      assert.equal(rows.length, 1, `${name}: exactly one definition is installed`);
      assert.equal(rows[0].prosrc, last.body, `${name}: the installed text is not the last migration's (${last.file})`);
    });
  }
});
