// منصة مقاولون — 0537 (offrw C, R1): a push about an OFFER carries the offer's id, so a tap on it opens the offers list at that offer.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// `push_job` (0416) answered the type, the place and the target, but not the offer a notice is about, so a tap on the push in the
// phone's tray opened the offers list at its top while the inbox row (0512's `notifications.application_id`) opened it at the offer.
// This file holds what 0537 did. Every expectation is written here from the rule, never read back from the migration.
//   A1  push_job answers `application_id` for a notice written by a REAL offer door (a price round, as the app role, signed in, NOT in
//       ETL mode: the receiver's own `notifications` row is read), on every device row, for each kind of round that tells the other side.
//   A2  push_job answers NULL for a notice that names no offer (a project notice, a notice about no row); and nothing else moved: a read
//       notice and an account with no device answer nothing, the other columns are what they were, the columns are in this order.
//   A2b a notice the SYSTEM writes about an offer (a block's, no actor) is answered exactly like an actor-written one (fix round 1, NIT-2).
//   A3  the facts: the result columns, in order; a security definer of the owner, callable by the worker alone; refused to the app.
//   A4  0416's statement with the THREE counted changes (0301's method, file against file), and the installed text is the last word.
//   A5  the column's own comment says what is true now (fix round 1, LOW-1): the push carries the id, and «Not a payload» is gone.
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
const FILE = FILES.find((f) => f.endsWith('_a_push_about_an_offer_carries_the_offers_id.sql'));
const PREVIOUS = '0416_a_push_carries_the_type_of_its_notice.sql';

const TAG = `p537-${process.pid}-`;
let n = 0;

// ---- the counted changes: [from, to] — each `from` is in 0416's statement exactly once. Written here apart from the generator. --------------
const A4 = [
  ['opens notification_place, type notification_type)\n',
   'opens notification_place, type notification_type, application_id uuid)\n'],
  ['  RETURN QUERY\n  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id, n.opens, n.type\n',
   '  -- 0537 (R1): and the offer the notice is about (NULL for every notice that names none), which the push carries in its data.\n'
   + '  RETURN QUERY\n  SELECT n.account_id, n.actor_id, n.by_system, t.token, t.platform, n.title, n.body, n.target_type, n.target_id, n.opens, n.type, n.application_id\n'],
];
// The columns the worker reads, in order: 0416's eleven, then the offer.
const RESULT = 'TABLE(recipient uuid, actor uuid, by_system boolean, token text, platform device_platform, title text, body text, '
  + 'target_type notification_target, target_id uuid, opens notification_place, type notification_type, application_id uuid)';
const KEYS = ['recipient', 'actor', 'by_system', 'token', 'platform', 'title', 'body', 'target_type', 'target_id', 'opens', 'type', 'application_id'];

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
    assert.equal(occurrences(out, from), 1, `«${from.slice(0, 70)}» is in ${PREVIOUS}'s statement ${occurrences(out, from)} time(s), the list says 1`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, text, 'the changes changed nothing');
  return out;
};

