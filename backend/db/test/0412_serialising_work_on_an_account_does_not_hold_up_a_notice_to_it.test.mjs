// منصة مقاولون — 0412 (L1): work on an account is serialised with FOR NO KEY UPDATE, so a notice written for the account never waits behind it.
//
// THE FINDING (the S-B audit's N1, which general RAN on 12 Nov 2026): a foreign key is checked by locking the PARENT row FOR KEY SHARE, and
// FOR UPDATE conflicts with that lock where FOR NO KEY UPDATE does not. Every notice points at `accounts`, so a function that held an account FOR
// UPDATE made every insert that noticed it queue — and a door that already held a row the function needed next was then in a cycle with it (40P01,
// one of the two killed, nothing in the API retries it). 0406 repaired two doors by making them take the account first; this repairs the lock.
//   K1  the rule, read from the DEFINERS: no function takes an account row FOR UPDATE. The scanner is shown to see what it must (its samples, and
//       the previous text of the nine that did) before its silence on the installed bodies means anything.
//   K2  the nine that did are each the previous migration's body with ONE counted substitution (0301's method), and the installed text is the
//       migrations' last word. The facts are as they were: definer, owner, search path, who may call each.
//   R1  the race, with the REAL account_delete and a door of the class (it holds the owner's project, then writes a notice for the owner): the
//       overlap is proven, and both finish. Its CONTROL is the same function with the lock the migration replaced: the two deadlock.
//   R2  the race between two deletions that notice each other (A leaves and tells B, who is leaving and tells A), same shape, same control.
//   R3  what the lock KEEPS and what it lets through: it queues behind another caller (NO KEY UPDATE, SHARE) and takes the account FIRST;
//       it does not queue behind a foreign-key check, with its control.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_serialising_work_on_an_account_does_not_hold_up_a_notice_to_it.sql'));

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665702';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

// ---- the nine, and the ONE substitution each: [from, to, how many times `from` is in the previous body] --------------------------------
// Written here, apart from the generator, and applied to the PREVIOUS MIGRATION'S TEXT, so a body that changed anywhere else shows. The other
// FOR UPDATEs in the same bodies (a project, a code, an upload) are not in the list: they stay, and the counts say they were not touched.
const L1 = {
  account_delete: [['SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;', 'SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;', 1]],
  account_delete_code_issue: [['FROM accounts a WHERE a.id = me AND a.deleted_at IS NULL FOR UPDATE;', 'FROM accounts a WHERE a.id = me AND a.deleted_at IS NULL FOR NO KEY UPDATE;', 1]],
  account_delete_confirm: [['INTO gone FROM accounts a WHERE a.id = me FOR UPDATE;', 'INTO gone FROM accounts a WHERE a.id = me FOR NO KEY UPDATE;', 1]],
  account_photo_clear: [['SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR UPDATE;', 'SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR NO KEY UPDATE;', 1]],
  account_photo_set: [['SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR UPDATE;', 'SELECT photo_upload_id INTO was FROM accounts WHERE id = me FOR NO KEY UPDATE;', 1]],
  account_suspend: [['SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;', 'SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;', 1]],
  account_unsuspend: [['SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;', 'SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;', 1]],
  nafath_assert: [['PERFORM 1 FROM accounts WHERE id = p_account FOR UPDATE;', 'PERFORM 1 FROM accounts WHERE id = p_account FOR NO KEY UPDATE;', 1]],
  suspension_end_sweep: [['LIMIT app_batch(p_limit, 200)\n     FOR UPDATE SKIP LOCKED', 'LIMIT app_batch(p_limit, 200)\n     FOR NO KEY UPDATE SKIP LOCKED', 1]],
};
const NINE = Object.keys(L1);

// The facts as they were: [signature, who may call it (app, worker, analytics)]. Every one is a SECURITY DEFINER of the owner with `search_path = public`.
const FACTS = {
  account_delete: ['account_delete(uuid)', false, false, false],
  account_delete_code_issue: ['account_delete_code_issue(bytea)', true, false, false],
  account_delete_confirm: ['account_delete_confirm(bytea)', true, false, false],
  account_photo_clear: ['account_photo_clear()', true, false, false],
  account_photo_set: ['account_photo_set(uuid)', true, false, false],
  account_suspend: ['account_suspend(uuid,text,timestamp with time zone)', true, false, false],
  account_unsuspend: ['account_unsuspend(uuid,text)', true, false, false],
  nafath_assert: null,   // filled in before(): its signature is read from the catalogue, so a renamed argument cannot hide a wrong test
  suspension_end_sweep: ['suspension_end_sweep(integer)', false, true, false],
};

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
/** The last definition of `name` among `files`, which are in migration order. */
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) {
    const found = bodies(f, name);
    if (found.length) return { file: f, body: found.at(-1) };
  }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;
