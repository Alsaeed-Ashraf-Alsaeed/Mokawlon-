// منصة مقاولون — 0328: the register reads no time from the loader's stand-in.
//
// LB-5 loads a complaint whose registration time the source never readably recorded at the loader's
// stand-in, 1 January 2000, and its deadline too when that is unreadable as well. The register's clock
// counted from it, and both closing doors froze 9,780 days onto the evidence register, the decision with an
// SLA miss beside it (mokawlon-2a's reviewer, L1). Firebase's `processingOf` answered such a case with no
// time: «—», nothing elapsed, never late. This holds the stand-in equal to the loader's, then the clock's
// answer for it, then what each door stores, through the calls core makes as the app login: Q2's
// `complaint_track`, the complainant's `complaint_withdraw`, an elevated moderator's `complaint_decide`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { UNDATED_PHOTO_AT } from '../../etl/src/load/contractors.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = 'lb5-0328-';
const YEAR = 2102;   // a register year no other test writes
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(6100 + n).padStart(8, '0');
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

/** One open complaint as the loader leaves it, its two times given; returns its case number. */
async function load(seq, registeredAt, dueAt) {
  return (await db.query(
    `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details,
                             source_digest, registered_at, due_at, status)
     VALUES ($1, $2, 'مشتكٍ للاختبار', $3, 'ad', 'شكوى للاختبار', 'تفاصيل الشكوى للاختبار',
             sha256(convert_to($4, 'UTF8')), $5::timestamptz, $6::timestamptz, 'inReview')
     RETURNING case_number`,
    [YEAR, seq, phone(seq), `${TAG}${seq}`, registeredAt, dueAt])).rows[0].case_number;
}

const cases = {};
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
    const S = UNDATED_PHOTO_AT;
    // Neither time readable: both at the stand-in, as LB-5 loads them. One for each door.
    cases.withdrawn = await load(1, S, S);
    cases.decidedNeither = await load(2, S, S);
    // A registration at the stand-in beside a readable deadline, already passed.
    cases.decidedRegistration = await load(3, S, '2026-01-10T10:00:00+03:00');
    // CONTROL: a case filed a day ago, due in four, decided now: its clock and verdict as before.
    const { rows: [t] } = await db.query("SELECT (now() - interval '1 day')::text AS reg, (now() + interval '4 days')::text AS due");
    cases.control = await load(4, t.reg, t.due);
    // A readable registration beside a stand-in deadline, which LB-5 never makes (it computes the deadline
    // from a readable registration) and the clock is not told: its time runs, and it meets no deadline.
    cases.decidedDue = await load(5, t.reg, S);
  });
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const stored = async (caseNumber) => (await db.query(
  'SELECT processing_minutes AS minutes, processing_label AS label, met_sla FROM complaints WHERE case_number = $1',
  [caseNumber])).rows[0];
async function asModerator(work) {
  await app.query('BEGIN');
  try {
    await app.query(
      "SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [moderator, session]);
    const out = await work(); await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}

describe('0328 the register reads no time from the stand-in', () => {
  test('THE STAND-IN is the loader\'s, defined once, read by the roles the clock runs as', async () => {
    const { rows: [r] } = await db.query(
      `SELECT undated_stand_in() = $1::timestamptz AS same, p.provolatile::text AS volatility, p.prosecdef AS definer,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker
         FROM pg_proc p WHERE p.oid = 'undated_stand_in()'::regprocedure`, [UNDATED_PHOTO_AT]);
    assert.deepEqual(r, { same: true, volatility: 'i', definer: false, app: true, worker: true });
  });

  test('THE CLOCK reads a stand-in as no time, as processingOf read an absent one; every other case as before', async () => {
    const clock = async (registered, due, pausedSince = null) => (await db.query(
      `SELECT (c).elapsed::text AS elapsed, (c).label, (c).overdue, (c).paused
         FROM (SELECT complaint_processing(NULL, $3::timestamptz, interval '0', $1::timestamptz, $2::timestamptz,
                                           timestamptz '2026-10-11 12:00+03') AS c) x`,
      [registered, due, pausedSince])).rows[0];
    const S = UNDATED_PHOTO_AT;
    const none = { elapsed: '00:00:00', label: '—', overdue: false, paused: false };
    assert.deepEqual(await clock(S, S), none, 'neither time');
    assert.deepEqual(await clock(S, '2026-01-10T10:00:00+03:00'), none, 'a passed deadline, but no start');
    assert.deepEqual(await clock(S, S, '2026-10-01T10:00:00+03:00'), none, 'a pause, but no start');
    // A readable registration beside a stand-in deadline: the time runs, and a deadline nobody recorded is never passed.
    assert.deepEqual(await clock('2026-10-09T12:00:00+03:00', S),
      { elapsed: '2 days', label: (await db.query("SELECT arabic_duration(interval '2 days') AS v")).rows[0].v, overdue: false, paused: false });
    // CONTROL: both readable, the deadline passed, the case open: late, as before.
    const control = await clock('2026-10-01T12:00:00+03:00', '2026-10-08T12:00:00+03:00');
    assert.deepEqual([control.elapsed, control.overdue, control.paused], ['10 days', true, false]);
  });

  test('THE DOORS store no time from the stand-in, through the calls core makes; a dated case as before', async () => {
    const track = async (n) => (await app.query(
      'SELECT processing_label AS label, processing_minutes AS minutes, overdue, met_sla FROM complaint_track($1, $2)',
      [n, phone(Number(n.slice(-1)))])).rows[0];
    // Q2 before any close: what the complainant's page reads live.
    assert.deepEqual(await track(cases.withdrawn), { label: '—', minutes: 0, overdue: false, met_sla: null });
    // The complainant withdraws.
    assert.equal((await app.query('SELECT complaint_withdraw($1, $2, $3) AS ok',
      [cases.withdrawn, phone(1), 'سحب للاختبار'])).rows[0].ok, true);
    assert.deepEqual(await stored(cases.withdrawn), { minutes: 0, label: '—', met_sla: null });
    // A moderator decides the others.
    for (const n of [cases.decidedNeither, cases.decidedRegistration, cases.decidedDue, cases.control]) {
      await asModerator(() => app.query(
        "SELECT complaint_decide($1, 'resolved'::complaint_status, 'adRemoved'::complaint_action, $2)", [n, 'أزيل الإعلان.']));
    }
    assert.deepEqual(await stored(cases.decidedNeither), { minutes: 0, label: '—', met_sla: null }, 'neither time');
    assert.deepEqual(await stored(cases.decidedRegistration), { minutes: 0, label: '—', met_sla: null },
      'a readable deadline beside a stand-in registration: no clock to measure it on');
    const due = await stored(cases.decidedDue);
    assert.ok(due.minutes >= 1439 && due.minutes <= 1441 && due.met_sla === null,
      `a readable registration beside a stand-in deadline: its time, and no verdict: ${JSON.stringify(due)}`);
    const control = await stored(cases.control);
    assert.ok(control.minutes >= 1439 && control.minutes <= 1441, `the control took a day: ${control.minutes} minutes`);
    assert.equal(control.label, (await db.query('SELECT arabic_duration(make_interval(mins => $1)) AS v', [control.minutes])).rows[0].v);
    assert.equal(control.met_sla, true, 'the control closed inside its deadline');
    assert.deepEqual(await track(cases.decidedNeither), { label: '—', minutes: 0, overdue: false, met_sla: null });
  });
});
