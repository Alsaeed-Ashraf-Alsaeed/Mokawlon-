// منصة مقاولون — 0527 (pathwalk round 5, batch B3): a complaint door stamps its case with the clock it reads AFTER it holds the case.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE FAULT (the reviewer of pwR5-B1, 40 rounds of a three-way race: 4 refusals on a decision, 2 on a reply). `complaint_decide`,
// `complaint_respond` and `complaint_withdraw` took `v_now := now()` in their DECLARE section and only then waited on the case's
// `FOR UPDATE`. `now()` is the START of the transaction, so a request that queued behind another's lock read a clock older than
// whatever the winner committed. When the winner had paused the case (a request for a clarification sets `sla_paused_since`), the loser
// computed `v_now - sla_paused_since`, a NEGATIVE interval, and `CHECK (sla_paused >= '00:00:00')` refused it: 23514
// `complaints_sla_paused_check`, which core maps to nothing, so the moderator got a 500 and the complainant's reply failed.
//
// THE CHANGE (0527): each of the three reads `clock_timestamp()` right after its `SELECT … FOR UPDATE` on the case. Whoever holds the lock
// reads a clock later than anything a transaction that committed before it wrote, so an interval taken from a stored time is never
// negative, and every stamp the door writes on the case row is ordered by the lock rather than by when the request began
// (the timeline line, updated_at and the notices keep the request's start).
//
// WHAT THIS FILE HOLDS
//   F  file against file: each door is the previous migration's last body with the counted changes below, and the installed text is
//      this migration's; the grants are as every earlier version left them (a replaced definer loses them to the event trigger); the
//      set of functions that write `complaints` is these three and `complaint_appeal`, which this migration leaves alone (the lead's
//      decision: it can hit no CHECK, and reading its clock after the lock would refuse an appeal that was pressed in time); each
//      refusal the doors name is mapped by core
//   R  the race, made deterministic: W's transaction BEGINS first (its `now()` is fixed there), H then takes the case's lock and writes,
//      W calls the door and is seen queued behind H in pg_locks, H holds the lock a moment longer and commits. W's door then runs.
//      Red at the base: the decision and the reply answer 23514 `complaints_sla_paused_check`. Green: they answer, the pause is banked from
//      its start to the moment W held the case, and every stamp W wrote is later than H's last statement.
//
// The racing call is passed as a QUERY OBJECT: the suite's null-probe hook runs a definer with one argument NULL first, on the same
// connection, and that probe would be the call that queued (docs/LESSONS.md, 14 Nov: «a race test's waiter can be the null probe's call»).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, '..', 'migrations');
const CORE = join(HERE, '..', '..', 'core', 'src');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_complaint_door_reads_the_clock_after_it_holds_its_case.sql'));
const BEFORE = FILE ? FILES.filter((f) => f < FILE) : FILES;

const TAG = 'r5b3-0527-';
const YEAR = 2105;   // a register year no other test writes
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(7300 + n).padStart(8, '0');
const HOLD_MS = 150;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// THIS FILE CANNOT HANG A GATE. It takes locks on purpose, and a red test used to be able to leave a transaction open on a case it had locked:
// the teardown below then DELETEd that case and waited for the lock for ever (a mutant that revoked the appeal's GRANT sat at 0% CPU for
// 7 h 22 min, and the pre-push hook runs this file for every lane). So no connection here may wait for ever: a statement gives up in 20 s,
// a lock wait in 10 s, a transaction left idle is ended by the server in 20 s, the teardown puts the two request connections away first, and
// the suite and its hooks carry a deadline of their own (the whole file takes about a second).
const GUARD = { statement_timeout: 20000, idle_in_transaction_session_timeout: 20000, lock_timeout: 10000 };
/** `p`, or `undefined` when it has not settled in `ms`: the caller moves on and the connection is destroyed instead. */
const within = (p, ms) => { let t; return Promise.race([p, new Promise((r) => { t = setTimeout(r, ms); })]).finally(() => clearTimeout(t)); };
/** Ends a connection without waiting on a query it may still have pending (behind a lock, say): `end()` would wait for it as well. */
async function close(c) {
  if (!c) return;
  await within(c.end().catch(() => {}), 3000);
  c.connection?.stream?.destroy();   // the server rolls back what is open on a connection that is gone, and its locks go with it
}

// ---- file against file ----------------------------------------------------------------------------------------------------------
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
  for (const f of [...files].reverse()) {
    const found = bodies(f, name);
    if (found.length) return { file: f, body: found.at(-1) };
  }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;
