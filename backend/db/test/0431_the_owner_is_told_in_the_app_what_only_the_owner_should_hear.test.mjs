// منصة مقاولون — 0431 (batch F): the owner is told, in the app, the three things only the owner should hear about (the owner, 12 Nov
// 2026, first-hand: «Notify me in the app»). Every sweep here runs as the WORKER, the login that runs it.
//
//   C1  a complaint decided by a linked moderator because nobody else could (complaint_decide): ONE moderation notice to each marked
//       (is_platform), not-deleted account, never to the moderator who decided; it names the case and opens the complaints queue; the
//       event is done; a second sweep tells nobody again; the notice's push is queued.
//   C2  a case no unlinked moderator may decide: the worker may now run complaints_undecided_alert, and the sweep tells the owner the
//       same way; the rolling day still holds with the event done.
//   S   a suspension and its end by a moderator with a live link the person made (a complaint the person filed naming the moderator):
//       the owner is told, opening nothing; with no link nobody is told and the event is done all the same. No screen calls
//       account_suspend yet, so the caller is named here (the door, as the moderator).
//   N   nobody marked: every event is done and nobody is told.
//   L   a lease another claim holds is left alone until it lapses, and a row another transaction holds is skipped, not waited for.
//   G   the worker's alone (the app and the reporting role may not run it), a batch of 0 or NULL is refused, the worker may run
//       complaints_undecided_alert, and the index holds the three kinds while they wait.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = readdirSync(MIGRATIONS).find((f) => f.endsWith('_the_owner_is_told_in_the_app_what_only_the_owner_should_hear.sql'));

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665708';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;
const KINDS = ['account.moderated', 'complaint.decided_in_conflict', 'complaint.no_decider'];
const FSI = String.fromCodePoint(8294), PDI = String.fromCodePoint(8297);
const WORDS = {
  suspend: ['إيقاف حساب للمراجعة', 'أوقف أحد المشرفين حسابًا بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.'],
  unsuspend: ['رفع إيقاف للمراجعة', 'رفع أحد المشرفين الإيقاف عن حساب بينه وبين صاحبه صلة قائمة، كشكوى أو بلاغ أو محادثة. يُرجى مراجعة القرار.'],
  conflict: (c) => ['قرار في شكوى للمراجعة',
    `بُتّ في الشكوى رقم ${FSI}${c}${PDI} مع وجود صلة بين المشرف وأحد طرفيها، لعدم وجود مشرف آخر مؤهل. يُرجى مراجعة القرار.`],
  nobody: (c) => ['شكوى لا يبتّ فيها أحد', `لا يوجد مشرف بلا صلة بطرفي الشكوى رقم ${FSI}${c}${PDI} ليبتّ فيها. يُرجى متابعتها.`],
};

let db, app, worker;
let markedBefore = [];        // the accounts marked before this file: unmarked while it runs, marked again after
const sessionOf = new Map();

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await cleanup();
  // Who is marked is global, and so is the queue: unmark everybody for this file's run, and let the sweep take what earlier files
  // left waiting while NOBODY is marked (it tells nobody), so each test reads only the events it made.
  markedBefore = (await db.query('SELECT id FROM accounts WHERE is_platform')).rows.map((r) => r.id);
  await db.query('UPDATE accounts SET is_platform = false WHERE is_platform');
  // Bounded: a sweep that stopped marking what it took would answer forever, and this must fail rather than hang.
  for (let i = 0; i < 100 && (await sweep()) > 0; i++) { /* draining */ }
  assert.equal(await sweep(), 0, 'the queue does not drain: the sweep takes the same events again');
});
after(async () => {
  try {
    if (db) {
      await cleanup();
      await db.query('UPDATE accounts SET is_platform = true WHERE id = ANY($1::uuid[])', [markedBefore]);
    }
  } finally { await db?.end(); await app?.end(); await worker?.end(); }
});

async function cleanup() {
  const mine = `(SELECT id FROM accounts WHERE phone LIKE $1)`;
  const theirCases = `(SELECT id FROM complaints WHERE complainant_phone LIKE $1 OR against_phone LIKE $1)`;
  const like = [`${PREFIX}%`];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM outbox WHERE (event_type = 'account.moderated' AND aggregate_id IN (SELECT id::text FROM accounts WHERE phone LIKE $1))
                       OR (event_type IN ('complaint.decided_in_conflict', 'complaint.no_decider')
                           AND aggregate_id IN (SELECT id::text FROM complaints WHERE complainant_phone LIKE $1 OR against_phone LIKE $1))
                       OR (event_type = 'notification.created' AND payload->>'account' IN (SELECT id::text FROM accounts WHERE phone LIKE $1))`, like);
    await db.query(`DELETE FROM notifications WHERE account_id IN ${mine}`, like);
    await db.query(`DELETE FROM account_moderation WHERE account_id IN ${mine} OR by_id IN ${mine}`, like);
    await db.query(`DELETE FROM complaint_evidence WHERE complaint_id IN ${theirCases}`, like);
    await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${theirCases}`, like);
    await db.query(`DELETE FROM complaints WHERE id IN ${theirCases}`, like);
    await db.query('DELETE FROM accounts WHERE phone LIKE $1', like);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

