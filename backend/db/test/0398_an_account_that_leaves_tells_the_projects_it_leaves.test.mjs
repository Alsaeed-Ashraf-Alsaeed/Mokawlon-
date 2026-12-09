// منصة مقاولون — 0398 (NOTIFY-ALL C): an account that leaves the platform tells the projects it leaves.
//
// A deletion (the person's own act, through `account_delete_confirm`, the app's only door to it since 0224) tells every
// contractor with a PENDING quote on one of its OPEN projects, once each, and the other side of every LIVE hire; a
// suspension (a moderator's act) tells the other side of every live hire, in the same words to the byte (and, since 0414, the applicants of its
// open projects, in words of their own: that file holds those).
// The reason, the name and the moderator travel nowhere; a retry and an amendment tell nobody twice; a lapse that the
// sweep has not yet written down is a new suspension. The two definers are their previous bodies with the blocks that
// name 0398 inserted and nothing else (0301's method), and `account_delete` is STILL not the app's.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const read = (name) => readFileSync(join(MIGRATIONS, name), 'utf8');

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665595';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

// The words, written down independently of the migration: they are the contract the apps render.
// What a tap opens follows the RECEIVER: a customer's own list («myRequests»); a contractor's own quotes, «عروضي» (`myOffers`,
// 0451; 0452), where the quote on the project left behind is still listed. Until 0452 a contractor's opened nothing, the places
// having no list of a contractor's quotes, and «myRequests» would open the customer's «طلباتي», empty for them.
const AWAY = {
  type: 'requestUpdate', title: 'تعذّرت متابعة المشروع', body: 'لم يعد الطرف الآخر متاحًا على المنصة',
  opens: 'myRequests', by_system: true, target_type: null, target_id: null, actor_id: null,
};
const AWAY_TO_CONTRACTOR = { ...AWAY, opens: 'myOffers' };
const CLOSED_ONE = { ...AWAY_TO_CONTRACTOR, title: 'تم إغلاق الطلب', body: 'أُغلق الطلب الذي قدّمت عليه' };
const CLOSED_MANY = { ...AWAY_TO_CONTRACTOR, title: 'تم إغلاق الطلبات', body: 'أُغلقت الطلبات التي قدّمت عليها' };
const SECRET_REASON = 'سبب-سري-398-للإيقاف';
const SECRET_NAME = 'اسم-فريد-398';

let db, app, worker, probe;
const ids = [];
const sessionOf = new Map();
let n = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL }); probe = new pg.Client({ connectionString: OWNER_URL });
  await db.connect(); await app.connect(); await worker.connect(); await probe.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
});
after(async () => {
  try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); await probe?.end(); }
});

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
const refusalOf = async (run) => { try { await run(); return { code: null, message: null, constraint: null }; } catch (e) { return { code: e.code, message: e.message, constraint: e.constraint ?? null }; } };

/** An account, with a contractor profile when it quotes and is hired. */
const mk = async (name, { contractor = false } = {}) => {
  const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  ids.push(id);
  return id;
};
/** A project in any state, written the way the loader writes it (the publish guards stand aside). With its Firebase id, as the loader always writes one: a contractor's project is Firebase history only (0457). */
const project = async (customer, { status = 'open', withdrawn = false } = {}) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, legacy_key, details, status, published_at, reviewed_at, completed_at, deleted_at)
   VALUES ($1, $2, $2, 'ترميم حمامات شقة', $3::request_status, CASE WHEN $4 THEN now() END, CASE WHEN $5 THEN now() END,
           CASE WHEN $6 THEN now() END, CASE WHEN $7 THEN now() END) RETURNING id`,
  [customer, `c398-${process.pid}-${++n}`, status, ['open', 'closed', 'inProgress', 'completed'].includes(status), status !== 'pending',
   status === 'completed', withdrawn])).rows[0].id;
/** A quote in any state. */
const quote = async (req, contractor, status = 'pending') => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
   VALUES ($1, $2, 'عرض', 300000, $3::application_status, CASE WHEN $4 THEN now() END, CASE WHEN $5 THEN now() END) RETURNING id`,
  [req, contractor, status, status === 'rejected', status === 'withdrawn'])).rows[0].id;