const apply = (body, subs) => {
  let out = body;
  for (const [from, to, count] of subs) {
    assert.equal(occurrences(out, from), count, `«${from.slice(0, 70)}» is in the previous body ${occurrences(out, from)} time(s), the list says ${count}`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, 'the substitutions changed nothing');
  return out;
};

const LOCKED = 'SELECT * INTO c FROM complaints WHERE id = v_id FOR UPDATE;\n';
const READ_AFTER_THE_LOCK = (why) => `  -- 0527: ${why}\n  v_now := clock_timestamp();\n`;
// The counted changes. Written here and applied to the PREVIOUS MIGRATION'S TEXT, not to the installed function it was made from, so a
// body that changed in any other place, or a change that hit twice, shows as a difference (0407's test, 0301's method).
const DOORS = {
  complaint_decide: { file: 'decision', args: 'text, complaint_status, complaint_action, text', subs: [
    ['DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz := now();',
     'DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz;', 1],
    [`    RAISE EXCEPTION 'no case is registered under that number' USING ERRCODE = '23503', CONSTRAINT = 'case_missing';
  END IF;
`,
     `    RAISE EXCEPTION 'no case is registered under that number' USING ERRCODE = '23503', CONSTRAINT = 'case_missing';
  END IF;

  -- 0527: THE CLOCK IS READ HERE, AFTER THE LOCK, NEVER AT THE TOP. \`now()\` is the start of the transaction, and a request that queued
  -- for this row has been waiting since then: whoever held the lock may have paused the case meanwhile, and \`v_now - sla_paused_since\`
  -- was then negative, which \`complaints_sla_paused_check\` refused (23514, a 500 to the moderator). Read now, the clock is later than
  -- anything the winner of the lock committed: no interval taken from a stored time is negative, and every stamp below on the case row is
  -- ordered by the lock (the timeline line and updated_at keep the request's start).
  v_now := clock_timestamp();
`, 1]] },
  complaint_respond: { file: 'reply', args: 'text, text, text', subs: [
    ['DECLARE c complaints%ROWTYPE; v_now timestamptz := now(); v_id uuid;', 'DECLARE c complaints%ROWTYPE; v_now timestamptz; v_id uuid;', 1],
    [LOCKED, LOCKED + READ_AFTER_THE_LOCK('the clock is read after the case is locked, as complaint_decide reads it: the pause banked below runs from its start to now.'), 1]] },
  complaint_withdraw: { file: 'withdrawal', args: 'text, text, text', subs: [
    ['DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz := now(); v_id uuid;',
     'DECLARE c complaints%ROWTYPE; clock complaint_clock; v_now timestamptz; v_id uuid;', 1],
    [LOCKED, LOCKED + READ_AFTER_THE_LOCK('the clock is read after the case is locked, as complaint_decide reads it: the closure is stamped when the case is held.'), 1]] },
};
const NAMES = Object.keys(DOORS);
// A door a LATER migration restates, by that migration's name: the installed text is then that one's, and the checks of the clock below
// still run on it. Named one by one, so a restatement nobody wrote down here reads as a difference.
const RESTATED_LATER = {
  complaint_withdraw: '_a_withdrawn_complaint_banks_its_open_pause.sql',   // 0548 (pathwalk L7)
  complaint_decide: '_a_complaint_move_records_an_action_that_fits_it_and_an_appeal_is_told_as_one.sql',   // 0581 (e2e E2)
};
// Writes `complaints` too, and is left as it was: see the F test that pins it, and the migration's header.
const LEFT_ALONE = 'complaint_appeal';

// ---- the database ---------------------------------------------------------------------------------------------------------------
let db, H, W, moderator, session;

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await etl(async () => {
    await db.query('DELETE FROM notifications WHERE target_id IN (SELECT id FROM complaints WHERE reg_year = $1)', [YEAR]);
    await db.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE reg_year = $1)', [YEAR]);
    await db.query('DELETE FROM complaints WHERE reg_year = $1', [YEAR]);
    await db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}

/** One complaint, as loaded: filed 40 days ago, in `status`; `pausedAgo` set when it waits on its complainant. */
async function load(seq, { status = 'inReview', pausedAgo = null } = {}) {
  return etl(async () => (await db.query(
    `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details,
                             source_digest, registered_at, due_at, status, sla_paused_since)
     VALUES ($1, $2, 'مشتكٍ للاختبار', $3, 'ad', 'شكوى للاختبار', 'تفاصيل الشكوى للاختبار',
             sha256(convert_to($4, 'UTF8')), now() - interval '40 days', now() + interval '4 days', $5::complaint_status,
             CASE WHEN $6::text IS NULL THEN NULL ELSE clock_timestamp() - $6::interval END)
     RETURNING case_number`,
    [YEAR, seq, phone(seq), `${TAG}${seq}`, status, pausedAgo])).rows[0].case_number);
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL, ...GUARD });
  H = new pg.Client({ connectionString: APP_URL, ...GUARD });
  W = new pg.Client({ connectionString: APP_URL, ...GUARD });
  await Promise.all([db.connect(), H.connect(), W.connect()]);
  assert.equal((await H.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  await etl(async () => {
    moderator = (await db.query(
      "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'مشرف الاختبار', true) RETURNING id", [`${TAG}moderator`])).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
    session = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
      [moderator, Buffer.from(`${TAG}session`)])).rows[0].id;
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [moderator, session]);
  });
}, { timeout: 60000 });
after(async () => {
  // The request connections go FIRST: a transaction a failed test left open on one of them holds a case's lock, and the cleanup below deletes
  // those cases. Whatever is still open on a connection that is gone is rolled back by the server, so the cleanup finds nothing locked.
  for (const c of [H, W]) await close(c);
  try { if (db) await cleanup(); } finally { await close(db); }
}, { timeout: 60000 });

