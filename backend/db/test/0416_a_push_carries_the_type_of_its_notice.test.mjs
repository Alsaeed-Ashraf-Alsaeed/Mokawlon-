// منصة مقاولون — 0416 (P1): a push carries the TYPE of its notice again, as the Firebase sender's did.
//
// The app reads the push's `data.type` while it is open: the mute switch it honours and the deal strip a deal push refreshes. `push_job`
// (0374) never answered the type, so the worker could not send it and every push read as `system`. This file holds what 0416 did.
//   P1  push_job answers the notice's own type, for EVERY value of notification_type, on every device row; and nothing else moved.
//   P2  the facts: the result columns, in order; a security definer of the owner, callable by the worker alone; refused to the app.
//   P3  0374's statement with the two COUNTED changes (0301's method, file against file), and the installed text is the last word.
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
const FILE = FILES.find((f) => f.endsWith('_a_push_carries_the_type_of_its_notice.sql'));

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665704';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;

// ---- the counted changes: [from, to] — each `from` is in 0374's statement exactly once. Written here apart from the generator. --------------
const P1 = [
  ['               target_type notification_target, target_id uuid, opens notification_place)\n',
   '               target_type notification_target, target_id uuid, opens notification_place, type notification_type)\n'],
  ['  RETURN QUERY\n  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id, n.opens\n',
   "  -- 0416 (P1): and the notice's type, which the push carries in its data (the app's mute and its deal-strip refresh read it).\n"
   + '  RETURN QUERY\n  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id, n.opens, n.type\n'],
];
// The columns the worker reads, in order: 0374's ten, then the type.
// 0537 added `application_id uuid` after the type: the installed result is 0416's eleven, then the offer's id.
const RESULT = 'TABLE(recipient uuid, actor uuid, by_system boolean, token text, platform device_platform, title text, body text, '
  + 'target_type notification_target, target_id uuid, opens notification_place, type notification_type, application_id uuid)';

// ---- reading the migrations ---------------------------------------------------------------------------------------------------------
/** `file`'s statement making push_job: from `CREATE [OR REPLACE] FUNCTION [public.]push_job(` to the end of its body, inclusive. */
const statements = (file) => {
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const out = [];
  for (const m of sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?push_job\(/gm)) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    assert.ok(open, `${file}: no body found after push_job(`);
    const start = m.index + open.index + open[0].length;
    const end = sql.indexOf(open[1], start);
    assert.ok(end > start, `${file}: the body of push_job is not closed`);
    out.push({ statement: sql.slice(m.index, end + open[1].length), body: sql.slice(start, end) });
  }
  return out;
};
const lastDefinition = (files) => {
  for (const f of [...files].reverse()) { const found = statements(f); if (found.length) return { file: f, ...found.at(-1) }; }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;
const apply = (text, subs) => {
  let out = text;
  for (const [from, to] of subs) {
    assert.equal(occurrences(out, from), 1, `«${from.slice(0, 70)}» is in 0374's statement ${occurrences(out, from)} time(s), the list says 1`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, text, 'the changes changed nothing');
  return out;
};

let db, app, worker;
/** Everything this file made, as the loader (a hard delete is the ETL's alone): the queue's events for its notices, then its accounts. */
async function cleanup() {
  const mine = '(SELECT id FROM accounts WHERE phone LIKE $1)';
  const like = [`${PREFIX}%`];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM outbox WHERE aggregate = 'notification' AND aggregate_id IN (SELECT id::text FROM notifications WHERE account_id IN ${mine})`, like);
    await db.query('DELETE FROM accounts WHERE phone LIKE $1', like);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.deepEqual([(await app.query('SELECT current_user AS u')).rows[0].u, (await worker.query('SELECT current_user AS u')).rows[0].u], ['mokawlon_app', 'mokawlon_worker']);
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

/** An account with `devices` phones filed through a live sign-in (0294: the job answers only where a sign-in lives). */
async function reader(devices) {
  const id = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'قارئ', true) RETURNING id", [phone()])).rows[0].id;
  const family = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING family_id`, [id])).rows[0].family_id;
  for (let i = 0; i < devices; i++) {
    await db.query("INSERT INTO push_tokens (token, account_id, platform, legacy, family_id) VALUES ($1, $2, $3, false, $4)",
      [`p1-type-token-${process.pid}-${id}-${i}`, id, i % 2 ? 'ios' : 'android', family]);
  }
  return id;
}
/** What the worker's job answers for one notification, as the worker. */
async function job(notification) {
  return (await worker.query('SELECT token, type::text AS type, title FROM push_job($1) ORDER BY token', [notification])).rows;
}
const TYPES = async () => (await db.query('SELECT unnest(enum_range(NULL::notification_type))::text AS v')).rows.map((r) => r.v);

