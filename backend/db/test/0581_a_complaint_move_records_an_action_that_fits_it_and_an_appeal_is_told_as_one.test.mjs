// منصة مقاولون — 0581 (e2e E2 and E5, 12 Dec 2026): a complaint move records only an action that fits it, and an appeal reaches the
// moderators as an appeal.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Read from the database after writes made the way production makes them: the moderator's door on the APP role, elevated, with a
// session; the complainant's doors as nobody (the API calls them as `anon`). Every notice is read from the receiver's `notifications`.
//   F   complaint_decide is 0527's body with one counted change, trg_complaint_step_tells 0579's with three; the database holds this
//       migration's; the grants are as they were, and the new helper is the app's only.
//   E2  the table of which action fits which move, written here by hand; a named action that does not fit is refused 22023
//       `action_unfit` and writes nothing; one that fits goes; `none` keeps its old meaning
//   E5  an appeal tells the moderators free to decide the case «تظلم على الشكوى …», never «شكاوى جديدة»; a new filing still does
//   the words are written here and never read from the function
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
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_complaint_move_records_an_action_that_fits_it_and_an_appeal_is_told_as_one.sql'));

// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  complainant: '+966552195811', respondent: '+966552195812', modA: '+966552195813', modB: '+966552195814', modTied: '+966552195815',
};
const MODERATORS = ['modA', 'modB', 'modTied'];
const LOCAL = (p) => `0${p.slice(4)}`;
const ISO = (s) => `⁦${s}⁩`;

const NEW_CASES = ['شكاوى جديدة بانتظار المراجعة', 'وردت شكاوى جديدة بانتظار المراجعة في سجل الشكاوى.'];
const APPEALED = (n) => [`تظلم على الشكوى ${ISO(n)}`, 'قدّم مقدم الشكوى تظلمًا على قرارها، فأُعيد فتحها وهي بانتظار إعادة النظر في سجل الشكاوى.'];

let db, app, strangers = [];
const id = {}, session = {};

async function asEtl(fn) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const out = await fn(); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
const cleanup = () => asEtl(async () => {
  const phones = Object.values(PH);
  const mine = '(SELECT id FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1))';
  await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN ${mine}`, [phones]);
  await db.query(`DELETE FROM complaint_evidence WHERE complaint_id IN ${mine}`, [phones]);
  await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [phones]);
  await db.query('DELETE FROM moderators WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [phones]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [phones]);
});

/** `sql` on the app role: `who` null is nobody, as the public complaint doors are called; else that account in its session. */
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
async function file({ from = PH.complainant, against = PH.respondent } = {}) {
  const [row] = await asApp(null, `SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
      p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
      p_against_phone => $2)`, [LOCAL(from), against ? LOCAL(against) : null]);
  const { rows: [c] } = await db.query('SELECT id, case_number FROM complaints WHERE case_number = $1', [row.case_number]);
  return { no: c.case_number, id: c.id };
}
const decide = (who, no, status, action, note = 'تمت المراجعة.') =>
  asApp(who, 'SELECT complaint_decide($1, $2::complaint_status, $3::complaint_action, $4)', [no, status, action, note], 'moderator');
const appeal = (no) => asApp(null, "SELECT complaint_appeal($1, $2, 'لم يُنظر في المرفقات المقدمة')", [no, LOCAL(PH.complainant)]);
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);
const words = async (who) => (await db.query(
  'SELECT title, body, type::text AS type, opens::text AS opens FROM notifications WHERE account_id = $1 ORDER BY id', [id[who]])).rows;
const stateOf = async (c) => (await db.query(
  `SELECT c.status::text AS status, c.last_action::text AS action, c.resolution_note AS note,
          (SELECT count(*)::int FROM complaint_timeline t WHERE t.complaint_id = c.id) AS stages
     FROM complaints c WHERE c.id = $1`, [c.id])).rows[0];

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  // The live moderators are this file's own for the run: whoever another file left live is retired and given back at the end.
  strangers = (await db.query('SELECT account_id FROM moderators WHERE revoked_at IS NULL')).rows.map((r) => r.account_id);
  await db.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL');
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [phone])).rows[0].id;
  }
  for (const who of MODERATORS) {
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id[who]]);
    session[who] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id[who]])).rows[0].id;
    await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [id[who], session[who]]);
  }
  // modTied filed a complaint naming the complainant: tied to every case of the complainant's (complaint_conflict's phone arm).
  await file({ from: PH.modTied, against: PH.complainant });
});
after(async () => {
  try {
    if (db) {
      await cleanup();
      await db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1)', [strangers]);
    }
  } finally { await db?.end(); await app?.end(); }
});

// ---- F: the restatement ------------------------------------------------------------------------------------------------------------
const bodies = (f, name) => {
  const sql = readFileSync(join(MIGRATIONS, f), 'utf8');
  const out = [];
  for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
    const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
    const start = m.index + open.index + open[0].length;
    out.push(sql.slice(start, sql.indexOf(open[1], start)));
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

// [from, to, how many times `from` is in the previous body]
const SUBS = {
  complaint_decide: [
    [`      USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
  END IF;
`, `      USING ERRCODE = '23514', CONSTRAINT = 'case_closed';
  END IF;

  -- 0581 (e2e E2): THE ACTION RECORDED FITS THE MOVE. The register printed «أُغلقت الشكوى دون إجراء» above «الإجراء المتخذ: بدء دراسة
  -- الشكوى» to the complainant: any action was taken with any status. \`none\` keeps its old meaning (a move that names no action; the app
  -- names one on every move), so only a NAMED action that contradicts its move is refused. LAST of the refusals: a closed case still
  -- answers \`case_closed\`, and the same decision sent twice is still nothing.
  IF p_action <> 'none' AND NOT complaint_action_fits(p_status, p_action) THEN
    RAISE EXCEPTION 'the action % does not fit the move %', p_action, p_status
      USING ERRCODE = '22023', CONSTRAINT = 'action_unfit';
  END IF;
`, 1],
  ],
  trg_complaint_step_tells: [
    [`  IF v_step IN ('filed', 'appealed') THEN
`, `  -- 0581 (e2e E5): only a NEW case rides «شكاوى جديدة». An appeal reopens a case a moderator already decided, and it came in the same
  -- words as a new filing; it is told below, by its number, as the complainant's other steps are.
  IF v_step = 'filed' THEN
`, 1],
    [`  IF v_step IN ('replied', 'attached', 'withdrawn') THEN
`, `  IF v_step IN ('replied', 'attached', 'withdrawn', 'appealed') THEN
`, 1],
    [`             ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه، فأُغلقت ولا يلزم اتخاذ قرار فيها.')
`, `             ('withdrawn', 'سُحبت الشكوى ' || v_case, 'سحب مقدم الشكوى شكواه، فأُغلقت ولا يلزم اتخاذ قرار فيها.'),
             ('appealed', 'تظلم على الشكوى ' || v_case,
              'قدّم مقدم الشكوى تظلمًا على قرارها، فأُعيد فتحها وهي بانتظار إعادة النظر في سجل الشكاوى.')
`, 1],
  ],
};

