// منصة مقاولون — 0523 (pathwalk round 5, items 46 and 47): a moderator's move on a complaint is named for what it is, and the
// complainant's reply, attachment and withdrawal tell the moderators who may decide the case.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Everything here is read from each receiver's `notifications`, after a write made the way production makes it: the complaint doors
// on the APP role, the complainant's as nobody (the API calls them as `anon`), the moderator's elevated, with a session. Never from the
// outbox, and never from a write in ETL mode, where every notice is skipped by design; the one ETL arm says it only controls.
//   F  the definer is 0509's body with four counted changes (0301's method), the installed text is this migration's, and its grants
//      are as 0407 left them
//   46 a clarification request, the start of work, any other move and a closure each read as what they are, to the complainant and to
//      the respondent in their own words; a conflicted decision's internal line tells nobody and is read as the stage before
//   47 a reply (answering a request, or not), an attachment and a withdrawal each tell the moderators who may decide the case: not the
//      tied, unless nobody is free; not the revoked, the complainant, the respondent or the actor; once while unread, by title
//   a file added to a closed case: inside the appeal window it is an attachment and rings the free moderators (pathwalk's decision,
//      27 Nov); past the window, or on a withdrawn case, nobody is told
//   the dedupe probe: the INSTALLED doorbell statement, cut from pg_proc.prosrc with its plpgsql variables made typed parameters, is
//      prepared and EXPLAINed by the owner (custom and generic plan) and must be served by notifications_system_recent. THE INDEX
//      IT PINS IS THIS FIXTURE'S: with 3,300 notices of which a tenth are unread `system` ones, that is the cheapest. At about 1% unread
//      `system` notices (2,000 over 200,000) the planner may take `notifications_unread` instead, an unparameterised scan of every unread
//      `system` notice, once per moderator, at 5 to 15 ms under the case's lock; by 5% unread it is back on this index. Bounded, and
//      accepted (pathwalk, 27 Nov); the test claims what the fixture shows and no more.
//   the words of both are written here from the owner's settled copy and never read from the function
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
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_clarification_request_is_not_a_decision_and_a_reply_tells_the_moderators.sql'));
const FILE_0375 = FILES.find((f) => f.endsWith('_a_complaint_notice_opens_its_case.sql'));

// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  complainant: '+966552190531', respondent: '+966552190532', modA: '+966552190533', modB: '+966552190534', modT: '+966552190535',
  modRev: '+966552190536', modC: '+966552190537', modR: '+966552190538', guest: '+966552190539',
};
const MODERATORS = ['modA', 'modB', 'modT', 'modRev', 'modC', 'modR'];
const LOCAL = (p) => `0${p.slice(4)}`;
const ISO = (s) => `⁦${s}⁩`;

