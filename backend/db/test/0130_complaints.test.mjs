// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0130_complaints.sql` and `0131_complaints_guard.sql`.
//
// The register is the one artefact in this database with a regulator behind it,
// and المادة الثامنة البند ٨ asks for six things by name. Four of them are
// structural and are tested as structure: a registration number, its date, the
// actions taken, and how long processing took. The other two — a page and a
// form — are the API's.
//
// The rest of the file is about the property that makes it a register rather
// than a spreadsheet the audited party keeps: what nobody can do to a row after
// it exists.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const JS = 'backend/functions/complaints.js';
const SQL = 'backend/db/migrations/0130_complaints.sql';

let db, mod, modSession;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.role','etl',true)");
  await db.query('DELETE FROM complaint_timeline');
  await db.query('DELETE FROM complaint_evidence');
  await db.query('DELETE FROM complaints');
  await db.query('DELETE FROM complaint_counters');
  await db.query('COMMIT');
  mod = (await db.query(
    `INSERT INTO accounts (phone, name) VALUES ('+966554400001','مشرف') RETURNING id`)).rows[0].id;
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
     RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                  VALUES ($1,$2, now()+interval '1 hour')`, [mod, s]);
  modSession = s;
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;

let seq = 0;
const PHONE = () => `05512${String(++seq).padStart(5, '0')}`;

/** Files one complaint and returns its case number and the phone it was filed under. */
async function file(over = {}) {
  const phone = over.phone ?? PHONE();
  const row = (await db.query(
    `SELECT * FROM complaint_register($1,$2,$3,$4,$5)`,
    [over.name ?? 'سعد العتيبي', phone, over.category ?? 'ad',
     over.subject ?? 'إعلان عقاري بسعر غير صحيح',
     over.details ?? 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.'])).rows[0];
  return { ...row, phone };
}
/** Runs `body` inside a transaction elevated to the seeded moderator. */
async function asModerator(body) {
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                 [mod, modSession]);
  try { const out = await body(); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
const caseRow = async (n) => (await db.query(
  `SELECT * FROM complaints WHERE case_number = $1`, [n])).rows[0];

// ---------------------------------------------------------------------------

describe('رقم قيد الشكوى — the number, and why it is a row', () => {
  test('the regulation is quoted where the table is', () => {
    assert.match(read(JS), /المادة الثامنة/);
    assert.match(read(SQL), /المادة\n-- الثامنة|المادة الثامنة/);
  });

  test('it is year, sequence and a token', async () => {
    const { case_number } = await file();
    assert.match(case_number, /^MK-\d{4}-\d{6}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
  });

  test('the year is Riyadh’s, not the server’s', async () => {
    // "for the three hours after midnight Riyadh on 1 January every complaint
    // would be numbered into the year that just ended — whose counter has
    // already been passed, so the numbers would be REUSED."
    assert.equal(await one("SELECT riyadh_year(timestamptz '2027-01-01 00:30:00+03') AS v"), 2027);
    assert.equal(await one("SELECT extract(year FROM (timestamptz '2027-01-01 00:30:00+03' AT TIME ZONE 'UTC'))::int AS v"),
                 2026);
  });

  test('the sequence never repeats, and never skips', async () => {
    const before = await one('SELECT seq AS v FROM complaint_counters WHERE reg_year = riyadh_year()');
    await file();
    await file();
    assert.equal(await one('SELECT seq AS v FROM complaint_counters WHERE reg_year = riyadh_year()'),
                 before + 2);
    // A row, not a sequence: a failed registration gives its number back.
    await db.query('BEGIN');
    await assert.rejects(() => db.query(
      `SELECT complaint_register('سعد','0551110000','ad','موضوع صالح','قصير')`),
      (e) => e.constraint === 'invalid_details');
    await db.query('ROLLBACK');
    assert.equal(await one('SELECT seq AS v FROM complaint_counters WHERE reg_year = riyadh_year()'),
                 before + 2, 'a refused registration burned a number');
  });

  test('and the number cannot be edited into another one', async () => {
    const { case_number } = await file();
    for (const sql of ['UPDATE complaints SET reg_seq = reg_seq + 1000 WHERE case_number = $1',
                       "UPDATE complaints SET case_token = 'ZZZZ' WHERE case_number = $1"]) {
      await assert.rejects(() => db.query(sql, [case_number]), (e) => e.code === '42501');
    }
  });

  test('the counter only goes forward', async () => {
    await assert.rejects(() => db.query(
      'UPDATE complaint_counters SET seq = 0 WHERE reg_year = riyadh_year()'),
      (e) => e.code === '42501');
  });
});

describe('the intake is what was filed', () => {
  test('a long name is truncated, never refused', async () => {
    // `trimmed()` truncates. An Arabic full name with father, grandfather and
    // tribe is routinely past eighty characters, and this is a complaints
    // channel a regulator requires to be open.
    const { case_number } = await file({ name: 'م'.repeat(95) });
    assert.equal((await caseRow(case_number)).complainant_name.length, 80);
  });

  test('and the digest is over what was stored, so it reproduces', async () => {
    const { case_number } = await file({ details: 'ت'.repeat(2500) });
    const c = await caseRow(case_number);
    assert.equal(c.details.length, 2000);
    assert.equal(await one(`SELECT (source_digest = complaint_digest(complainant_name,
        complainant_phone, complainant_email, category, subject, details, reference,
        against_phone)) AS v FROM complaints WHERE case_number = $1`, [case_number]), true);
  });

  test('the shortest complaint we will register is the one the form asks for', async () => {
    const min = Number(/MIN_COMPLAINT_DETAILS = (\d+)/.exec(read(JS))[1]);
    assert.equal(min, 20);
    await assert.rejects(() => file({ details: 'ت'.repeat(min - 1) }),
      (e) => e.constraint === 'invalid_details');
    assert.ok(await file({ details: 'ت'.repeat(min) }));
  });

  test('a complaint we cannot answer is refused', async () => {
    await assert.rejects(() => file({ phone: 'ليس رقمًا' }), (e) => e.constraint === 'invalid_phone');
  });

  test('the key never enters the database', () => {
    // Postgres logs the statement and its parameters whenever one raises, and
    // this function raises on every routine validation failure — so a key
    // passed in as an argument would be written to the log beside the plaintext
    // it protects. The API encrypts; the column takes ciphertext.
    const sql = read(SQL);
    assert.ok(!sql.includes('pgp_sym_encrypt'), 'the register still encrypts in the database');
    assert.match(sql, /p_national_id_enc bytea/);
  });

  test('and nothing about it can be rewritten afterwards', async () => {
    const { case_number } = await file();
    for (const col of ['complainant_name', 'complainant_phone', 'category', 'subject',
                       'details', 'reference', 'source', 'intake_ip']) {
      await assert.rejects(() => db.query(
        `UPDATE complaints SET ${col} = ${col === 'intake_ip' ? "'10.0.0.1'::inet"
          : col === 'category' ? "'other'" : "'x'"} WHERE case_number = $1`, [case_number]),
        (e) => e.code === '42501', `${col} is editable`);
    }
  });

  test('and no row is ever deleted', async () => {
    const { case_number } = await file();
    await assert.rejects(() => db.query('DELETE FROM complaints WHERE case_number = $1',
      [case_number]), (e) => e.code === '42501');
    assert.match(read('firestore.rules'), /A register whose rows can be deleted is not a register/);
  });
});

describe('الإجراءات التي تمت بشأنها — the actions, as a closed vocabulary', () => {
  test('the fourteen are the fourteen the functions define', async () => {
    const listed = /const COMPLAINT_ACTIONS = \[([\s\S]*?)\];/.exec(read(JS))[1];
    const names = [...listed.matchAll(/'(\w+)'/g)].map((m) => m[1]);
    assert.equal(names.length, 14);
    const rows = (await db.query(
      'SELECT action::text FROM complaint_actions ORDER BY ordinal')).rows.map((r) => r.action);
    assert.deepEqual(rows, names);
  });

  test('and every label is the Arabic the moderator picks from', async () => {
    const block = /const COMPLAINT_ACTION_LABELS = \{([\s\S]*?)\n\};/.exec(read(JS))[1];
    const labels = Object.fromEntries(
      [...block.matchAll(/(\w+):\s*'([^']+)'/g)].map((m) => [m[1], m[2]]));
    for (const [action, label] of Object.entries(labels)) {
      assert.equal(await one('SELECT label_ar AS v FROM complaint_actions WHERE action = $1',
        [action]), label, `${action} reads differently here`);
    }
  });

  test('a decision records what was done, not only that something was', async () => {
    const { case_number } = await file();
    const id = (await caseRow(case_number)).id;
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'resolved','adRemoved','تمت إزالة الإعلان.')`, [case_number]));
    const stage = (await db.query(
      `SELECT status::text, action::text, actor::text, by_id, note FROM complaint_timeline
        WHERE complaint_id = $1 ORDER BY ordinal DESC LIMIT 1`, [id])).rows[0];
    assert.deepEqual([stage.status, stage.action, stage.actor], ['resolved', 'adRemoved', 'platform']);
    assert.equal(stage.by_id, mod);
  });

  test('the timeline is append-only, for the owner too', async () => {
    const id = (await caseRow((await file()).case_number)).id;
    await assert.rejects(() => db.query(
      `UPDATE complaint_timeline SET note = 'rewritten' WHERE complaint_id = $1`, [id]),
      (e) => e.code === '42501');
    await assert.rejects(() => db.query('DELETE FROM complaint_timeline WHERE complaint_id = $1',
      [id]), (e) => e.code === '42501');
    assert.match(read(JS), /An audit trail the audited party can edit is\s*\n?\s*\*?\s*decoration/);
  });

  test('and it never names the moderator to the complainant', async () => {
    const cols = (await db.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_name = 'complaint_timeline_public'`)).rows.map((r) => r.column_name);
    assert.ok(!cols.includes('by_id'), 'the public timeline carries the deciding moderator');
    assert.ok(cols.includes('note') && cols.includes('action_label'));
  });

  test('the same decision twice is not two stages; a different action is', async () => {
    const { case_number } = await file();
    const id = (await caseRow(case_number)).id;
    const stages = async () => one(
      'SELECT count(*)::int AS v FROM complaint_timeline WHERE complaint_id = $1', [id]);
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'inReview','underStudy','بدأنا')`, [case_number]));
    const after = await stages();
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'inReview','underStudy','بدأنا')`, [case_number]));
    assert.equal(await stages(), after, 'a double-clicked button filed a second stage');
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'inReview','listingLicenceChecked','تحققنا')`, [case_number]));
    assert.equal(await stages(), after + 1, 'an action-only change recorded nothing');
  });

  test('a registration that fails does not burn a case number', async () => {
    // المادة الثامنة wants a gapless register. Nothing asserted that a FAILED
    // registration leaves no gap, and the counter is taken with `FOR UPDATE`
    // before the insert — so if the number came from a sequence rather than a
    // row, every rejected submission would eat one and the register would be
    // gapless only when nobody ever typed anything wrong.
    //
    // Found by the one-NULL probe reporting `complaint_register` as having
    // written while raising, which is a false positive for the probe's purpose
    // and a real question about this table. Measured: seq 28, four failed
    // registrations, seq 28, next case MK-2026-000029.
    const seq = async () => Number(await one(
      'SELECT seq AS v FROM complaint_counters WHERE reg_year = riyadh_year()'));
    const { case_number: first } = await file();
    const before = await seq();
    const args = ['سعد العتيبي', PHONE(), 'ad', 'إعلان عقاري بسعر غير صحيح',
                  'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.'];
    for (let i = 0; i < args.length; i++) {
      const bad = args.map((v, k) => (k === i ? null : v));
      await assert.rejects(() => db.query(
        'SELECT complaint_register($1,$2,$3::complaint_category,$4,$5)', bad),
      `a registration with argument ${i + 1} missing was ACCEPTED`);
    }
    assert.equal(await seq(), before, 'a failed registration took a case number with it');
    const { case_number: next } = await file();
    assert.equal(Number(/^MK-\d{4}-(\d{6})/.exec(next)[1]),
                 Number(/^MK-\d{4}-(\d{6})/.exec(first)[1]) + 1,
                 'the register has a gap in it');
  });

  test('a NULL decision is refused, loudly', async () => {
    // Before the argument check, all three of these were already refused — and
    // by three different components, none of which had been asked to. A NULL
    // status reached `INTO STRICT` and answered «query returned no rows»; a
    // NULL action reached the UPDATE and answered «null value in column
    // last_action»; and the idempotency short-circuit above, which reads like
    // an equality, quietly stopped being one. Measured, not assumed.
    //
    // What was wrong there was not the outcome, it was that nobody had decided
    // it: the same sentence — «it refuses anyway» — was true of `otp_verify`
    // right up until a NULL hash turned it into a login.
    const { case_number } = await file();
    const id = (await caseRow(case_number)).id;
    const before = await one(
      'SELECT count(*)::int AS v FROM complaint_timeline WHERE complaint_id = $1', [id]);
    // Bound as parameters, not written as the word NULL: a literal has no type
    // and the overload resolution, not the function, would do the refusing.
    for (const [args, what] of [[[null, 'inReview', 'underStudy'], 'case'],
                                [[case_number, null, 'underStudy'], 'status'],
                                [[case_number, 'inReview', null], 'action']]) {
      await assert.rejects(
        () => asModerator(() => db.query(
          'SELECT complaint_decide($1::text, $2::complaint_status, $3::complaint_action)', args)),
        (e) => e.code === '22023',
        `a NULL ${what} was refused by something downstream instead of here`);
    }
    // ...and a NULL note is not a NULL decision: it means «keep the note the
    // complainant has been reading», and widening the check to include it would
    // have broken every move that carries no new note.
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'inReview','underStudy',NULL)`, [case_number]));
    assert.equal((await caseRow(case_number)).status, 'inReview');
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM complaint_timeline WHERE complaint_id = $1', [id]), before + 1,
      'only the note-less move should have filed a stage');
  });
});

describe('مدة معالجتها — the duration, and the clock behind it', () => {
  test('five business days, the number the published procedure states', async () => {
    const days = Number(/SLA_BUSINESS_DAYS = (\d+)/.exec(read(JS))[1]);
    assert.equal(days, 5);
    assert.equal(await one('SELECT complaint_sla_days() AS v'), days);
    const { case_number, due_at, registered_at } = await file();
    assert.ok(due_at > registered_at);
    assert.deepEqual(await one(
      'SELECT (due_at = add_business_days(registered_at, complaint_sla_days())) AS v FROM complaints WHERE case_number=$1',
      [case_number]), true);
  });

  test('waiting on the complainant does not count against us', async () => {
    const { case_number, phone } = await file();
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'awaitingComplainant','clarificationRequested','نحتاج صورة')`,
      [case_number]));
    assert.ok(await one(
      'SELECT sla_paused_since IS NOT NULL AS v FROM complaints WHERE case_number=$1', [case_number]));
    // Bank a visible pause, then answer.
    await db.query(`UPDATE complaints SET sla_paused_since = now() - interval '3 days'
                     WHERE case_number = $1`, [case_number]);
    assert.equal(await db.query('SELECT complaint_respond($1,$2,$3)',
      [case_number, phone, 'هذه الصورة المطلوبة']).then((r) => r.rows[0].complaint_respond), true);
    const c = await caseRow(case_number);
    assert.equal(c.status, 'inReview');
    assert.ok(c.sla_paused.days >= 2, 'the pause was not banked');
    assert.equal(c.sla_paused_since, null);
  });

  test('and met_sla is measured on the same clock as the label beside it', async () => {
    const { case_number } = await file();
    // The budget is five business days and eight of the nine elapsed were spent
    // waiting on the complainant. `registered_at` cannot be moved — it is the
    // intake record — so the due date and the banked pause carry the scenario.
    await db.query(`UPDATE complaints SET due_at = registered_at + interval '7 days',
                      sla_paused = interval '8 days' WHERE case_number = $1`, [case_number]);
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'resolved','adCorrected','تم')`, [case_number]));
    const c = await caseRow(case_number);
    assert.equal(c.met_sla, true,
      'the row says it was late while its own label says it took a day');
    assert.equal(c.processing_label, await one('SELECT arabic_duration($1) AS v',
      [`${c.processing_minutes} minutes`]));
  });

  test('the Arabic agrees in number the way Arabic does', async () => {
    for (const [interval, want] of [['1 minute', 'دقيقة واحدة'], ['2 minutes', 'دقيقتان'],
                                    ['5 minutes', '5 دقائق'], ['40 minutes', '40 دقيقة'],
                                    ['1 hour', 'ساعة واحدة'], ['2 hours', 'ساعتان'],
                                    ['1 day', 'يوم واحد'], ['2 days', 'يومان'],
                                    ['3 days 2 hours', '3 أيام وساعتان'],
                                    ['20 days', '20 يومًا']]) {
      assert.equal(await one('SELECT arabic_duration($1) AS v', [interval]), want,
        `${interval} reads wrong`);
    }
  });

  test('a closed case freezes its duration; an open one computes it', async () => {
    const open = await file();
    const live = await one(
      'SELECT processing_minutes AS v FROM complaints_public WHERE case_number = $1',
      [open.case_number]);
    assert.equal(await one('SELECT processing_minutes AS v FROM complaints WHERE case_number = $1',
      [open.case_number]), 0, 'an open case stored a duration');
    assert.ok(live >= 0);
  });
});

describe('the complainant’s own three actions', () => {
  test('the pair is the credential, and it is indistinguishable when wrong', async () => {
    const { case_number, phone } = await file();
    assert.ok(await one('SELECT complaint_open($1,$2) AS v', [case_number, phone]));
    assert.equal(await one('SELECT complaint_open($1,$2) AS v', [case_number, '0559999999']), null);
    assert.equal(await one('SELECT complaint_open($1,$2) AS v', ['MK-2026-999999-ZZZZ', phone]), null);
  });

  test('the pair reads the actions taken and the files attached, and never who signed (0275)', async () => {
    const { case_number, phone } = await file();
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'inReview','underStudy','بدأنا')`, [case_number]));
    await db.query(`SELECT complaint_attach($1,$2,'العقد','image/jpeg',120000)`, [case_number, phone]);
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,120000,'image/jpeg') AS v`, [case_number, phone]), 'completed');
    const stages = (await db.query('SELECT * FROM complaint_track_timeline($1,$2)', [case_number, phone])).rows;
    assert.deepEqual(stages.map((r) => [r.status, r.action, r.actor]),
      [['received', 'none', 'platform'], ['inReview', 'underStudy', 'platform'], ['inReview', 'none', 'complainant']]);
    assert.ok(stages.every((r) => r.status_label && r.action_label && r.at), 'a stage came without its labels or moment');
    assert.ok(!stages.some((r) => 'by_id' in r), 'the moderator\'s id is in the complainant\'s view');
    assert.ok(!JSON.stringify(stages).includes(mod), 'the moderator\'s id is in the complainant\'s view');
    const files = (await db.query('SELECT * FROM complaint_track_evidence($1,$2)', [case_number, phone])).rows;
    assert.deepEqual(files.map((r) => [r.ordinal, r.name]), [[1, 'العقد']]);
    assert.ok(!files.some((r) => 'object_path' in r), 'the object path is in the complainant\'s view');
    // The wrong half of the pair reads nothing — the same nothing as a case that does not exist.
    for (const [c, p] of [[case_number, '0'], ['MK-2026-999999-ZZZZ', phone]]) {
      assert.equal((await db.query('SELECT * FROM complaint_track_timeline($1,$2)', [c, p])).rows.length, 0);
      assert.equal((await db.query('SELECT * FROM complaint_track_evidence($1,$2)', [c, p])).rows.length, 0);
    }
  });

  test('a file is evidence once the store has it (0277): minted pending, completed once, listed then, and immutable after', async () => {
    const { case_number, phone } = await file();
    const before = await one('SELECT count(*)::int AS v FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id WHERE c.case_number = $1', [case_number]);
    const key = await one(`SELECT complaint_attach($1,$2,'الفاتورة','application/pdf',2048) AS v`, [case_number, phone]);
    assert.equal(key, `evidence/${case_number}/1.pdf`);
    // Minted: pending, no stage, not listed, and what was signed is readable by the pair only.
    assert.equal(await one('SELECT completed_at AS v FROM complaint_evidence WHERE object_path = $1', [key]), null);
    assert.equal(await one('SELECT count(*)::int AS v FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id WHERE c.case_number = $1', [case_number]), before);
    assert.equal((await db.query('SELECT * FROM complaint_track_evidence($1,$2)', [case_number, phone])).rows.length, 0, 'a pending file is listed');
    assert.deepEqual((await db.query('SELECT outcome, object_path, bytes::int AS bytes, content_type FROM complaint_evidence_completing($1,$2,1)', [case_number, phone])).rows[0],
      { outcome: 'pending', object_path: key, bytes: 2048, content_type: 'application/pdf' });
    assert.deepEqual((await db.query('SELECT outcome FROM complaint_evidence_completing($1,$2,1)', [case_number, '0'])).rows, [], 'a wrong pair read something');
    assert.deepEqual((await db.query('SELECT outcome FROM complaint_evidence_completing($1,$2,2)', [case_number, phone])).rows, [], 'a row that is not there read something');
    // Not what was signed: still pending. The wrong pair: unknown, and still pending.
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,2047,'application/pdf') AS v`, [case_number, phone]), 'mismatch');
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,2048,'image/png') AS v`, [case_number, phone]), 'mismatch');
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,2048,'application/pdf') AS v`, [case_number, '0']), null, 'a wrong pair was answered');
    assert.equal(await one('SELECT completed_at AS v FROM complaint_evidence WHERE object_path = $1', [key]), null);
    // What was signed: completed, the stage written, listed at its completion; a second completion is `done` and writes nothing more.
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,2048,'APPLICATION/PDF') AS v`, [case_number, phone]), 'completed');
    assert.equal(await one('SELECT count(*)::int AS v FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id WHERE c.case_number = $1', [case_number]), before + 1);
    assert.deepEqual((await db.query('SELECT ordinal, name FROM complaint_track_evidence($1,$2)', [case_number, phone])).rows, [{ ordinal: 1, name: 'الفاتورة' }]);
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,2048,'application/pdf') AS v`, [case_number, phone]), 'done');
    assert.equal(await one('SELECT count(*)::int AS v FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id WHERE c.case_number = $1', [case_number]), before + 1);
    // Immutable after: the name cannot change, the row cannot go, even for the owner.
    await assert.rejects(() => db.query(`UPDATE complaint_evidence SET name = 'آخر' WHERE object_path = $1`, [key]), (e) => e.constraint === 'evidence_record');
    await assert.rejects(() => db.query('DELETE FROM complaint_evidence WHERE object_path = $1', [key]), (e) => e.constraint === 'evidence_kept');
    await assert.rejects(() => db.query(`UPDATE complaint_evidence SET completed_at = now() - interval '1 day' WHERE object_path = $1`, [key]), (e) => e.constraint === 'evidence_record');
  });

  test('a closed case takes a pending file quietly, and the guard compares the whole row (0278, c8)', async () => {
    const { case_number, phone } = await file();
    await db.query(`SELECT complaint_attach($1,$2,'قبل السحب','image/png',10)`, [case_number, phone]);
    await db.query('SELECT complaint_withdraw($1,$2)', [case_number, phone]);
    await assert.rejects(() => db.query(`SELECT complaint_attach($1,$2,'بعد السحب','image/png',10)`, [case_number, phone]), (e) => e.constraint === 'case_closed');
    // The two halves of one action answer the same question: the finish lands the bytes and writes the register's own line, not the complainant's.
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,10,'image/png') AS v`, [case_number, phone]), 'completed');
    const stages = (await db.query(`SELECT t.public, t.note FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id WHERE c.case_number = $1 ORDER BY t.ordinal`, [case_number])).rows;
    assert.deepEqual(stages.map((r) => [r.public, /أرفق/.test(r.note)]), [[true, false], [true, false], [false, true]], 'the after-closure attachment is a public line');
    assert.equal((await db.query('SELECT * FROM complaint_track_timeline($1,$2)', [case_number, phone])).rows.length, 2, 'the complainant sees a line appended after their withdrawal');
    assert.deepEqual((await db.query('SELECT ordinal FROM complaint_track_evidence($1,$2)', [case_number, phone])).rows.map((r) => r.ordinal), [1], 'the landed file is not listed');
    // The guard compares the ROW: a column that does not exist today is refused in the one admitted UPDATE the day it does.
    const other = await file();
    await db.query(`SELECT complaint_attach($1,$2,'غدًا','image/png',10)`, [other.case_number, other.phone]);
    await db.query('BEGIN');
    try {
      await db.query('ALTER TABLE complaint_evidence ADD COLUMN probe_column text');
      await assert.rejects(() => db.query(`UPDATE complaint_evidence SET completed_at = now(), probe_column = 'x' WHERE object_path = $1`, [`evidence/${other.case_number}/1.png`]),
        (e) => e.constraint === 'evidence_record', 'a column added tomorrow is writable in the completion UPDATE');
    } finally { await db.query('ROLLBACK'); }
    assert.equal(await one(`SELECT count(*)::int AS v FROM information_schema.columns WHERE table_name = 'complaint_evidence' AND column_name = 'probe_column'`), 0, 'the probe column survived');
    assert.equal(await one(`SELECT complaint_evidence_complete($1,$2,1,10,'image/png') AS v`, [other.case_number, other.phone]), 'completed', 'the guard refuses the honest completion');
  });

  test('a signature nobody finished holds its number for an hour, then the worker lets it go and the number is free again (0277)', async () => {
    const worker = new pg.Client({ connectionString: databaseUrl().replace('mokawlon_owner', 'mokawlon_worker') });
    await worker.connect();
    try {
      const { case_number, phone } = await file();
      for (let i = 1; i <= 5; i++) await db.query(`SELECT complaint_attach($1,$2,$3,'image/jpeg',1000)`, [case_number, phone, `ملف ${i}`]);
      await db.query(`SELECT complaint_evidence_complete($1,$2,3,1000,'image/jpeg')`, [case_number, phone]);
      await assert.rejects(() => db.query(`SELECT complaint_attach($1,$2,'سادس','image/jpeg',1000)`, [case_number, phone]), (e) => e.constraint === 'too_many_files',
        'a pending signature did not hold its number');
      // Nothing is stale yet; then everything pending is, and the completed one never.
      assert.equal((await worker.query('SELECT * FROM complaint_evidence_stale(200)')).rows.length, 0);
      await db.query('BEGIN'); await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(`UPDATE complaint_evidence SET at = now() - interval '2 hours' WHERE complaint_id = (SELECT id FROM complaints WHERE case_number = $1)`, [case_number]);
      await db.query('COMMIT');
      const stale = (await worker.query('SELECT complaint_id, ordinal, object_path FROM complaint_evidence_stale(200)')).rows;
      assert.deepEqual(stale.map((r) => r.ordinal).sort(), [1, 2, 4, 5]);
      // The sweep is the worker's: the app role cannot execute it at all (the owner is exempt from every guard).
      assert.equal(await one(`SELECT has_function_privilege('mokawlon_app', 'complaint_evidence_stale(integer)', 'EXECUTE') AS v`), false);
      assert.equal(await one(`SELECT has_function_privilege('mokawlon_app', 'complaint_evidence_forget(uuid,integer)', 'EXECUTE') AS v`), false);
      for (const r of stale) assert.equal(await (async () => (await worker.query('SELECT complaint_evidence_forget($1,$2) AS v', [r.complaint_id, r.ordinal])).rows[0].v)(), 1);
      assert.equal((await worker.query('SELECT complaint_evidence_forget($1,3) AS v', [stale[0].complaint_id])).rows[0].v, 0, 'the sweep forgot a completed file');
      assert.deepEqual((await db.query('SELECT ordinal FROM complaint_evidence WHERE complaint_id = $1 ORDER BY 1', [stale[0].complaint_id])).rows.map((r) => r.ordinal), [3]);
      // The smallest free number, not max + 1: the next file is 1, and the fifth after that is 5, not 6.
      assert.equal(await one(`SELECT complaint_attach($1,$2,'جديد','image/png',10) AS v`, [case_number, phone]), `evidence/${case_number}/1.png`);
      for (const n of [2, 4, 5]) assert.equal(await one(`SELECT complaint_attach($1,$2,'جديد','image/png',10) AS v`, [case_number, phone]), `evidence/${case_number}/${n}.png`);
    } finally { await worker.end(); }
  });

  test('every refusal in the decision door is named, and none is a real constraint (0279, 0352)', async () => {
    const { rows } = await db.query(`SELECT count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
      FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line WHERE proname = 'complaint_decide'`);
    assert.equal(Number(rows[0].raises), 7); assert.equal(Number(rows[0].named), 7, 'the decision door has an unnamed raise');
    for (const name of ['moderator_elevated', 'decision_required', 'case_missing', 'complaint_routed', 'status_complainants', 'case_closed', 'action_unfit'])
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, `${name} collides with a real constraint`);
    const { case_number } = await file();
    await assert.rejects(() => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`, [case_number]), (e) => e.constraint === 'moderator_elevated');
    await assert.rejects(() => asModerator(() => db.query(`SELECT complaint_decide('MK-2026-999999-ZZZZ','inReview','underStudy')`)), (e) => e.constraint === 'case_missing');
    await assert.rejects(() => asModerator(() => db.query(`SELECT complaint_decide($1,'withdrawn','none')`, [case_number])), (e) => e.constraint === 'status_complainants');
    await assert.rejects(() => asModerator(() => db.query(`SELECT complaint_decide($1,NULL,'none')`, [case_number])), (e) => e.constraint === 'decision_required');
    // 0581 (e2e E2): a named action that does not fit its move.
    await assert.rejects(() => asModerator(() => db.query(`SELECT complaint_decide($1,'rejected','underStudy','x')`, [case_number])), (e) => e.constraint === 'action_unfit');
  });

  test('stuck is asked per row, by a moderator, and is nothing to anybody else (0282)', async () => {
    const { case_number } = await file();
    const id = (await caseRow(case_number)).id;
    assert.equal(await one('SELECT complaint_stuck($1) AS v', [id]), false, 'a caller with no elevation was told');
    assert.equal(await asModerator(() => one('SELECT complaint_stuck($1) AS v', [id])), false, 'a case the seeded moderator can decide is stuck');
    assert.equal(await one(`SELECT has_function_privilege('mokawlon_app', 'complaint_stuck(uuid)', 'EXECUTE') AS v`), true);
    assert.equal(await one(`SELECT has_function_privilege('mokawlon_worker', 'complaint_stuck(uuid)', 'EXECUTE') AS v`), false);
  });

  test('withdrawing is a closure, not a deletion', async () => {
    const { case_number, phone } = await file();
    await db.query('SELECT complaint_withdraw($1,$2)', [case_number, phone]);
    const c = await caseRow(case_number);
    assert.equal(c.status, 'withdrawn');
    assert.ok(c.closed_at);
    // "Not a service-level outcome either way."
    assert.equal(c.met_sla, null);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM complaint_timeline WHERE complaint_id = $1
         AND status = 'withdrawn' AND actor = 'complainant'`, [c.id]), 1);
  });

  test('a تظلم keeps one grievance on one number', async () => {
    const { case_number, phone } = await file();
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'rejected','noViolationFound','لم يثبت')`, [case_number]));
    assert.equal(await one('SELECT complaint_appeal($1,$2,$3) AS v',
      [case_number, phone, 'الإعلان ما زال منشوراً كما هو حتى الآن.']), true);
    const c = await caseRow(case_number);
    assert.equal(c.status, 'appealed');
    assert.equal(c.closed_at, null);
    assert.equal(c.met_sla, null);
    assert.equal(c.appeal_count, 1);
    assert.ok(c.due_at > new Date(), 'the appeal inherited a due date already past');
  });

  test('and it closes after the window the procedure publishes', async () => {
    const days = Number(/APPEAL_WINDOW_DAYS = (\d+)/.exec(read(JS))[1]);
    assert.equal(days, 15);
    assert.equal(await one('SELECT complaint_appeal_window()::text AS v'), `${days} days`);
    // Loaded the way the ETL loads a legacy case, because the dates are the
    // point: `registered_at` is part of the intake record and cannot be moved
    // afterwards, and a case closed sixteen days ago was registered before that.
    const phone = PHONE();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    const case_number = (await db.query(
      `INSERT INTO complaints (reg_year, reg_seq, case_token, complainant_name,
         complainant_phone, category, subject, details, status, registered_at,
         due_at, closed_at, source_digest)
       VALUES (riyadh_year(), 900001, 'AB2C', 'سعد', complaint_phone($1), 'ad',
               'شكوى قديمة', 'تفاصيل كافية عن شكوى قديمة أُغلقت.', 'rejected',
               now() - interval '40 days', now() - interval '33 days',
               now() - make_interval(days => $2::int + 1), sha256('x'))
       RETURNING case_number`, [phone, days])).rows[0].case_number;
    await db.query('COMMIT');
    await assert.rejects(() => db.query('SELECT complaint_appeal($1,$2,$3)',
      [case_number, phone, 'متأخر جداً ولكن لنحاول على أي حال.']),
      (e) => e.constraint === 'appeal_closed');
  });

  test('a withdrawn case has nothing to appeal against', async () => {
    const { case_number, phone } = await file();
    await db.query('SELECT complaint_withdraw($1,$2)', [case_number, phone]);
    await assert.rejects(() => db.query('SELECT complaint_appeal($1,$2,$3)',
      [case_number, phone, 'أريد أن أعيد فتح ما سحبته بنفسي.']),
      (e) => e.constraint === 'appeal_closed');
  });

  test('and a closed case reopens as a تظلم or not at all', async () => {
    const { case_number } = await file();
    await asModerator(() => db.query(`SELECT complaint_decide($1,'resolved')`, [case_number]));
    await assert.rejects(() => db.query(
      `UPDATE complaints SET closed_at = NULL, status = 'inReview' WHERE case_number = $1`,
      [case_number]), (e) => e.code === '42501');
  });

  test('the evidence key is built from the case, never from the caller', async () => {
    const { case_number, phone } = await file();
    const key = await one(`SELECT complaint_attach($1,$2,'العقد','image/jpeg',120000) AS v`,
      [case_number, phone]);
    assert.equal(key, `evidence/${case_number}/1.jpg`);
    // A CHECK sees only its own row, so the shape was pinned and the case was
    // not: `evidence/<some other case>/2.jpg` is the right shape.
    await assert.rejects(() => db.query(
      `INSERT INTO complaint_evidence (complaint_id, ordinal, object_path, content_type, bytes)
       SELECT id, 2, 'evidence/MK-2026-000001-AAAA/2.jpg', 'image/png', 1 FROM complaints
        WHERE case_number = $1`, [case_number]),
      (e) => /another case/.test(e.message), 'a file could be filed under another case');
  });

  test('and five files is five', async () => {
    const files = Number(/MAX_EVIDENCE_FILES = (\d+)/.exec(read(JS))[1]);
    const { case_number, phone } = await file();
    for (let i = 0; i < files; i++) {
      await db.query(`SELECT complaint_attach($1,$2,$3,'image/jpeg',1000)`,
        [case_number, phone, `مرفق ${i}`]);
    }
    await assert.rejects(() => db.query(
      `SELECT complaint_attach($1,$2,'واحد أكثر','image/jpeg',1000)`, [case_number, phone]),
      (e) => e.constraint === 'too_many_files');
  });

  test('evidence is taken while a case can still be answered or appealed', async () => {
    // It was taken on any case the pair opened — withdrawn and long-closed ones
    // included — while responding and appealing refused (`mokawlon-2f`,
    // `mokawlon-e6`). A rejected case inside its window can still be appealed,
    // and evidence for that appeal is legitimate, so this one is taken.
    const { case_number, phone } = await file();
    await asModerator(() => db.query(
      `SELECT complaint_decide($1,'rejected','noViolationFound','لم يثبت')`, [case_number]));
    assert.equal(await one(`SELECT complaint_attach($1,$2,'دليل للتظلم','image/jpeg',1000) AS v`,
      [case_number, phone]), `evidence/${case_number}/1.jpg`);
  });

  test('and a case closed past its appeal window takes none', async () => {
    // Loaded as the ETL loads a legacy case, for the reason the appeal-window
    // test above is: the dates are the point, and they cannot be moved after.
    const days = Number(/APPEAL_WINDOW_DAYS = (\d+)/.exec(read(JS))[1]);
    const phone = PHONE();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    const case_number = (await db.query(
      `INSERT INTO complaints (reg_year, reg_seq, case_token, complainant_name,
         complainant_phone, category, subject, details, status, registered_at,
         due_at, closed_at, source_digest)
       VALUES (riyadh_year(), 900002, 'AB3D', 'سعد', complaint_phone($1), 'ad',
               'شكوى قديمة', 'تفاصيل كافية عن شكوى قديمة أُغلقت.', 'rejected',
               now() - interval '40 days', now() - interval '33 days',
               now() - make_interval(days => $2::int + 1), sha256('x'))
       RETURNING case_number`, [phone, days])).rows[0].case_number;
    await db.query('COMMIT');
    await assert.rejects(() => db.query(
      `SELECT complaint_attach($1,$2,'متأخر','image/jpeg',1000)`, [case_number, phone]),
      (e) => e.constraint === 'case_closed');
  });
});

