// منصة مقاولون — 0442: a chat says when the other party has deleted their account (the owner, 13 Nov 2026, first-hand: «just in the
// chat write this account does not exist»). `chat_threads` and `chat_threads_open` carry `gone_low` / `gone_high`.
//
//   V1  by value, as the app reads it: the leaver is the HIGH party of one thread and the LOW party of another, so both columns are
//       read; false before the deletion (made through the app's own door, account_delete_confirm), true after, from either side;
//       the name and picture stay 0210's blanks, and the caller's own side stays false.
//   V2  not gone: a live account with no name, a suspended account. A block still closes the open view, and the base view still says
//       gone behind it.
//   V3  the shape: the two columns are the views' last, boolean, in that order; the open view has the base view's columns; both keep
//       security_invoker and their grants (the matrix read before this migration was applied: app all four, ro SELECT, worker none).
//   M   the file: each view is 0436's statement, the base view with the ONE insertion; nothing else in the file; no later migration
//       restates either view.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by name, not number: a migration renumbered to make room keeps its test.
const find = (re) => readdirSync(MIGRATIONS).find((f) => re.test(f));
const FILE = find(/^\d{4}_a_chat_says_when_the_other_party_has_left\.sql$/);
const BEFORE = find(/^\d{4}_a_chat_belongs_to_the_listing_it_was_opened_from\.sql$/);

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
// The prefix is this file's alone: no other test's sweep (`LIKE '<prefix>%'`) reaches it.
const PREFIX = '+9665705';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

