// منصة مقاولون — 0352: a closed complaint takes no moderator's decision.
//
// `complaint_decide` asked whether the status asked for is a moderator's and never what the case's status is now.
// A move to an open status kept `closed_at`, so 0131's guard, which refuses only `closed_at` going to NULL outside a
// تظلم, never fired: a case the complainant withdrew came back «قيد المعالجة» with its closure date still set, and
// one another moderator had closed was closed again with a different answer (rev22's O-1, measured on the phone
// lane's device). This drives each closed status through the call core makes, as the app login with an elevated
// moderator, and reads the row and the timeline before and after; then the two paths that must still work: the
// same decision sent twice, and a case reopened by its complainant's تظلم.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = 'o1-0352-';
const YEAR = 2103;   // a register year no other test writes
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(6200 + n).padStart(8, '0');
let db, app, moderator, session;

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await etl(async () => {
    await db.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE reg_year = $1)', [YEAR]);
    await db.query('DELETE FROM complaints WHERE reg_year = $1', [YEAR]);
    await db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}

/** One open complaint, filed a day ago and due in four; returns its case number. */
async function load(seq) {
  return etl(async () => (await db.query(
    `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details,
                             source_digest, registered_at, due_at, status)
     VALUES ($1, $2, 'مشتكٍ للاختبار', $3, 'ad', 'شكوى للاختبار', 'تفاصيل الشكوى للاختبار',
             sha256(convert_to($4, 'UTF8')), now() - interval '1 day', now() + interval '4 days', 'inReview')
     RETURNING case_number`,
    [YEAR, seq, phone(seq), `${TAG}${seq}`])).rows[0].case_number);
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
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
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

async function asModerator(work) {
  await app.query('BEGIN');
  try {
    await app.query(
      "SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [moderator, session]);
    const out = await work(); await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
/** The call core's `decideComplaint` makes. */
const decide = (n, status, action, note = null) => asModerator(() => app.query(
  'SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)', [n, status, action, note]));
/** Everything a decision could change on the row, and the timeline's length. */
const state = async (n) => (await db.query(
  `SELECT c.status::text, c.last_action::text, c.resolution_note, c.closed_at::text, c.resolved_at::text, c.resolved_by,
          c.processing_minutes, c.processing_label, c.met_sla,
          (SELECT count(*)::int FROM complaint_timeline t WHERE t.complaint_id = c.id) AS stages
     FROM complaints c WHERE c.case_number = $1`, [n])).rows[0];
const refusedClosed = (e) => e.constraint === 'case_closed' && e.code === '23514';

describe('0352 a closed case takes no decision', () => {
  test('WITHDRAWN by its complainant: every moderator status is refused, and the row and Q2 stay withdrawn', async () => {
    const n = await load(1);
    assert.equal((await app.query('SELECT complaint_withdraw($1, $2, $3) AS ok', [n, phone(1), 'سحب للاختبار'])).rows[0].ok, true);
    const was = await state(n);
    assert.equal(was.status, 'withdrawn');
    assert.ok(was.closed_at !== null);
    // rev22's tap: «بدء المعالجة» on the stale row, and every other status a moderator may set.
    for (const s of ['inReview', 'received', 'awaitingComplainant', 'resolved', 'rejected']) {
      await assert.rejects(() => decide(n, s, 'underStudy', 'قرار على شكوى مسحوبة'), refusedClosed, s);
    }
    assert.deepEqual(await state(n), was, 'a refused decision changed the row or its timeline');
    const { rows: [q2] } = await app.query('SELECT status::text FROM complaint_track($1, $2)', [n, phone(1)]);
    assert.equal(q2.status, 'withdrawn', "the complainant's own page reads a decision made on a withdrawn case");
  });

  test('RESOLVED or REJECTED by a moderator: no reopening and no second answer; the same decision twice is nothing', async () => {
    // Each closure with an action that fits it (0581): what was done for «تمت المعالجة», why nothing was for «دون إجراء».
    for (const [seq, closing, act] of [[2, 'resolved', 'adRemoved'], [3, 'rejected', 'noViolationFound']]) {
      const n = await load(seq);
      await decide(n, closing, act, 'أزيل الإعلان.');
      const was = await state(n);
      assert.equal(was.status, closing);
      // Reopened: what the door allowed, with `closed_at` kept.
      await assert.rejects(() => decide(n, 'inReview', 'underStudy'), refusedClosed, `${closing} → inReview`);
      // Closed again with a different answer, a different action, or the same status and a different note.
      await assert.rejects(() => decide(n, closing === 'resolved' ? 'rejected' : 'resolved', 'adRemoved', 'أزيل الإعلان.'), refusedClosed);
      await assert.rejects(() => decide(n, closing, 'advertiserSuspended', 'أزيل الإعلان.'), refusedClosed);
      await assert.rejects(() => decide(n, closing, 'adRemoved', 'نتيجة أخرى'), refusedClosed);
      assert.deepEqual(await state(n), was, `${closing}: a refused decision changed the row or its timeline`);
      // The same decision sent again — a double click, a retry after a lost answer — answers as the first did.
      await decide(n, closing, act, 'أزيل الإعلان.');
      await decide(n, closing, act, null);
      assert.deepEqual(await state(n), was, `${closing}: the same decision twice was a second stage`);
    }
  });

  test('CONTROL: an open case is decided as before, and one reopened by its complainant\'s تظلم is decided again', async () => {
    const n = await load(4);
    // Loaded as the loader leaves a case, with whatever stages that writes: counted from here.
    const start = (await state(n)).stages;
    await decide(n, 'awaitingComplainant', 'clarificationRequested', 'أرسل صورة الإعلان.');
    await decide(n, 'inReview', 'underStudy');
    await decide(n, 'resolved', 'adRemoved', 'أزيل الإعلان.');
    const closed = await state(n);
    assert.equal(closed.status, 'resolved');
    assert.equal(closed.stages, start + 3, 'three decisions, three stages');
    // The one way back in (0131): the complainant's grievance, which clears `closed_at`.
    assert.equal((await app.query('SELECT complaint_appeal($1, $2, $3) AS ok', [n, phone(4), 'لم يُحذف الإعلان بعد.'])).rows[0].ok, true);
    assert.equal((await state(n)).closed_at, null);
    await decide(n, 'inReview', 'underStudy');
    await decide(n, 'rejected', 'noViolationFound', 'لا مخالفة في الإعلان.');
    const again = await state(n);
    assert.equal(again.status, 'rejected');
    assert.ok(again.closed_at !== null);
    assert.equal(again.stages, start + 6, 'the grievance and two decisions after it');
  });
});
