// منصة مقاولون — 0428 (NOTIFY-ALL E): a contractor who deletes their account takes their undecided quotes with them.
//
//   W1  through the app's own door (`account_delete_confirm`): every PENDING quote of the leaver is withdrawn, on any project; the customer of
//       each OPEN project (not withdrawn by its customer, the customer still here) is told ONCE per project, in the words below, with no name
//       and no actor; nobody else is told, and nothing that was not pending moves. 0398's notice to the leaver's own applicants is untouched.
//   W2  a retry tells nobody twice; in ETL mode the quotes are withdrawn and nobody is told.
//   W3  the hire in the same moment, both orders, each overlap PROVEN (the second party is seen waiting on a lock): deletion first, the
//       customer's decision waits and is refused («withdrawn → approved»); decision first, the deletion waits, leaves the hire, and the
//       customer is told by 0398's hire notice, which runs AFTER this statement and so reads the hire (the reason the statement stands first).
//   W4  what was already there: the migration's own statement withdraws the pending quotes of accounts deleted before it, at the moment each
//       left, and tells nobody; a live contractor's quote and a deleted one's decided quote are not touched.
//   M   account_delete is 0412's body with ONE counted insertion (0301's method, file against file); the installed text is the last
//       migration's; the file says nothing else; the grant is the owner's alone, as installed.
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
const FILE = FILES.find((f) => f.endsWith('_an_account_that_leaves_withdraws_its_quotes.sql'));
const NUM = FILE?.slice(0, 4);

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665706';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

// The words, written down independently of the migration: they are the contract the apps render. A tap opens the project.
const GONE = {
  type: 'applicationUpdate', title: 'تم سحب أحد العروض', body: 'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة',
  opens: null, by_system: true, target_type: 'request', actor_id: null,
};
// 0398's, to the leaver's own applicants and to the other side of a hire: here only to show they are still what they were. Since 0452
// the closing opens the contractor's «عروضي» (`myOffers`), where the quote is still listed.
const CLOSED_ONE = { type: 'requestUpdate', title: 'تم إغلاق الطلب', body: 'أُغلق الطلب الذي قدّمت عليه', opens: 'myOffers', by_system: true, target_type: null, target_id: null, actor_id: null };
const AWAY = { type: 'requestUpdate', title: 'تعذّرت متابعة المشروع', body: 'لم يعد الطرف الآخر متاحًا على المنصة', opens: 'myRequests', by_system: true, target_type: null, target_id: null, actor_id: null };
const SECRET_NAME = 'اسم-فريد-421';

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
/** A project in any state, written the way the loader writes it (the publish guards stand aside). With its Firebase id, as the loader always writes one: a contractor's project is Firebase history only (0457). */
const project = async (customer, { status = 'open', withdrawn = false } = {}) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, legacy_key, details, status, published_at, reviewed_at, completed_at, deleted_at)
   VALUES ($1, $2, $2, 'ترميم واجهة فيلا', $3::request_status, CASE WHEN $4 THEN now() END, CASE WHEN $5 THEN now() END,
           CASE WHEN $6 THEN now() END, CASE WHEN $7 THEN now() END) RETURNING id`,
  [customer, `e421-${process.pid}-${++n}`, status, ['open', 'closed', 'inProgress', 'completed'].includes(status), status !== 'pending',
   status === 'completed', withdrawn])).rows[0].id;
/** A quote in any state; a withdrawn one is given a withdrawal moment in the past, so a second withdrawal would show. */
const quote = async (req, contractor, status = 'pending') => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
   VALUES ($1, $2, 'عرض', 250000, $3::application_status, CASE WHEN $4 THEN now() END,
           CASE WHEN $5 THEN timestamptz '2026-01-02 03:04:05+00' END) RETURNING id`,
  [req, contractor, status, status === 'rejected', status === 'withdrawn'])).rows[0].id;
const quoteOf = async (q) => (await db.query('SELECT status::text AS status, withdrawn_at FROM applications WHERE id = $1', [q])).rows[0];
const deleteAccount = (id) => inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [id]);

const CODE = "sha256('421'::bytea)";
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
const NOTICE = 'type::text, title, body, opens::text, by_system, target_type::text, target_id, actor_id';
const noticesOf = async (who, type) => (await db.query(
  `SELECT ${NOTICE} FROM notifications WHERE account_id = $1 AND type = $2::notification_type ORDER BY target_id NULLS FIRST, id`, [who, type])).rows;
const allMine = async () => (await db.query(`SELECT ${NOTICE}, account_id FROM notifications WHERE account_id = ANY($1)`, [ids])).rows;