// ---- the words: the owner's settled copy (27 Nov 2026), written here --------------------------------------------------------------
const SAY = {
  // 46, to the parties. [title, body], by the case number and, for «moved», by the status's own label.
  asked: {
    complainant: (n) => [`مطلوب إيضاح منك في الشكوى ${ISO(n)}`,
      'طلبنا منك إيضاحًا لاستكمال دراسة الشكوى. افتح الشكوى لقراءة الطلب وإرسال ردك، ومدة المعالجة متوقفة حتى نستلم ردك.'],
    respondent: (n) => [`طُلب إيضاح من مقدم الشكوى ${ISO(n)}`,
      'حالة الشكوى الآن: بانتظار إيضاح من مقدم الشكوى، ولا يلزمك أي إجراء الآن.'],
  },
  started: (n) => [`بدأت معالجة الشكوى ${ISO(n)}`, 'حالة الشكوى الآن: قيد المعالجة. سنبلغك عند صدور القرار.'],
  moved: (n, label) => [`تحديث على الشكوى ${ISO(n)}`, `حالة الشكوى الآن: ${label}. افتح الشكوى لمتابعة آخر ما تم فيها.`],
  closed: (n, label) => [`صدر قرار في الشكوى ${ISO(n)}`, `حالة الشكوى الآن: ${label}.`],
  // 47, to the moderators.
  answered: (n) => [`رد على طلب الإيضاح في الشكوى ${ISO(n)}`,
    'ردّ مقدم الشكوى على طلب الإيضاح، فعادت الشكوى إلى «قيد المعالجة» واستؤنفت مدة المعالجة. اقرأ الرد في سجل الشكاوى.'],
  replied: (n) => [`رد جديد على الشكوى ${ISO(n)}`, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى. اقرأه في سجل الشكاوى.'],
  attached: (n) => [`مرفقات جديدة على الشكوى ${ISO(n)}`, 'أضاف مقدم الشكوى مرفقات جديدة. افتح الشكوى في سجل الشكاوى لمعاينتها.'],
  withdrawn: (n) => [`سُحبت الشكوى ${ISO(n)}`, 'سحب مقدم الشكوى شكواه، فأُغلقت ولا يلزم اتخاذ قرار فيها.'],
  // What the respondent has always been told of a complainant's step (0373): unchanged by this migration.
  respondentReplied: (n) => [`رد جديد على الشكوى ${ISO(n)}`, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى.'],
  respondentAttached: (n) => [`مرفقات جديدة على الشكوى ${ISO(n)}`, 'أرفق مقدم الشكوى مستندًا جديدًا بالشكوى.'],
  respondentWithdrawn: (n) => [`سُحبت الشكوى ${ISO(n)}`, 'سحب مقدم الشكوى شكواه.'],
};
const LABEL = { received: 'مقيّدة ومستلمة', inReview: 'قيد المعالجة', resolved: 'تمت المعالجة', rejected: 'مغلقة دون إجراء' };
/** The old words: no notice this migration writes carries any of them. */
const OLD_WORDS = ['صدر قرار في الشكوى', 'بانتظار إيضاح منك'];

// ---- file against file: the counted changes, applied to 0509's text ---------------------------------------------------------------
// Written here and applied to the PREVIOUS MIGRATION'S TEXT, not to the installed function it was made from, so a body that changed
// in any other place, or a change that hit twice, shows as a difference (0407's test, 0301's method).
const SUBS = [
  // v_me uuid := app_account_id();
  [`  v_me uuid := app_account_id();
BEGIN
`,
   `  v_me uuid := app_account_id();
  v_before complaint_status;   -- 0523: the stage before this one, public or internal
  v_kind text;                 -- 0523: which move of a moderator's a decided step is
  v_undecidable boolean;       -- 0523: nobody is free to decide the case: every live moderator is tied to it (0165)
BEGIN
`, 1],
  // ELSE 'replied' END;
  [`    ELSE 'replied' END;
`,
   `    ELSE 'replied' END;

  -- 0523: the stage before this one, public or internal. A conflicted decision writes its internal admission line after the public one
  -- with the same status, so the line before is always the last status the case had. The first stage has none.
  SELECT t.status INTO v_before FROM complaint_timeline t
   WHERE t.complaint_id = NEW.complaint_id AND t.ordinal = NEW.ordinal - 1;
`, 1],
  // INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
  [`    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT x.who, 'moderation', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || x.label || '.', true, 'complaint', c.id
      FROM (VALUES (v_complainant, v_label),
                   (v_respondent, CASE WHEN NEW.status = 'awaitingComplainant'
                                       THEN 'بانتظار إيضاح من مقدم الشكوى' ELSE v_label END)) x(who, label)
     WHERE x.who IS NOT NULL;
`,
   `    -- 0523 (46): a moderator's move is named for what it is. A closure is a decision; a request for a clarification is a request; work
    -- starting is a start (any other status before it, an appealed case included); every other move is an update.
    v_kind := CASE
      WHEN NEW.status IN ('resolved', 'rejected') THEN 'closed'
      WHEN NEW.status = 'awaitingComplainant' THEN 'asked'
      WHEN NEW.status = 'inReview' AND v_before IS DISTINCT FROM 'inReview' THEN 'started'
      ELSE 'moved' END;
    INSERT INTO notifications (account_id, type, title, body, by_system, opens, target_id)
    SELECT x.who, 'moderation', k.title, k.body, true, 'complaint', c.id
      FROM (VALUES (v_complainant, 'complainant'), (v_respondent, 'respondent')) x(who, side)
      JOIN (VALUES
        ('closed', 'complainant', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '.'),
        ('closed', 'respondent', 'صدر قرار في الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '.'),
        ('asked', 'complainant', 'مطلوب إيضاح منك في الشكوى ' || v_case,
         'طلبنا منك إيضاحًا لاستكمال دراسة الشكوى. افتح الشكوى لقراءة الطلب وإرسال ردك، ومدة المعالجة متوقفة حتى نستلم ردك.'),
        ('asked', 'respondent', 'طُلب إيضاح من مقدم الشكوى ' || v_case,
         'حالة الشكوى الآن: بانتظار إيضاح من مقدم الشكوى، ولا يلزمك أي إجراء الآن.'),
        ('started', 'complainant', 'بدأت معالجة الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. سنبلغك عند صدور القرار.'),
        ('started', 'respondent', 'بدأت معالجة الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. سنبلغك عند صدور القرار.'),
        ('moved', 'complainant', 'تحديث على الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. افتح الشكوى لمتابعة آخر ما تم فيها.'),
        ('moved', 'respondent', 'تحديث على الشكوى ' || v_case, 'حالة الشكوى الآن: ' || v_label || '. افتح الشكوى لمتابعة آخر ما تم فيها.')
      ) k(kind, side, title, body) ON k.kind = v_kind AND k.side = x.side
     WHERE x.who IS NOT NULL;
`, 1],
  // END IF;
  [`  END IF;
  RETURN NULL;
END `,
   `  END IF;

  -- 0523 (47): a reply, an attachment and a withdrawal of the complainant's tell the moderators who may decide the case. The complainant,
  -- the respondent and the actor are the variables above, already nulled where they coincide, so each is excluded as himself.
  IF v_step IN ('replied', 'attached', 'withdrawn') THEN
    v_undecidable := complaint_undecidable(c.id);
    INSERT INTO notifications (account_id, type, title, body, by_system, opens)
    SELECT m.account_id, 'system', s.title, s.body, true, 'complaintQueue'
      FROM moderators m,
           (VALUES
             ('answered', 'رد على طلب الإيضاح في الشكوى ' || v_case,
              'ردّ مقدم الشكوى على طلب الإيضاح، فعادت الشكوى إلى «قيد المعالجة» واستؤنفت مدة المعالجة. اقرأ الرد في سجل الشكاوى.'),
             ('replied', 'رد جديد على الشكوى ' || v_case, 'أضاف مقدم الشكوى ردًا جديدًا على الشكوى. اقرأه في سجل الشكاوى.'),
             ('attached', 'مرفقات جديدة على الشكوى ' || v_case,
              'أضاف مقدم الشكوى مرفقات جديدة. افتح الشكوى في سجل الشكاوى لمعاينتها.'),
             ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه، فأُغلقت ولا يلزم اتخاذ قرار فيها.')
           ) s(step, title, body)
     WHERE s.step = CASE WHEN v_step = 'replied' AND v_before = 'awaitingComplainant' THEN 'answered' ELSE v_step END
       AND m.revoked_at IS NULL
       AND m.account_id IS DISTINCT FROM v_me
       AND m.account_id IS DISTINCT FROM v_complainant
       AND m.account_id IS DISTINCT FROM v_respondent
       -- The decision door's own permit (0352): not tied to the case, or nobody is free to decide it.
       AND (v_undecidable OR NOT complaint_conflict(m.account_id, c.id))
       -- Told of this kind of step on this case within the quarter hour, and not read yet: this one rides that notice.
       AND NOT EXISTS (SELECT 1 FROM notifications n
                        WHERE n.account_id = m.account_id AND n.type = 'system' AND n.by_system
                          AND n.title = s.title AND n.created_at > now() - interval '15 minutes'
                          AND NOT n.read);
  END IF;
  RETURN NULL;
END `, 1],
];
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
  for (const f of [...files].reverse()) {
    const found = bodies(f, name);
    if (found.length) return { file: f, body: found.at(-1) };
  }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;
const apply = (body, subs) => {
  let out = body;
  for (const [from, to, count] of subs) {
    assert.equal(occurrences(out, from), count, `«${from.slice(0, 70)}» is in the previous body ${occurrences(out, from)} time(s), the list says ${count}`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, 'the substitutions changed nothing');
  return out;
};

// ---- the database ----------------------------------------------------------------------------------------------------------------
let db, app, strangers = [];
const id = {}, session = {};

async function asEtl(fn) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const out = await fn(); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => asEtl(async () => {
  const mine = '(SELECT id FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1))';
  await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${mine}`, [Object.values(PH)]);
  await db.query(`DELETE FROM complaint_evidence WHERE complaint_id IN ${mine}`, [Object.values(PH)]);
  await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [Object.values(PH)]);
  await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [Object.values(PH)]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
});

before(async () => {
  assert.ok(FILE && FILE_0375, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  // «Every moderator is tied» is a universal over every LIVE moderator, so this file owns that set, as 0373 and 0130 do: whoever
  // another file left live is retired for the run and given back at the end.
  strangers = (await db.query('SELECT account_id FROM moderators WHERE revoked_at IS NULL')).rows.map((r) => r.account_id);
  await db.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL');
  for (const [who, phone] of Object.entries(PH)) {
    if (who === 'guest') continue;   // a phone with no account: the case is filed from it and nobody holds it
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [phone])).rows[0].id;
  }
  for (const who of MODERATORS) {
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id[who]]);
    session[who] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id[who]])).rows[0].id;
    await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [id[who], session[who]]);
  }
  // modT is TIED to the complainant and to modC: he filed a complaint naming each number (the phone-only arm of complaint_conflict,
  // computable whether or not the person ever registered).
  await live('modT');
  await file({ from: PH.modT, against: PH.complainant });
  await file({ from: PH.modT, against: PH.modC });
  await live('modA', 'modB', 'modT');
});
after(async () => {
  try {
    if (db) {
      await cleanup();
      await db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1)', [strangers]);
    }
  } finally { await db?.end(); await app?.end(); }
});

/** The live moderators among this file's cast are exactly these; modRev is always revoked, and nobody else of any file is live. */
const live = (...who) => db.query(
  'UPDATE moderators SET revoked_at = CASE WHEN account_id = ANY($1) THEN NULL ELSE now() END WHERE account_id = ANY($2)',
  [who.map((w) => id[w]), MODERATORS.map((w) => id[w])]);

/** `sql` on the app role. `who` null: nobody, as the public complaint doors are called; else that account with its session. */
async function asApp(who, sql, params = [], role = 'user') {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role',$1,true), set_config('app.account_id',$2,true), set_config('app.session_id',$3,true)",
      [who ? role : 'anon', who ? id[who] : '', who ? session[who] : '']);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}

// The doors, as the API calls them.
async function file({ from = PH.complainant, against = PH.respondent } = {}) {
  const [row] = await asApp(null, `SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
      p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
      p_against_phone => $2)`, [LOCAL(from), against ? LOCAL(against) : null]);
  const { rows: [c] } = await db.query('SELECT id, case_number FROM complaints WHERE case_number = $1', [row.case_number]);
  return { no: c.case_number, id: c.id };
}
const decide = (who, no, status, action, note = 'تمت المراجعة.') =>
  asApp(who, 'SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)', [no, status, action, note], 'moderator');
const respond = (no, { from = PH.complainant, by = null } = {}) =>
  asApp(by, 'SELECT complaint_respond($1, $2, $3) AS ok', [no, LOCAL(from), 'أرفقت التوضيح المطلوب.']);
const attach = async (no, ordinal, from = PH.complainant) => {
  await asApp(null, "SELECT complaint_attach($1, $2, 'العقد', 'image/jpeg', 1200)", [no, LOCAL(from)]);
  return (await asApp(null, "SELECT complaint_evidence_complete($1, $2, $3, 1200, 'image/jpeg') AS v", [no, LOCAL(from), ordinal]))[0].v;
};
const withdraw = (no, from = PH.complainant) => asApp(null, "SELECT complaint_withdraw($1, $2, 'تمت التسوية')", [no, LOCAL(from)]);
const appeal = (no, from = PH.complainant) => asApp(null, "SELECT complaint_appeal($1, $2, 'لم يُنظر في المرفقات المقدمة')", [no, LOCAL(from)]);

const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
/** A person's notices, oldest first, with every column that says what kind of notice it is. */
const inbox = async (who) => (await db.query(
  `SELECT id, title, body, type::text AS type, by_system, actor_id, target_type, opens::text AS opens, target_id, read
     FROM notifications WHERE account_id = $1 ORDER BY id`, [id[who]])).rows;
const words = (rows) => rows.map((r) => [r.title, r.body]);
const pushed = async (notice) => Number((await db.query('SELECT count(*) FROM outbox WHERE dedupe_key = $1', [`push:${notice}`])).rows[0].count);
const show = (label, rows) => { if (process.env.MK_SHOW_ROWS) console.log(`ROWS ${label}: ${JSON.stringify(rows.map((r) => ({ title: r.title, body: r.body, type: r.type, opens: r.opens, target: r.target_id ? 'case id' : null })), null, 1)}`); };

/** The notice a party of a case holds, as the kind of notice it must be: a moderation notice from the system that opens the case. */
const partyNotice = (rows, c) => {
  assert.deepEqual(rows.map((r) => [r.type, r.by_system, r.actor_id, r.target_type, r.opens, r.target_id, r.read]),
    rows.map(() => ['moderation', true, null, null, 'complaint', c.id, false]));
};
/** The notice a moderator holds: a doorbell, `system`, from the system, opening the queue, no target. */
const doorbell = (rows) => {
  assert.deepEqual(rows.map((r) => [r.type, r.by_system, r.actor_id, r.target_type, r.opens, r.target_id]),
    rows.map(() => ['system', true, null, null, 'complaintQueue', null]));
};
/** How many notices, to anybody, name this case in their title. */
const aboutCase = async (c) => Number((await db.query('SELECT count(*) FROM notifications WHERE title LIKE $1', [`%${c.no}%`])).rows[0].count);
const nobodyHolds = async (...who) => {
  for (const w of who) assert.deepEqual(await inbox(w), [], `${w} was told`);
};

// ======================================================================================================================================
describe('0523 F: the definer is 0509\'s body with four counted changes, and its grants are as 0407 left them', () => {
  test('the migration defines exactly this function once; its body is 0509\'s with the counted changes; the database holds the last migration\'s', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
    assert.deepEqual(defined, ['trg_complaint_step_tells'], 'the migration defines something other than the one definer');
    const earlier = lastDefinition('trg_complaint_step_tells', FILES.filter((f) => f < FILE));
    assert.match(earlier.file, /^0509_/, 'the previous definition of the definer is not 0509\'s');
    const mine = bodies(FILE, 'trg_complaint_step_tells');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], apply(earlier.body, SUBS), `${FILE} is not ${earlier.file}'s body plus the four counted changes: the restatement changed something else`);
    const last = lastDefinition('trg_complaint_step_tells', FILES);
    // 0579 restated it, with the complainant found by every number they held while it was theirs, and 0581 again, with an appeal told
    // by its number; each one's own test holds that its restatement is the body before it plus its counted changes and nothing else.
    assert.equal(last.file, '0581_a_complaint_move_records_an_action_that_fits_it_and_an_appeal_is_told_as_one.sql',
      'a later migration restated the definer without this test moving');
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'trg_complaint_step_tells' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].prosrc, last.body, 'the installed text is not the last migration\'s');
  });

  test('the trigger is the same one (0373), and the grants are nobody\'s but the owner\'s: not the app, the worker, the read-only role, or anyone', async () => {
    const { rows } = await db.query(
      `SELECT p.prosecdef AS definer, p.proconfig AS cfg, p.prorettype::regtype::text AS ret, pg_get_userbyid(p.proowner) AS owner,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.proname = 'trg_complaint_step_tells' AND p.pronamespace = 'public'::regnamespace`);
    assert.deepEqual(rows, [{ definer: true, cfg: ['search_path=public'], ret: 'trigger', owner: 'mokawlon_owner', app: false, worker: false, ro: false, anyone: false }]);
    const { rows: trg } = await db.query(
      `SELECT tgname, tgenabled, pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgrelid = 'complaint_timeline'::regclass AND tgfoid = 'trg_complaint_step_tells'::regproc`);
    assert.equal(trg.length, 1);
    assert.match(trg[0].def, /AFTER INSERT ON (?:public\.)?complaint_timeline FOR EACH ROW WHEN \(new\.public\) EXECUTE FUNCTION trg_complaint_step_tells\(\)/);
  });
});