// ======================================================================================================================================
describe('P1 the job answers the notice\'s own type', () => {
  test('for EVERY value of notification_type, on every device row: the set the app reads is the set the database has', async () => {
    const types = await TYPES();
    assert.ok(types.length >= 18 && types.includes('dealProposed') && types.includes('newMessage') && types.includes('moderation'), types.join(','));
    const who = await reader(2);
    for (const type of types) {
      const n = (await db.query(`INSERT INTO notifications (account_id, type, title, by_system, target_type, target_id)
        VALUES ($1, $2::notification_type, $3, true, 'property', uuidv7()) RETURNING id`, [who, type, `نوع ${type}`])).rows[0].id;
      const rows = await job(n);
      assert.equal(rows.length, 2, `${type}: one row per device`);
      assert.deepEqual(rows.map((r) => [r.type, r.title]), [[type, `نوع ${type}`], [type, `نوع ${type}`]], type);
    }
  });

  test('nothing else moved: the same rows for the same reasons — a read notice and an account with no device answer nothing', async () => {
    const who = await reader(1), none = await reader(0);
    const put = async (account, read = false) => (await db.query(`INSERT INTO notifications (account_id, type, title, by_system, opens, read)
      VALUES ($1, 'requestUpdate', 'تحديث', true, 'myRequests', $2) RETURNING id`, [account, read])).rows[0].id;
    assert.deepEqual((await job(await put(who))).map((r) => r.type), ['requestUpdate']);
    assert.deepEqual(await job(await put(who, true)), []);
    assert.deepEqual(await job(await put(none)), []);
    const { rows: [full] } = await worker.query('SELECT * FROM push_job($1)', [await put(who)]);
    // 0537 added the offer's id as the last column; the first eleven are 0416's and are pinned as they were.
    assert.deepEqual(Object.keys(full), ['recipient', 'actor', 'by_system', 'token', 'platform', 'title', 'body', 'target_type', 'target_id', 'opens', 'type', 'application_id']);
    assert.deepEqual([full.recipient, full.by_system, full.opens, full.type], [who, true, 'myRequests', 'requestUpdate']);
  });
});

// ======================================================================================================================================
describe('P2 the facts', () => {
  test('the result columns, in order: 0374\'s ten, then the type, then (0537) the offer', async () => {
    const { rows: [r] } = await db.query("SELECT pg_get_function_result('push_job(uuid)'::regprocedure) AS v");
    assert.equal(r.v, RESULT);
  });

  test('a security definer of the owner with search_path = public, callable by the worker alone; the app is refused', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'push_job(uuid)'::regprocedure`);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: true, ro: false, public: false });
    await assert.rejects(() => app.query('SELECT * FROM push_job(gen_random_uuid())'), (e) => e.code === '42501');
  });
});

// ======================================================================================================================================
describe('P3 0374\'s statement with the counted changes, and the installed text is the migrations\' last word', () => {
  test('the migration makes push_job and nothing else, after dropping the old one', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['push_job']);
    assert.ok(sql.indexOf('DROP FUNCTION push_job(uuid);') >= 0 && sql.indexOf('DROP FUNCTION push_job(uuid);') < sql.indexOf('CREATE FUNCTION push_job('));
    assert.match(sql, /\nREVOKE ALL ON FUNCTION push_job\(uuid\) FROM PUBLIC, mokawlon_app, mokawlon_ro;\nGRANT EXECUTE ON FUNCTION push_job\(uuid\) TO mokawlon_worker;\n$/);
  });

  test('push_job: the migration\'s statement is 0374\'s with the changes; the database holds the last migration\'s body', async () => {
    const earlier = lastDefinition(FILES.filter((f) => f < FILE));
    assert.ok(earlier, 'push_job has no earlier definition in the migrations');
    assert.equal(earlier.file, '0374_a_notice_about_no_one_row_still_opens_a_page.sql');
    const mine = statements(FILE);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].statement, apply(earlier.statement, P1), `${FILE} is not ${earlier.file}'s statement plus the listed changes — the restatement changed something else`);
    const last = lastDefinition(FILES);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'push_job' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1, 'exactly one push_job is installed');
    assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
  });
});