describe('0581 F: the two definers are restated with their counted changes and nothing else', () => {
  test('the migration defines the helper and the two, once each, in that order', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
    assert.deepEqual(defined, ['complaint_action_fits', 'complaint_decide', 'trg_complaint_step_tells']);
  });
  for (const [name, subs] of Object.entries(SUBS)) {
    test(`${name}: the previous body with its counted changes, and the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      assert.ok(earlier, `${name} has no earlier definition`);
      let want = earlier.body;
      for (const [from, to, count] of subs) {
        assert.equal(occurrences(want, from), count, `«${from.slice(0, 60)}» is in ${earlier.file}'s body ${occurrences(want, from)} time(s)`);
        want = want.split(from).join(to);
      }
      const mine = bodies(FILE, name);
      assert.equal(mine.length, 1);
      assert.equal(mine[0], want, `${FILE}'s ${name} is not ${earlier.file}'s body plus its counted changes`);
      const last = lastDefinition(name, FILES);
      const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace", [name]);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].prosrc, last.body, `the installed ${name} is not the last migration's (${last.file})`);
    });
  }
  test('the grants: the app reaches complaint_decide and the helper; nobody else reaches any; the trigger function nobody', async () => {
    const { rows } = await db.query(
      `SELECT p.proname, has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') OR has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE')
                OR has_function_privilege('public', p.oid, 'EXECUTE') AS others
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1) ORDER BY 1`,
      [['complaint_action_fits', 'complaint_decide', 'trg_complaint_step_tells']]);
    assert.deepEqual(rows.map((r) => [r.proname, r.app, r.others]), [
      ['complaint_action_fits', true, false], ['complaint_decide', true, false], ['trg_complaint_step_tells', false, false]]);
  });
});

// ---- E2: which action fits which move -----------------------------------------------------------------------------------------------
const TAKEN = ['adCorrected', 'adRemoved', 'advertiserWarned', 'advertiserSuspended', 'listingLicenceChecked', 'refunded', 'platformFixed',
  'referredToAuthority'];
const FITS = {
  rejected: ['noViolationFound', 'outOfScope', 'duplicate'],
  resolved: TAKEN,
  awaitingComplainant: ['clarificationRequested'],
  inReview: ['underStudy', ...TAKEN],
};