/** A LIVE hire, made through the customer's own door: a project, a quote, the decision. Returns the project. */
const hire = async (customer, contractor) => {
  const req = await project(customer);
  const q = await quote(req, contractor);
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  return req;
};
const forget = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
const notices = async (who) => (await db.query(
  `SELECT type::text, title, body, opens::text, by_system, target_type::text, target_id, actor_id
     FROM notifications WHERE account_id = $1 AND type = 'requestUpdate' ORDER BY created_at, id`, [who])).rows;
const everything = async () => (await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1)', [ids])).rows[0].n;
const statusOf = async (req) => (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s;

const CODE = "sha256('398'::bytea)";
/** The app's own door: a code in hand, the confirm. */
const deleteByConfirm = async (id) => {
  await db.query('DELETE FROM account_delete_codes WHERE account_id = $1', [id]);
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [id]);
  return (await asApp(id, `SELECT * FROM account_delete_confirm(${CODE})`)).rows[0];
};
/** The definer itself, as the person (what the confirm door runs): the retry and the open-transaction cases. */
const deleteDirect = async (id, { keepOpen = false } = {}) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [id]);
    await db.query('SELECT account_delete($1)', [id]);
    if (!keepOpen) await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** A moderator with a live elevation on a live session (0165's own fixture). */
const elevate = async () => {
  const mod = await mk('مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
};
const suspend = async (mod, target, reason = 'سلوك مخالف للشروط', until = null) => {
  await db.query('BEGIN');
  try {
    await db.query(`SELECT set_config('app.account_id', $1, true), set_config('app.role', 'moderator', true), set_config('app.session_id', $2, true)`,
      [mod, sessionOf.get(mod)]);
    await db.query('SELECT account_suspend($1, $2, $3)', [target, reason, until]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
};

describe('0398 a deletion tells the contractors waiting on the projects it closes', () => {
  test('one notice each however many projects; only a pending quote on an open, shown project; nobody else; a retry tells nobody', async () => {
    const C = await mk('عميل مغادر'), C2 = await mk('عميل آخر');
    const K1 = await mk('مقاول أول', { contractor: true }), K2 = await mk('مقاول ثان', { contractor: true });
    const K3 = await mk('مقاول لا يُخبَر', { contractor: true }), K4 = await mk('مقاول معيَّن', { contractor: true });
    const K5 = await mk('مقاول محذوف', { contractor: true });
    const P1 = await project(C), P2 = await project(C), P3 = await project(C, { withdrawn: true });
    const P6 = await project(C, { status: 'closed' }), P7 = await project(C, { status: 'completed' });
    const P8 = await project(C, { status: 'pending' }), P9 = await project(C, { status: 'rejected' });
    const Q1 = await project(C2);
    await quote(P1, K1); await quote(P1, K2); await quote(P2, K2); await quote(P1, K5);
    // Everything that must NOT tell K3: answered quotes on the open projects, and pending ones on every project that is not
    // an open, shown project of the leaver's.
    await quote(P1, K3, 'withdrawn'); await quote(P2, K3, 'rejected');
    for (const p of [P3, P6, P7, P8, P9, Q1]) await quote(p, K3);
    const P4 = await hire(C, K4);
    await quote(P4, K3);
    await deleteDirect(K5);
    await forget();

    assert.equal((await deleteByConfirm(C)).outcome, 'deleted');

    assert.deepEqual(await notices(K1), [CLOSED_ONE]);
    assert.deepEqual(await notices(K2), [CLOSED_MANY], 'two projects, ONE notice, in the plural');
    assert.deepEqual(await notices(K3), [], 'no pending quote on an open, shown project of the leaver\'s');
    assert.deepEqual(await notices(K4), [AWAY_TO_CONTRACTOR], 'the hired contractor is told of the hire, not of a closing');
    assert.deepEqual(await notices(K5), [], 'an account that is itself deleted is not written to');
    assert.deepEqual(await notices(C), [], 'the leaver is told nothing');
    assert.deepEqual(await notices(C2), []);
    // The set told is the set closed; everything else is as it was.
    const states = [];
    for (const p of [P1, P2, P4, P6, P7, P8, P9, Q1]) states.push(await statusOf(p));
    assert.deepEqual(states, ['closed', 'closed', 'inProgress', 'closed', 'completed', 'pending', 'rejected', 'open']);

    // The retry is the ordinary case (B6 answers {done: true}): it returns before the block, so nobody is told twice.
    const before_ = await everything();
    await deleteDirect(C);
    assert.equal(await everything(), before_, 'a retried deletion wrote notices');
  });

  test('the open projects are locked before the quotes are read: a writer that keys on one waits, a project not open is not held', async () => {
    const C = await mk('عميل يقفل'), K = await mk('مقاول', { contractor: true });
    const open = await project(C), closed = await project(C, { status: 'closed' });
    await quote(open, K);
    await deleteDirect(C, { keepOpen: true });
    try {
      // What an insert into a child table (a quote, a plan) takes on the project row: FOR KEY SHARE. The update that closes
      // the project takes FOR NO KEY UPDATE, which it does not conflict with; only the explicit lock does.
      const held = await refusalOf(() => probe.query('SELECT 1 FROM requests WHERE id = $1 FOR KEY SHARE NOWAIT', [open]));
      assert.equal(held.code, '55P03', 'the open project is not locked by the deletion before it is closed');
      await probe.query('SELECT 1 FROM requests WHERE id = $1 FOR KEY SHARE NOWAIT', [closed]);
    } finally { await db.query('ROLLBACK'); }
    // Control: the lock was the transaction\'s, and it is gone with it.
    await probe.query('SELECT 1 FROM requests WHERE id = $1 FOR KEY SHARE NOWAIT', [open]);
    assert.equal(await statusOf(open), 'open', 'the rolled-back deletion closed a project');
  });

  test('the loader writes history, not news: in ETL mode a deletion tells nobody and closes the projects all the same', async () => {
    const mkScene = async (label) => {
      const C = await mk(`عميل ${label}`), K = await mk(`مقاول ${label}`, { contractor: true }), KH = await mk(`معيَّن ${label}`, { contractor: true });
      const P = await project(C); await quote(P, K); await hire(C, KH);
      return { C, K, KH, P };
    };
    const loaded = await mkScene('محمَّل'), ordinary = await mkScene('عادي');
    await forget();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query('SELECT account_delete($1)', [loaded.C]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.deepEqual([await notices(loaded.K), await notices(loaded.KH)], [[], []], 'a loader\'s deletion told somebody');
    assert.equal(await statusOf(loaded.P), 'closed', 'the loader\'s deletion left a project open');
    // CONTROL: the same scene, deleted by the person, is told — the fixture is not inert.
    await deleteByConfirm(ordinary.C);
    assert.deepEqual(await notices(ordinary.K), [CLOSED_ONE]);
    assert.deepEqual(await notices(ordinary.KH), [AWAY_TO_CONTRACTOR]);
  });
});

describe('0398 the other side of a live hire', () => {
  test('a customer leaves: the contractor is told ONCE however many hires they had with them', async () => {
    const C = await mk('عميل بمشروعين'), K = await mk('مقاول بمشروعين', { contractor: true });
    await hire(C, K); await hire(C, K);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM engagements WHERE customer_id = $1 AND contractor_id = $2 AND completed_at IS NULL AND cancelled_at IS NULL', [C, K])).rows[0].n, 2,
      'CONTROL: two live hires between the pair');
    await forget();
    await deleteByConfirm(C);
    assert.deepEqual(await notices(K), [AWAY_TO_CONTRACTOR]);
    assert.deepEqual(await notices(C), []);
  });

  test('a receiver who is the customer in one live hire with the leaver and the contractor in another is told ONCE, with the customer\'s place', async () => {
    const A = await mk('الذي يغادر', { contractor: true }), B = await mk('الطرفان معًا', { contractor: true });
    await hire(A, B); // A is the customer here, B the contractor
    await hire(B, A); // B is the customer here, A the contractor
    await forget();
    await deleteByConfirm(A);
    assert.deepEqual(await notices(B), [AWAY]);
  });

  test('a contractor leaves: each customer with a live hire is told once; a finished, a cancelled and a deleted side are not; as a customer too', async () => {
    const K = await mk('مقاول مغادر', { contractor: true });
    const CA = await mk('عميل أ'), CB = await mk('عميل ب'), CC = await mk('عميل مكتمل'), CD = await mk('عميل ألغى'), CE = await mk('عميل محذوف');
    const KK = await mk('مقاول عنده K عميله', { contractor: true });
    await hire(CA, K); await hire(CB, K);
    const done = await hire(CC, K), cancelled = await hire(CD, K);
    await hire(CE, K);
    await hire(K, KK); // the leaver is the CUSTOMER of this one
    await db.query('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [done]);
    await asApp(CD, 'SELECT request_cancel($1)', [cancelled]);
    await deleteDirect(CE);
    await forget();
    const mark = await everything();

    await deleteByConfirm(K);

    assert.deepEqual(await notices(CA), [AWAY]);
    assert.deepEqual(await notices(CB), [AWAY]);
    assert.deepEqual(await notices(KK), [AWAY_TO_CONTRACTOR], 'a leaver is the customer of a live hire: its contractor is told too');
    for (const [who, why] of [[CC, 'a completed hire'], [CD, 'a cancelled hire'], [CE, 'an account that is deleted'], [K, 'the leaver']]) {
      assert.deepEqual(await notices(who), [], why);
    }
    assert.equal(await everything() - mark, 3, 'exactly the three');
  });

  test('the helper counts those it told, and is nobody\'s to call', async () => {
    const K = await mk('مقاول للعدّ', { contractor: true }), CA = await mk('عميل عدّ أ'), CB = await mk('عميل عدّ ب');
    await hire(CA, K); await hire(CB, K);
    await forget();
    assert.equal((await db.query('SELECT account_away_tells_hires($1) AS n', [K])).rows[0].n, 2);
    assert.equal((await db.query('SELECT account_away_tells_hires($1) AS n', [CA])).rows[0].n, 1);
    assert.equal((await db.query('SELECT account_away_tells_hires($1) AS n', [await mk('بلا مشاريع')])).rows[0].n, 0);
    for (const [who, client] of [['the app', app], ['the worker', worker]]) {
      assert.equal((await refusalOf(() => client.query('SELECT account_away_tells_hires($1)', [K]))).code, '42501', who);
    }
  });

  test('the two self-guards are belt and braces: the database already refuses the rows they stand against', async () => {
    // `o.contractor_id <> p_account` and `h.counterparty <> p_account` have no reachable case, and a mutant that drops one is
    // equivalent. Held here, so that the day either refusal goes the guards are found to need their tests. The words of the
    // quote's refusal are the schema's prose and are not matched: the control is the same quote by another contractor.
    const C = await mk('عميل ذاتي'), K = await mk('مقاول عادي', { contractor: true }), req = await project(C);
    await quote(req, K);
    assert.equal((await refusalOf(() => quote(req, C))).code, '23514', 'a customer quoted their own project');
    const refused = await refusalOf(() => inEtl('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $2)', [req, C]));
    assert.deepEqual([refused.code, refused.constraint], ['23514', 'engagements_check']);
  });
});

describe('0398 a suspension tells the other side of a live hire, and only that', () => {
  test('the same words as a deletion, to the byte, and no reason, name or moderator anywhere', async () => {
    const mod = await elevate();
    const cDel = await mk('عميل يحذف'), cSus = await mk(SECRET_NAME);
    const kDel = await mk('مقاول أ', { contractor: true }), kSus = await mk('مقاول ب', { contractor: true });
    await hire(cDel, kDel); await hire(cSus, kSus);
    await forget();

    await deleteByConfirm(cDel);
    await suspend(mod, cSus, SECRET_REASON);

    const a = await notices(kDel), b = await notices(kSus);
    assert.deepEqual(a, [AWAY_TO_CONTRACTOR]);
    assert.deepEqual(b, [AWAY_TO_CONTRACTOR]);
    assert.deepEqual(a, b, 'the receiver can tell a deletion from a moderator\'s decision');
    const leaks = (await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1) AND (title || ' ' || body) LIKE ANY($2)`,
      [ids, [`%${SECRET_REASON}%`, `%${SECRET_NAME}%`, '%مشرف%', '%إيقاف%', '%حذف%']])).rows[0].n;
    assert.equal(leaks, 0, 'a notice carries the reason, the name, the moderator or the act');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1) AND actor_id IS NOT NULL', [[kDel, kSus]])).rows[0].n, 0);
  });

  test('the applicants of a suspended customer\'s open projects are told since 0414 (S2), in words of their own; nothing is closed', async () => {
    const mod = await elevate();
    const C = await mk('عميل موقوف'), K = await mk('مقاول مقدِّم', { contractor: true });
    const P = await project(C); await quote(P, K);
    await forget();
    await suspend(mod, C);
    // 0398 decided they were NOT told; the owner's «3 yes» of 11 Nov reversed it, and 0414's file holds the words. What stays 0398's: nothing is closed.
    assert.equal((await notices(K)).length, 1);
    assert.equal(await statusOf(P), 'open');
  });

  test('a contractor suspended: each customer of a live hire is told, a finished hire\'s is not', async () => {
    const mod = await elevate();
    const K = await mk('مقاول موقوف', { contractor: true }), CA = await mk('عميل حي'), CB = await mk('عميل منتهٍ');
    await hire(CA, K); const done = await hire(CB, K);
    await db.query('UPDATE engagements SET completed_at = now() WHERE request_id = $1', [done]);
    await forget();
    await suspend(mod, K);
    assert.deepEqual(await notices(CA), [AWAY]);
    assert.deepEqual(await notices(CB), []);
  });

  test('a second suspension that amends the first tells nobody again; one after a lapse the sweep has not written down does', async () => {
    const mod = await elevate();
    const C = await mk('عميل يُمدَّد'), K = await mk('مقاول ينتظر', { contractor: true });
    await hire(C, K);
    await forget();
    await suspend(mod, C, 'السبب الأول', new Date(Date.now() + 86400e3).toISOString());
    assert.equal((await notices(K)).length, 1, 'the first suspension tells');
    await suspend(mod, C, 'السبب الثاني', new Date(Date.now() + 3 * 86400e3).toISOString());
    await suspend(mod, C, 'السبب الثالث', null);
    assert.equal((await notices(K)).length, 1, 'an amendment (a longer term, then no end) told them again');

    // The term lapses and the sweep has not run: the account row still says suspended, and `account_is_suspended` says not.
    await db.query(`UPDATE accounts SET suspended_at = now() - interval '2 hours', suspended_until = now() - interval '1 hour' WHERE id = $1`, [C]);
    await suspend(mod, C, 'سبب جديد');
    assert.deepEqual(await notices(K), [AWAY_TO_CONTRACTOR, AWAY_TO_CONTRACTOR], 'a new suspension after a lapse is told');
  });

  test('a refused suspension tells nobody, and the app may call the door but only a moderator gets through it', async () => {
    const mod = await elevate();
    const C = await mk('عميل تُرفض'), K = await mk('مقاول بلا خبر', { contractor: true });
    await hire(C, K); await forget();
    assert.equal((await refusalOf(() => suspend(mod, C, 'ab'))).code, '22023');
    const notMod = await refusalOf(() => asApp(C, "SELECT account_suspend($1, 'سبب كافٍ', NULL)", [C]));
    assert.equal(notMod.code, '42501');
    assert.doesNotMatch(notMod.message, /permission denied/, 'the app was refused by a missing grant, not by the door\'s own check');
    assert.deepEqual(await notices(K), []);
  });
});

describe('0398 who may call what, and what the bodies are', () => {
  test('account_delete is still NOT the app\'s (0224), account_suspend still is, and the helper is nobody\'s', async () => {
    const may = async (role, fn) => (await db.query('SELECT has_function_privilege($1, $2, $3) AS v', [role, fn, 'EXECUTE'])).rows[0].v;
    for (const [fn, want] of [
      ['account_delete(uuid)', [false, false, false, false]],
      ['account_suspend(uuid,text,timestamptz)', [true, false, false, false]],
      ['account_away_tells_hires(uuid)', [false, false, false, false]],
    ]) {
      assert.deepEqual([await may('mokawlon_app', fn), await may('mokawlon_worker', fn), await may('mokawlon_ro', fn), await may('public', fn)], want, fn);
    }
    const defs = (await db.query(
      `SELECT proname, prosecdef, proconfig::text AS cfg FROM pg_proc
        WHERE proname IN ('account_delete', 'account_suspend', 'account_away_tells_hires') ORDER BY proname`)).rows;
    assert.deepEqual(defs, ['account_away_tells_hires', 'account_delete', 'account_suspend'].map((proname) => ({ proname, prosecdef: true, cfg: '{search_path=public}' })));
    // Built, not only read.
    const C = await mk('عميل يحاول');
    assert.equal((await refusalOf(() => asApp(C, 'SELECT account_delete($1)', [C]))).code, '42501');
    assert.equal((await refusalOf(() => worker.query('SELECT account_delete($1)', [C]))).code, '42501');
    assert.equal((await db.query('SELECT deleted_at IS NULL AS alive FROM accounts WHERE id = $1', [C])).rows[0].alive, true);
  });

  const DELETE_RE = /CREATE OR REPLACE FUNCTION account_delete\(p_account uuid\)\nRETURNS void\nLANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/;
  const SUSPEND_RE = /CREATE FUNCTION account_suspend\(p_account uuid, p_reason text,\n {32}p_until timestamptz DEFAULT NULL\)\nRETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/;
  const bodyOf = (sql, re, what) => { const m = sql.match(re); assert.ok(m, `${what} was not found in its migration`); return m[1]; };
  // 0412 (L1) took the account row FOR NO KEY UPDATE instead of FOR UPDATE, in both. That one statement is the only difference between
  // the installed body (less what 0398 added) and the original, so it is applied to the ORIGINAL, exactly once, and nothing else is.
  const ACCOUNT_LOCK = 'SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;';
  const lockedNoKey = (src, what) => {
    assert.equal(src.split(ACCOUNT_LOCK).length - 1, 1, `${what}: the account lock is not in the original exactly once`);
    return src.replace(ACCOUNT_LOCK, ACCOUNT_LOCK.replace('FOR UPDATE', 'FOR NO KEY UPDATE'));
  };
  const installed = async (sig) => (await db.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [sig])).rows[0].prosrc;
  /** The text from `from` to the end of `to` (inclusive), which must be there exactly once. */
  const piece = (src, from, to) => {
    assert.equal(src.split(from).length, 2, `the start of the piece is not there exactly once: ${from.slice(0, 50)}`);
    const start = src.indexOf(from), end = src.indexOf(to, start) + to.length;
    assert.ok(end > start + to.length - 1, 'the end of the piece was not found');
    return src.slice(start, end);
  };

  test('account_delete is 0210\'s body with exactly one block inserted', async () => {
    const original = lockedNoKey(bodyOf(read('0210_account_delete_marks_only.sql'), DELETE_RE, 'account_delete'), 'account_delete');
    const now = await installed('account_delete(uuid)');
    const block = piece(now, '\n  -- 0398 (NOTIFY-ALL C)', '    PERFORM account_away_tells_hires(p_account);\n  END IF;\n');
    // 0539 (offrw D) grew the block (the visits of the closed projects end, and the notice says how many): 2080 -> 3374 characters, so the ceiling is 3600.
    assert.ok(block.length < 3600 && block.includes('FOR UPDATE') && block.includes('INSERT INTO notifications') && block.includes('IF NOT app_is_etl() THEN'), 'the inserted block was not isolated');
    // NOTIFY-ALL E (0428, found by its mark, not its number) put one statement of its own just before this block: the leaver's own
    // pending quotes withdrawn, their customers told. Its own test holds what it says; it is taken out here too, and nothing else is.
    const markE = now.match(/\n {2}-- \d{4} \(NOTIFY-ALL E\)/);
    assert.ok(markE, 'NOTIFY-ALL E\'s statement is not in account_delete');
    const e = piece(now, markE[0], '   ORDER BY r.id;\n');
    // 0539 (offrw D) grew it too (the withdrawn quote ends its live visit, and the notice says so and carries the offer): 1543 -> 2627 characters, so the ceiling is 2900.
    assert.ok(e.length < 2900 && e.includes("UPDATE applications SET status = 'withdrawn'") && !e.includes('0398 (NOTIFY-ALL C)'), 'NOTIFY-ALL E\'s statement was not isolated');
    // NOTIFY-ALL item 12, G2 (0435, found by its mark, not its number) put one statement of its own just after E's: the open proposals
    // that name the leaver voided, their publishers told. Its own test holds what it says; it is taken out here too, and nothing else is.
    const markG2 = now.match(/\n {2}-- \d{4} \(NOTIFY-ALL item 12, G2\)/);
    assert.ok(markG2, 'NOTIFY-ALL item 12 G2\'s statement is not in account_delete');
    const g2 = piece(now, markG2[0], '   ORDER BY v.target_type, v.target_id;\n');
    // 0568 (goods B10, E17) grew it: a good's deal is voided in its own mode's words (2385 -> 2762 characters), so the ceiling is 3000.
    assert.ok(g2.length < 3000 && g2.includes("UPDATE property_deals SET state = 'voided'") && g2.includes("UPDATE listing_deals SET state = 'voided'")
      && !g2.includes('0398 (NOTIFY-ALL C)') && !g2.includes('(NOTIFY-ALL E)'), 'G2\'s statement was not isolated');
    // NOTIFY-ALL item 12, the complaints (0441, found by its mark, not its number; the owner, 13 Nov 2026) put one statement of its own
    // just after G2's: each open case against the leaver tells its complainant. Its own test holds what it says; it is taken out here
    // too, and nothing else is.
    const markC = now.match(/\n {2}-- \d{4} \(NOTIFY-ALL item 12; the owner, 13 Nov 2026\)/);
    assert.ok(markC, 'NOTIFY-ALL item 12\'s complaint statement is not in account_delete');
    const complaints = piece(now, markC[0], '   ORDER BY c.id;\n');
    assert.ok(complaints.length < 2000 && complaints.includes('FROM complaints c') && !complaints.includes('0398 (NOTIFY-ALL C)')
      && !complaints.includes('(NOTIFY-ALL E)') && !complaints.includes('G2)'), 'the complaint statement was not isolated');
    // 0539 (offrw D) declares `ended_`, the ids of the visits the closing of the leaver's projects ended: the one added declaration, taken out here too, and nothing else is.
    const ENDED_DECL = " ended_ uuid[] := '{}';";
    assert.equal(now.split(ENDED_DECL).length - 1, 1, 'the declaration of 0539 is not in account_delete exactly once');
    assert.equal(now.replace(ENDED_DECL, '').replace(block, '').replace(e, '').replace(g2, '').replace(complaints, ''), original,
      'removing the 0398 block (and the statements of E, G2 and the complaints) does not give back 0210 — the restatement changed something else');
    // It sits between the early return and the closing of the projects: after one, before the other.
    assert.ok(now.indexOf('RETURN;') < now.indexOf(block) && now.indexOf(block) < now.indexOf("UPDATE requests SET status = 'closed'"));
  });

  test('account_suspend is 0165\'s body with exactly three pieces inserted', async () => {
    const original = lockedNoKey(bodyOf(read('0165_moderation.sql'), SUSPEND_RE, 'account_suspend'), 'account_suspend');
    const now = await installed('account_suspend(uuid,text,timestamptz)');
    const pieces = [
      piece(now, '        was_suspended boolean;', '(NOTIFY-ALL C)\n'),
      piece(now, '\n  -- 0398 (NOTIFY-ALL C): was the account suspended already?', '  was_suspended := account_is_suspended(subject.suspended_at, subject.suspended_until);\n'),
      // 0414 (S2) added a line and rewrote the comment's second half inside this piece; the piece ends at the new last line of the block.
      piece(now, '\n  -- 0398 (NOTIFY-ALL C): the other side of each live hire', '    PERFORM account_suspended_tells_applicants(p_account);\n  END IF;\n'),
    ];
    assert.ok(pieces.every((p) => p.length < 800), 'a piece was not isolated');
    let stripped = now;
    for (const p of pieces) stripped = stripped.replace(p, '');
    assert.equal(stripped, original, 'removing the 0398 pieces does not give back 0165 — the restatement changed something else');
  });
});