const apply = (name, body, subs) => {
  let out = body;
  for (const [from, to, count] of subs) {
    assert.equal(occurrences(out, from), count, `${name}: «${from.slice(0, 70)}» is in the previous body ${occurrences(out, from)} time(s), the list says ${count}`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, `${name}: the substitutions changed nothing`);
  return out;
};

// ---- the scanner: which statements in a body lock an account row FOR UPDATE ------------------------------------------------------------
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
const ALIAS_STOP = new Set(['where', 'join', 'inner', 'left', 'right', 'full', 'cross', 'order', 'limit', 'group', 'for', 'on', 'using', 'union', 'returning', 'set', 'as']);
/**
 * The statements of `src` (comments left out) that take a row of `accounts` FOR UPDATE: `FROM accounts [alias] … FOR UPDATE [OF x]` within one
 * statement, with no second FROM, THEN or semicolon between (a lock on another table in the same body is not this). `OF x` names the table locked:
 * if it is not accounts or its alias, the lock is not an account's.
 */
const accountForUpdate = (src) => {
  const re = /\bFROM\s+(?:ONLY\s+)?(?:public\.)?accounts\b(?:\s+(?:AS\s+)?([a-z_][a-z0-9_]*))?((?:(?!\bFROM\b|\bTHEN\b|;)[\s\S])*?)\bFOR\s+UPDATE\b(?:\s+OF\s+([a-z_][a-z0-9_]*))?/gi;
  const hits = [];
  for (const m of stripComments(src).matchAll(re)) {
    const alias = m[1] && !ALIAS_STOP.has(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
    const of = m[3]?.toLowerCase();
    if (of && of !== 'accounts' && of !== alias) continue;
    hits.push(m[0].replace(/\s+/g, ' ').slice(0, 160));
  }
  return hits;
};

let db, probe;
const ids = [];
let n = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const connect = async () => { const c = new pg.Client({ connectionString: OWNER_URL }); await c.connect(); return c; };
const CONTROL = 'l1_control_account_delete';   // account_delete with the lock the migration replaced, made by the test and dropped by it

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(); probe = await connect();
  await dropControl();   // a run that was killed halfway leaves its control function behind
  const { rows } = await db.query(`SELECT p.oid::regprocedure::text AS sig FROM pg_proc p WHERE proname = 'nafath_assert' AND pronamespace = 'public'::regnamespace`);
  assert.equal(rows.length, 1, 'nafath_assert: exactly one definition is installed');
  FACTS.nafath_assert = [rows[0].sig, false, false, false];
  await cleanup();
});
after(async () => {
  try { if (db) { await dropControl(); await cleanup(); } } finally { await db?.end(); await probe?.end(); }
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
/** An account, with a contractor profile when it quotes. */
const mk = async (name, { contractor = false } = {}) => {
  const id = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  ids.push(id);
  return id;
};
/** An open project, written the way the loader writes it (the publish guards stand aside). With its Firebase id, as the loader always writes one: a contractor's project is Firebase history only (0457). */
const project = async (customer) => (await inEtl(
  `INSERT INTO requests (customer_id, slug, legacy_key, details, status, published_at, reviewed_at) VALUES ($1, $2, $2, 'ترميم حمامات شقة', 'open', now(), now()) RETURNING id`,
  [customer, `l1-${process.pid}-${++n}`])).rows[0].id;
const quote = async (req, contractor) => (await inEtl(
  `INSERT INTO applications (request_id, contractor_id, message, price, status) VALUES ($1, $2, 'عرض', 300000, 'pending') RETURNING id`, [req, contractor])).rows[0].id;
const deletedAt = async (id) => (await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [id])).rows[0].deleted_at;
const statusOf = async (req) => (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s;

const installed = async (name) => {
  const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
  assert.equal(rows.length, 1, `${name}: exactly one definition is installed (an overload would hide a second copy)`);
  return rows[0].prosrc;
};

// ---- the control: account_delete with the old lock, made from the installed text --------------------------------------------------------
async function dropControl() { await db.query(`DROP FUNCTION IF EXISTS ${CONTROL}(uuid)`); }
async function makeControl() {
  await dropControl();
  const def = (await db.query(`SELECT pg_get_functiondef('account_delete(uuid)'::regprocedure) AS d`)).rows[0].d;
  const lock = 'SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;';
  assert.equal(occurrences(def, lock), 1, 'the control cannot be made: account_delete no longer has the statement it is made from');
  assert.equal(occurrences(def, 'FUNCTION public.account_delete(p_account uuid)'), 1);
  const old = def.replace(lock, 'SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;')
                 .replace('FUNCTION public.account_delete(p_account uuid)', `FUNCTION public.${CONTROL}(p_account uuid)`);
  await db.query(old);
  await db.query(`REVOKE ALL ON FUNCTION ${CONTROL}(uuid) FROM PUBLIC`);
}

// ======================================================================================================================================
describe('K1 no function takes an account row FOR UPDATE', () => {
  test('CONTROL: the scanner sees an account locked FOR UPDATE in each of its spellings, and nothing else', () => {
    const SEEN = [
      'SELECT * INTO subject FROM accounts WHERE id = p_account FOR UPDATE;',
      'SELECT a.phone INTO num FROM accounts a WHERE a.id = me AND a.deleted_at IS NULL FOR UPDATE;',
      'WITH due AS (SELECT a.id FROM accounts a WHERE a.suspended_until <= now() ORDER BY a.id LIMIT 5\n FOR UPDATE SKIP LOCKED) SELECT 1;',
      'PERFORM 1 FROM public.accounts WHERE id = x FOR UPDATE NOWAIT;',
      'SELECT 1 FROM accounts a JOIN uploads u ON u.account_id = a.id WHERE a.id = me FOR UPDATE OF a;',
      'select 1 from accounts where id = me for update;',
    ];
    const UNSEEN = [
      'SELECT * INTO subject FROM accounts WHERE id = p_account FOR NO KEY UPDATE;',
      'PERFORM 1 FROM accounts WHERE id = v_owner FOR KEY SHARE;',
      'SELECT 1 INTO visible FROM accounts a WHERE a.id = acct.id FOR SHARE;',
      "PERFORM 1 FROM requests WHERE customer_id = p_account AND status = 'open' ORDER BY id FOR UPDATE;",
      'SELECT * INTO cur FROM account_delete_codes c WHERE c.account_id = me FOR UPDATE;',
      'SELECT 1 FROM accounts a JOIN uploads u ON u.account_id = a.id WHERE a.id = me FOR UPDATE OF u;',
      '-- SELECT * FROM accounts WHERE id = p_account FOR UPDATE;\nSELECT 1;',
      '/* PERFORM 1 FROM accounts WHERE id = x FOR UPDATE; */ SELECT 1;',
      "IF EXISTS (SELECT 1 FROM accounts WHERE id = x) THEN PERFORM 1 FROM requests WHERE id = y FOR UPDATE; END IF;",
    ];
    for (const s of SEEN) assert.equal(accountForUpdate(s).length, 1, `not seen: ${s}`);
    for (const s of UNSEEN) assert.deepEqual(accountForUpdate(s), [], `seen where it is not: ${s}`);
  });

  test('CONTROL: each of the nine had the lock before this migration — the scanner finds it in the PREVIOUS text of every one', () => {
    const missed = [];
    for (const name of NINE) {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `${name} has no earlier definition`);
      if (accountForUpdate(earlier.body).length !== 1) missed.push(`${name} (${earlier.file})`);
    }
    assert.deepEqual(missed, []);
  });

  test('no function installed in the database takes an account row FOR UPDATE: serialise with FOR NO KEY UPDATE', async () => {
    const { rows } = await db.query(`SELECT proname, prosrc FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc ~* 'accounts' AND proname <> $1 ORDER BY 1`, [CONTROL]);
    assert.ok(rows.length > 50, 'CONTROL: the scan reads the functions that mention accounts');
    const found = rows.map((r) => [r.proname, accountForUpdate(r.prosrc)]).filter(([, h]) => h.length);
    assert.deepEqual(found, [], 'a function locks an account row FOR UPDATE. FOR UPDATE conflicts with the FOR KEY SHARE that every foreign-key check on `accounts` takes '
      + '(every notice, session, project and quote), so every writer that notices the account queues behind it and a door that holds a row this function needs next '
      + 'deadlocks with it (40P01). To serialise work on an account take FOR NO KEY UPDATE (see 0412).');
  });
});

// ======================================================================================================================================
describe('K2 the nine are their previous bodies with one counted substitution, and keep their facts', () => {
  test('the migration defines these nine and no other function', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
    assert.deepEqual(defined.sort(), [...NINE].sort());
  });

  for (const name of NINE) {
    test(`${name}: the migration's body is the previous one plus the substitution; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `${name} has no earlier definition in the migrations`);
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1, `${FILE} defines ${name} ${mine.length} times`);
      assert.equal(mine[0], apply(name, earlier.body, L1[name]),
        `${name}: ${FILE} is not ${earlier.file}'s body plus the listed substitution — the restatement changed something else`);
      const last = lastDefinition(name, FILES);
      assert.equal(await installed(name), last.body, `${name}: the installed text is not the last migration's (${last.file})`);
      assert.equal(accountForUpdate(mine[0]).length, 0);
      assert.ok(/FROM (?:public\.)?accounts\b[^;]*?\bFOR NO KEY UPDATE\b/i.test(stripComments(mine[0])), `${name}: no longer takes the account at all — it must still serialise`);
    });
  }

  test('the facts are as they were: security definer, the owner\'s, search_path = public, and who may call each', async () => {
    const { rows } = await db.query(
      `SELECT p.proname, p.oid::regprocedure::text AS sig, p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1) ORDER BY 1`, [NINE]);
    assert.equal(rows.length, 9);
    for (const r of rows) {
      const [sig, app, worker, ro] = FACTS[r.proname];
      assert.deepEqual({ sig: r.sig, definer: r.definer, owner: r.owner, config: r.proconfig, app: r.app, worker: r.worker, ro: r.ro, public: r.public },
        { sig, definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app, worker, ro, public: false }, r.proname);
    }
  });
});