/** BEGIN, and the request's context: a moderator with a session, or nobody (the complainant's doors are called as `anon`). */
async function begin(client, who) {
  await client.query('BEGIN');
  if (who === 'moderator') {
    await client.query(
      { text: "SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", values: [moderator, session] });
  } else if (who === 'anon') {
    await client.query("SELECT set_config('app.role','anon',true), set_config('app.account_id','',true), set_config('app.session_id','',true)");
  }
}
const DECIDE = 'SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)';
const RESPOND = 'SELECT complaint_respond($1, $2, $3) AS ok';
const WITHDRAW = 'SELECT complaint_withdraw($1, $2, $3) AS ok';

/** Waits until the backend is seen queued on a lock: the racing call is at the case's `FOR UPDATE`, not anywhere earlier. */
async function queuedBehindALock(pid, waiting) {
  let settled = null;
  waiting.then((o) => { settled = o; });
  const until = Date.now() + 15000;
  while (Date.now() < until) {
    // pg_locks, not pg_stat_activity: the owner is no superuser, and another backend's wait event reads NULL to it.
    const { rows } = await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid]);
    if (rows.length > 0) return;
    assert.equal(settled, null, `the racing call was answered before it queued: ${JSON.stringify(settled?.error ? { code: settled.error.code, message: settled.error.message } : settled?.rows)}`);
    await sleep(10);
  }
  assert.fail('the racing call was never seen queued behind the holder (pg_locks, not granted)');
}

/**
 * The race. W's transaction begins first, so W's `now()` is fixed before anything H does. H then takes the case's lock and writes
 * (`hold`, run on `holder` after its own BEGIN, uncommitted); W calls the door (`wait`) and is seen queued behind H; H holds the lock
 * `holdMs` longer, reads the clock, commits. Returns what W's door answered, the clock H read just before it released the lock (every
 * stamp W's door writes must be later), and what `hold` returned.
 */
async function overlap({ waiterAs, wait, holder = H, holderAs = 'moderator', hold, holdMs = HOLD_MS }) {
  let finished = false;
  try {
    await begin(W, waiterAs);
    await sleep(40);   // W's transaction clock is earlier than anything H does, by more than the clock's resolution
    await begin(holder, holderAs);
    const held = await hold(holder);
    const waiting = W.query(wait).then((r) => ({ rows: r.rows }), (error) => ({ error }));
    await queuedBehindALock(W.processID, waiting);
    await sleep(holdMs);
    const { rows: [{ t }] } = await holder.query('SELECT clock_timestamp()::text AS t');
    await holder.query('COMMIT');
    const out = await waiting;
    await W.query(out.error ? 'ROLLBACK' : 'COMMIT');
    finished = true;
    return { out, released: t, held };
  } finally {
    // A failure part-way must not leave the lock held or a transaction open for the next test to trip on: a red here names ITS test.
    if (!finished) for (const c of [holder, W]) await c.query('ROLLBACK').catch(() => {});
  }
}
/** H's write: a moderator asks the complainant for a clarification, which pauses the case's clock. */
const pause = (n) => async (c) => {
  await c.query({ text: DECIDE, values: [n, 'awaitingComplainant', 'clarificationRequested', 'نحتاج إيضاحًا'] });
  return (await c.query({ text: 'SELECT sla_paused_since::text AS s FROM complaints WHERE case_number = $1', values: [n] })).rows[0].s;
};
const row = async (n) => (await db.query(
  `SELECT status::text, sla_paused_since::text AS paused_since, round(extract(epoch FROM sla_paused) * 1000)::int AS paused_ms,
          closed_at::text AS closed_at, resolved_at::text AS resolved_at, processing_minutes,
          (SELECT count(*)::int FROM complaint_timeline t WHERE t.complaint_id = c.id) AS stages
     FROM complaints c WHERE c.case_number = $1`, [n])).rows[0];