// ======================================================================================================================================
describe('0523 46: a clarification request is not a decision', () => {
  test('CONTROLS: the fixtures are what the tests below assume — the tied moderator is tied, the others are not, and the case is decidable', async () => {
    await live('modA', 'modB', 'modT');
    const c = await file();
    const conflict = async (who) => (await db.query('SELECT complaint_conflict($1, $2) AS v', [id[who], c.id])).rows[0].v;
    assert.equal(await conflict('modT'), true, 'modT is not tied to the case');
    assert.equal(await conflict('modA'), false);
    assert.equal(await conflict('modB'), false);
    assert.equal((await db.query('SELECT complaint_undecidable($1) AS v', [c.id])).rows[0].v, false, 'the case is undecidable although two moderators are free');
  });

  test('a clarification request: the complainant is asked to act, the respondent is told he need not; both open the case, and nobody else is told', async () => {
    await live('modA', 'modB', 'modT');
    const c = await file();
    await fresh();
    await decide('modA', c.no, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة العقد');
    const [complainant, respondent] = [await inbox('complainant'), await inbox('respondent')];
    show('46 a clarification asked: complainant', complainant); show('46 a clarification asked: respondent', respondent);
    assert.deepEqual(words(complainant), [SAY.asked.complainant(c.no)]);
    assert.deepEqual(words(respondent), [SAY.asked.respondent(c.no)]);
    partyNotice(complainant, c); partyNotice(respondent, c);
    // The old words are gone from both, and the moderators (the asker among them) are told nothing of a moderator's own move.
    for (const r of [...complainant, ...respondent]) for (const w of OLD_WORDS) assert.ok(!r.title.includes(w) && !r.body.includes(w), `an old word is still there: ${w}`);
    await nobodyHolds('modA', 'modB', 'modT');
  });

  test('a closure is still a decision, for resolved AND for rejected, to both parties, in the status\'s own label', async () => {
    for (const [status, action] of [['resolved', 'adRemoved'], ['rejected', 'noViolationFound']]) {
      await live('modA', 'modB', 'modT');
      const c = await file();
      await fresh();
      await decide('modA', c.no, status, action, 'تم النظر.');
      const [complainant, respondent] = [await inbox('complainant'), await inbox('respondent')];
      show(`46 closed ${status}: complainant`, complainant);
      assert.deepEqual(words(complainant), [SAY.closed(c.no, LABEL[status])], status);
      assert.deepEqual(words(respondent), [SAY.closed(c.no, LABEL[status])], status);
      partyNotice(complainant, c); partyNotice(respondent, c);
    }
  });

  test('work starts: «بدأت معالجة الشكوى» to both, from received, from a clarification asked, and from an appealed case; the same move again is an update', async () => {
    await live('modA', 'modB', 'modT');
    // received -> inReview
    const c = await file();
    await fresh();
    await decide('modA', c.no, 'inReview', 'underStudy');
    show('46 work starts: complainant', await inbox('complainant'));
    assert.deepEqual([words(await inbox('complainant')), words(await inbox('respondent'))], [[SAY.started(c.no)], [SAY.started(c.no)]]);
    partyNotice(await inbox('complainant'), c); partyNotice(await inbox('respondent'), c);
    // inReview -> inReview with another action: an update, with the label, not a second start (the stage before WAS inReview).
    await fresh();
    await decide('modA', c.no, 'inReview', 'advertiserWarned');
    show('46 an update: complainant', await inbox('complainant'));
    assert.deepEqual([words(await inbox('complainant')), words(await inbox('respondent'))],
      [[SAY.moved(c.no, LABEL.inReview)], [SAY.moved(c.no, LABEL.inReview)]]);
    // inReview -> received: an update, in the label of the status written.
    await fresh();
    await decide('modA', c.no, 'received', 'none');
    assert.deepEqual([words(await inbox('complainant')), words(await inbox('respondent'))],
      [[SAY.moved(c.no, LABEL.received)], [SAY.moved(c.no, LABEL.received)]]);
    // received -> awaitingComplainant -> inReview: the moderator moves on without waiting for the answer: work starts again.
    await decide('modA', c.no, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة');
    await fresh();
    await decide('modA', c.no, 'inReview', 'underStudy', 'لن ننتظر الرد.');
    assert.deepEqual([words(await inbox('complainant')), words(await inbox('respondent'))], [[SAY.started(c.no)], [SAY.started(c.no)]]);
    // closed -> appealed (the complainant's) -> inReview (a moderator's): the same start.
    await decide('modA', c.no, 'rejected', 'noViolationFound', 'لا مخالفة.');
    await appeal(c.no);
    await fresh();
    await decide('modA', c.no, 'inReview', 'underStudy', 'نظرنا في التظلم.');
    assert.deepEqual([words(await inbox('complainant')), words(await inbox('respondent'))], [[SAY.started(c.no)], [SAY.started(c.no)]]);
    partyNotice(await inbox('complainant'), c);
  });

  test('a conflicted decision writes an internal line after the public one: the parties are told once, and the next step reads the stage before as that status', async () => {
    // Every live moderator is tied (the complainant is a moderator, the respondent is a moderator, and modT filed against the
    // complainant), so nobody is free to decide and the tied modT may.
    await live('modC', 'modR', 'modT');
    const c = await file({ from: PH.modC, against: PH.modR });
    assert.equal((await db.query('SELECT complaint_undecidable($1) AS v', [c.id])).rows[0].v, true, 'CONTROL: the case is undecidable');
    await fresh();
    await decide('modT', c.no, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة العقد');
    const { rows: lines } = await db.query('SELECT status::text AS status, actor::text AS actor, public FROM complaint_timeline WHERE complaint_id = $1 ORDER BY ordinal', [c.id]);
    assert.deepEqual(lines.slice(-2).map((l) => [l.status, l.actor, l.public]), [['awaitingComplainant', 'platform', true], ['awaitingComplainant', 'platform', false]],
      'CONTROL: the decision wrote its public line and then the internal admission');
    assert.deepEqual(words(await inbox('modC')), [SAY.asked.complainant(c.no)], 'the complainant was told other than once');
    assert.deepEqual(words(await inbox('modR')), [SAY.asked.respondent(c.no)], 'the respondent was told other than once');
    await nobodyHolds('modT');
    // The complainant answers: the stage before is the INTERNAL line, whose status is the request's, so it answers a request.
    await fresh();
    await respond(c.no, { from: PH.modC });
    assert.deepEqual(words(await inbox('modT')), [SAY.answered(c.no)], 'a reply after a conflicted request was not read as answering it');
  });

  test('CONTROLS: a complainant with no account is told nothing and the respondent is told; an ETL load tells nobody (it only controls: notices are skipped there by design)', async () => {
    await live('modA', 'modB');
    const c = await file({ from: PH.guest });
    await fresh();
    await decide('modA', c.no, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة العقد');
    assert.deepEqual(words(await inbox('respondent')), [SAY.asked.respondent(c.no)]);
    await nobodyHolds('modA', 'modB');
    assert.equal(await aboutCase(c), 1, 'a phone with no account was told, or someone stood in for it: the only notice is the respondent\'s');
    // ETL: the same stage written by the loader. A «tells nobody» that holds here would hold for any trigger, so it proves nothing by
    // itself; it is here so a reader sees the line that does not tell, beside the one that does (the decision above).
    await fresh();
    await asEtl(() => db.query(`INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, public)
      SELECT $1, max(ordinal) + 1, 'inReview', 'underStudy', 'platform', 'محمّل', true FROM complaint_timeline WHERE complaint_id = $1`, [c.id]));
    assert.equal(await aboutCase(c), 0);
    await nobodyHolds('respondent', 'modA', 'modB');
  });
});

// ======================================================================================================================================
describe('0523 47: the complainant\'s reply, attachment and withdrawal tell the moderators who may decide the case', () => {
  test('a reply that answers a request: every free moderator holds the one notice, a doorbell that opens the queue; the respondent keeps his own; the complainant is not told of her own act', async () => {
    await live('modA', 'modB', 'modT');
    const c = await file();
    await decide('modA', c.no, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة العقد');
    await fresh();
    assert.equal((await respond(c.no))[0].ok, true);
    const [a, b] = [await inbox('modA'), await inbox('modB')];
    show('47 a reply answering a request: moderator', a);
    assert.deepEqual([words(a), words(b)], [[SAY.answered(c.no)], [SAY.answered(c.no)]],
      'the asker is told too: a complainant\'s step has no actor, so the moderator who asked is one of those who may read the answer');
    doorbell(a); doorbell(b);
    assert.deepEqual(words(await inbox('respondent')), [SAY.respondentReplied(c.no)], 'the respondent\'s own notice moved');
    partyNotice(await inbox('respondent'), c);
    await nobodyHolds('complainant', 'modT');   // the tied moderator is not free to decide this case, and a free one exists
  });

  test('a plain reply is another notice with another title; a second one while the first is unread rides it, and one for another case does not', async () => {
    await live('modA', 'modB', 'modT');
    const c = await file();
    await fresh();
    await respond(c.no);
    show('47 a plain reply: moderator', await inbox('modA'));
    assert.deepEqual(words(await inbox('modA')), [SAY.replied(c.no)]);
    doorbell(await inbox('modA'));
    await respond(c.no);
    assert.equal((await inbox('modA')).length, 1, 'a second reply while the first notice is unread told the moderator again');
    assert.equal((await inbox('respondent')).length, 2, 'CONTROL: the respondent has one notice per step');
    // Another case: its number is in the title, so one case never swallows another.
    const d = await file();
    await fresh();
    await respond(c.no); await respond(d.no);
    assert.deepEqual(words(await inbox('modA')), [SAY.replied(c.no), SAY.replied(d.no)]);
  });

  test('once the moderator has read the notice, or after the quarter hour, the next reply is a new notice with its push queued; a deleted one stands for nothing', async () => {
    await live('modA', 'modB');
    const c = await file();
    await fresh();
    await respond(c.no);
    // Read by the inbox's «read all» (K3): A is told again; B, who has not read it, rides it.
    await asApp('modA', 'SELECT notifications_mark_all_read()');
    await respond(c.no);
    let a = await inbox('modA');
    assert.deepEqual(a.map((n) => n.read), [true, false], 'a moderator who had read the notice was not told of the next reply');
    assert.equal(await pushed(a[1].id), 1, 'the new notice was not queued for its push');
    assert.equal((await inbox('modB')).length, 1, 'B, whose notice was still unread, was told a second time');
    // Read by its row (K4), as a tap on it or on its push does.
    await asApp('modA', 'SELECT notification_mark_read($1)', [a[1].id]);
    await respond(c.no);
    a = await inbox('modA');
    assert.deepEqual(a.map((n) => n.read), [true, true, false]);
    // The quarter hour has two sides. 14 minutes old and unread, it still stands for the next reply (a window of a second, or of five
    // minutes, would let it ring again); 16 minutes old, it stands for nothing.
    await db.query("UPDATE notifications SET created_at = now() - interval '14 minutes' WHERE account_id = $1", [id.modB]);
    await respond(c.no);
    assert.equal((await inbox('modB')).length, 1, 'an unread notice 14 minutes old no longer stood for the next reply');
    await db.query("UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE account_id = $1", [id.modB]);
    await respond(c.no);
    assert.equal((await inbox('modB')).length, 2, 'past the quarter hour an unread notice still stood for the next reply');
    // Deleted: it is not there.
    const [last] = (await inbox('modA')).slice(-1);
    await asApp('modA', 'SELECT notification_delete($1)', [last.id]);
    await respond(c.no);
    assert.equal((await inbox('modA')).length, 3, 'a deleted notice stood for the next reply');
  });

  test('an attachment tells the moderators and folds a burst of files into one; a reply after it is a notice of its own kind', async () => {
    await live('modA', 'modB', 'modT');
    const c = await file();
    await fresh();
    assert.equal(await attach(c.no, 1), 'completed');
    show('47 an attachment: moderator', await inbox('modA'));
    assert.deepEqual([words(await inbox('modA')), words(await inbox('modB'))], [[SAY.attached(c.no)], [SAY.attached(c.no)]]);
    doorbell(await inbox('modA'));
    assert.equal(await attach(c.no, 2), 'completed');
    assert.equal((await inbox('modA')).length, 1, 'a second file inside the quarter hour told the moderator again');
    assert.deepEqual(words(await inbox('respondent')), [SAY.respondentAttached(c.no), SAY.respondentAttached(c.no)], 'CONTROL: the respondent has one notice per step');
    await respond(c.no);
    assert.deepEqual(words(await inbox('modA')), [SAY.attached(c.no), SAY.replied(c.no)], 'a reply was swallowed by the attachment before it');
    await nobodyHolds('complainant', 'modT');
  });

  test('a withdrawal tells the moderators, and the respondent keeps his own words', async () => {
    await live('modA', 'modB', 'modT');
    const c = await file();
    await fresh();
    await withdraw(c.no);
    show('47 a withdrawal: moderator', await inbox('modA'));
    assert.deepEqual([words(await inbox('modA')), words(await inbox('modB'))], [[SAY.withdrawn(c.no)], [SAY.withdrawn(c.no)]]);
    doorbell(await inbox('modA')); doorbell(await inbox('modB'));
    assert.deepEqual(words(await inbox('respondent')), [SAY.respondentWithdrawn(c.no)]);
    await nobodyHolds('complainant', 'modT');
  });

  test('WHO MAY DECIDE: a tied moderator is told nothing while a free one exists, and is told when nobody is free; a revoked moderator never', async () => {
    // modRev is revoked throughout; modT is tied to the complainant; modA is free.
    await live('modA', 'modT');
    const c = await file();
    assert.deepEqual((await db.query('SELECT complaint_conflict($1, $3) AS t, complaint_conflict($2, $3) AS a, complaint_undecidable($3) AS u', [id.modT, id.modA, c.id])).rows,
      [{ t: true, a: false, u: false }], 'CONTROL');
    await fresh();
    await respond(c.no);
    assert.deepEqual([words(await inbox('modA')), (await inbox('modT')).length, (await inbox('modRev')).length], [[SAY.replied(c.no)], 0, 0]);
    // The free one goes: nobody is free, so the case is undecidable and the tied moderator may decide it, and is told.
    await live('modT');
    assert.equal((await db.query('SELECT complaint_undecidable($1) AS u', [c.id])).rows[0].u, true, 'CONTROL: the case is undecidable');
    await fresh();
    await respond(c.no);
    assert.deepEqual([words(await inbox('modT')), (await inbox('modA')).length, (await inbox('modRev')).length], [[SAY.replied(c.no)], 0, 0]);
  });

  test('THE COMPLAINANT AND THE RESPONDENT ARE MODERATORS: the complainant is not told of her own reply, the respondent has his own notice and no second, the free one is told', async () => {
    // modC filed the case against modR; modT filed against modC. Every live moderator is tied, so the tied modT is told.
    await live('modC', 'modR', 'modT');
    const c = await file({ from: PH.modC, against: PH.modR });
    assert.equal((await db.query('SELECT complaint_undecidable($1) AS u', [c.id])).rows[0].u, true, 'CONTROL');
    await fresh();
    await respond(c.no, { from: PH.modC });
    show('47 every moderator tied, a reply: the tied moderator', await inbox('modT'));
    assert.deepEqual(words(await inbox('modT')), [SAY.replied(c.no)]);
    doorbell(await inbox('modT'));
    assert.deepEqual(await inbox('modC'), [], 'the complainant, a moderator, was told of her own reply');
    // The respondent holds one notice of the step, the one every respondent gets; the moderators' doorbell would be a second with the
    // same title, so counting by title is the point.
    const mine = await inbox('modR');
    assert.deepEqual(words(mine), [SAY.respondentReplied(c.no)], 'the respondent was told twice');
    partyNotice(mine, c);
  });

  test('THE ACTING PERSON: a signed-in caller who answers as the complainant is not told of his own act, and the other moderator is', async () => {
    await live('modA', 'modB');
    const c = await file();
    await fresh();
    await respond(c.no, { by: 'modB' });
    assert.deepEqual([words(await inbox('modA')), (await inbox('modB')).length], [[SAY.replied(c.no)], 0]);
  });

  test('a complainant with no account still tells the moderators; the respondent is told as ever', async () => {
    await live('modA', 'modB');
    const c = await file({ from: PH.guest });
    await fresh();
    await respond(c.no, { from: PH.guest });
    assert.deepEqual([words(await inbox('modA')), words(await inbox('modB')), words(await inbox('respondent'))],
      [[SAY.replied(c.no)], [SAY.replied(c.no)], [SAY.respondentReplied(c.no)]]);
    assert.equal(await aboutCase(c), 3, 'a phone with no account was told, or someone stood in for it');
  });

  test('CONTROL ONLY: a reply written in ETL mode tells nobody; the same reply through the door, beside it, tells the moderator', async () => {
    await live('modA', 'modB');
    const c = await file();
    await fresh();
    await asEtl(() => db.query(`INSERT INTO complaint_timeline (complaint_id, ordinal, status, action, actor, note, public)
      SELECT $1, max(ordinal) + 1, 'inReview', 'none', 'complainant', 'محمّل', true FROM complaint_timeline WHERE complaint_id = $1`, [c.id]));
    await nobodyHolds('modA', 'modB', 'respondent', 'complainant');
    await respond(c.no);
    assert.deepEqual(words(await inbox('modA')), [SAY.replied(c.no)], 'the door beside the loader did not tell');
  });

  test('A FILE ON A CLOSED CASE (pathwalk, 27 Nov): inside the appeal window it is an attachment and rings the free moderators; past the window, or on a withdrawn case, nobody is told', async () => {
    await live('modA', 'modB', 'modT');
    // RESOLVED, inside the window (15 days): the case still takes evidence, so the file's line is PUBLIC and carries the closed status.
    const c = await file();
    await decide('modA', c.no, 'resolved', 'adRemoved', 'تم النظر.');
    await fresh();
    assert.equal(await attach(c.no, 1), 'completed');
    /** The case was closed `days` days ago (the register's intake date goes back with it: a case is not closed before it is filed). */
    const closedDaysAgo = (k, days) => asEtl(() => db.query(
      "UPDATE complaints SET registered_at = least(registered_at, now() - interval '60 days'), closed_at = now() - make_interval(days => $2) WHERE id = $1", [k.id, days]));
    const lastLine = async (k) => (await db.query(
      'SELECT status::text AS status, actor::text AS actor, public FROM complaint_timeline WHERE complaint_id = $1 ORDER BY ordinal DESC LIMIT 1', [k.id])).rows[0];
    assert.deepEqual(await lastLine(c), { status: 'resolved', actor: 'complainant', public: true }, 'CONTROL: the file wrote a public line on the closed case');
    show('47 a file on a resolved case inside the window: moderator', await inbox('modA'));
    assert.deepEqual([words(await inbox('modA')), words(await inbox('modB'))], [[SAY.attached(c.no)], [SAY.attached(c.no)]]);
    doorbell(await inbox('modA')); doorbell(await inbox('modB'));
    assert.deepEqual(words(await inbox('respondent')), [SAY.respondentAttached(c.no)], 'the respondent is told of the same file, as since 0373');
    await nobodyHolds('complainant', 'modT');
    // PAST THE WINDOW: the door refuses a new file, so nobody is told ...
    await closedDaysAgo(c, 16);
    await fresh();
    await assert.rejects(() => asApp(null, "SELECT complaint_attach($1, $2, 'الفاتورة', 'image/jpeg', 900)", [c.no, LOCAL(PH.complainant)]),
      (e) => e.constraint === 'case_closed' && e.code === '23514');
    assert.equal(await aboutCase(c), 0, 'a refused file told somebody');
    // ... and a file begun inside the window whose upload finishes after it lands as the register's own line: nobody is told.
    await closedDaysAgo(c, 14);
    await asApp(null, "SELECT complaint_attach($1, $2, 'الفاتورة', 'image/jpeg', 900)", [c.no, LOCAL(PH.complainant)]);
    await closedDaysAgo(c, 16);
    await fresh();
    assert.equal((await asApp(null, "SELECT complaint_evidence_complete($1, $2, 2, 900, 'image/jpeg') AS v", [c.no, LOCAL(PH.complainant)]))[0].v, 'completed');
    assert.equal((await lastLine(c)).public, false, 'CONTROL: past the window the file wrote an internal line');
    assert.equal(await aboutCase(c), 0, 'an internal line told somebody');
    // WITHDRAWN: a file begun before the withdrawal and finished after it is internal too.
    const w = await file();
    await asApp(null, "SELECT complaint_attach($1, $2, 'العقد', 'image/jpeg', 1200)", [w.no, LOCAL(PH.complainant)]);
    await withdraw(w.no);
    await fresh();
    assert.equal((await asApp(null, "SELECT complaint_evidence_complete($1, $2, 1, 1200, 'image/jpeg') AS v", [w.no, LOCAL(PH.complainant)]))[0].v, 'completed');
    assert.equal((await lastLine(w)).public, false, 'CONTROL: on a withdrawn case the file wrote an internal line');
    assert.equal(await aboutCase(w), 0, 'a file on a withdrawn case told somebody');
  });

  test('no notice to a moderator carries a name, a phone or the text of a note', async () => {
    await live('modA', 'modB');
    const c = await file();
    await fresh();
    await respond(c.no); await attach(c.no, 1); await withdraw(c.no);
    const rows = await inbox('modA');
    assert.equal(rows.length, 3);
    for (const r of rows) {
      for (const secret of ['سعد العتيبي', PH.complainant.slice(4), LOCAL(PH.complainant), 'أرفقت التوضيح المطلوب', 'تمت التسوية']) {
        assert.ok(!r.title.includes(secret) && !r.body.includes(secret), `a notice to a moderator carries «${secret}»`);
      }
    }
  });

  test('the dedupe probe the DEFINER holds is served by notifications_system_recent: its INSTALLED statement, prepared with typed parameters and EXPLAINed by the owner, custom plan and generic plan', async () => {
    await live('modA', 'modB');
    const c = await file();
    await fresh();
    const [title] = SAY.replied(c.no);
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, created_at)
       SELECT $1, 'newMessage', 'رسالة', 'نص', now() - (g || ' minutes')::interval FROM generate_series(1, 3000) g`, [id.modA]);
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, by_system, created_at)
       SELECT $1, 'system', $2, 'نص', true, now() - interval '16 minutes' - (g || ' minutes')::interval FROM generate_series(1, 300) g`, [id.modA, title]);
    // Test statistics only: the planner's view of the two tables the statement joins is fresh. A `moderators` table that has seen many
    // inserts and deletes is estimated at eleven rows, and the plan for eleven is a merge anti join over the whole index.
    await db.query('ANALYZE notifications, moderators');
    assert.equal((await db.query(`SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND type = 'system' AND by_system AND title = $2`, [id.modA, title])).rows[0].n, 300,
      'CONTROL: the index holds the old ones before the plan is read');
    const { rows: [{ indexdef }] } = await db.query("SELECT indexdef FROM pg_indexes WHERE indexname = 'notifications_system_recent'");
    assert.match(indexdef, /\(account_id, title, created_at\) WHERE \(by_system AND \(type = 'system'::notification_type\)\)/, 'the index is not the shape the probe reads');

    // THE STATEMENT, from the INSTALLED function: the doorbell's INSERT (the one that joins `moderators m,` to the VALUES of the four
    // notices), cut from pg_proc.prosrc, so a change to the function changes what is explained. Its plpgsql variables become the typed
    // parameters plpgsql itself makes of them.
    const { rows: [{ prosrc }] } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'trg_complaint_step_tells' AND pronamespace = 'public'::regnamespace`);
    const at = prosrc.indexOf('FROM moderators m,\n');
    assert.ok(at > 0, 'the doorbell statement (FROM moderators m, VALUES …) is not in the installed function');
    const from = prosrc.lastIndexOf('INSERT INTO notifications', at);
    const to = prosrc.indexOf(';', at);
    assert.ok(from > 0 && to > at, 'the doorbell statement could not be cut from the installed function');
    let statement = prosrc.slice(from, to);
    // [variable, parameter, its type]. Each must be in the statement and none other may be left in it.
    const PARAMS = [['v_case', '$1', 'text'], ['v_step', '$2', 'text'], ['v_before', '$3', 'complaint_status'], ['v_me', '$4', 'uuid'],
      ['v_complainant', '$5', 'uuid'], ['v_respondent', '$6', 'uuid'], ['v_undecidable', '$7', 'boolean'], ['c.id', '$8', 'uuid']];
    for (const [variable, parameter] of PARAMS) {
      const word = new RegExp(`(?<![A-Za-z_.])${variable.replace('.', '\\.')}(?![A-Za-z_])`, 'g');
      assert.ok(word.test(statement), `${variable} is not in the doorbell statement any more: the parameters here are out of date`);
      statement = statement.replace(word, parameter);
    }
    const left = [...statement.matchAll(/(?<![A-Za-z_.'"])v_[a-z_]+/g)].map((m) => m[0]);
    assert.deepEqual(left, [], `the doorbell statement holds a plpgsql variable this test does not know: ${left}`);
    const complainantAccount = (await db.query('SELECT id FROM accounts WHERE phone = $1', [PH.complainant])).rows[0].id;
    const args = [`'${ISO(c.no)}'`, "'replied'", "'inReview'", 'NULL', `'${complainantAccount}'`, 'NULL', 'false', `'${c.id}'`];

    // EXPLAIN (ANALYZE) runs the INSERT, so each plan is read in a transaction that is rolled back (PREPARE itself is the session's and is
    // dropped by name). `enable_seqscan = off` because the property pinned is «the probe's predicate can be served by
    // notifications_system_recent», not a cost decision on a table of 3,300 rows: on a database whose notifications indexes are bloated
    // by earlier suites the planner rightly prefers a seq scan of the 93-page table, and the test went red with no mutant.
    // The custom plan is what plpgsql uses for its first calls; the generic plan is what a pooled connection moves to by the sixth.
    const plans = {};
    for (const mode of ['force_custom_plan', 'force_generic_plan']) {
      await db.query('BEGIN');
      try {
        await db.query(`SET LOCAL plan_cache_mode = ${mode}`);
        await db.query('SET LOCAL enable_seqscan = off');
        await db.query(`PREPARE doorbell_probe(text, text, complaint_status, uuid, uuid, uuid, boolean, uuid) AS ${statement}`);
        plans[mode] = (await db.query(`EXPLAIN (ANALYZE, BUFFERS) EXECUTE doorbell_probe(${args.join(', ')})`)).rows.map((r) => r['QUERY PLAN']).join('\n');
      } finally {
        await db.query('ROLLBACK');
        await db.query('DEALLOCATE ALL');
      }
    }
    // CONTROL: the two arms are two kinds of plan. The generic one keeps its parameters (`$7 OR …`); the custom one has their values.
    assert.match(plans.force_generic_plan, /\$[0-9]/, 'CONTROL: the generic plan holds no parameter, so it is not one');
    assert.doesNotMatch(plans.force_custom_plan, /\$[0-9]/, 'CONTROL: the custom plan holds a parameter, so it is not one');
    for (const [mode, plan] of Object.entries(plans)) {
      const shape = plan.split('\n').filter((l) => /Scan|Index Cond|Filter|Join/.test(l)).join('\n');
      assert.match(plan, /Index Scan using notifications_system_recent on notifications n/, `${mode}: the definer's probe is not served by notifications_system_recent:\n${shape}`);
      assert.match(plan, /Index Cond: [^\n]*\(title = [^\n]*\) AND \(created_at > \(now\(\) - '00:15:00'::interval\)\)/, `${mode}: the title and the quarter hour are not in the index condition:\n${shape}`);
      assert.doesNotMatch(plan, /Seq Scan on notifications/, `${mode}: the probe read the whole table:\n${shape}`);
      if (process.env.MK_SHOW_ROWS) console.log(`PLAN the installed dedupe probe, ${mode}:\n${plan.split('\n').filter((l) => /\$\d|Scan|Index Cond|Filter|Join/.test(l)).join('\n')}`);
    }
  });
});

// ======================================================================================================================================
describe('0523 notices already sent keep their words and keep working', () => {
  test('an old-title party notice written before this migration still opens its case by 0375\'s own matcher; every notice written now carries its case already', async () => {
    await live('modA', 'modB');
    const c = await file();
    await fresh();
    // The notice an earlier trigger wrote for the complainant, its type and its words as they were, with no case on it (the state 0375
    // found them in), then 0375's own UPDATE, run again: it still gives the case to the party and to nobody else.
    await db.query(`INSERT INTO notifications (account_id, type, title, body, by_system) VALUES ($1, 'system', $2, 'حالة الشكوى الآن: قيد المعالجة.', true), ($3, 'system', $2, 'حالة الشكوى الآن: قيد المعالجة.', true)`,
      [id.complainant, `صدر قرار في الشكوى ${ISO(c.no)}`, id.modA]);
    const sql = readFileSync(join(MIGRATIONS, FILE_0375), 'utf8');
    await db.query(sql.slice(sql.indexOf('-- The party notices already written')));
    const rows = (await db.query(`SELECT a.phone, n.opens::text AS opens, n.target_id FROM notifications n JOIN accounts a ON a.id = n.account_id WHERE n.account_id = ANY($1) ORDER BY n.id`, [[id.complainant, id.modA]])).rows;
    assert.deepEqual(rows.map((r) => [r.phone === PH.complainant ? 'party' : 'stranger', r.opens, r.target_id]), [['party', 'complaint', c.id], ['stranger', null, null]]);
    // Every notice the trigger writes now, to a party, opens the case with its id; to a moderator, the queue (the census is by title).
    await fresh();
    await decide('modA', c.no, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة');
    await respond(c.no); await attach(c.no, 1); await withdraw(c.no);
    const { rows: census } = await db.query(
      `SELECT a.phone, n.title, n.opens::text AS opens, n.target_id FROM notifications n JOIN accounts a ON a.id = n.account_id
        WHERE n.account_id = ANY($1) AND n.by_system ORDER BY n.id`, [Object.values(id)]);
    assert.ok(census.length >= 8, 'the census read too few notices to mean anything');
    for (const r of census) {
      const moderator = r.phone === PH.modA || r.phone === PH.modB;
      assert.deepEqual([r.opens, r.target_id === null], moderator ? ['complaintQueue', true] : ['complaint', false], `${r.phone}: ${r.title}`);
    }
  });
});
