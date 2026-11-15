// منصة مقاولون — 0455: a chat push quotes its message whole: past 120 code points it is cut at a word, with «…» (0454's
// notice_cut), where it was cut at the 120th code point wherever it fell, then «...».
//
//   C  the push, built the way production builds it: the message sent through message_send as the app role with a session,
//      the push answered by push_message_job as the worker (app.role = system), to a device filed by a live sign-in (0294).
//      Each text is built so that its answer is known by construction, not by running the rule: a cut back to the last whole
//      word, a word ending exactly at 120, exactly 120, one long word, a separator left hanging, a short message, a picture.
//   P  the pin: push_message_job cuts nothing with left, substr or substring; it quotes the message through notice_cut, once.
//   M  the file: push_message_job is 0294's statement with one counted change (0301's method, file against file), written here
//      apart from the migration; the installed text is the last migration's; the file holds that statement and its grants and
//      nothing else; grants and settings as installed.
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
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_chat_push_quotes_its_message_cut_at_a_word.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q455-${process.pid}-`;
let db, app, worker, n = 0;
const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM outbox WHERE aggregate = 'message' AND (payload->>'sender')::uuid IN (${mine})`);
    await db.query(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL); worker = await connect(WORKER_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
/** A device filed by a live sign-in (0294): push_message_job pushes only where one lives. */
const device = async (who) => {
  const fam = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '90 days') RETURNING family_id`, [who])).rows[0].family_id;
  // A token is 20 to 400 characters (0160).
  await db.query("INSERT INTO push_tokens (token, account_id, platform, family_id, legacy) VALUES ($1, $2, 'android', $3, false)",
    [`${TAG}device-${String(++n).padStart(12, '0')}`, who, fam]);
};
const open = async (who, other) => (await asApp(who, 'SELECT conversation_open($1) AS id', [other])).rows[0].id;
const send = async (who, conv, text, image = null) => (await asApp(who, 'SELECT id FROM message_send($1, $2, $3)', [conv, text, image])).rows[0].id;
const job = async (msg) => (await asWorker('SELECT * FROM push_message_job($1)', [msg])).rows;

// ---- the texts, each answer known by construction ---------------------------------------------------------------------------------
const pts = (s) => [...s].length;
const leftCut = (s, k) => [...s].slice(0, k).join('');
const W = 'سلام', UNIT = `${W} `;              // 4 code points, and 5 with its space
const HEAD = UNIT.repeat(23);                 // 115 code points, the 115th a space
const LONG = 'عليكمورحمةالله';                 // 14 code points with no space: the 116th to the 129th
const T = {
  back:  `${HEAD}${LONG} نهاية`,               // the 120th code point is inside LONG: back to the space at 115
  atN:   `${HEAD}سلامة نهاية`,                 // a word ending exactly at the 120th, a space at the 121st
  exact: `${HEAD}سلامة`,                       // exactly 120
  sep:   `${HEAD}${W}، نهاية`,                 // a word and its comma end at the 120th: the comma left hanging goes
  word:  'ك'.repeat(300),                      // one long word
  short: 'السلام عليكم، متى نبدأ؟',
};
const WANT = {
  back:  `${UNIT.repeat(22)}${W}…`,            // the 114 code points before that space, then the mark
  atN:   `${HEAD}سلامة…`,                      // all 120, then the mark
  exact: T.exact,                              // unchanged, with no mark
  sep:   `${HEAD}${W}…`,                       // the 119 before the comma: the comma and nothing else gone, then the mark
  word:  `${'ك'.repeat(120)}…`,                // the hard cut: no whole word keeps 60
  short: T.short,
};

describe('the texts are what they say', () => {
  test('lengths in code points, and where 120 falls', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(T).map(([k, s]) => [k, pts(s)])), { back: 135, atN: 126, exact: 120, sep: 126, word: 300, short: 23 });
    assert.equal(pts(HEAD), 115);
    assert.equal([...T.back][114], ' ');
    assert.ok(![...T.back].slice(115, 121).includes(' '), 'the 116th to the 121st of back are one word');
    assert.equal([...T.atN][119], 'ة'); assert.equal([...T.atN][120], ' ');
    assert.equal([...T.sep][119], '،'); assert.equal([...T.sep][120], ' ');
  });
  test('what is wanted: a prefix of the text, nothing hanging, the mark; 121 at most; and NOT the old cut where the old cut a word', () => {
    for (const k of ['back', 'atN', 'sep', 'word']) {
      assert.ok(WANT[k].endsWith('…'), k);
      assert.ok(T[k].startsWith(WANT[k].slice(0, -1)), `${k}: not a prefix of its text`);
      assert.ok(pts(WANT[k]) <= 121, k);
      assert.ok(!/[\s،,؛;:\-–—(\[«]…$/.test(WANT[k]), `${k}: something hangs before the mark`);
    }
    assert.equal(pts(WANT.back), 115); assert.equal(pts(WANT.atN), 121); assert.equal(pts(WANT.sep), 120); assert.equal(pts(WANT.word), 121);
    const old = (s) => `${leftCut(s, 120)}...`;
    assert.equal(old(T.back), `${HEAD}عليكم...`, 'the old cut stopped inside a word');
    assert.notEqual(old(T.back), WANT.back);
  });
});

describe('C the push: the message sent through its door, the push answered by the worker', () => {
  test('each text: the push quotes it whole up to 120, and past 120 cut at a word with «…»; the title is the sender, the target the chat', async () => {
    const sender = await mk('مرسل الرسائل'), to = await mk('مستلم');
    await device(to);
    const conv = await open(sender, to);
    for (const [k, text] of Object.entries(T)) {
      const msg = await send(sender, conv, text);
      const rows = await job(msg);
      assert.equal(rows.length, 1, `${k}: one device, one push`);
      const [r] = rows;
      assert.deepEqual({ body: r.body, title: r.title, recipient: r.recipient, actor: r.actor, target_type: r.target_type, target_id: r.target_id },
        { body: WANT[k], title: 'مرسل الرسائل', recipient: to, actor: sender, target_type: 'chat', target_id: conv }, k);
    }
  });

  test('a picture with no words is the glyph, as before', async () => {
    const sender = await mk('مرسل الصورة'), to = await mk('مستلم الصورة');
    await device(to);
    const conv = await open(sender, to);
    // The loader's picture path (the API sends NULL until J-3), as 0273's test sends it.
    const pic = await send(sender, conv, '', 'https://firebasestorage.googleapis.com/x.webp');
    assert.equal((await job(pic))[0].body, '📷 صورة');
  });
});

describe('P the pin: the push cuts through notice_cut alone', () => {
  test('push_message_job has no left, substr or substring, and quotes the message through notice_cut once', async () => {
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'push_message_job' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    const code = rows[0].prosrc.replace(/--[^\n]*/g, '');
    assert.deepEqual(code.match(/\b(left|substr|substring)\s*\(/gi) ?? [], []);
    assert.equal(code.split('notice_cut(m.text, 120)').length - 1, 1);
    assert.ok(!code.includes("'...'"), 'a «...» is still in it');
  });
});

describe('M the file: push_message_job is its last migration\'s statement with one counted change, and the file says nothing else', () => {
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
  // The change, written here apart from the migration.
  const FROM = "CASE WHEN length(m.text) > 120 THEN left(m.text, 120) || '...' ELSE m.text END";
  const TO = 'notice_cut(m.text, 120)';

  test('the body is 0294\'s with the one change; the database holds the last migration\'s', async () => {
    assert.ok(FILE, 'the migration is not found by its name');
    const earlier = lastDefinition('push_message_job', FILES.filter((f) => f < FILE));
    assert.ok(earlier, 'no earlier definition of push_message_job');
    assert.match(earlier.file, /^0294_/);
    assert.equal(earlier.body.split(FROM).length - 1, 1, `the old cut is not in ${earlier.file}'s body once`);
    const mine = bodies(FILE, 'push_message_job');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], earlier.body.split(FROM).join(TO), `${FILE} is not ${earlier.file}'s body with the one change: the restatement changed something else`);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'push_message_job' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1, 'exactly one push_message_job is installed');
    assert.equal(rows[0].prosrc, lastDefinition('push_message_job', FILES).body, 'the installed text is not the last migration\'s');
  });

  test('the file restates push_message_job and its grants, and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['push_message_job']);
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT']);
  });

  test('grants and settings as installed: a definer of the owner, search_path = public, volatile; the worker alone executes it', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config, p.provolatile AS vol,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'push_message_job(uuid)'::regprocedure`);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], vol: 'v', app: false, worker: true, ro: false, public: false });
  });
});
