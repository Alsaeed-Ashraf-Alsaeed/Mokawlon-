// منصة مقاولون — 0441 (NOTIFY-ALL item 12; the owner, 13 Nov 2026): an account that leaves tells whoever filed an open complaint
// against it, and a complaint filed in the same moment as that account leaves waits for it.
//   C1  the app's door: each OPEN case against the leaver tells its complainant once, by value; a closed case, and a case against
//       somebody else, tell nobody; no case moves (status, timeline, the account named).
//   C2  who is not told: a complainant with no account, one who has left, the leaver on a case against their own phone; in ETL mode
//       nobody; a retry tells nobody twice.
//   C3  the owner's choice: a COMPLAINANT who leaves tells the account the case is against nothing.
//   W1  the deletion first: a filing against the leaver waits at their account row, then names nobody; a filing against a phone with
//       no account goes through at once (the CONTROL).
//   W2  the filing first: the deletion waits at the account row, then tells the complainant of that case.
//   W3  a deletion that rolls back: the filing waited, then named the account.
//   W4  while a filing holds the row: a notice's lock (KEY SHARE) and a deal proposal's (SHARE, 0440) are granted at once, and an
//       account path's (NO KEY UPDATE) waits (the CONTROL): the filing holds SHARE, no more and no less.
//   M   both functions file against file (0435 + the statement, 0276 + the lock), the installed texts, nothing else, the grants.
import { test, before, after, beforeEach, describe } from 'node:test';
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
const FILE = FILES.find((f) => f.endsWith('_a_complaint_against_an_account_that_leaves_tells_its_complainant.sql'));
const NUM = FILE?.slice(0, 4);

// Declared in backend/etl/fixtures/known-numbers.txt. `nobody` never has an account.
const PH = { complainant: '+966590044101', respondent: '+966590044102', nobody: '+966590044103', other: '+966590044104', left: '+966590044105' };
const LOCAL = (p) => `0${p.slice(4)}`;
const id = {};
let db, app;

// The words, written down apart from the migration: they are the contract the apps render. A tap opens the case.
const TOLD = (c) => ({
  type: 'moderation', title: `تحديث على الشكوى ⁦${c.case_number}⁩`,
  body: 'لم يعد الحساب الذي قدّمت الشكوى بحقه متاحًا على المنصة، والشكوى ما زالت قائمة.',
  opens: 'complaint', target_type: null, target_id: c.id, actor_id: null, by_system: true,
});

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

const PHONES = Object.values(PH);
const MINE = 'SELECT id FROM accounts WHERE phone = ANY($1)';
const CASES = 'SELECT id FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)';
async function forget() {
  await inEtl(`DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE phone = ANY($1))`, [PHONES]);
  await inEtl(`DELETE FROM notifications WHERE account_id IN (${MINE})`, [PHONES]);
  await inEtl(`DELETE FROM complaint_timeline WHERE complaint_id IN (${CASES})`, [PHONES]);
  await inEtl('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [PHONES]);
  await inEtl(`DELETE FROM account_delete_codes WHERE account_id IN (${MINE})`, [PHONES]);
  await inEtl('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
}

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
});
// Every test starts from fresh accounts: a deletion is for good.
beforeEach(async () => {
  await forget();
  for (const k of ['complainant', 'respondent', 'other', 'left']) {
    id[k] = (await inEtl("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [PH[k]])).rows[0].id;
  }
});
after(async () => { try { if (db) await forget(); } finally { await db?.end(); await app?.end(); } });

/** A case filed through the register's door, by phone, on `client` (in its transaction, if one is open). */
const fileOn = async (client, from, against) => {
  const { rows: [r] } = await client.query(`SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
    p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
    p_against_phone => $2)`, [LOCAL(from), LOCAL(against)]);
  return (await client.query('SELECT id, case_number, against_id FROM complaints WHERE case_number = $1', [r.case_number])).rows[0];
};
const file = (from, against) => fileOn(db, from, against);
const NOTICE = 'type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id, actor_id, by_system';
const notices = async (who) => (await db.query(`SELECT ${NOTICE} FROM notifications WHERE account_id = $1 ORDER BY target_id NULLS FIRST, id`, [who])).rows;
const inboxes = async () => Number((await db.query(`SELECT count(*) AS n FROM notifications WHERE account_id IN (${MINE})`, [PHONES])).rows[0].n);
const clearInboxes = () => inEtl(`DELETE FROM notifications WHERE account_id IN (${MINE})`, [PHONES]);
/** What a case is: its status, its timeline, the account it names. A notice must move none of it. */
const cases = async (list) => (await db.query(
  `SELECT c.id, c.status::text AS status, c.against_id, c.updated_at, (SELECT count(*)::int FROM complaint_timeline t WHERE t.complaint_id = c.id) AS lines
     FROM complaints c WHERE c.id = ANY($1) ORDER BY c.id`, [list.map((c) => c.id)])).rows;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const CODE = "sha256('441'::bytea)";
/** The app's own door: a code in hand, the confirm. */
const deleteByConfirm = async (who) => {
  await db.query('DELETE FROM account_delete_codes WHERE account_id = $1', [who]);
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [who]);
  await asApp(who, `SELECT * FROM account_delete_confirm(${CODE})`);
  assert.ok((await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [who])).rows[0].deleted_at, 'the account was not deleted');
};
/** The definer itself, as the person, on `client` (what the confirm door runs). The caller opens and ends the transaction. */
const deletionOn = async (client, who) => {
  await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
  await client.query('SELECT account_delete($1)', [who]);
};
const deleteDirect = async (who) => {
  await db.query('BEGIN');
  try { await deletionOn(db, who); await db.query('COMMIT'); } catch (e) { await db.query('ROLLBACK'); throw e; }
};