describe('0581 E2: a move records only an action that fits it', () => {
  test('the table, every status a moderator sets against every action there is', async () => {
    const actions = (await db.query('SELECT unnest(enum_range(NULL::complaint_action))::text AS a')).rows.map((r) => r.a);
    assert.equal(actions.length, 14, 'CONTROL: the actions the app lists');
    for (const [status, fit] of Object.entries(FITS)) {
      const { rows } = await db.query(
        'SELECT a::text AS a FROM unnest(enum_range(NULL::complaint_action)) a WHERE complaint_action_fits($1::complaint_status, a) ORDER BY 1',
        [status]);
      assert.deepEqual(rows.map((r) => r.a), [...fit].sort(), status);
    }
    // A status this door may set but the app never does keeps every action.
    const { rows: [r] } = await db.query(
      "SELECT bool_and(complaint_action_fits('received', a)) AS v FROM unnest(enum_range(NULL::complaint_action)) a");
    assert.equal(r.v, true);
  });

  test('a closure «دون إجراء» with «بدء دراسة الشكوى» (the e2e walk\'s case) is refused 22023 action_unfit and writes nothing', async () => {
    const c = await file();
    await decide('modA', c.no, 'inReview', 'underStudy', 'بدأنا.');
    const before = await stateOf(c);
    await fresh();
    for (const [status, action] of [['rejected', 'underStudy'], ['rejected', 'adRemoved'], ['resolved', 'noViolationFound'],
      ['resolved', 'clarificationRequested'], ['awaitingComplainant', 'adCorrected'], ['inReview', 'duplicate']]) {
      await assert.rejects(() => decide('modA', c.no, status, action, 'كلمات'),
        (e) => e.code === '22023' && e.constraint === 'action_unfit', `${status} + ${action}`);
    }
    assert.deepEqual(await stateOf(c), before, 'a refused move changed the case');
    assert.deepEqual([...await words('complainant'), ...await words('respondent')], [], 'a refused move told someone');
  });

  test('a move whose action fits goes, and `none` goes as before', async () => {
    const c = await file();
    await decide('modA', c.no, 'awaitingComplainant', 'clarificationRequested', 'نحتاج صورة العقد.');
    await decide('modA', c.no, 'inReview', 'listingLicenceChecked', 'تحققنا من الترخيص.');
    await decide('modA', c.no, 'rejected', 'noViolationFound', 'لم تثبت مخالفة.');
    assert.deepEqual(await stateOf(c), { status: 'rejected', action: 'noViolationFound', note: 'لم تثبت مخالفة.', stages: 4 });
    const d = await file();
    await decide('modA', d.no, 'resolved', 'none', 'أُغلقت.');
    assert.equal((await stateOf(d)).status, 'resolved', '`none` is not this migration\'s to refuse');
  });
});

// ---- E5: an appeal is told as one -------------------------------------------------------------------------------------------------
describe('0581 E5: an appeal reaches the moderators as an appeal, by its number', () => {
  test('a new filing still rings «شكاوى جديدة»; the appeal on a decided case rings «تظلم على الشكوى …» for the moderators free to decide it', async () => {
    await db.query('UPDATE notifications SET read = true WHERE account_id = ANY($1)', [Object.values(id)]);
    await fresh();
    const c = await file();
    for (const who of ['modA', 'modB']) {
      assert.deepEqual((await words(who)).map((n) => [n.title, n.body]), [NEW_CASES], `${who}: the filing`);
    }
    await decide('modA', c.no, 'rejected', 'noViolationFound', 'لم تثبت مخالفة.');
    await fresh();
    await appeal(c.no);
    assert.equal((await stateOf(c)).status, 'appealed', 'CONTROL: the case is reopened as an appeal');
    for (const who of ['modA', 'modB']) {
      const got = await words(who);
      assert.deepEqual(got.map((n) => [n.title, n.body]), [APPEALED(c.no)], `${who}: the appeal`);
      assert.deepEqual([got[0].type, got[0].opens], ['system', 'complaintQueue'], `${who}: a system notice that opens the register`);
    }
    // Tied to the complainant, so not free to decide while modA and modB are: told nothing (0523's permit).
    assert.deepEqual(await words('modTied'), [], 'the tied moderator was told');
  });

  test('a second appeal\'s notice, unread, is not written twice within the quarter hour', async () => {
    const c = await file();
    await decide('modA', c.no, 'rejected', 'duplicate', 'مكررة.');
    await fresh();
    await appeal(c.no);
    await decide('modA', c.no, 'resolved', 'advertiserWarned', 'نُبّه المعلن.');
    await appeal(c.no);
    assert.deepEqual((await words('modB')).map((n) => n.title), [APPEALED(c.no)[0]], 'the unread notice was written again');
  });
});