// ---- the database ------------------------------------------------------------------------------------------------------------------
let db, app, worker;
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One door as the app role, signed in, in a transaction of its own: as production calls it (never in ETL mode). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
/** Everything this file made, as the loader (a hard delete is the ETL's alone): the queue's events for its notices, then its rows. */
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE aggregate = 'notification' AND aggregate_id IN (SELECT id::text FROM notifications WHERE account_id IN (${mine}))`,
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.deepEqual([(await app.query('SELECT current_user AS u')).rows[0].u, (await worker.query('SELECT current_user AS u')).rows[0].u], ['mokawlon_app', 'mokawlon_worker']);
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
/** `devices` phones filed for `account` through a live sign-in (0294: the job answers only where a sign-in lives). */
async function giveDevices(account, devices) {
  const family = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING family_id`, [account])).rows[0].family_id;
  for (let i = 0; i < devices; i++) {
    await db.query('INSERT INTO push_tokens (token, account_id, platform, legacy, family_id) VALUES ($1, $2, $3, false, $4)',
      [`a537-token-${process.pid}-${account}-${i}`, account, i % 2 ? 'ios' : 'android', family]);
  }
}
/** A customer and a contractor, each with `devices` phones, an open project, and the contractor's pending offer at 200000. */
async function talk(devices = 1) {
  const customer = await mk('سالم الحربي', false), contractor = await mk('مؤسسة البناء الحديث');
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 200000) RETURNING id`, [req, contractor])).rows[0].id;
  await giveDevices(customer, devices); await giveDevices(contractor, devices);
  return { customer, contractor, req, q };
}
/** The price-round door, as the app calls it. */
const DOOR = 'SELECT application_round($1, $2::round_kind, $3, $4, $5, NULL, NULL, NULL) AS n';
const round = (who, q, kind, price = 0, note = '') => asApp(who, DOOR, [q, kind, price, 0, note]).then((r) => r.rows[0].n);
/** The receiver's newest notice, as its own row says. */
const newest = async (who) => (await db.query(
  'SELECT id, type::text AS type, target_type::text AS target_type, target_id, application_id, title FROM notifications WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1', [who])).rows[0];
/** What the worker's job answers for one notification, as the worker. */
const job = async (notification) => (await worker.query(
  'SELECT token, type::text AS type, target_type::text AS target_type, target_id, opens::text AS opens, application_id, title FROM push_job($1) ORDER BY token', [notification])).rows;

// ======================================================================================================================================
describe('A1 the job answers the offer a REAL offer door\'s notice names', () => {
  test('a price round, through the door as production calls it: the receiver\'s notice names the offer, and the job answers the same id on every device', async () => {
    const t = await talk(2);
    // The customer counters: the contractor is told.
    assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي'), 'countered');
    const toContractor = await newest(t.contractor);
    assert.equal(toContractor.application_id, t.q, 'the door wrote a notice that names no offer: the test would prove nothing');
    assert.deepEqual([toContractor.type, toContractor.target_type, toContractor.target_id], ['applicationUpdate', 'request', t.req]);
    let rows = await job(toContractor.id);
    assert.equal(rows.length, 2, 'one row per device');
    assert.deepEqual(rows.map((r) => r.application_id), [t.q, t.q]);
    // The contractor counters back: the customer is told, and the job answers the offer for the CUSTOMER's notice too.
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم'), 'countered');
    const toCustomer = await newest(t.customer);
    assert.equal(toCustomer.application_id, t.q);
    rows = await job(toCustomer.id);
    assert.deepEqual(rows.map((r) => [r.title, r.application_id]), [[toCustomer.title, t.q], [toCustomer.title, t.q]]);
  });

  test('the answer and the decline, each a different notice of the same door: the job answers the offer each names, and two offers are told apart', async () => {
    const a = await talk(1), b = await talk(1);
    assert.notEqual(a.q, b.q);
    assert.equal(await round(a.contractor, a.q, 'counter', 150000, 'سعر'), 'countered');
    assert.equal(await round(a.customer, a.q, 'accepted', 0, 'موافق'), 'agreed');
    const accepted = await newest(a.contractor);
    assert.equal(accepted.title, 'تم قبول العرض المقابل');
    assert.deepEqual((await job(accepted.id)).map((r) => r.application_id), [a.q]);

    assert.equal(await round(b.contractor, b.q, 'counter', 210000, 'ارتفعت الأسعار'), 'countered');
    assert.equal(await round(b.customer, b.q, 'declined', 0, 'لا'), 'declined');
    const declined = await newest(b.contractor);
    assert.equal(declined.title, 'تم رفض العرض المقابل');
    assert.deepEqual((await job(declined.id)).map((r) => r.application_id), [b.q], 'the OTHER talk\'s offer, not the first one\'s');
  });
});

// ======================================================================================================================================
describe('A2 the job answers NULL where the notice names no offer, and nothing else moved', () => {
  test('a notice about a project (and one about no row): the job answers NULL, with the place and the target it always did', async () => {
    const t = await talk(1);
    const project = (await db.query(`INSERT INTO notifications (account_id, type, title, by_system, target_type, target_id)
      VALUES ($1, 'requestUpdate', 'تحديث مشروعك', true, 'request', $2) RETURNING id`, [t.customer, t.req])).rows[0].id;
    const rows = await job(project);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows, [{ token: rows[0].token, type: 'requestUpdate', target_type: 'request', target_id: t.req, opens: null, application_id: null, title: 'تحديث مشروعك' }]);
    const place = (await db.query(`INSERT INTO notifications (account_id, type, title, by_system, opens)
      VALUES ($1, 'requestUpdate', 'تحديث', true, 'myRequests') RETURNING id`, [t.customer])).rows[0].id;
    const [row] = await job(place);
    assert.equal(row.application_id, null, 'a place names no offer');
    assert.equal(row.opens, 'myRequests', 'the place is still what the job answers');
  });

  test('a read notice and an account with no device answer nothing; the columns are these, in this order, and the other values are the notice\'s', async () => {
    const t = await talk(1), none = await mk('بلا جهاز', false);
    const put = async (account, read = false) => (await db.query(`INSERT INTO notifications (account_id, type, title, by_system, opens, read)
      VALUES ($1, 'requestUpdate', 'تحديث', true, 'myRequests', $2) RETURNING id`, [account, read])).rows[0].id;
    assert.equal((await job(await put(t.customer))).length, 1);
    assert.deepEqual(await job(await put(t.customer, true)), []);
    assert.deepEqual(await job(await put(none)), []);
    const { rows: [full] } = await worker.query('SELECT * FROM push_job($1)', [await put(t.customer)]);
    assert.deepEqual(Object.keys(full), KEYS);
    assert.deepEqual([full.recipient, full.by_system, full.opens, full.type, full.application_id], [t.customer, true, 'myRequests', 'requestUpdate', null]);
  });
});

// ======================================================================================================================================
describe('A2b a notice the SYSTEM writes about an offer is answered like an actor-written one', () => {
  /** A block as the app writes it: the blocker's own INSERT, so `trg_blocks_tell` writes the notices (never ETL mode). */
  const block = (who, whom) => asApp(who, 'INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1)', [whom]);
  const noticesOf = async (who) => (await db.query(
    'SELECT id, title, application_id, actor_id, by_system FROM notifications WHERE account_id = $1 ORDER BY id', [who])).rows;

  test('a customer blocks a contractor with a pending offer: the contractor\'s notice and the customer\'s own both name the offer, have no actor, and push_job answers it', async () => {
    const t = await talk(1);
    await block(t.customer, t.contractor);
    for (const who of [t.contractor, t.customer]) {
      const rows = await noticesOf(who);
      assert.equal(rows.length, 1, 'one notice');
      assert.deepEqual([rows[0].application_id, rows[0].actor_id, rows[0].by_system], [t.q, null, true], 'the block\'s notice is the system\'s, about the offer');
      assert.deepEqual((await job(rows[0].id)).map((r) => r.application_id), [t.q], 'push_job answers the offer of a notice with no actor');
    }
  });

  test('a contractor blocks a customer whose project he has an offer on: the offer is withdrawn and the customer\'s system notice names it; push_job answers it', async () => {
    const t = await talk(1);
    await block(t.contractor, t.customer);
    const rows = await noticesOf(t.customer);
    // Two notices reach the blocked customer: the withdrawal of the offer (about it) and the anonymous «تم حظرك» (about none).
    assert.equal(rows.length, 2, rows.map((r) => r.title).join(' | '));
    const withdrawn = rows.filter((r) => r.title === 'تم سحب أحد العروض'), anonymous = rows.filter((r) => r.title === 'تم حظرك');
    assert.deepEqual([withdrawn.length, anonymous.length], [1, 1]);
    assert.deepEqual([withdrawn[0].application_id, withdrawn[0].actor_id, withdrawn[0].by_system], [t.q, null, true]);
    assert.deepEqual((await job(withdrawn[0].id)).map((r) => r.application_id), [t.q]);
    // And the system notice that names no offer still answers NULL beside it.
    assert.deepEqual([anonymous[0].application_id, anonymous[0].actor_id, anonymous[0].by_system], [null, null, true]);
    assert.deepEqual((await job(anonymous[0].id)).map((r) => r.application_id), [null]);
  });
});

// ======================================================================================================================================
describe('A3 the facts', () => {
  test('the result columns, in order: 0416\'s eleven, then the offer', async () => {
    const { rows: [r] } = await db.query("SELECT pg_get_function_result('push_job(uuid)'::regprocedure) AS v");
    assert.equal(r.v, RESULT);
  });

  test('a security definer of the owner with search_path = public, callable by the worker alone; the app is refused; one function of that name', async () => {
    const { rows: [r] } = await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'push_job(uuid)'::regprocedure`);
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: true, ro: false, public: false });
    assert.equal((await db.query("SELECT count(*)::int AS c FROM pg_proc WHERE proname = 'push_job'")).rows[0].c, 1);
    await assert.rejects(() => app.query('SELECT * FROM push_job(gen_random_uuid())'), (e) => e.code === '42501');
  });
});