const sweep = async (limit = 200) => Number((await worker.query('SELECT owner_alerts_sweep($1) AS n', [limit])).rows[0].n);
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.v;
/** An account of this file's; `platform` marks it the owner's. */
const mk = async (name, { platform = false } = {}) => {
  const p = phone();
  const id = (await db.query('INSERT INTO accounts (phone, name, is_canary, is_platform) VALUES ($1, $2, true, $3) RETURNING id',
    [p, name, platform])).rows[0].id;
  return { id, phone: p };
};
/** A moderator with a live elevation on a live session (0165's own fixture). */
const elevate = async ({ platform = false } = {}) => {
  const m = await mk('مشرف', { platform });
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [m.id]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [m.id])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [m.id, s]);
  sessionOf.set(m.id, s);
  return m;
};
/** `body` as the moderator, on their elevated session, committed. */
const asMod = async (m, body) => {
  await db.query('BEGIN');
  try {
    await db.query(`SELECT set_config('app.account_id', $1, true), set_config('app.role', 'moderator', true), set_config('app.session_id', $2, true)`,
      [m.id, sessionOf.get(m.id)]);
    const out = await body(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK').catch(() => {}); throw e; }
};
const suspend = (m, who) => asMod(m, () => db.query('SELECT account_suspend($1, $2, NULL)', [who, 'سلوك مخالف للشروط']));
const unsuspend = (m, who) => asMod(m, () => db.query('SELECT account_unsuspend($1, $2)', [who, 'انتهت المراجعة']));
/** A complaint filed under `complainant` naming `against` (phones; 0130's fixture), with its id. */
const fileAgainst = async (complainant, against) => {
  const { case_number } = (await db.query(
    `SELECT * FROM complaint_register($1, $2, $3::complaint_category, $4, $5, '', NULL::bytea, $6)`,
    ['مقدم', complainant, 'ad', 'موضوع الشكوى', 'تفاصيل كافية لوصف الشكوى المقدمة ضد الطرف الآخر.', against])).rows[0];
  return { case_number, id: await one('SELECT id AS v FROM complaints WHERE case_number = $1', [case_number]) };
};
/** The moderator's OWN act, a complaint they filed naming that number: it links them to the case's party (decision W). */
const tie = (m, targetPhone) => fileAgainst(m.phone, targetPhone);
/** The live moderators are global: keep only `keep`, and answer who was taken off so they are put back. */
const ownLiveSet = async (keep) => (await db.query(
  `UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL AND account_id <> ALL($1::uuid[]) RETURNING account_id`,
  [keep.map((k) => k.id)])).rows.map((r) => r.account_id);
const putBack = (ids) => db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1::uuid[])', [ids]);
const TITLES = [WORDS.suspend[0], WORDS.unsuspend[0], WORDS.conflict('')[0], WORDS.nobody('')[0]];
/** The owner alerts an inbox holds, in order: by their four titles, whatever type they were written with (a party's own complaint
 *  notices are moderation notices too, 0407, and are not these). */
const told = async (who) => (await db.query(
  `SELECT type::text, title, body, opens::text, target_type::text, target_id, actor_id, by_system
     FROM notifications WHERE account_id = $1 AND title = ANY($2::text[]) ORDER BY created_at, id`, [who.id, TITLES])).rows;
const event = async (kind, aggregate) => (await db.query(
  `SELECT id, status::text, done_at IS NOT NULL AS done FROM outbox WHERE event_type = $1 AND aggregate_id = $2 ORDER BY created_at`,
  [kind, String(aggregate)])).rows;
const notice = ([title, body], opens = null) =>
  ({ type: 'moderation', title, body, opens, target_type: null, target_id: null, actor_id: null, by_system: true });
const unmarkMine = () => db.query('UPDATE accounts SET is_platform = false WHERE phone LIKE $1', [`${PREFIX}%`]);

test('C1 a complaint decided in conflict tells each marked account once, never the moderator who decided, and opens the queue', async () => {
  const owner = await mk('المالك', { platform: true });
  const gone = await mk('مالك محذوف', { platform: true });
  await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone.id]);
  const plain = await mk('مستخدم');
  const m = await elevate({ platform: true });           // marked too: they are not told what they did themselves
  const against = await mk('المشكو منه');
  const c = await fileAgainst(phone(), against.phone);
  await tie(m, against.phone);
  const off = await ownLiveSet([m]);                      // every live moderator is linked: the deadlock permit lets m decide
  try {
    await asMod(m, () => db.query(`SELECT complaint_decide($1, 'inReview', 'underStudy')`, [c.case_number]));
  } finally { await putBack(off); }
  assert.deepEqual((await event('complaint.decided_in_conflict', c.id)).map((e) => e.status), ['pending'],
    'the decision did not write its event, so the sweep below would prove nothing');

  assert.ok((await sweep()) >= 1, 'the sweep took nothing');
  assert.deepEqual(await told(owner), [notice(WORDS.conflict(c.case_number), 'complaintQueue')]);
  assert.deepEqual(await told(m), [], 'the moderator who decided was told of their own decision');
  assert.deepEqual(await told(gone), [], 'a deleted account was told');
  assert.deepEqual(await told(plain), [], 'an unmarked account was told');
  assert.deepEqual((await event('complaint.decided_in_conflict', c.id)).map((e) => [e.status, e.done]), [['done', true]]);

  assert.equal(await sweep(), 0, 'a second sweep found something to take');
  assert.equal((await told(owner)).length, 1, 'the owner was told twice');
  const id = await one(`SELECT id AS v FROM notifications WHERE account_id = $1 AND title = $2`, [owner.id, WORDS.conflict('')[0]]);
  assert.equal(await one(`SELECT count(*)::int AS v FROM outbox WHERE event_type = 'notification.created' AND aggregate_id = $1`, [String(id)]), 1,
    'the notice\'s push was not queued');
  await unmarkMine();
});