let db, app;
before(async () => {
  assert.ok(FILE && BEFORE, 'a migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

async function cleanup() {
  const mine = '(SELECT id FROM accounts WHERE phone LIKE $1)';
  const like = [`${PREFIX}%`];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM blocks WHERE blocker_id IN ${mine} OR blocked_id IN ${mine}`, like);
    await db.query(`DELETE FROM notifications WHERE account_id IN ${mine}`, like);
    await db.query(`DELETE FROM conversations WHERE party_low IN ${mine} OR party_high IN ${mine}`, like);
    await db.query(`DELETE FROM account_delete_codes WHERE account_id IN ${mine}`, like);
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
const mk = async (name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
/** The app's general thread between two people, opened through its door. */
const open = async (who, other) => (await asApp(who, "SELECT conversation_open($1, '', NULL, NULL, NULL) AS id", [other])).rows[0].id;
const CODE = "sha256('442'::bytea)";
/** The app's own door: a code in hand, the confirm (what DELETE /me runs). */
const deleteByConfirm = async (who) => {
  await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at) VALUES ($1, ${CODE}, now() + interval '5 minutes')`, [who]);
  await asApp(who, `SELECT * FROM account_delete_confirm(${CODE})`);
  assert.ok((await db.query('SELECT deleted_at FROM accounts WHERE id = $1', [who])).rows[0].deleted_at, 'the account was not deleted');
};
/** What the reader reads about a thread through `rel`: both sides' flags, names and pictures. */
const seen = async (who, rel, id) => (await asApp(who,
  `SELECT gone_low, gone_high, name_low, name_high, image_low, image_high FROM ${rel} WHERE id = $1`, [id])).rows;

describe('V1 by value, as the app reads it', () => {
  test('the leaver is HIGH in one thread and LOW in another: false before, true after, from either side, through both views', async () => {
    const x = await mk('سامر'), g = await mk('مغادر'), y = await mk('يوسف');
    const high = await open(x, g), low = await open(y, g);
    const pair = async (id) => (await db.query('SELECT party_low, party_high FROM conversations WHERE id = $1', [id])).rows[0];
    assert.deepEqual(await pair(high), { party_low: x, party_high: g }, 'g is the HIGH party of (x, g): account ids are uuidv7');
    assert.deepEqual(await pair(low), { party_low: g, party_high: y }, 'g is the LOW party of (g, y)');
    for (const rel of ['chat_threads', 'chat_threads_open']) {
      assert.deepEqual(await seen(x, rel, high), [{ gone_low: false, gone_high: false, name_low: 'سامر', name_high: 'مغادر', image_low: '', image_high: '' }], `${rel}, before`);
      assert.deepEqual(await seen(y, rel, low), [{ gone_low: false, gone_high: false, name_low: 'مغادر', name_high: 'يوسف', image_low: '', image_high: '' }], `${rel}, before`);
    }
    await deleteByConfirm(g);
    for (const rel of ['chat_threads', 'chat_threads_open']) {
      assert.deepEqual(await seen(x, rel, high), [{ gone_low: false, gone_high: true, name_low: 'سامر', name_high: '', image_low: '', image_high: '' }], `${rel}: g was HIGH`);
      assert.deepEqual(await seen(y, rel, low), [{ gone_low: true, gone_high: false, name_low: '', name_high: 'يوسف', image_low: '', image_high: '' }], `${rel}: g was LOW`);
    }
  });
});

describe('V2 not gone, and a block', () => {
  test('a live account with no name and a suspended account are not gone; a block closes the open view and the base view still says gone', async () => {
    const x = await mk('سامر'), nameless = await mk(''), held = await mk('موقوف'), g = await mk('مغادر');
    const t1 = await open(x, nameless), t2 = await open(x, held), t3 = await open(x, g);
    const flags = async (id) => (await asApp(x, 'SELECT gone_low, gone_high FROM chat_threads_open WHERE id = $1', [id])).rows;
    assert.deepEqual(await flags(t1), [{ gone_low: false, gone_high: false }], "'' alone is not gone");
    await db.query("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [held]);
    try { assert.deepEqual(await flags(t2), [{ gone_low: false, gone_high: false }], 'a suspended account is not gone'); }
    finally { await db.query('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [held]); }
    await deleteByConfirm(g);
    await asApp(x, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [x, g]);   // x's own block (trg_blocks_own)
    assert.deepEqual(await flags(t3), [], 'a block closes the open view');
    const base = (await asApp(x, 'SELECT gone_low OR gone_high AS gone FROM chat_threads WHERE id = $1', [t3])).rows;
    assert.deepEqual(base, [{ gone: true }], 'the base view still reads the thread, and it says gone');
  });
});

describe('V3 the shape', () => {
  test('the two columns follow the advert, boolean, in order; the open view has the base view\'s columns; security_invoker and the grants are kept', async () => {
    const cols = async (rel) => (await db.query(
      `SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS type FROM pg_attribute a
        WHERE a.attrelid = $1::regclass AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`, [rel])).rows;
    const base = await cols('chat_threads');
    // Where 0442 appended them: right after the advert. 0447 appends its own after them (its test pins those).
    const at = base.findIndex((c) => c.attname === 'advert_kind');
    assert.deepEqual(base.slice(at, at + 4), [{ attname: 'advert_kind', type: 'text' }, { attname: 'advert_id', type: 'uuid' },
      { attname: 'gone_low', type: 'boolean' }, { attname: 'gone_high', type: 'boolean' }]);
    assert.deepEqual(await cols('chat_threads_open'), base, 'the open view takes up every column of the base view');
    const opts = (await db.query("SELECT relname, reloptions FROM pg_class WHERE relname IN ('chat_threads', 'chat_threads_open') ORDER BY relname")).rows;
    assert.deepEqual(opts, [{ relname: 'chat_threads', reloptions: ['security_invoker=true'] }, { relname: 'chat_threads_open', reloptions: ['security_invoker=true'] }]);
    const privs = (await db.query(
      `SELECT r.rolname AS role, v.rel, has_table_privilege(r.rolname, v.rel, 'SELECT') AS s, has_table_privilege(r.rolname, v.rel, 'INSERT') AS i,
              has_table_privilege(r.rolname, v.rel, 'UPDATE') AS u, has_table_privilege(r.rolname, v.rel, 'DELETE') AS d
         FROM (VALUES ('chat_threads'), ('chat_threads_open')) v(rel)
        CROSS JOIN (VALUES ('mokawlon_app'), ('mokawlon_ro'), ('mokawlon_worker')) r(rolname) ORDER BY 2, 1`)).rows;
    const row = (role, rel, s, i, u, d) => ({ role, rel, s, i, u, d });
    assert.deepEqual(privs, [
      row('mokawlon_app', 'chat_threads', true, true, true, true), row('mokawlon_ro', 'chat_threads', true, false, false, false),
      row('mokawlon_worker', 'chat_threads', false, false, false, false),
      row('mokawlon_app', 'chat_threads_open', true, true, true, true), row('mokawlon_ro', 'chat_threads_open', true, false, false, false),
      row('mokawlon_worker', 'chat_threads_open', false, false, false, false),
    ], 'the grants as they were before this migration');
  });
});

describe('M the file', () => {
  const statement = (sql, head) => {
    const i = sql.indexOf(head); assert.ok(i >= 0, `${head} is not in the file`);
    assert.equal(sql.indexOf(head, i + 1), -1, `${head} is in the file twice`);
    return sql.slice(i, sql.indexOf(';\n', i) + 2);
  };
  const BASE = 'CREATE OR REPLACE VIEW chat_threads WITH', OPEN = 'CREATE OR REPLACE VIEW chat_threads_open WITH';
  test('each view is 0436\'s statement: the open view unchanged, the base view with the ONE insertion; nothing else in the file; only 0447 restates them later', () => {
    const now = readFileSync(join(MIGRATIONS, FILE), 'utf8'), was = readFileSync(join(MIGRATIONS, BEFORE), 'utf8');
    const AFTER = '         c.advert_kind, c.advert_id\n';
    assert.equal(statement(was, BASE).split(AFTER).length, 2, 'the insertion point is in 0436\'s statement once');
    const expected = statement(was, BASE).replace(AFTER, `         c.advert_kind, c.advert_id,
         -- 0442: that party deleted their account. Blank alone is not gone: a live account can have no name.
         lo.deleted_at IS NOT NULL AS gone_low,
         hi.deleted_at IS NOT NULL AS gone_high
`);
    assert.equal(statement(now, BASE), expected);
    assert.equal(statement(now, OPEN), statement(was, OPEN));
    const code = now.split('\n').filter((l) => !l.startsWith('--')).join('\n').trim();
    assert.equal(code, `${statement(now, BASE)}${statement(now, OPEN)}`.trim(), 'the file is the two statements and its comments');
    const later = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.*\.sql$/.test(f) && f > FILE)
      .filter((f) => /VIEW\s+chat_threads(_open)?\b/.test(readFileSync(join(MIGRATIONS, f), 'utf8')));
    // 0447 (a chat closes with its listing) appends two columns to both, and its own test holds its statements to this file's with
    // that one insertion. Any other restatement means this test pins the wrong text.
    assert.deepEqual(later.map((f) => f.slice(5)), ['a_chat_closes_with_its_listing.sql'], 'a later migration restates a view: this test pins the wrong text');
  });
});