// ======================================================================================================================================
describe('A4 0416\'s statement with the counted changes, and the installed text is the migrations\' last word', () => {
  test('the migration makes push_job and nothing else, after dropping the old one, and restates the grant', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['push_job']);
    assert.ok(sql.indexOf('DROP FUNCTION push_job(uuid);') >= 0 && sql.indexOf('DROP FUNCTION push_job(uuid);') < sql.indexOf('CREATE FUNCTION push_job('));
    // The grant is restated as 0416 has it, directly after the function; the column's comment (A5) is the migration's last statement.
    assert.ok(sql.includes('END $$;\nREVOKE ALL ON FUNCTION push_job(uuid) FROM PUBLIC, mokawlon_app, mokawlon_ro;\nGRANT EXECUTE ON FUNCTION push_job(uuid) TO mokawlon_worker;\n\nCOMMENT ON COLUMN notifications.application_id IS\n'));
    assert.equal(occurrences(sql, 'COMMENT ON '), 1, 'one comment, and it is the column\'s');
    assert.match(sql, /\nCOMMENT ON COLUMN notifications\.application_id IS\n  '[^']*';\n$/);
  });

  test('push_job: the migration\'s statement is 0416\'s with the changes; the database holds the last migration\'s body', async () => {
    const earlier = lastDefinition(FILES.filter((f) => f < FILE));
    assert.ok(earlier, 'push_job has no earlier definition in the migrations');
    assert.equal(earlier.file, PREVIOUS);
    const mineStatements = statements(FILE);
    assert.equal(mineStatements.length, 1);
    assert.equal(mineStatements[0].statement, apply(earlier.statement, A4), `${FILE} is not ${earlier.file}'s statement plus the listed changes — the restatement changed something else`);
    const last = lastDefinition(FILES);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'push_job' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1, 'exactly one push_job is installed');
    assert.equal(rows[0].prosrc, last.body, `the installed text is not the last migration's (${last.file})`);
  });
});

