// منصة مقاولون — 0479: a hire tells every other offer it was not picked, and tells the picked one where to talk.
// Every decision is made through the door as the customer makes it (the app role, signed in), a re-filing through the
// contractor's, the sweep run as the worker runs it, and each receiver's inbox read by value.
//
//   H  one hire and everyone it reaches, each told ONCE in their own words: the winner (opening the chat, which is marked told),
//      three rivals (a confirmed visit and a proposed one end and are said; a declined one stays history, and that rival was
//      invited too), an invitee who never quoted, an invitee who saved the project, a rival who saved it, a saver with no quote,
//      a saver whose quote was refused before (0472's); nothing to a quote refused before, a withdrawn one, or the customer; the
//      winner's own visit kept.
//   L  the mark: a hire's rivals carry lost_to_hire_at, a single «رفض» does not, and says it closed the quote (0510); a marked quote is
//      not re-filed (0485), and keeps its mark through an un-hire; one the customer moves back to pending and one an owner's
//      UPDATE approves lose it (it goes with the state); the
//      CHECK refuses it written alone on a quote that is not rejected; the app role reads it on its own quote, never writes it.
//   B  a project with blank details is «هذا المشروع» in each of the three lines, and long details are cut at a word.
//   S  ten minutes on, 0477's sweep says nothing of the chat the hire opened, while a chat the same customer opened without a
//      hire is told (the control).
//   E  a hire loaded by the ETL marks nothing and tells no invitee; the same hire through the customer's door does both.
//   R  the door is still the app's alone after the replace; the three trigger functions are nobody's.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const TAG = `q479-${process.pid}-`;
const NAME = 'سالم العتيبي', FIRST = 'سالم';   // 0521: the customer is named to a contractor by his FIRST name, in words with no verb for it
// Under 40 characters, so notice_cut (0454's own suite) leaves it whole and the expected lines can say it literally.
const DETAILS = 'بناء ملحق خارجي من غرفتين ودورة مياه';
const P = 'مشروع "بناء ملحق خارجي من غرفتين ودورة مياه"';
let db, app, worker, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const asWorker = async (sql, params = []) => {
  await worker.query('BEGIN');
  try { await worker.query("SELECT set_config('app.role','system',true)"); const r = await worker.query(sql, params); await worker.query('COMMIT'); return r; }
  catch (e) { await worker.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE scope = 'contact_notice' AND key IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await worker?.end(); });

/** An account; a contractor also gets the profile a quote needs. No phone: the tag is its legacy key. */
const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const project = async (customer, details = DETAILS) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`, details])).rows[0].id;
const quote = async (who, req, price = 10000) => (await db.query(
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', $3) RETURNING id`,
  [req, who, price])).rows[0].id;
const invite = (req, who) => db.query('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $2)', [req, who]);
const save = (req, who) => db.query('INSERT INTO saved_requests (account_id, request_id) VALUES ($1, $2)', [who, req]);
const quiet = (ids) => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);
const decide = (who, id, status) => asApp(who, 'SELECT application_decide($1, $2::application_status)', [id, status]);
/** Everything `who` was told, oldest first: [type, title, body, target_type, target_id, actor_id, by_system]. */
const inbox = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, target_type::text AS tt, target_id::text AS tid, actor_id::text AS actor, by_system
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows
  .map((r) => [r.type, r.title, r.body, r.tt, r.tid, r.actor, r.by_system]);
/** [status, turned out by a hire?] of a quote. */
const mark = async (id) => {
  const r = (await db.query('SELECT status::text AS s, lost_to_hire_at IS NOT NULL AS lost FROM applications WHERE id = $1', [id])).rows[0];
  return [r.s, r.lost];
};
/** The worker's sweep, `mins` minutes from now, run to exhaustion as the worker runs it (other suites' threads may come first). */
async function sweep(mins) {
  for (let i = 0; i < 1000; i++) {
    const k = Number((await asWorker('SELECT conversation_opened_sweep(200, now() + make_interval(mins => $1::int)) AS n', [mins])).rows[0].n);
    if (k === 0) return;
  }
  assert.fail('the sweep never ran dry');
}
const leads = async (who) => (await db.query(
  "SELECT title FROM notifications WHERE account_id = $1 AND type = 'contactRequest'", [who])).rows.map((r) => r.title);