// ======================================================================================================================================
// Locks are only what concurrency shows. Every race below makes its overlap and PROVES it: the deleter is seen waiting (pg_locks, not granted)
// while holding the account row in the mode under test (a probe that asks for the same row without waiting is refused, or is not), and each arm
// has a control that deadlocks, so a pass is the lock and not the timing.
const waitBlocked = async (pid) => {
  for (let i = 0; i < 100; i++) {
    if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
    await sleep(50);
  }
  return false;
};
/** Asks for a lock on the account row WITHOUT waiting: null when it is given, '55P03' when somebody holds a conflicting one. Always released. */
const probeLock = async (account, mode) => {
  await probe.query('BEGIN');
  try { await probe.query(`SELECT 1 FROM accounts WHERE id = $1 FOR ${mode} NOWAIT`, [account]); return null; }
  catch (e) { return e.code; } finally { await probe.query('ROLLBACK'); }
};
const settle = (promise, ms = 10000) => Promise.race([promise.then(() => ({ ok: true }), (e) => ({ code: e.code, message: e.message })), sleep(ms).then(() => ({ pending: true }))]);
/** A transaction of `who`, started and not finished: the person's own session settings are set, and the pid is returned. */
const asPerson = async (client, who) => {
  await client.query('BEGIN');
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  return (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;
};
const finish = async (client, outcome) => { await client.query(outcome.ok ? 'COMMIT' : 'ROLLBACK').catch(() => {}); };

describe('R1 a door that holds the owner\'s project and then notices the owner, against the owner\'s deletion', () => {
  /** The door holds the project; the deletion takes the account and waits for the project; the door writes a notice for the owner. */
  async function race(fn) {
    const owner = await mk('عميل يغادر'), P = await project(owner);
    const door = await connect(), leaver = await connect();
    try {
      await door.query('BEGIN');
      await door.query('SELECT id FROM requests WHERE id = $1 FOR UPDATE', [P]);
      const pid = await asPerson(leaver, owner);
      const leaving = settle(leaver.query(`SELECT ${fn}($1)`, [owner]));
      assert.ok(await waitBlocked(pid), 'the deletion did not wait for the project the door holds: the overlap was not made');
      const held = { keyShare: await probeLock(owner, 'KEY SHARE'), noKeyUpdate: await probeLock(owner, 'NO KEY UPDATE') };
      const noticed = settle(door.query(`INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'system', 'l1', 'l1', true)`, [owner]));
      const d = await noticed; await finish(door, d);      // the door's end releases the project, whatever it was told
      const l = await leaving; await finish(leaver, l);
      return { owner, P, held, door: d, leaver: l };
    } finally { await door.query('ROLLBACK').catch(() => {}); await leaver.query('ROLLBACK').catch(() => {}); await door.end(); await leaver.end(); }
  }

  test('THE ARM: account_delete holds the account without holding up a foreign-key check; the door\'s notice is written and the deletion completes', async () => {
    const r = await race('account_delete');
    assert.deepEqual(r.held, { keyShare: null, noKeyUpdate: '55P03' }, 'the deletion holds the account in the wrong mode: it must conflict with another locker and not with a foreign-key check');
    assert.deepEqual([r.door, r.leaver], [{ ok: true }, { ok: true }], 'the door and the deletion did not both finish');
    assert.notEqual(await deletedAt(r.owner), null, 'the account was not deleted');
    assert.equal(await statusOf(r.P), 'closed', 'the project was not closed');
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND title = 'l1'`, [r.owner])).rows[0].n, 1, 'the door\'s notice was not written');
  });

  test('CONTROL: the same function with the lock this migration replaced (FOR UPDATE) holds up the check, and the two deadlock — 40P01, one of them killed', async () => {
    await makeControl();
    const r = await race(CONTROL);
    assert.deepEqual(r.held, { keyShare: '55P03', noKeyUpdate: '55P03' }, 'CONTROL: the old lock is not the one that conflicts with a foreign-key check');
    const codes = [r.door.code, r.leaver.code];
    assert.equal(codes.filter((c) => c === '40P01').length, 1, `CONTROL: exactly one of the two should be killed by the deadlock detector, got ${JSON.stringify([r.door, r.leaver])}`);
    assert.equal(codes.filter((c) => c === undefined).length, 1, 'CONTROL: and the other should finish');
  });
});

describe('R2 two deletions that notice each other', () => {
  /** A and B each have an open project the other has quoted on; both leave, aligned so each holds its own account while it waits. */
  async function race(fn) {
    const A = await mk('يغادر أ', { contractor: true }), B = await mk('يغادر ب', { contractor: true });
    const PA = await project(A), PB = await project(B);
    await quote(PA, B); await quote(PB, A);
    const holdA = await connect(), holdB = await connect(), ca = await connect(), cb = await connect();
    try {
      for (const [h, P] of [[holdA, PA], [holdB, PB]]) { await h.query('BEGIN'); await h.query('SELECT id FROM requests WHERE id = $1 FOR UPDATE', [P]); }
      const pa = await asPerson(ca, A), pb = await asPerson(cb, B);
      const leavingA = settle(ca.query(`SELECT ${fn}($1)`, [A])), leavingB = settle(cb.query(`SELECT ${fn}($1)`, [B]));
      assert.ok(await waitBlocked(pa) && await waitBlocked(pb), 'a deletion did not wait for its own project: the overlap was not made');
      const held = { A: await probeLock(A, 'KEY SHARE'), B: await probeLock(B, 'KEY SHARE') };
      await holdA.query('COMMIT'); await holdB.query('COMMIT');      // each now goes on to tell the other, who holds the account it needs
      const [a, b] = [await leavingA, await leavingB];
      await finish(ca, a); await finish(cb, b);
      return { A, B, held, a, b };
    } finally { for (const c of [holdA, holdB, ca, cb]) { await c.query('ROLLBACK').catch(() => {}); await c.end(); } }
  }

  test('THE ARM: both finish, and both accounts are deleted', async () => {
    const r = await race('account_delete');
    assert.deepEqual(r.held, { A: null, B: null }, 'a deletion in flight holds up a foreign-key check on its account');
    assert.deepEqual([r.a, r.b], [{ ok: true }, { ok: true }]);
    assert.notEqual(await deletedAt(r.A), null); assert.notEqual(await deletedAt(r.B), null);
  });

  test('CONTROL: with the old lock the two deadlock — 40P01 for exactly one, and the other is deleted', async () => {
    await makeControl();
    const r = await race(CONTROL);
    assert.deepEqual(r.held, { A: '55P03', B: '55P03' }, 'CONTROL: the old lock does not hold up a foreign-key check');
    const codes = [r.a.code, r.b.code];
    assert.equal(codes.filter((c) => c === '40P01').length, 1, `CONTROL: exactly one should be killed, got ${JSON.stringify([r.a, r.b])}`);
    assert.equal(codes.filter((c) => c === undefined).length, 1);
  });
});

describe('R3 what the lock keeps, and what it lets through', () => {
  /**
   * A deletion of an owner who has one open project, started while `hold` holds something on the owner's account. Says whether it WAITED, whether it
   * had taken anything else while it waited (the project's row), and how it ended once the hold was released. Whoever holds is committed last.
   */
  async function deletionWhile(hold, fn = 'account_delete') {
    const owner = await mk('عميل ينتظر'), P = await project(owner);
    const holder = await connect(), leaver = await connect();
    try {
      await holder.query('BEGIN'); await hold(holder, owner);
      const pid = await asPerson(leaver, owner);
      const leaving = settle(leaver.query(`SELECT ${fn}($1)`, [owner]));
      // Either it finishes (it did not wait) or it is seen waiting on a lock; no fixed sleep, so a slow machine only makes the loop longer.
      let early = { pending: true }, waited = false;
      for (let i = 0; i < 120 && early.pending; i++) {
        early = await Promise.race([leaving, sleep(50).then(() => ({ pending: true }))]);
        if (early.pending && (await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) { waited = true; break; }
      }
      let projectFree = null;
      if (waited) { await probe.query('BEGIN'); try { await probe.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE NOWAIT', [P]); projectFree = true; } catch (e) { projectFree = e.code; } finally { await probe.query('ROLLBACK'); } }
      const deletedWhileHeld = await deletedAt(owner) !== null;
      await holder.query('COMMIT');
      const end = await leaving; await finish(leaver, end);
      return { owner, early, waited, projectFree, deletedWhileHeld, end, deleted: await deletedAt(owner) !== null };
    } finally { await holder.query('ROLLBACK').catch(() => {}); await leaver.query('ROLLBACK').catch(() => {}); await holder.end(); await leaver.end(); }
  }
  const takes = (mode) => (h, owner) => h.query(`SELECT 1 FROM accounts WHERE id = $1 FOR ${mode}`, [owner]);
  // What a foreign-key check holds: the notice is written and NOT committed, so its KEY SHARE on the owner's account row is still held.
  const noticeOpen = (h, owner) => h.query(`INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'system', 'l1', 'l1', true)`, [owner]);

  test('held FOR NO KEY UPDATE (what the nine take): the REAL account_delete waits AT the account — it has taken nothing else — and finishes when the hold ends', async () => {
    const r = await deletionWhile(takes('NO KEY UPDATE'));
    assert.deepEqual({ waited: r.waited, projectFree: r.projectFree, deletedWhileHeld: r.deletedWhileHeld, end: r.end, deleted: r.deleted },
      { waited: true, projectFree: true, deletedWhileHeld: false, end: { ok: true }, deleted: true },
      'the deletion did not queue FIRST behind another caller on the account: it took its project before the account, or did not wait');
  });

  test('held FOR SHARE (what the visibility sweep takes): the deletion waits too, so a sweep and a deletion of one account never run together', async () => {
    const r = await deletionWhile(takes('SHARE'));
    assert.deepEqual({ waited: r.waited, projectFree: r.projectFree, end: r.end, deleted: r.deleted }, { waited: true, projectFree: true, end: { ok: true }, deleted: true });
  });

  test('held by a foreign-key check (a notice for the owner, not yet committed): the deletion does NOT wait, finishes while it is held, and the notice is written', async () => {
    const r = await deletionWhile(noticeOpen);
    assert.deepEqual({ early: r.early, waited: r.waited, end: r.end, deleted: r.deleted }, { early: { ok: true }, waited: false, end: { ok: true }, deleted: true },
      'a foreign-key check on the account held the deletion up');
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND title = 'l1'`, [r.owner])).rows[0].n, 1, 'the notice was lost');
  });

  test('CONTROL: the same hold against the copy with the old lock (FOR UPDATE): the deletion waits for the foreign-key check', async () => {
    await makeControl();
    const r = await deletionWhile(noticeOpen, CONTROL);
    assert.deepEqual({ waited: r.waited, end: r.end, deleted: r.deleted }, { waited: true, end: { ok: true }, deleted: true });
  });
});