// ======================================================================================================================================
describe('A5 the column\'s own comment says what is true now', () => {
  const comment = async () => (await db.query(
    "SELECT col_description('notifications'::regclass, a.attnum) AS c FROM pg_attribute a WHERE a.attrelid = 'notifications'::regclass AND a.attname = 'application_id'")).rows[0].c;

  test('the push carries the id and says so; 0512\'s «Not a payload» is gone; what stayed true stays', async () => {
    const c = await comment();
    assert.ok(c, 'the column has a comment');
    // Gone: 0512's last sentence, which 0537 made false.
    assert.equal(c.includes('Not a payload'), false);
    assert.equal(c.includes('the push opens the notifications page, and the page opens the offer'), false);
    // Said now: the push carries it as `applicationId`, for the receiver's tap, and it is the id of an offer the receiver is a party to.
    assert.ok(c.includes('also carried in the data of the push as applicationId'), c);
    assert.ok(c.includes('a tap on the push opens the offers list at that offer'), c);
    assert.ok(c.includes('the id of an offer the receiver is a party to'), c);
    // Kept: the true parts of 0512's text.
    for (const kept of ['0512: the offer (applications.id) a notice about an offer is about', 'NULL for every other notice', 'target_id stays the PROJECT',
      'Written only by the definer that writes the notice', 'no foreign key and no index', 'read with the row, never searched by']) {
      assert.ok(c.includes(kept), `the comment lost «${kept}»`);
    }
  });

  test('the database holds the migration\'s own sentence', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const m = /\nCOMMENT ON COLUMN notifications\.application_id IS\n  '([^']*)';\n$/.exec(sql);
    assert.ok(m, 'the migration ends with the column\'s comment');
    assert.equal(await comment(), m[1]);
  });
});