describe('W1 the app\'s door: the leaver\'s pending quotes are withdrawn, and the customer of each open project is told once', () => {
  test('withdrawn on every project; told on the open ones only; nothing else moves; no name; 0398\'s own notice is untouched', async () => {
    const L = await mk(SECRET_NAME, { contractor: true });
    const H = await mk('مقاول آخر', { contractor: true });
    const A = await mk('عميل أ'), B = await mk('عميل ب'), C = await mk('عميل ج'), D = await mk('عميل د');
    const E = await mk('عميل هـ'), F = await mk('عميل و'), G = await mk('عميل ز');
    const P1 = await project(A), P2 = await project(A);
    const P3 = await project(B, { status: 'closed' });
    const P4 = await project(C, { withdrawn: true });
    const P5 = await project(D), P6 = await project(E);
    const P7 = await project(F);
    const P8 = await project(G, { status: 'pending' });
    const PL = await project(L);                                    // the leaver is a customer too: 0398's half
    const q1 = await quote(P1, L), q2 = await quote(P2, L), q3 = await quote(P3, L), q4 = await quote(P4, L);
    const q5 = await quote(P5, L, 'rejected'), q6 = await quote(P6, L, 'withdrawn');
    const q7 = await quote(P7, L), q8 = await quote(P8, L);
    const h1 = await quote(P1, H), hL = await quote(PL, H);
    // No quote of the leaver on their own project: `trg_applications_gate` refuses one on every path, the loader's included (its check
    // stands before the ETL exemption), so the statement's `r.customer_id <> p_account` guards a state nobody can build.
    await deleteAccount(F);                                         // a customer who has left already: nobody to read it
    const before6 = await quoteOf(q6);

    assert.equal((await deleteByConfirm(L)).outcome, 'deleted');

    // Withdrawn: every quote of the leaver that was pending, whatever its project's state.
    for (const q of [q1, q2, q3, q4, q7, q8]) {
      const row = await quoteOf(q);
      assert.equal(row.status, 'withdrawn', 'a pending quote of the leaver was not withdrawn');
      assert.ok(row.withdrawn_at instanceof Date, 'a withdrawal with no moment');
    }
    // Not moved: the leaver's decided quotes (the earlier withdrawal keeps its moment), and another contractor's.
    assert.equal((await quoteOf(q5)).status, 'rejected');
    assert.deepEqual(await quoteOf(q6), before6);
    assert.equal((await quoteOf(h1)).status, 'pending');
    assert.equal((await quoteOf(hL)).status, 'pending');

    // Told: A, once for each of the two open projects, opening each.
    assert.deepEqual(await noticesOf(A, 'applicationUpdate'), [P1, P2].sort().map((p) => ({ ...GONE, target_id: p })));
    // Not told: a closed project, a withdrawn one, a decided quote, a customer who has left, a project waiting for a review; nor the leaver.
    for (const who of [B, C, D, E, F, G, L, H]) assert.deepEqual(await noticesOf(who, 'applicationUpdate'), [], 'told when the quote could not have been hired');
    // 0398's half is what it was: H quoted on the leaver's own open project and is told it closed.
    assert.deepEqual(await noticesOf(H, 'requestUpdate'), [CLOSED_ONE]);
    // Nothing anybody received names the leaver.
    for (const r of await allMine()) assert.ok(!r.title.includes(SECRET_NAME) && !r.body.includes(SECRET_NAME), 'a notice names the account that left');
  });
});

describe('W2 a retry tells nobody twice; the loader withdraws and tells nobody', () => {
  test('a second deletion (the definer, as the person) changes nothing and tells nobody', async () => {
    const L = await mk('مقاول يغادر', { contractor: true }), A = await mk('عميل');
    const P = await project(A), q = await quote(P, L);
    assert.equal((await deleteByConfirm(L)).outcome, 'deleted');
    const once = await quoteOf(q);
    assert.equal(once.status, 'withdrawn');
    assert.equal((await noticesOf(A, 'applicationUpdate')).length, 1);
    await deleteDirect(L);
    assert.deepEqual(await quoteOf(q), once);
    assert.equal((await noticesOf(A, 'applicationUpdate')).length, 1, 'a retry told the customer again');
  });

  test('in ETL mode the pending quotes are withdrawn and nobody is told', async () => {
    const L = await mk('مقاول محمَّل', { contractor: true }), A = await mk('عميل');
    const P = await project(A), q = await quote(P, L);
    await inEtl('SELECT account_delete($1)', [L]);
    assert.equal((await quoteOf(q)).status, 'withdrawn', 'the loader\'s deletion left a live quote');
    assert.deepEqual(await noticesOf(A, 'applicationUpdate'), [], 'the loader wrote news');
  });
});