test('C2 a case nobody may decide: the worker raises it, and the owner is told the same way, once a day', async () => {
  const owner = await mk('المالك', { platform: true });
  const m = await elevate();
  const against = await mk('المشكو منه');
  const c = await fileAgainst(phone(), against.phone);
  // The tie is a case of its own, and it is stuck too: its complainant is the one live moderator. So the owner hears of two.
  const t = await tie(m, against.phone);
  const off = await ownLiveSet([m]);
  const byBody = (xs) => [...xs].sort((a, b) => a.body.localeCompare(b.body));
  try {
    const raised = Number((await worker.query('SELECT complaints_undecided_alert() AS v')).rows[0].v);
    assert.equal(raised, 2, 'the worker did not raise exactly the two stuck cases');
    for (const x of [c, t]) assert.deepEqual((await event('complaint.no_decider', x.id)).map((e) => e.status), ['pending']);
    assert.equal(await sweep(), 2);
    assert.deepEqual(byBody(await told(owner)),
      byBody([notice(WORDS.nobody(c.case_number), 'complaintQueue'), notice(WORDS.nobody(t.case_number), 'complaintQueue')]));
    for (const x of [c, t]) assert.deepEqual((await event('complaint.no_decider', x.id)).map((e) => e.status), ['done']);
    // The rolling day reads the outbox by when it was written, whatever its status: done, it still holds.
    assert.equal(Number((await worker.query('SELECT complaints_undecided_alert() AS v')).rows[0].v), 0, 'a case was raised twice in a day');
    assert.equal((await event('complaint.no_decider', c.id)).length, 1);
    assert.equal(await sweep(), 0);
    assert.equal((await told(owner)).length, 2);
  } finally { await putBack(off); await unmarkMine(); }
});

test('S a suspension and its end with a live link tell the owner, opening nothing; with no link nobody is told', async () => {
  const owner = await mk('المالك', { platform: true });
  const m = await elevate({ platform: true });
  const linked = await mk('صاحب شكوى');
  await fileAgainst(linked.phone, m.phone);                 // the person's own complaint naming the moderator: a link THEY made
  const unlinked = await mk('بلا صلة');
  await suspend(m, linked.id);
  await suspend(m, unlinked.id);
  assert.deepEqual((await db.query(`SELECT account_id, conflicts FROM account_moderation WHERE by_id = $1 ORDER BY at`, [m.id])).rows
    .map((r) => [r.account_id === linked.id ? 'linked' : 'unlinked', r.conflicts]), [['linked', ['complaint']], ['unlinked', []]],
    'the fixture did not make one linked suspension and one plain one');

  assert.equal(await sweep(), 2, 'both events are taken, the plain one too');
  assert.deepEqual(await told(owner), [notice(WORDS.suspend)]);
  assert.deepEqual(await told(m), [], 'the moderator was told of their own suspension');
  assert.deepEqual((await event('account.moderated', unlinked.id)).map((e) => e.status), ['done'],
    'a suspension with no link was left waiting');

  await unsuspend(m, linked.id);
  assert.equal(await sweep(), 1);
  assert.deepEqual(await told(owner), [notice(WORDS.suspend), notice(WORDS.unsuspend)]);
  await unmarkMine();
});