describe('what a moderator may not do', () => {
  test('withdraw a complaint on the complainant’s behalf', async () => {
    // "A moderator who could write them could withdraw a complaint against the
    // platform on the complainant's behalf."
    const { case_number } = await file();
    for (const status of ['withdrawn', 'appealed']) {
      await assert.rejects(() => asModerator(() => db.query(
        `SELECT complaint_decide($1,$2)`, [case_number, status])), (e) => e.code === '42501');
    }
  });

  test('or decide one at all without a live elevation', async () => {
    const { case_number } = await file();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true)",
                   [(await db.query(
                     `INSERT INTO accounts (phone) VALUES ('+966554400777') RETURNING id`)).rows[0].id]);
    await assert.rejects(() => db.query(`SELECT complaint_decide($1,'resolved')`, [case_number]),
      (e) => e.code === '42501');
    await db.query('ROLLBACK');
  });

  test('and the quotas the endpoints charge are the published ones', () => {
    const js = read(JS);
    const n = (name) => Number(new RegExp(`${name} = (\\d+)`).exec(js)[1]);
    assert.deepEqual(
      [n('MAX_COMPLAINTS_PER_IP_PER_HOUR'), n('MAX_COMPLAINTS_PER_IP_PER_DAY')], [8, 30]);
    assert.deepEqual(
      [n('MAX_TRACKS_PER_IP_PER_HOUR'), n('MAX_TRACKS_PER_IP_PER_DAY')], [60, 200]);
  });
});