// ======================================================================================================================================
// The hire in the same moment. Each overlap is MADE and PROVEN: the second party is seen waiting on a lock (pg_locks, not granted) before the
// first one commits, so a pass is the order of the locks and not the timing.
// The timer does not hold the process open once the race is decided.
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
/** A transaction of `who`, started and not finished: the person's own settings are set, and the pid is returned. */
const asPerson = async (client, who) => {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};

describe('W3 a hire of the leaver\'s quote in the same moment as the deletion', () => {
  test('the deletion first: the customer\'s decision waits for the quote, then is refused (withdrawn → approved), and the customer is told the quote went', async () => {
    const L = await mk('مقاول يغادر أولًا', { contractor: true }), A = await mk('عميل يقبل');
    const P = await project(A), q = await quote(P, L);
    const leaver = await connect(), customer = await connect(APP_URL);
    try {
      await asPerson(leaver, L);
      await leaver.query('SELECT account_delete($1)', [L]);          // done, not committed: it holds the quote's row
      const pid = await asPerson(customer, A);
      const deciding = settle(customer.query("SELECT application_decide($1, 'approved')", [q]));
      assert.equal(await waitBlocked(pid), true, 'the decision did not wait for the deletion: the overlap was not made');
      assert.deepEqual(await queuedOn(pid), ['applications'], 'the decision waited somewhere other than at the quote');
      await leaver.query('COMMIT');
      const end = await deciding;
      await customer.query('ROLLBACK').catch(() => {});
      assert.deepEqual(end, { code: '23514', constraint: 'quote_move' }, 'the decision was not refused as a move from withdrawn');
    } finally { await leaver.query('ROLLBACK').catch(() => {}); await customer.query('ROLLBACK').catch(() => {}); await leaver.end(); await customer.end(); }
    assert.equal((await quoteOf(q)).status, 'withdrawn');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM engagements WHERE request_id = $1', [P])).rows[0].n, 0, 'a hire was made of a withdrawn quote');
    assert.deepEqual(await noticesOf(A, 'applicationUpdate'), [{ ...GONE, target_id: P }]);
  });

  test('the decision first: the deletion waits for the quote, leaves the hire, and the customer is told by 0398\'s hire notice, which reads it', async () => {
    const L = await mk('مقاول يُقبل ثم يغادر', { contractor: true }), A = await mk('عميل قبل');
    const P = await project(A), q = await quote(P, L);
    const customer = await connect(APP_URL), leaver = await connect();
    try {
      await asPerson(customer, A);
      await customer.query("SELECT application_decide($1, 'approved')", [q]);   // done, not committed: it holds the project and the quote
      const pid = await asPerson(leaver, L);
      const leaving = settle(leaver.query('SELECT account_delete($1)', [L]));
      assert.equal(await waitBlocked(pid), true, 'the deletion did not wait for the decision: the overlap was not made');
      // At the quote, not at the account: the account was given (the decision holds no lock on it that a deletion's conflicts with), so
      // the deletion is inside its own statements, and what runs after the wait is what decides who is told.
      assert.deepEqual(await queuedOn(pid), ['applications'], 'the deletion waited somewhere other than at the quote');
      await customer.query('COMMIT');
      const end = await leaving;
      assert.deepEqual(end, { ok: true });
      await leaver.query('COMMIT');
    } finally { await customer.query('ROLLBACK').catch(() => {}); await leaver.query('ROLLBACK').catch(() => {}); await customer.end(); await leaver.end(); }
    assert.equal((await quoteOf(q)).status, 'approved', 'the deletion withdrew a quote that had been hired');
    assert.deepEqual(await noticesOf(A, 'applicationUpdate'), [], 'the customer was told of a withdrawal that did not happen');
    // Not told twice and not left untold: the hire notice of 0398, written AFTER this statement, read the hire made while it waited.
    assert.deepEqual((await noticesOf(A, 'requestUpdate')).filter((r) => r.title === AWAY.title), [AWAY], 'the hire made while the deletion waited was told by nobody');
  });
});