describe('C1 the app\'s door: each open case against the leaver tells its complainant once', () => {
  test('two open cases told by value, the case as the target; a withdrawn case and a case against somebody else tell nobody; no case moves', async () => {
    const open = [await file(PH.complainant, PH.respondent), await file(PH.complainant, PH.respondent)].sort(byId);
    const closed = await file(PH.complainant, PH.respondent);
    assert.equal((await db.query('SELECT complaint_withdraw($1, $2) AS ok', [closed.case_number, LOCAL(PH.complainant)])).rows[0].ok, true);
    const elsewhere = await file(PH.complainant, PH.other);
    for (const c of [...open, closed]) assert.equal(c.against_id, id.respondent, 'the fixture: the case names the respondent');
    const before = await cases([...open, closed, elsewhere]);
    await clearInboxes();
    await deleteByConfirm(id.respondent);
    assert.deepEqual(await notices(id.complainant), open.map(TOLD), 'the complainant was not told once for each OPEN case against the leaver');
    assert.equal(await inboxes(), 2, 'somebody else was told');
    assert.deepEqual(await cases([...open, closed, elsewhere]), before, 'a case moved');
  });
});

describe('C2 who is not told', () => {
  test('a complainant with no account, a complainant who has left, and the leaver on a case against their own phone', async () => {
    const byNobody = await file(PH.nobody, PH.respondent);
    const byLeft = await file(PH.left, PH.respondent);
    const own = await file(PH.respondent, PH.respondent);
    for (const c of [byNobody, byLeft, own]) assert.equal(c.against_id, id.respondent, 'the fixture: the case names the respondent');
    await inEtl('SELECT account_delete($1)', [id.left]);
    await clearInboxes();
    await deleteByConfirm(id.respondent);
    assert.equal(await inboxes(), 0, 'a complainant with no account, one who has left, or the leaver was told');
  });

  test('in ETL mode the leaver\'s open cases tell nobody', async () => {
    await file(PH.complainant, PH.respondent);
    await clearInboxes();
    await inEtl('SELECT account_delete($1)', [id.respondent]);
    assert.equal((await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [id.respondent])).rows[0].deleted_at !== null, true);
    assert.equal(await inboxes(), 0, 'the loader told somebody');
  });

  test('a retry (the definer again, as the person) tells nobody twice', async () => {
    const c = await file(PH.complainant, PH.respondent);
    await clearInboxes();
    await deleteByConfirm(id.respondent);
    assert.deepEqual(await notices(id.complainant), [TOLD(c)]);
    await deleteDirect(id.respondent);
    assert.deepEqual(await notices(id.complainant), [TOLD(c)], 'the retry told the complainant again');
  });
});