test('N nobody marked: every event is done and nobody is told', async () => {
  await unmarkMine();
  assert.equal(await one('SELECT count(*)::int AS v FROM accounts WHERE is_platform'), 0);
  const m = await elevate();
  const linked = await mk('صاحب شكوى');
  await fileAgainst(linked.phone, m.phone);
  await suspend(m, linked.id);
  const since = await one('SELECT now() AS v');
  assert.equal(await sweep(), 1);
  assert.deepEqual((await event('account.moderated', linked.id)).map((e) => e.status), ['done']);
  assert.equal(await one(`SELECT count(*)::int AS v FROM notifications WHERE type = 'moderation' AND title = $1 AND created_at >= $2`,
    [WORDS.suspend[0], since]), 0, 'somebody was told with nobody marked');
});

test('L a lease another claim holds is left alone until it lapses; a row another transaction holds is skipped, not waited for', async () => {
  const owner = await mk('المالك', { platform: true });
  const m = await elevate();
  const linked = await mk('صاحب شكوى');
  await fileAgainst(linked.phone, m.phone);
  await suspend(m, linked.id);
  const [{ id }] = await event('account.moderated', linked.id);
  await db.query(`UPDATE outbox SET status = 'processing', locked_until = now() + interval '1 hour' WHERE id = $1`, [id]);
  assert.equal(await sweep(), 0, 'a leased event was taken');
  assert.deepEqual(await told(owner), []);
  await db.query(`UPDATE outbox SET locked_until = now() - interval '1 second' WHERE id = $1`, [id]);

  // Held by another transaction: the sweep goes on without it, inside a bound that a WAIT would break.
  const holder = new pg.Client({ connectionString: OWNER_URL });
  await holder.connect();
  try {
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM outbox WHERE id = $1 FOR UPDATE', [id]);
    await worker.query(`SET statement_timeout = '3s'`);
    try { assert.equal(await sweep(), 0, 'a held event was taken'); }
    finally { await worker.query('RESET statement_timeout'); }
    await holder.query('ROLLBACK');
  } finally { await holder.end(); }

  assert.equal(await sweep(), 1, 'the lapsed lease was not taken');
  assert.deepEqual(await told(owner), [notice(WORDS.suspend)]);
  await unmarkMine();
});

test('G the worker\'s alone; a batch of 0 or NULL is refused; the worker runs the undecided alert; the index holds the three kinds', async () => {
  const can = async (role, fn) => one(`SELECT has_function_privilege($1, $2, 'EXECUTE') AS v`, [role, fn]);
  assert.deepEqual(
    [await can('mokawlon_worker', 'owner_alerts_sweep(integer)'), await can('mokawlon_app', 'owner_alerts_sweep(integer)'),
     await can('mokawlon_ro', 'owner_alerts_sweep(integer)')], [true, false, false]);
  assert.deepEqual(
    [await can('mokawlon_worker', 'complaints_undecided_alert()'), await can('mokawlon_app', 'complaints_undecided_alert()'),
     await can('mokawlon_ro', 'complaints_undecided_alert()')], [true, false, false]);
  assert.equal(await one(`SELECT coalesce(bool_or(a.grantee = 0), false) AS v FROM pg_proc p, aclexplode(p.proacl) a
                           WHERE p.oid = 'owner_alerts_sweep(integer)'::regprocedure`), false, 'PUBLIC may run it');
  await assert.rejects(() => app.query('SELECT owner_alerts_sweep(1)'), (e) => e.code === '42501');
  for (const bad of [0, null]) {
    await assert.rejects(() => worker.query('SELECT owner_alerts_sweep($1)', [bad]), (e) => e.code === '22023', `a batch of ${bad}`);
  }
  const f = (await db.query(`SELECT p.prosecdef, p.provolatile, l.lanname, p.proconfig, pg_get_userbyid(p.proowner) AS owner
                               FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
                              WHERE p.oid = 'owner_alerts_sweep(integer)'::regprocedure`)).rows[0];
  assert.deepEqual(f, { prosecdef: true, provolatile: 'v', lanname: 'plpgsql', proconfig: ['search_path=public'], owner: 'mokawlon_owner' });
  const def = await one(`SELECT pg_get_indexdef('outbox_owner_alerts'::regclass) AS v`);
  assert.match(def, /ON public\.outbox USING btree \(run_after, id\) WHERE/);
  for (const k of KINDS) assert.ok(def.includes(`'${k}'::text`), `the index leaves out ${k}`);
  assert.match(def, /status = ANY \(ARRAY\['pending'::outbox_status, 'processing'::outbox_status\]\)/);
});