describe('a moderator does not decide a complaint they are part of', () => {
  // Decision W on the register — the one door where the bar has an exception,
  // because the artefact is regulated and carries a clock. Everything here uses
  // a ONE-DIRECTIONAL tie (a complaint the MODERATOR filed), because
  // `accounts_related` is asymmetric and a mutual tie reads true both ways.
  let wseq = 0;
  const wphone = () => `+9665571${String(++wseq).padStart(5, '0')}`;
  const mkAccount = async (phone) => (await db.query(
    `INSERT INTO accounts (phone) VALUES ($1) RETURNING id`, [phone])).rows[0].id;

  const elevateW = async () => {
    const phone = wphone();
    const m = await mkAccount(phone);
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [m]);
    const s = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
       RETURNING id`, [m])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1,$2, now()+interval '1 hour')`, [m, s]);
    return { mod: m, s, phone };
  };
  const asGiven = async (who, body) => {
    await db.query('BEGIN');
    await db.query(
      `SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true),
              set_config('app.session_id',$2,true)`, [who.mod, who.s]);
    try { const out = await body(); await db.query('COMMIT'); return out; }
    catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  // The live moderator set is global, so a test asserting anything about ALL of
  // it must own it — and put the file's seeded moderator back, or every test
  // after this describe loses its moderator.
  const ownLiveSet = async (keep) => db.query(
    `UPDATE moderators SET revoked_at = now()
      WHERE revoked_at IS NULL AND account_id <> ALL($1::uuid[])`, [keep.map((k) => k.mod)]);
  const restoreSeeded = () => db.query(
    'UPDATE moderators SET revoked_at = NULL WHERE account_id = $1', [mod]);

  /** A complaint naming `against` (a phone, registered or not). */
  const fileAgainst = async (complainant, against) => (await db.query(
    `SELECT * FROM complaint_register($1,$2,$3::complaint_category,$4,$5,'',NULL::bytea,$6)`,
    ['مقدم', complainant, 'ad', 'موضوع الشكوى',
     'تفاصيل كافية لوصف الشكوى المقدمة ضد الطرف الآخر.', against])).rows[0];
  /** The moderator's OWN act: they file a complaint naming that number. */
  const tie = (who, targetPhone) => db.query(
    `SELECT complaint_register($1,$2,$3::complaint_category,$4,$5,'',NULL::bytea,$6)`,
    ['وسيط', who.phone, 'ad', 'شكوى الوسيط',
     'تفاصيل كافية لوصف شكوى تقدم بها الوسيط ضد هذا الطرف.', targetPhone]);
  const routed = (e) => e.code === '42501' && e.constraint === 'complaint_routed';
  const stages = async (n) => (await db.query(
    `SELECT count(*)::int AS v FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id
      WHERE c.case_number = $1`, [n])).rows[0].v;

  test('related to the party complained ABOUT: refused, and an unrelated moderator is not',
    async () => {
      const m = await elevateW(), other = await elevateW();
      const against = wphone();
      await mkAccount(against);
      const { case_number } = await fileAgainst(wphone(), against);
      await tie(m, against);                       // the moderator's own filing
      await assert.rejects(
        () => asGiven(m, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                        [case_number])), routed);
      // The control: another moderator decides it, so the refusal was the bar.
      await asGiven(other, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                          [case_number]));
      assert.equal((await caseRow(case_number)).status, 'inReview');
    });

  test('and related to the COMPLAINANT: refused too', async () => {
    const m = await elevateW();
    const complainant = wphone();
    await mkAccount(complainant);
    const { case_number } = await fileAgainst(complainant, wphone());
    await tie(m, complainant);
    await assert.rejects(
      () => asGiven(m, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                      [case_number])), routed);
  });

  test('but a complaint a PARTY filed against the moderator does not bar', async () => {
    // The direction test. Swap the arguments inside `complaint_conflict` and
    // this reds — a party could then veto their own case by naming a moderator.
    const m = await elevateW();
    const against = wphone();
    await mkAccount(against);
    const { case_number } = await fileAgainst(wphone(), against);
    await db.query(                                 // the PARTY's act, not the moderator's
      `SELECT complaint_register($1,$2,'ad'::complaint_category,$3,$4,'',NULL::bytea,$5)`,
      ['طرف', against, 'شكوى ضد الوسيط',
       'تفاصيل كافية لوصف شكوى تقدم بها الطرف ضد الوسيط نفسه.', m.phone]);
    await asGiven(m, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                    [case_number]));
    assert.equal((await caseRow(case_number)).status, 'inReview');
  });

  test('an UNREGISTERED party still bars, which id-first would have missed', async () => {
    // The register is a public door: neither party need have an account, and
    // `accounts_related` takes ids. Written id-first, an unregistered party is
    // related to nobody by construction — least protection for exactly the
    // people the register exists for. The phone arm is the whole computable
    // surface for them, and it is needed on BOTH sides (`mokawlon-2f`,
    // `mokawlon-e6`).
    //
    // Each half carries its positive control — the same door with the tie
    // removed must NOT bar — so a pass means unrelated rather than uncomputed.
    for (const side of ['against', 'complainant']) {
      const m = await elevateW();
      const stranger = wphone();                    // deliberately no account
      const { case_number } = side === 'against'
        ? await fileAgainst(wphone(), stranger)
        : await fileAgainst(stranger, wphone());
      await tie(m, stranger);
      await assert.rejects(
        () => asGiven(m, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                        [case_number])), routed,
        `an unregistered ${side} party did not bar`);

      const clean = await elevateW();               // control: no tie at all
      const other = wphone();
      const second = side === 'against'
        ? await fileAgainst(wphone(), other)
        : await fileAgainst(other, wphone());
      await asGiven(clean, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                          [second.case_number]));
      assert.equal((await caseRow(second.case_number)).status, 'inReview',
        `the control did not decide, so the ${side} refusal proved nothing`);
    }
  });

  test('with EVERY moderator barred the decision goes ahead, said on the record', async () => {
    // Deadlock is the one exception, because refusing here breaches an SLA on
    // the regulated artefact rather than delaying something. A bar on ONE
    // moderator is routing and is covered above.
    const m = await elevateW();
    try {
      await ownLiveSet([m]);
      const against = wphone();
      await mkAccount(against);
      const complainant = wphone();
      const { case_number } = await fileAgainst(complainant, against);
      await tie(m, against);
      const before = await stages(case_number);
      await asGiven(m, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                      [case_number]));
      assert.equal((await caseRow(case_number)).status, 'inReview', 'deadlock did not decide');
      assert.equal(await stages(case_number), before + 2,
        'the decision and the note that it was taken in conflict are both stages');
      // AND THE ADMISSION IS THE REGISTER'S, NOT THE COMPLAINANT'S (0276, c8's finding): the
      // file holds both stages, the pair's reader and the public view hold the decision only.
      const mine = (await db.query('SELECT actor::text AS actor, note, action::text AS action FROM complaint_track_timeline($1,$2)',
                                   [case_number, complainant])).rows;
      assert.equal(mine.length, before + 1, 'the complainant\'s view is not the file minus the admission');
      assert.ok(mine.some((r) => r.action === 'underStudy'), 'the decision itself is hidden from the complainant');
      assert.ok(!mine.some((r) => /صلة/.test(r.note)), 'the conflict admission reached the complainant');
      assert.equal((await db.query(
        `SELECT count(*)::int AS v FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id
          WHERE c.case_number = $1 AND NOT t.public AND t.note ~ 'صلة'`, [case_number])).rows[0].v, 1,
        'the admission is not in the register as an internal note');
      assert.equal((await db.query(
        `SELECT count(*)::int AS v FROM complaint_timeline_public p JOIN complaints c ON c.id = p.complaint_id
          WHERE c.case_number = $1 AND p.note ~ 'صلة'`, [case_number])).rows[0].v, 0,
        'the public view carries the admission');
      // A writer that does not say is refused at the call: there is no five-argument stage.
      await assert.rejects(() => db.query(
        `SELECT complaint_stage((SELECT id FROM complaints WHERE case_number = $1), 'inReview', 'none', 'platform', 'x')`,
        [case_number]), (e) => e.code === '42883', 'a stage was written without saying whether it is public');
      assert.equal((await db.query(
        `SELECT count(*)::int AS v FROM outbox WHERE event_type = 'complaint.decided_in_conflict'`
      )).rows[0].v > 0, true, 'the decision wrote no event for the owner (0431\'s sweep is what tells them, and its test reads their inbox)');
    } finally { await restoreSeeded(); }
  });

  test('the permit needs a moderator to exist, and the list does not', async () => {
    // The divergence row (`mokawlon-e6`). With NO live moderators the permit is
    // FALSE — there is nobody to permit, and without that clause "every live
    // moderator is barred" would be vacuously true over an empty set. But the
    // case is MORE stuck, not less, so the list must show it: inheriting the
    // permit's guard would silence the safety net exactly when it matters.
    const m = await elevateW();
    try {
      const against = wphone();
      await mkAccount(against);
      const { case_number } = await fileAgainst(wphone(), against);
      await tie(m, against);
      const id = (await caseRow(case_number)).id;

      await ownLiveSet([m]);                        // all barred, one alive
      assert.equal(await one('SELECT complaint_undecidable($1) AS v', [id]), true);
      assert.equal(await one('SELECT NOT complaint_has_decider($1, false) AS v', [id]), true,
        'a real deadlock must make the list NON-empty, or its emptiness proves nothing');

      await ownLiveSet([]);                         // nobody alive at all
      assert.equal(await one('SELECT complaint_undecidable($1) AS v', [id]), false,
        'with no moderators there is nobody to permit');
      assert.equal(await one('SELECT NOT complaint_has_decider($1, false) AS v', [id]), true,
        'and the case is more stuck, not less — the list must still show it');
    } finally { await restoreSeeded(); }
  });

  test('the phone-only arm is pinned to the list as well as the door', async () => {
    // `mokawlon-3a`: the watchdog is BUILT FROM THE BAR'S OWN MACHINERY, so it
    // cannot independently detect a bar bug. A missing arm un-bars the moderator
    // AND makes them a phantom decider, so the case vanishes from the list that
    // exists to surface it — both halves fail in the same direction, and either
    // test alone passes on the broken build. Pinning them in ONE fixture is what
    // catches the class; every future arm added to relatedness needs its own.
    const m = await elevateW();
    try {
      const stranger = wphone();                    // never registered
      const { case_number } = await fileAgainst(wphone(), stranger);
      await tie(m, stranger);                       // phone-only, on the against side
      await ownLiveSet([m]);
      const listed = await asGiven(m, async () => (await db.query(
        'SELECT case_number FROM complaints_no_decider()')).rows.map((r) => r.case_number));
      assert.ok(listed.includes(case_number),
        'the case is invisible to the list built to surface it');
      const before = await stages(case_number);
      await asGiven(m, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                      [case_number]));
      assert.equal(await stages(case_number), before + 2,
        'and the decision went through unremarked, so nothing recorded the conflict');
    } finally { await restoreSeeded(); }
  });

  test('the worker raises the stuck cases, and the app may not', async () => {
    // A list is pull and the clock is not (`mokawlon-3a`), so the worker pushes.
    const m = await elevateW();
    try {
      const against = wphone();
      await mkAccount(against);
      const { case_number } = await fileAgainst(wphone(), against);
      await tie(m, against);
      await ownLiveSet([m]);
      assert.ok(await one('SELECT complaints_undecided_alert() AS v') >= 1,
        'a genuinely stuck case raised nothing');
      assert.equal(await one(
        `SELECT count(*)::int AS v FROM outbox WHERE event_type = 'complaint.no_decider'`) >= 1,
        true);
      assert.equal(await one(
        `SELECT has_function_privilege('mokawlon_app','complaints_undecided_alert()','EXECUTE') AS v`),
        false, 'the app must not run the sweep — that is the worker\'s');
      assert.ok(case_number);
    } finally { await restoreSeeded(); }
  });

  test('decision AH: the alert hands a deadlocked case to the platform', async () => {
    // THREE READINGS ON ONE FIXTURE, because two cannot tell the difference.
    // The alert fires when `complaint_has_decider(case, true)` is FALSE:
    //   marked   -> P1/P2 are dropped, only the conflicted M remains -> FIRES
    //   unmarked -> P1/P2 are ordinary unconflicted deciders         -> SILENT
    // and SILENCE IS ALSO WHAT AN UNBUILT BENCH PRODUCES (`mokawlon-e6`): this
    // suite seeds no moderators of its own, so the predicate is
    // false-for-everything by default and a two-arm test would pass without the
    // exclusion existing at all. The third reading rules that out by firing with
    // no exclusion involved. The variable held constant differs per arm — the
    // conflict between one and two, the flag between two and three
    // (`mokawlon-3a`, whose structure was right and whose polarity was not).
    const m = await elevateW(), p1 = await elevateW(), p2 = await elevateW();
    try {
      const against = wphone();
      await mkAccount(against);
      const { case_number } = await fileAgainst(wphone(), against);
      await tie(m, against);                         // only M is conflicted
      await ownLiveSet([m, p1, p2]);
      const id = (await caseRow(case_number)).id;
      const emitted = async () => (await db.query(
        `SELECT count(*)::int AS v FROM outbox
          WHERE event_type = 'complaint.no_decider' AND aggregate_id = $1`, [id])).rows[0].v;
      // AND THE DEDUPE WOULD ANSWER FOR THE SILENT ARM IF THIS WERE NOT HERE.
      // The sweep is deduped per case per rolling 24 hours off the outbox, so
      // once arm one has emitted, arm two stays quiet whatever the exclusion
      // does — the control would be measuring the dedupe and reporting the
      // exclusion. Clearing this case's rows first is what keeps the three arms
      // comparable.
      const sweep = async () => {
        await db.query(`DELETE FROM outbox
                         WHERE event_type = 'complaint.no_decider' AND aggregate_id = $1`, [id]);
        await one('SELECT complaints_undecided_alert() AS v');
        return emitted();
      };
      const platform = (on) => db.query(
        'UPDATE accounts SET is_platform = $2 WHERE id = ANY($1::uuid[])', [[p1.mod, p2.mod], on]);

      await platform(true);
      assert.equal(await sweep(), 1,
        'marked: the ordinary bench is deadlocked, so the case is the owner\'s and they are told');
      await platform(false);
      assert.equal(await sweep(), 0,
        'unmarked: they count as ordinary unconflicted deciders, so nothing is stuck');
      await tie(p1, against);
      await tie(p2, against);
      assert.equal(await sweep(), 1,
        'and unmarked it CAN still fire — so the silence above was the platform being counted, not a dead bench');
      // THE ADDRESSEE, which is the half the alert had no way to carry before
      // AH, in BOTH its states. The empty one is asserted for the KEY as well as
      // the value: `payload->'to'` compared against `[]` with a `?? []` fallback
      // would pass just as happily on a field that was never written, which is
      // the shape this suite exists to catch.
      assert.equal(await one(
        `SELECT payload ? 'to' AS v FROM outbox
          WHERE event_type = 'complaint.no_decider' AND aggregate_id = $1`, [id]), true,
        'the field must be written even when nobody is marked');
      assert.deepEqual(await one(
        `SELECT payload->'to' AS v FROM outbox
          WHERE event_type = 'complaint.no_decider' AND aggregate_id = $1`, [id]), [],
        'nobody is marked on this arm, so it is empty rather than absent');
      // A FOURTH READING, and the only one where the addressee has anybody in
      // it: marked AND conflicted. It still fires — the exclusion drops P1/P2
      // and the conflicted M is all that is left either way — so this isolates
      // the payload from the firing, which the three arms above do not.
      await platform(true);
      assert.equal(await sweep(), 1,
        'marked and conflicted: still nobody on the ordinary bench, so it still fires');
      assert.deepEqual(await one(
        `SELECT payload->'to' AS v FROM outbox
          WHERE event_type = 'complaint.no_decider' AND aggregate_id = $1`, [id]),
        [p1.mod, p2.mod].sort(),
        'and it now names who to wake, which is the thing the payload could not carry');
    } finally { await restoreSeeded(); }
  });

  test('the complainant-account arm carries its own direction', async () => {
    // MC6 SURVIVED the first round, for the recurring reason: the COMPLAINANT
    // test above ties the moderator by FILING A COMPLAINT, which trips the
    // phone-only arm too. Two arms fire on one fixture, so neither is asserted
    // alone and reversing this one changed nothing that was watched. A report is
    // directional in `accounts_related` and is NOT a complaint, so it isolates
    // this arm — and each half below dies on the swap from its own side.
    const m = await elevateW();
    const complainant = wphone();
    const cid = await mkAccount(complainant);
    const { case_number } = await fileAgainst(complainant, wphone());
    await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary)
                    VALUES ($1,$2,'profile','spam','بلاغ')`, [m.mod, cid]);   // the MODERATOR's act
    await assert.rejects(
      () => asGiven(m, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                      [case_number])), routed);

    const m2 = await elevateW();                   // and the other way round: no bar
    const other = wphone();
    const oid = await mkAccount(other);
    const second = await fileAgainst(other, wphone());
    await db.query(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary)
                    VALUES ($1,$2,'profile','spam','بلاغ')`, [oid, m2.mod]);  // the PARTY's act
    await asGiven(m2, () => db.query(`SELECT complaint_decide($1,'inReview','underStudy')`,
                                     [second.case_number]));
    assert.equal((await caseRow(second.case_number)).status, 'inReview');
  });

  test('and with no live moderator at all the worker still raises it', async () => {
    // The divergence row, on the artefact that can actually see it. The permit
    // needs a live moderator to exist; the ALERT must not, because a case with
    // nobody to decide it is MORE stuck and its clock is still running.
    //
    // Deliberately NOT asserted through `complaints_no_decider()`:
    // `app_is_moderator()` joins `moderators`, so with none live that function
    // returns empty to every caller and the two predicates cannot be told apart
    // through it. The alert gates on `app_is_system()`, so it is what covers it.
    const m = await elevateW();
    try {
      const against = wphone();
      await mkAccount(against);
      const { case_number } = await fileAgainst(wphone(), against);
      await tie(m, against);
      await ownLiveSet([]);                        // nobody live at all
      const id = (await caseRow(case_number)).id;
      assert.equal(await one('SELECT complaint_undecidable($1) AS v', [id]), false,
        'with nobody live there is nobody to permit');
      assert.ok(await one('SELECT complaints_undecided_alert() AS v') >= 1,
        'and the case must still be raised — this is the row the permit excludes');
      assert.equal(await one(
        `SELECT count(*)::int AS v FROM outbox o JOIN complaints c ON c.id::text = o.aggregate_id
          WHERE o.event_type = 'complaint.no_decider' AND c.case_number = $1`, [case_number]), 1);
    } finally { await restoreSeeded(); }
  });

  test('and it says so once a day, not twice across midnight', async () => {
    // `mokawlon-3a`: keyed on the calendar date, a case stuck at 23:59 alerts
    // again at 00:01 — twice in two minutes, then silence for a day. Two sweeps
    // back to back stand in for that boundary: the window is what suppresses the
    // second, so a date key fails this exactly as midnight would.
    const m = await elevateW();
    try {
      const against = wphone();
      await mkAccount(against);
      const { case_number } = await fileAgainst(wphone(), against);
      await tie(m, against);
      await ownLiveSet([m]);
      const emitted = async () => (await db.query(
        `SELECT count(*)::int AS v FROM outbox o
           JOIN complaints c ON c.id::text = o.aggregate_id
          WHERE o.event_type = 'complaint.no_decider' AND c.case_number = $1`,
        [case_number])).rows[0].v;
      assert.ok(await one('SELECT complaints_undecided_alert() AS v') >= 1,
        'a genuinely stuck case raised nothing on the first sweep');
      assert.equal(await emitted(), 1);
      await one('SELECT complaints_undecided_alert() AS v');   // the sweep runs again
      assert.equal(await emitted(), 1,
        'a rolling 24h, not a calendar day — the second sweep must stay quiet');
      // AND IT REOPENS AFTER A DAY, which is the half that makes the window the
      // mechanism rather than a coincidence. The assertion above passed on a
      // BROKEN build until the dedupe key went to microseconds: two sweeps in
      // one second minted the same key and ON CONFLICT swallowed the second, so
      // it was the key staying quiet, not the window. Backdating can only be let
      // through by a time-based guard, and a calendar-day key cannot pass it.
      await db.query(`UPDATE outbox SET created_at = now() - interval '25 hours'
                       WHERE event_type = 'complaint.no_decider' AND aggregate_id = $1`,
                     [(await caseRow(case_number)).id]);
      await one('SELECT complaints_undecided_alert() AS v');
      assert.equal(await emitted(), 2, 'after a day it is worth saying again');
    } finally { await restoreSeeded(); }
  });
});