describe('C3 the owner\'s choice: a complainant who leaves tells the account the case is against nothing', () => {
  test('the respondent\'s inbox stays empty and the case does not move', async () => {
    const c = await file(PH.complainant, PH.respondent);
    const before = await cases([c]);
    await clearInboxes();
    await deleteByConfirm(id.complainant);
    assert.deepEqual(await notices(id.respondent), [], 'the respondent was told that the complainant left');
    assert.equal(await inboxes(), 0);
    assert.deepEqual(await cases([c]), before, 'the case moved');
  });
});

// ======================================================================================================================================
// Each overlap is MADE and PROVEN: the second party is seen queued on a row lock (pg_locks, not granted) before the first finishes, so
// a pass is the order of the locks and not the timing. The timer does not hold the process open.
const settle = (promise, ms = 10000) => Promise.race([promise.then((r) => ({ ok: true, row: r }), (e) => ({ code: e.code })),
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
const pidOf = async (client) => (await client.query('SELECT pg_backend_pid() AS p')).rows[0].p;

describe('W the same moment: a filing against the leaver and the leaver\'s deletion', () => {
  test('W1 the deletion first: the filing waits at the account row, then names nobody; a phone with no account is filed at once', async () => {
    const del = await connect(); const filer = await connect(); const ctl = await connect();
    try {
      await clearInboxes();
      await del.query('BEGIN');
      await deletionOn(del, id.respondent);
      // The CONTROL: a case against a phone with no account takes nobody's row, so the open deletion does not hold it up.
      await ctl.query("SET lock_timeout = '2s'");
      assert.equal((await fileOn(ctl, PH.complainant, PH.nobody)).against_id, null);
      const pid = await pidOf(filer);
      const filing = fileOn(filer, PH.complainant, PH.respondent);
      assert.ok(await waitBlocked(pid), 'the filing did not wait for the open deletion');
      assert.deepEqual(await queuedOn(pid), ['accounts'], 'the filing waited somewhere other than at the account row');
      await del.query('COMMIT');
      const out = await settle(filing);
      assert.equal(out.ok, true, `the filing failed: ${JSON.stringify(out)}`);
      assert.equal(out.row.against_id, null, 'the case names an account that has gone');
      assert.equal(await inboxes(), 0, 'somebody was told');
    } finally { await del.end(); await filer.end(); await ctl.end(); }
  });

  test('W2 the filing first: the deletion waits at the account row, then tells the complainant of that case', async () => {
    const del = await connect(); const filer = await connect();
    try {
      await filer.query('BEGIN');
      const c = await fileOn(filer, PH.complainant, PH.respondent);
      assert.equal(c.against_id, id.respondent);
      await clearInboxes();
      const pid = await pidOf(del);
      const deletion = (async () => {
        await del.query('BEGIN'); await deletionOn(del, id.respondent); await del.query('COMMIT'); return null;
      })();
      assert.ok(await waitBlocked(pid), 'the deletion did not wait for the open filing');
      assert.deepEqual(await queuedOn(pid), ['accounts'], 'the deletion waited somewhere other than at the account row');
      await filer.query('COMMIT');
      const out = await settle(deletion);
      assert.equal(out.ok, true, `the deletion failed: ${JSON.stringify(out)}`);
      assert.deepEqual(await notices(id.complainant), [TOLD(c)], 'the complainant of the case filed first was not told');
    } finally { await del.end(); await filer.end(); }
  });

  test('W3 a deletion that rolls back: the filing waited, then named the account', async () => {
    const del = await connect(); const filer = await connect();
    try {
      await del.query('BEGIN');
      await deletionOn(del, id.respondent);
      const pid = await pidOf(filer);
      const filing = fileOn(filer, PH.complainant, PH.respondent);
      assert.ok(await waitBlocked(pid), 'the filing did not wait for the open deletion');
      await del.query('ROLLBACK');
      const out = await settle(filing);
      assert.equal(out.ok, true, `the filing failed: ${JSON.stringify(out)}`);
      assert.equal(out.row.against_id, id.respondent, 'the case does not name the account that stayed');
    } finally { await del.end(); await filer.end(); }
  });

  test('W4 while a filing holds the row: KEY SHARE and SHARE are granted at once, NO KEY UPDATE waits', async () => {
    const filer = await connect(); const probe = await connect();
    try {
      await filer.query('BEGIN');
      assert.equal((await fileOn(filer, PH.complainant, PH.respondent)).against_id, id.respondent);
      await probe.query("SET lock_timeout = '300ms'");
      for (const mode of ['KEY SHARE', 'SHARE']) {
        await probe.query('BEGIN');
        try {
          assert.equal((await probe.query(`SELECT 1 FROM accounts WHERE id = $1 FOR ${mode}`, [id.respondent])).rowCount, 1, `${mode} was refused`);
        } finally { await probe.query('ROLLBACK'); }
      }
      await probe.query('BEGIN');
      try {
        await assert.rejects(probe.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [id.respondent]), { code: '55P03' },
          'an account path did not wait: the filing holds no lock on the account row');
      } finally { await probe.query('ROLLBACK'); }
      await filer.query('COMMIT');
    } finally { await filer.end(); await probe.end(); }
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

describe('M two functions, each its last text with one counted insertion, and the file says nothing else', () => {
  // ---- the insertions, written here apart from the generator ------------------------------------------------------------------------
  const DELETE_BEFORE = '  -- 0398 (NOTIFY-ALL C): whoever this leaves mid-way is told';
  const deleteBlock = () => `  -- ${NUM} (NOTIFY-ALL item 12; the owner, 13 Nov 2026): each case against the leaver that is still open tells its complainant once,
  -- by the system, and a tap opens the case (0375). The complainant is the live account whose phone filed it (0373), never the
  -- leaver. The case does not move. A complainant who leaves tells the respondent nothing (the owner's choice: the register never
  -- says who complained). A case filed in the same moment waits at this account's row (complaint_register, ${NUM}): it is seen
  -- here, or it is filed after this commits, against nobody.
  INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
  SELECT a.id, 'moderation'::notification_type, 'تحديث على الشكوى ' || chr(8294) || c.case_number || chr(8297),
         'لم يعد الحساب الذي قدّمت الشكوى بحقه متاحًا على المنصة، والشكوى ما زالت قائمة.', true, 'complaint'::notification_place, c.id
    FROM complaints c
    JOIN complaint_statuses s ON s.status = c.status AND s.is_open
    JOIN accounts a ON a.phone = c.complainant_phone AND a.deleted_at IS NULL AND a.id <> p_account
   WHERE c.against_id = p_account
     AND NOT app_is_etl()
   ORDER BY c.id;

`;
  const REGISTER_BEFORE = '  INSERT INTO complaint_counters (reg_year, seq) VALUES (v_year, 1)\n';
  const registerBlock = () => `  -- ${NUM}: the account the case is against, its row FOR SHARE before it is read as live (the INSERT below names it): a deletion or a
  -- suspension of it still open is waited for, and what it decided is read. Before the year's counter: accounts first.
  PERFORM 1 FROM accounts WHERE phone = v_against AND deleted_at IS NULL FOR SHARE;

`;
  for (const [name, from, place, block] of [
    ['account_delete', '0435_an_account_that_leaves_voids_the_proposals_naming_it.sql', DELETE_BEFORE, deleteBlock],
    ['complaint_register', '0276_a_register_note_is_public_or_internal.sql', REGISTER_BEFORE, registerBlock],
  ]) {
    test(`${name}: the migration's body is ${from.slice(0, 4)}'s with the insertion; the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.equal(earlier?.file, from);
      assert.equal(occurrences(earlier.body, place), 1, `the place of the insertion is not in ${from.slice(0, 4)}'s body exactly once`);
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], earlier.body.replace(place, block() + place), `${FILE} is not ${from.slice(0, 4)}'s body plus the one insertion`);
      const last = lastDefinition(name, FILES);
      const { rows } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = \'public\'::regnamespace', [name]);
      assert.equal(rows.length, 1, `exactly one ${name} is installed`);
      assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
    });
  }

  test('the file defines the two functions and nothing else, and grants no more than was installed', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]),
      ['account_delete', 'complaint_register']);
    const top = sql.replace(/AS \$function\$[\s\S]*?\$function\$;/, 'AS <body>;').replace(/AS \$\$[\s\S]*?\$\$;/, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|COMMENT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT']);
  });

  test('the grants are as installed: definers of the owner, search_path = public; account_delete the owner\'s alone, complaint_register the app\'s', async () => {
    const grant = async (sig) => (await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig])).rows[0];
    const base = { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], worker: false, ro: false, public: false };
    assert.deepEqual(await grant('account_delete(uuid)'), { ...base, app: false });
    assert.deepEqual(await grant('complaint_register(text, text, complaint_category, text, text, text, bytea, text, text, text, inet)'), { ...base, app: true });
  });
});