/** `a >= b` for two timestamps, asked of the database so no microsecond is lost to a JavaScript Date. */
const notBefore = async (a, b) => (await db.query('SELECT $1::timestamptz >= $2::timestamptz AS ok', [a, b])).rows[0].ok;
const refusal = (out) => (out.error ? `${out.error.code} ${out.error.constraint ?? ''} ${out.error.message}` : null);

describe('0527 a complaint door reads the clock after it holds its case', { timeout: 60000 }, () => {
  describe('F: the text, the grants, the set of writers and the refusals core maps', () => {
    for (const name of NAMES) {
      test(`${name} is the previous body with the counted changes, and the installed text is this migration's (or the later one named)`, async () => {
        assert.ok(FILE, 'the migration is not in the migrations directory under its name');
        const previous = lastDefinition(name, BEFORE);
        assert.ok(previous, `${name} has no earlier definition`);
        const mine = bodies(FILE, name);
        assert.equal(mine.length, 1, `${FILE} defines ${name} ${mine.length} times`);
        assert.equal(mine[0], apply(previous.body, DOORS[name].subs), `${name} in ${FILE} is not ${previous.file}'s body with the counted changes`);
        const { rows } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [name]);
        assert.equal(rows.length, 1);
        const latest = lastDefinition(name, FILES);
        assert.ok(latest.file === FILE || (RESTATED_LATER[name] && latest.file.endsWith(RESTATED_LATER[name])),
          `${name} is restated by ${latest.file}, which RESTATED_LATER does not name`);
        assert.equal(rows[0].prosrc, latest.body, `the installed ${name} is not ${latest.file}'s`);
        // The clock is read after the lock and nowhere before it.
        const src = rows[0].prosrc.replace(/--[^\n]*/g, '');
        assert.doesNotMatch(src, /v_now\s+timestamptz\s*:=\s*now\(\)/, `${name} still reads now() when it begins`);
        const lock = src.search(/FROM complaints[^;]*FOR UPDATE/);
        const clock = src.indexOf('v_now := clock_timestamp()');
        assert.ok(lock >= 0 && clock > lock, `${name} does not read the clock after the case's FOR UPDATE`);
        assert.equal(occurrences(src, 'clock_timestamp()'), 1, `${name} reads the clock more than once`);
        assert.doesNotMatch(src.slice(0, lock), /\bnow\(\)/, `${name} reads now() before it holds the case`);
      });

      test(`${name}'s grants are the app's alone, restated in the migration`, async () => {
        assert.ok(FILE, 'the migration is not in the migrations directory under its name');
        const { rows } = await db.query(
          `SELECT coalesce(r.rolname, 'PUBLIC') AS grantee, a.privilege_type
             FROM pg_proc p, aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid = a.grantee WHERE p.proname = $1 ORDER BY 1`, [name]);
        assert.deepEqual(rows, [{ grantee: 'mokawlon_app', privilege_type: 'EXECUTE' }, { grantee: 'mokawlon_owner', privilege_type: 'EXECUTE' }],
          `${name}'s ACL is not the owner's and the app's`);
        for (const role of ['mokawlon_worker', 'mokawlon_ro'])
          assert.equal((await db.query('SELECT has_function_privilege($1, p.oid, \'EXECUTE\') AS ok FROM pg_proc p WHERE proname = $2', [role, name])).rows[0].ok, false, `${role} may call ${name}`);
        const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
        const args = DOORS[name].args;
        assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION ${name}\\(${args.replace(/[()]/g, '\\$&')}\\) FROM PUBLIC, mokawlon_ro, mokawlon_worker;`), `${FILE} does not restate ${name}'s REVOKE`);
        assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION ${name}\\(${args.replace(/[()]/g, '\\$&')}\\) TO mokawlon_app;`), `${FILE} does not restate ${name}'s GRANT`);
      });
    }

    // 0541: the worker's sweep that clears the address a complaint was filed from ninety days after the filing. It is not a door: it answers to no caller, it never WAITS for a case
    // (FOR NO KEY UPDATE SKIP LOCKED, so a case another transaction holds is left for the next round), and it stamps no time of its own, so there is no clock to read after a lock.
    const SWEEPS = ['complaint_intake_ips_clear'];
    test('the functions that UPDATE the register are these three and complaint_appeal, which is left alone on purpose, and the worker\'s sweep that never waits for a case', async () => {
      const { rows } = await db.query(
        `SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prokind = 'f' AND prosrc ~* 'update\\s+(public\\.)?complaints\\M' ORDER BY 1`);
      assert.deepEqual(rows.map((r) => r.proname), [...NAMES, LEFT_ALONE, ...SWEEPS].sort(),
        'a new function writes the register: it reads its clock after the case is locked too, and joins this list, or is named as left alone with the reason');
      for (const name of SWEEPS) {
        const { rows: [{ prosrc }] } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [name]);
        const src = prosrc.replace(/--[^\n]*/g, '');
        assert.match(src, /FOR NO KEY UPDATE SKIP LOCKED/, `${name} writes the register and can wait for a case another transaction holds`);
        assert.doesNotMatch(src, /clock_timestamp\(\)|\bv_now\b|sla_paused|status\s*=/, `${name} stamps a time or a state of its own: it is a door now, and reads its clock after the case is locked`);
      }
      // The function that names the pause is one of them, or the pure arithmetic that is handed a time to measure against.
      const { rows: named } = await db.query(
        `SELECT DISTINCT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prosrc ~* 'sla_paused' ORDER BY 1`);
      assert.deepEqual(named.map((r) => r.proname), ['complaint_decide', 'complaint_processing', 'complaint_respond', 'complaint_withdraw']);
    });

    test('complaint_appeal is left alone: this migration does not define it, and the last earlier definition still reads the clock when the call begins', async () => {
      assert.ok(FILE, 'the migration is not in the migrations directory under its name');
      // The lead's decision: `now() - closed_at` negative is only «not past the window», so no CHECK can refuse it, and reading the clock after the
      // lock would REFUSE an appeal pressed inside its window that waited for the case past the window's end (`appeal_closed`). Do not add it.
      const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
      assert.equal(bodies(FILE, LEFT_ALONE).length, 0, `${FILE} defines ${LEFT_ALONE}: an appeal pressed in time that waited for the lock would be refused`);
      assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), new RegExp(`\\b${LEFT_ALONE}\\b`), `${FILE} still names ${LEFT_ALONE} outside its comments (a GRANT for a function it does not define?)`);
      const previous = lastDefinition(LEFT_ALONE, BEFORE);
      assert.ok(previous, `${LEFT_ALONE} has no earlier definition`);
      assert.match(previous.body, /v_now timestamptz := now\(\)/, `${previous.file}'s ${LEFT_ALONE} does not read now() when the call begins`);
    });

    test('every refusal the three doors name is one core maps, so none is a 500', async () => {
      const { rows } = await db.query(`SELECT proname, prosrc FROM pg_proc WHERE proname = ANY($1) ORDER BY 1`, [NAMES]);
      const core = { complaint_decide: 'complaints-admin.ts' };
      for (const { proname, prosrc } of rows) {
        const mapped = readFileSync(join(CORE, core[proname] ?? 'complaints.ts'), 'utf8');
        const raised = [...prosrc.replace(/--[^\n]*/g, '').matchAll(/CONSTRAINT = '([a-z_]+)'/g)].map((m) => m[1]);
        assert.ok(raised.length > 0, `${proname} raises nothing named`);
        for (const c of raised) assert.ok(mapped.includes(`'${c}'`), `${proname} raises «${c}», which ${core[proname] ?? 'complaints.ts'} does not map`);
      }
    });
  });

  describe('R: a request that queued behind a pause is answered, not refused', () => {
    test("the complainant's reply that queued behind a moderator's request for a clarification banks the pause and answers", async () => {
      const n = await load(1);
      const { out, held, released } = await overlap({ waiterAs: 'anon', wait: { text: RESPOND, values: [n, phone(1), 'أرفقت التوضيح المطلوب.'] }, hold: pause(n) });
      assert.equal(refusal(out), null, 'the reply was refused by the pause it queued behind');
      assert.equal(out.rows[0].ok, true);
      const r = await row(n);
      assert.equal(r.status, 'inReview', 'the reply did not resume the case');
      assert.equal(r.paused_since, null, 'the pause was not closed');
      // From the pause's start (H's lock) to the moment W held the case (after H's release): at least what H held it for, and no more
      // than a few seconds of a loaded machine.
      assert.ok(r.paused_ms >= HOLD_MS && r.paused_ms < 30000, `the pause banked ${r.paused_ms} ms`);
      assert.ok(held && await notBefore(released, held), 'H paused nothing, or released the lock before its pause began');
      assert.equal(r.stages, 2, 'the clarification and the reply are the two stages');
    });

    test('a moderator\'s move to «قيد المعالجة» that queued behind another moderator\'s request for a clarification banks the pause and answers', async () => {
      const n = await load(2);
      const { out } = await overlap({ waiterAs: 'moderator', wait: { text: DECIDE, values: [n, 'inReview', 'underStudy', 'بدأنا'] }, hold: pause(n) });
      assert.equal(refusal(out), null, 'the decision was refused by the pause it queued behind');
      const r = await row(n);
      assert.equal(r.status, 'inReview');
      assert.equal(r.paused_since, null);
      assert.ok(r.paused_ms >= HOLD_MS && r.paused_ms < 30000, `the pause banked ${r.paused_ms} ms`);
      assert.equal(r.stages, 2);
    });

    test('a closure that queued behind a request for a clarification banks the pause, is stamped after the lock was released, and has a clock', async () => {
      const n = await load(3);
      const { out, released } = await overlap({ waiterAs: 'moderator', wait: { text: DECIDE, values: [n, 'resolved', 'adRemoved', 'أزيل الإعلان.'] }, hold: pause(n) });
      assert.equal(refusal(out), null, 'the closure was refused by the pause it queued behind');
      const r = await row(n);
      assert.equal(r.status, 'resolved');
      assert.equal(r.paused_since, null);
      assert.ok(r.paused_ms >= HOLD_MS && r.paused_ms < 30000, `the pause banked ${r.paused_ms} ms`);
      assert.ok(await notBefore(r.closed_at, released), 'closed_at is older than the moment the lock was released');
      assert.ok(await notBefore(r.resolved_at, released), 'resolved_at is older than the moment the lock was released');
      assert.ok(r.processing_minutes >= 0);
    });

    test('a request for a clarification that queued behind the complainant\'s reply starts its pause after the reply ended the last one', async () => {
      // Paused an hour ago; H is the complainant's reply (it banks that hour and resumes the case); W is a moderator asking again.
      const n = await load(4, { status: 'awaitingComplainant', pausedAgo: '1 hour' });
      const { out, released } = await overlap({
        waiterAs: 'moderator', wait: { text: DECIDE, values: [n, 'awaitingComplainant', 'clarificationRequested', 'نحتاج إيضاحًا آخر'] },
        holder: H, holderAs: 'anon',
        hold: async (c) => { await c.query({ text: RESPOND, values: [n, phone(4), 'أرفقت ما طلبتم.'] }); } });
      assert.equal(refusal(out), null);
      const r = await row(n);
      assert.equal(r.status, 'awaitingComplainant');
      assert.ok(r.paused_ms >= 3600000 && r.paused_ms < 3700000, `the first pause banked ${r.paused_ms} ms`);
      // Stamped at its own start, before the reply's commit, the second pause would overlap the hour the reply had just banked.
      assert.ok(await notBefore(r.paused_since, released), 'the new pause starts before the reply that ended the last one was committed');
    });

    test('a withdrawal that queued behind a request for a clarification is stamped after the lock was released', async () => {
      const n = await load(5);
      const { out, released } = await overlap({ waiterAs: 'anon', wait: { text: WITHDRAW, values: [n, phone(5), 'سحب للاختبار'] }, hold: pause(n) });
      assert.equal(refusal(out), null);
      assert.equal(out.rows[0].ok, true);
      const r = await row(n);
      assert.equal(r.status, 'withdrawn');
      assert.equal(r.paused_since, null);
      assert.ok(await notBefore(r.closed_at, released), 'closed_at is older than the moment the lock was released');
      assert.ok(r.processing_minutes >= 0);
    });
  });
});