describe('0479 a hire tells every other offer it was not picked', () => {
  test('H: one hire, and everyone it reaches told once, in their own words', async () => {
    const customer = await mk(NAME, false);
    const who = {};
    for (const k of ['winner', 'rival', 'rival2', 'rival3', 'refused', 'refusedSaver', 'gone', 'invitee', 'inviteeSaver', 'saver']) {
      who[k] = await mk(`مقاول ${k}`);
    }
    const req = await project(customer);
    const q = {};
    for (const k of ['winner', 'rival', 'rival2', 'rival3', 'refused', 'refusedSaver', 'gone']) {
      q[k] = await quote(who[k], req, k === 'winner' ? 42000 : 10000);
    }
    await db.query("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [q.gone]);
    await db.query("UPDATE applications SET status = 'rejected', decided_at = now() - interval '3 days' WHERE id = ANY($1)",
      [[q.refused, q.refusedSaver]]);
    // Visits: confirmed on the rival's quote and on the winner's, proposed on rival3's, declined on rival2's.
    const visit = (ids, status) => db.query(`UPDATE applications SET visit_at = now() + interval '2 days',
      visit_status = $2::visit_status, visit_proposed_by = $3 WHERE id = ANY($1)`, [ids, status, customer]);
    await visit([q.rival, q.winner], 'confirmed'); await visit([q.rival3], 'proposed'); await visit([q.rival2], 'declined');
    // rival2 was invited too, and quoted: told as a rival, once.
    await invite(req, who.invitee); await invite(req, who.inviteeSaver); await invite(req, who.rival2);
    for (const k of ['rival', 'inviteeSaver', 'saver', 'refusedSaver']) await save(req, who[k]);
    await quiet([customer, ...Object.values(who)]);

    await decide(customer, q.winner, 'approved');

    const chat = (await db.query(
      `SELECT id::text AS id, opened_told_at FROM conversations
        WHERE party_low = least($1::uuid, $2::uuid) AND party_high = greatest($1::uuid, $2::uuid) AND request_id = $3`,
      [customer, who.winner, req])).rows;
    assert.equal(chat.length, 1, 'the hire opened no chat about the project');
    assert.notEqual(chat[0].opened_told_at, null, 'the hire\'s chat is left for 0477 to announce a second time');
    assert.deepEqual(await inbox(who.winner),
      [['applicationUpdate', 'تم قبول عرضك', `تم قبول عرضك على ${P} من قبل ${FIRST}، ابدأ المراسلة الآن`, 'chat', chat[0].id, customer, false]]);
    assert.deepEqual(await inbox(who.rival), [['applicationUpdate', 'لم يتم اختيار عرضك',
      `تم اختيار عرض آخر ل${P} من قبل ${FIRST} وأُلغيت المعاينة، شكرًا لك على عرضك`, 'request', req, customer, false]],
      'the rival who saved the project and held a visit: one notice, the visit said in it');
    assert.deepEqual(await inbox(who.rival2), [['applicationUpdate', 'لم يتم اختيار عرضك',
      `تم اختيار عرض آخر ل${P} من قبل ${FIRST}، شكرًا لك على عرضك`, 'request', req, customer, false]],
      'the invited rival with a declined visit: one notice, the rival\'s, and no visit in it');
    assert.deepEqual(await inbox(who.rival3), [['applicationUpdate', 'لم يتم اختيار عرضك',
      `تم اختيار عرض آخر ل${P} من قبل ${FIRST} وأُلغيت المعاينة، شكرًا لك على عرضك`, 'request', req, customer, false]],
      'a proposed visit ends and is said, as a confirmed one');
    const invited = ['requestUpdate', 'تم اختيار مقاول للمشروع',
      `تم اختيار مقاول من قبل ${FIRST} ل${P} الذي دُعيت إليه، ولم يعد يستقبل عروضًا`, 'request', req, customer, false];
    assert.deepEqual(await inbox(who.invitee), [invited]);
    assert.deepEqual(await inbox(who.inviteeSaver), [invited], 'the invitee who saved the project: one notice, the invitation\'s');
    const savedGone = ['requestUpdate', 'مشروع محفوظ لم يعد متاحًا', `المشروع "${DETAILS}" الذي حفظته لم يعد معروضًا.`, 'request', req, null, true];
    assert.deepEqual(await inbox(who.saver), [savedGone], 'CONTROL: 0472 still tells a saver with no quote');
    assert.deepEqual(await inbox(who.refusedSaver), [savedGone], 'a saver whose quote was refused before the hire is not told by it, so 0472 tells them');
    for (const k of ['refused', 'gone']) assert.deepEqual(await inbox(who[k]), [], `${k} was told something`);
    assert.deepEqual(await inbox(customer), [], 'the customer was told of their own hire');

    // The rows: [status, turned out, visit, its moment kept].
    const rows = Object.fromEntries((await db.query(
      `SELECT id::text AS id, status::text AS s, lost_to_hire_at IS NOT NULL AS lost, visit_status::text AS v, visit_at IS NOT NULL AS at
         FROM applications WHERE request_id = $1`, [req])).rows.map((r) => [r.id, [r.s, r.lost, r.v, r.at]]));
    assert.deepEqual(rows[q.winner], ['approved', false, 'confirmed', true], 'the winner\'s own visit ended, or the winner is marked');
    assert.deepEqual(rows[q.rival], ['rejected', true, 'none', true], 'the turned-out rival kept a live visit, or lost its moment');
    assert.deepEqual(rows[q.rival3], ['rejected', true, 'none', true], 'a proposed visit outlived its turned-out quote');
    assert.deepEqual(rows[q.rival2], ['rejected', true, 'declined', true], 'a declined visit is history, not a live one to end');
    assert.deepEqual(rows[q.refused], ['rejected', false, 'none', false], 'a quote refused before the hire is marked as turned out by it');
    assert.deepEqual(rows[q.gone], ['withdrawn', false, 'none', false]);
  });

  test('L: a single «رفض» says the quote is closed (0510) and leaves no mark; a marked quote is not re-filed (0485); moving back clears it; the CHECK; the app reads it, never writes it', async () => {
    const customer = await mk(NAME, false), a = await mk('مقاول أ'), b = await mk('مقاول ب'), c = await mk('مقاول ج');
    const req = await project(customer);
    const qa = await quote(a, req), qb = await quote(b, req), qc = await quote(c, req);
    await quiet([customer, a, b, c]);
    // Refused on its own: Firebase's words, and since 0510 (the owner, 23 Nov 2026) that the quote is closed with it; no mark.
    await decide(customer, qc, 'rejected');
    assert.deepEqual(await inbox(c), [['applicationUpdate', 'لم يتم قبول عرضك',
      `اعتذار من ${FIRST} عن عرضك على هذا الطلب، وأُغلق العرض، فلا يمكن تعديله أو إرسال عرض آخر على هذا الطلب`, 'request', req, customer, false]]);
    assert.deepEqual(await mark(qc), ['rejected', false]);
    // The hire turns b out; c, refused already, is left as it was.
    await decide(customer, qa, 'approved');
    assert.deepEqual([await mark(qb), await mark(qc)], [['rejected', true], ['rejected', false]]);
    assert.equal((await inbox(c)).length, 1, 'a quote refused before the hire was told again by it');
    // The un-hire reopens the project and moves nobody else: the mark stays with the quote it describes.
    await decide(customer, qa, 'pending');
    assert.deepEqual(await mark(qb), ['rejected', true]);
    // b cannot file again (0485, the owner, 18 Nov 2026: a quote another was picked over stays closed), and keeps its mark.
    assert.deepEqual(await refusal(() => asApp(b, 'SELECT application_requote($1)', [qb])),
      { code: '23514', constraint: 'quote_not_picked' });
    assert.deepEqual(await mark(qb), ['rejected', true]);
    // The customer brings b back themselves: unmarked. Hired again, b turned out again.
    await decide(customer, qb, 'pending');
    assert.deepEqual(await mark(qb), ['pending', false]);
    await decide(customer, qa, 'approved');
    assert.deepEqual(await mark(qb), ['rejected', true]);
    // And a path that is neither door (0040's own test writes the status as the owner): the mark still goes with the state.
    await decide(customer, qa, 'pending');
    await db.query("UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1", [qb]);
    assert.deepEqual(await mark(qb), ['approved', false]);
    // The CHECK: the mark belongs to a rejected quote alone.
    assert.deepEqual(await refusal(() => db.query('UPDATE applications SET lost_to_hire_at = now() WHERE id = $1', [qb])),
      { code: '23514', constraint: 'applications_lost_to_hire_rejected' });
    // The app role: its quotes' readers read it (core reads as this role); nobody writes it there.
    assert.deepEqual((await asApp(c, 'SELECT lost_to_hire_at FROM applications WHERE id = $1', [qc])).rows, [{ lost_to_hire_at: null }]);
    assert.equal((await refusal(() => asApp(c, 'UPDATE applications SET lost_to_hire_at = now() WHERE id = $1', [qc])))?.code, '42501',
      'the app role can stamp its own quote as turned out');
  });

  test('B: blank details are «هذا المشروع», and long ones are cut at a word, in each of the three lines', async () => {
    // 56 characters: past 40, notice_cut keeps the words up to the 39th and marks the cut (0454's rule, by hand).
    for (const [details, place] of [['', 'هذا المشروع'],
      ['بناء ملحق خارجي من غرفتين ودورة مياه مع تمديدات الكهرباء', 'مشروع "بناء ملحق خارجي من غرفتين ودورة مياه مع…"']]) {
      const customer = await mk(NAME, false), w = await mk('مقاول'), r = await mk('مقاول آخر'), inv = await mk('مقاول مدعو');
      const req = await project(customer, details);
      const qw = await quote(w, req); await quote(r, req); await invite(req, inv);
      await quiet([customer, w, r, inv]);
      await decide(customer, qw, 'approved');
      assert.deepEqual((await inbox(w)).map((x) => x[2]), [`تم قبول عرضك على ${place} من قبل ${FIRST}، ابدأ المراسلة الآن`]);
      assert.deepEqual((await inbox(r)).map((x) => x[2]), [`تم اختيار عرض آخر ل${place} من قبل ${FIRST}، شكرًا لك على عرضك`]);
      assert.deepEqual((await inbox(inv)).map((x) => x[2]), [`تم اختيار مقاول من قبل ${FIRST} ل${place} الذي دُعيت إليه، ولم يعد يستقبل عروضًا`]);
    }
  });

  test('S: ten minutes on, 0477 says nothing of the chat the hire opened; a chat the customer opened alike without a hire is told', async () => {
    const customer = await mk(NAME, false), w = await mk('مقاول'), other = await mk('مقاول آخر');
    const req = await project(customer);
    const qw = await quote(w, req);
    await quiet([customer, w, other]);
    await decide(customer, qw, 'approved');
    // CONTROL: the same opener opens a chat with another contractor, by account, and nobody writes in it.
    await asApp(customer, 'SELECT conversation_open($1, $2, NULL, NULL, NULL)', [other, '']);
    await sweep(11);
    assert.deepEqual(await leads(w), [], 'the hired contractor was told «تواصل جديد» of the hire\'s own chat');
    assert.deepEqual(await leads(other), ['تواصل جديد'], 'CONTROL: the sweep did not run, or tells nobody, so the arm above is vacuous');
  });

  test('E: a hire loaded by the ETL marks nothing and tells no invitee; the same hire through the customer\'s door does both', async () => {
    for (const etl of [true, false]) {
      const customer = await mk(NAME, false), w = await mk('مقاول'), r = await mk('مقاول آخر'), inv = await mk('مقاول مدعو');
      const req = await project(customer);
      const qw = await quote(w, req), qr = await quote(r, req); await invite(req, inv);
      await quiet([customer, w, r, inv]);
      if (etl) await inEtl("SELECT application_decide($1, 'approved')", [qw]); else await decide(customer, qw, 'approved');
      assert.deepEqual(await mark(qw), ['approved', false], 'the decision did not land, so the arms below measure nothing');
      assert.deepEqual([await mark(qr), (await inbox(inv)).length], etl ? [['pending', false], 0] : [['rejected', true], 1],
        etl ? 'a loaded hire stamped its rival or told an invitee' : 'CONTROL: the customer\'s hire marks and tells');
    }
  });

  test('R: the door is still the app\'s alone after the replace; the three trigger functions are nobody\'s', async () => {
    const { rows } = await db.query(
      `SELECT proname, has_function_privilege('mokawlon_app', oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', oid, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', oid, 'EXECUTE') AS ro
         FROM pg_proc WHERE proname = ANY($1) ORDER BY proname`,
      [['application_decide', 'trg_application_approval', 'trg_applications_lost_to_hire_follows', 'trg_saved_project_tells_savers']]);
    assert.deepEqual(rows, [
      { proname: 'application_decide', app: true, worker: false, ro: false },
      { proname: 'trg_application_approval', app: false, worker: false, ro: false },
      { proname: 'trg_applications_lost_to_hire_follows', app: false, worker: false, ro: false },
      { proname: 'trg_saved_project_tells_savers', app: false, worker: false, ro: false },
    ]);
  });
});