describe('W4 what was already there: the migration\'s own statement', () => {
  // The statement as the file has it, read from the file. Run here restricted to this test's accounts by ONE counted addition, so another
  // file's rows are never touched, and pinned as text, so the restriction cannot hide a change to what it says.
  const STATEMENT = `UPDATE applications a
   SET status = 'withdrawn', withdrawn_at = c.deleted_at
  FROM accounts c
 WHERE c.id = a.contractor_id AND c.deleted_at IS NOT NULL AND a.status = 'pending';`;

  test('the pending quotes of an account deleted before it are withdrawn at the moment it left, and nobody is told', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    assert.equal(sql.split(STATEMENT).length - 1, 1, 'the migration does not hold the statement, exactly once');
    const X = await mk('مقاول غادر قبل', { contractor: true }), Z = await mk('مقاول باقٍ', { contractor: true }), Y = await mk('عميل');
    const P = await project(Y), P2 = await project(Y);
    const x1 = await quote(P, X), x2 = await quote(P2, X, 'rejected'), z1 = await quote(P, Z);
    await inEtl("UPDATE accounts SET deleted_at = timestamptz '2026-11-01 10:00:00+00' WHERE id = $1", [X]);
    const before = (await allMine()).length;
    const restricted = STATEMENT.replace("a.status = 'pending';", "a.status = 'pending' AND a.contractor_id = ANY($1::uuid[]);");
    assert.notEqual(restricted, STATEMENT);
    await db.query(restricted, [[X, Z]]);
    assert.deepEqual(await quoteOf(x1), { status: 'withdrawn', withdrawn_at: new Date('2026-11-01T10:00:00Z') });
    assert.equal((await quoteOf(x2)).status, 'rejected');
    assert.deepEqual(await quoteOf(z1), { status: 'pending', withdrawn_at: null });
    assert.equal((await allMine()).length, before, 'the statement told somebody');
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

describe('M account_delete is 0412\'s with one counted insertion, and the file says nothing else', () => {
  // ---- the insertion, written here apart from the generator: after the retry's early return, before 0398's block ---------------------
  const AFTER = '    RETURN;\n  END IF;\n';
  const block = () => `
  -- ${NUM} (NOTIFY-ALL E): the leaver's own quotes. Each one still pending, on any project, is withdrawn as the contractor's own
  -- withdrawal withdraws it (0307): nothing moves a withdrawn quote, so nobody hires it. The customer of each project where one was
  -- withdrawn is told once, while that quote could have been hired: an open project its customer has not withdrawn, a customer still
  -- here. No name and no actor: whoever withdrew it is gone, and the notice is the system's (0398). It stands before 0398's block: a
  -- hire of one of these quotes either waits for this row and reads 'withdrawn', or was made first, and 0398's hires below read it.
  -- ONE statement: the UPDATE runs to its end whatever the INSERT reads, so in ETL mode (no news) the quotes are withdrawn all the same.
  WITH withdrawn AS (
    UPDATE applications SET status = 'withdrawn', withdrawn_at = now()
     WHERE contractor_id = p_account AND status = 'pending'
    RETURNING request_id)
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, by_system)
  SELECT r.customer_id, 'applicationUpdate'::notification_type, 'تم سحب أحد العروض',
         'سُحب أحد العروض على طلبك لأن صاحبه لم يعد متاحًا على المنصة', 'request'::notification_target, r.id, true
    FROM requests r
    JOIN accounts c ON c.id = r.customer_id AND c.deleted_at IS NULL
   WHERE r.id IN (SELECT request_id FROM withdrawn)
     AND r.status = 'open' AND r.deleted_at IS NULL AND r.customer_id <> p_account
     AND NOT app_is_etl()
   ORDER BY r.id;
`;

  test('the migration\'s body is 0412\'s with the insertion; the database holds the last migration\'s', async () => {
    const earlier = lastDefinition('account_delete', FILES.filter((f) => f < FILE));
    assert.equal(earlier?.file, '0412_serialising_work_on_an_account_does_not_hold_up_a_notice_to_it.sql');
    assert.equal(occurrences(earlier.body, AFTER), 1, 'the place of the insertion is not in 0412\'s body exactly once');
    const mine = bodies(FILE, 'account_delete');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], earlier.body.replace(AFTER, AFTER + block()), `${FILE} is not 0412's body plus the one insertion — the restatement changed something else`);
    const last = lastDefinition('account_delete', FILES);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'account_delete' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one account_delete is installed');
    assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
  });

  test('the file defines account_delete and nothing else, and writes one statement besides', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['account_delete']);
    // What runs at the top level: the function, its grant, and the statement of W4. No GRANT: the app never calls it.
    const top = sql.replace(/AS \$function\$[\s\S]*?\$function\$;/, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'UPDATE']);
  });

  test('the grant is as installed: a security definer of the owner, search_path = public, executable by nobody but the owner', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'account_delete(uuid)'::regprocedure`);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: false, ro: false, public: false });
  });
});
