// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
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

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const JS = 'functions/complaints.js';
const SQL = 'packages/db/migrations/0130_complaints.sql';

let db, mod, modSession;
before(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon' });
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
      (e) => e.message === 'invalid_details');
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
      (e) => e.message === 'invalid_details');
    assert.ok(await file({ details: 'ت'.repeat(min) }));
  });

  test('a complaint we cannot answer is refused', async () => {
    await assert.rejects(() => file({ phone: 'ليس رقمًا' }), (e) => e.message === 'invalid_phone');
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
                                    ['20 days', '20 يوماً']]) {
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
      (e) => e.message === 'appeal_closed');
  });

  test('a withdrawn case has nothing to appeal against', async () => {
    const { case_number, phone } = await file();
    await db.query('SELECT complaint_withdraw($1,$2)', [case_number, phone]);
    await assert.rejects(() => db.query('SELECT complaint_appeal($1,$2,$3)',
      [case_number, phone, 'أريد أن أعيد فتح ما سحبته بنفسي.']),
      (e) => e.message === 'appeal_closed');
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
      (e) => e.message === 'too_many_files');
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
      (e) => e.message === 'case_closed');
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
