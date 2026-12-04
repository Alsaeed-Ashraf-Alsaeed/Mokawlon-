// منصة مقاولون — 0407 and 0408 (M2/M3): what a moderator decides about someone reaches them as a `moderation` notice.
//
// THE OWNER'S ANSWER (11 Nov 2026, first-hand: «make them always show»). 0404 gave the notification type `moderation` and the apps a channel
// for it that cannot be switched off; nothing wrote it. 0407 and 0408 move the THIRTEEN writers of a decision to it, and change the TYPE
// of what they write and nothing else. This file holds what those two migrations did. How each writer behaves is held where it always was
// (0211, 0243, 0249, 0252, 0264, 0349, 0351, 0373, 0377, 0387, 0400), and those files' expectations moved with the type.
//   B1  each of the thirteen definers is the previous migration's body with the COUNTED substitutions the migration's header lists
//       (0301's method, file against file), and the installed text is the migrations' last word — so nothing else in a body moved.
//   B2  the type each door writes, by the catalogue: counted by hand, per function. The four old names are in none of the thirteen; the
//       moderators' doorbell (and its dedupe) and the project announcements keep what they had.
//   B3  the exhaustive side, read from the DEFINERS and not from the list above: a function that asks app_is_moderator() and writes a
//       notice writes `moderation` only, the project announcement excepted. A NEW moderator door that writes `system` fails here.
//   B4  the facts and the grants as they were: security definer, the search path, who may call each — by the catalogue, and built.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by their names, not their numbers: a migration that is renumbered to make room keeps its test.
const FILE_A = FILES.find((f) => f.endsWith('_a_decision_on_a_report_a_review_a_complaint_or_an_account_is_a_moderation_notice.sql'));
const FILE_B = FILES.find((f) => f.endsWith('_a_decision_on_a_project_or_an_advert_is_a_moderation_notice.sql'));

// ---- the counted substitutions: [from, to, how many times `from` is in the previous body] -------------------------------------------
// Written here from the headers, and applied to the PREVIOUS MIGRATION'S TEXT — not to the installed function the migration was made
// from — so a body that changed in any other place, or a substitution that hit twice, shows as a difference.
const M0407 = {
  report_tells_owner: [
    ["v_type notification_type := 'system';", "v_type notification_type := 'moderation';", 1],
    // It chose its type by the KIND of content; all five choices are `moderation` now, so the four assignments are gone.
    [" v_type := 'propertyUpdate';", '', 1],
    [" v_type := 'listingUpdate';", '', 1],
    [" v_type := 'sponsoredAdUpdate';", '', 1],
    [" v_type := 'requestUpdate';", '', 1],
  ],
  report_tells_reporter: [
    ["SELECT a.id, 'system', 'راجعنا بلاغك'", "SELECT a.id, 'moderation', 'راجعنا بلاغك'", 1],
  ],
  report_restore_tells_reporter: [
    ["SELECT a.id, 'system', 'أُعيد النظر في بلاغك'", "SELECT a.id, 'moderation', 'أُعيد النظر في بلاغك'", 1],
  ],
  review_delete: [
    ["SELECT a.id, 'system', 'تم حذف تقييمك بعد المراجعة'", "SELECT a.id, 'moderation', 'تم حذف تقييمك بعد المراجعة'", 1],
  ],
  review_tells_subject: [
    ["SELECT s.id, 'system'::notification_type,", "SELECT s.id, 'moderation'::notification_type,", 1],
  ],
  verification_decide: [
    ["    VALUES (p_account, 'system',\n            CASE WHEN p_status = 'verified'", "    VALUES (p_account, 'moderation',\n            CASE WHEN p_status = 'verified'", 1],
  ],
  trg_complaint_step_tells: [
    // The decision to both parties, and the respondent's steps. The moderators' doorbell and its dedupe are NOT in this list: they stay.
    ["SELECT x.who, 'system', 'صدر قرار في الشكوى '", "SELECT x.who, 'moderation', 'صدر قرار في الشكوى '", 1],
    ["SELECT v_respondent, 'system', s.title, s.body,", "SELECT v_respondent, 'moderation', s.title, s.body,", 1],
  ],
  account_unsuspend: [
    ["VALUES (p_account, 'system', 'انتهى إيقاف حسابك'", "VALUES (p_account, 'moderation', 'انتهى إيقاف حسابك'", 1],
  ],
  suspension_end_sweep: [
    ["SELECT id, 'system', 'انتهى إيقاف حسابك'", "SELECT id, 'moderation', 'انتهى إيقاف حسابك'", 1],
  ],
};
const M0408 = {
  // The two project announcements of this door (matchingProject) stay: they are an invitation to quote, not a decision.
  request_review: [
    ["VALUES (r.customer_id, 'requestUpdate',", "VALUES (r.customer_id, 'moderation',", 1],
    ["SELECT o.contractor_id, 'requestUpdate'::notification_type,", "SELECT o.contractor_id, 'moderation'::notification_type,", 1],
  ],
  ad_review: [
    ["VALUES (row_.publisher_id, 'sponsoredAdUpdate',", "VALUES (row_.publisher_id, 'moderation',", 1],
  ],
  listing_review: [
    ["VALUES (row_.owner_id, 'listingUpdate',", "VALUES (row_.owner_id, 'moderation',", 1],
  ],
  property_review: [
    ["VALUES (row_.owner_id, 'propertyUpdate',", "VALUES (row_.owner_id, 'moderation',", 1],
  ],
};
const ALL = [...Object.keys(M0407), ...Object.keys(M0408)];

// ---- what the catalogue must say, written out by hand -----------------------------------------------------------------------------
/** The quoted notification-type names in each installed body: [moderation, system, matchingProject]. */
const TYPES = {
  report_tells_owner: [2, 0, 0],                // the variable's one value, and the notice to the contractors on a project (0437, D4's type); the assignments are asserted gone below
  report_tells_reporter: [1, 0, 0], report_restore_tells_reporter: [1, 0, 0], review_delete: [1, 0, 0], review_tells_subject: [1, 0, 0],
  verification_decide: [1, 0, 0],
  trg_complaint_step_tells: [2, 4, 0],          // the decision and the respondent's steps move; the moderators' doorbell and its dedupe stay `system`, and 0523's doorbell for a reply, an attachment or a withdrawal, with its dedupe, is the other two
  account_unsuspend: [1, 0, 0], suspension_end_sweep: [1, 0, 0],
  request_review: [3, 0, 2],                    // the customer's notice, the quote holders' move, and (0533, MOD-CANCEL) the customer's W1 of a cancel: three; the two announcements stay `matchingProject`
  ad_review: [1, 0, 0], listing_review: [1, 0, 0], property_review: [1, 0, 0],
};
const OLD_NAMES = ['requestUpdate', 'sponsoredAdUpdate', 'listingUpdate', 'propertyUpdate'];
/** [return type, may the app role call it, may the worker role call it]. The owner always can; PUBLIC and the read-only role never. */
const FACTS = {
  'report_tells_owner(uuid,boolean)': ['void', false, false],
  'report_tells_reporter(uuid)': ['void', false, false],
  'report_restore_tells_reporter(uuid)': ['void', false, false],
  'review_tells_subject(uuid,boolean)': ['void', false, false],
  'trg_complaint_step_tells()': ['trigger', false, false],
  'review_delete(uuid,text)': ['void', true, false],
  'verification_decide(uuid,integer,verification_status,text)': ['void', true, false],
  'account_unsuspend(uuid,text)': ['void', true, false],
  'request_review(uuid,request_status,text)': ['integer', true, false],
  'ad_review(uuid,moderation_status,text,integer)': ['text', true, false],
  'listing_review(uuid,moderation_status,text,integer)': ['text', true, false],
  'property_review(uuid,moderation_status,text,integer)': ['text', true, false],
  'suspension_end_sweep(integer)': ['integer', false, true],
};

// ---- reading the migrations ---------------------------------------------------------------------------------------------------------
/** Every body `file` gives the function `name`: the text between the dollar quotes of each `CREATE [OR REPLACE] FUNCTION [public.]name(`. */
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
/** The last definition of `name` among `files`, which are in migration order. */
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) {
    const found = bodies(f, name);
    if (found.length) return { file: f, body: found.at(-1) };
  }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;
const apply = (name, body, subs) => {
  let out = body;
  for (const [from, to, count] of subs) {
    assert.equal(occurrences(out, from), count, `${name}: «${from.slice(0, 70)}» is in the previous body ${occurrences(out, from)} time(s), the list says ${count}`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, `${name}: the substitutions changed nothing`);
  return out;
};

let db, app, worker;
before(async () => {
  assert.ok(FILE_A && FILE_B, 'the two migrations are not in the migrations directory under their names');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL }); worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.deepEqual([(await app.query('SELECT current_user AS u')).rows[0].u, (await worker.query('SELECT current_user AS u')).rows[0].u], ['mokawlon_app', 'mokawlon_worker']);
});
after(async () => { await db?.end(); await app?.end(); await worker?.end(); });

const installed = async (name) => {
  const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
  assert.equal(rows.length, 1, `${name}: exactly one definition is installed (an overload would hide a second copy)`);
  return rows[0].prosrc;
};

// ======================================================================================================================================
describe('B1 each definer is its previous body with the counted substitutions, and the installed text is the migrations\' last word', () => {
  test('the two lists are the thirteen, each once, and each migration defines exactly its own', () => {
    assert.equal(ALL.length, 13);
    assert.equal(new Set(ALL).size, 13);
    assert.deepEqual(Object.keys(TYPES).sort(), [...ALL].sort());
    assert.deepEqual(Object.keys(FACTS).map((s) => s.slice(0, s.indexOf('('))).sort(), [...ALL].sort());
    for (const [file, table] of [[FILE_A, M0407], [FILE_B, M0408]]) {
      const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
      const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
      assert.deepEqual(defined.sort(), Object.keys(table).sort(), `${file} defines something other than its list`);
    }
  });

  for (const [file, table] of [[FILE_A, M0407], [FILE_B, M0408]]) {
    for (const [name, subs] of Object.entries(table)) {
      test(`${name} (${file.slice(0, 4)}): the migration's body is the previous one with the substitutions; the database holds the last migration's`, async () => {
        const earlier = lastDefinition(name, FILES.filter((f) => f < file));
        assert.ok(earlier, `${name} has no earlier definition in the migrations`);
        const mine = bodies(file, name);
        assert.equal(mine.length, 1, `${file} defines ${name} ${mine.length} times`);
        assert.equal(mine[0], apply(name, earlier.body, subs),
          `${name}: ${file} is not ${earlier.file}'s body plus the listed substitutions — the restatement changed something else`);
        const last = lastDefinition(name, FILES);
        assert.equal(await installed(name), last.body, `${name}: the installed text is not the last migration's (${last.file})`);
      });
    }
  }
});

// ======================================================================================================================================
describe('B2 the type each door writes, by the catalogue', () => {
  test('the quoted type names in each of the thirteen are exactly these; the four old names are in none; the kind-by-kind choice is gone', async () => {
    const wrong = [];
    for (const name of ALL) {
      const src = await installed(name);
      const got = [occurrences(src, "'moderation'"), occurrences(src, "'system'"), occurrences(src, "'matchingProject'")];
      if (got.join() !== TYPES[name].join()) wrong.push(`${name}: [moderation, system, matchingProject] = [${got}], expected [${TYPES[name]}]`);
      for (const old of OLD_NAMES) if (src.includes(`'${old}'`)) wrong.push(`${name} still names '${old}'`);
    }
    assert.deepEqual(wrong, []);
    const owner = await installed('report_tells_owner');
    assert.equal(owner.includes('v_type :='), false, 'report_tells_owner still reassigns v_type by the kind of content');
    assert.equal(occurrences(owner, "v_type notification_type := 'moderation'"), 1);
  });

  test('the moderators\' doorbell for a complaint keeps its type, and its dedupe reads that same type', async () => {
    const src = await installed('trg_complaint_step_tells');
    const bell = src.slice(src.indexOf("SELECT m.account_id, 'system', 'شكاوى جديدة بانتظار المراجعة'"));
    assert.ok(bell.startsWith("SELECT m.account_id, 'system'"), 'the doorbell is not there as it was');
    assert.ok(bell.includes("n.type = 'system'"), 'its dedupe no longer reads the type the bell is written with');
  });
});

// ======================================================================================================================================
describe('B3 every function that asks app_is_moderator() and writes a notice writes `moderation`, from the definers\' side', () => {
  /** The type names an INSERT INTO notifications statement writes (the statement runs to the next semicolon). */
  const writtenBy = (src, labels) => {
    const out = [];
    for (const m of src.matchAll(/INSERT INTO (?:public\.)?notifications/gi)) {
      const end = src.indexOf(';', m.index);
      const stmt = src.slice(m.index, end < 0 ? src.length : end);
      out.push([...stmt.matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1]).filter((x) => labels.has(x)));
    }
    return out;
  };

  test('the moderator-gated writers are these eight, and each writes `moderation` only (the project announcement excepted)', async () => {
    const labels = new Set((await db.query(`SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'notification_type'`)).rows.map((r) => r.enumlabel));
    assert.ok(labels.has('moderation') && labels.has('system'), 'CONTROL: the enum read is the real one');
    const { rows } = await db.query(
      `SELECT proname, prosrc FROM pg_proc WHERE pronamespace = 'public'::regnamespace
          AND prosrc ~* 'INSERT INTO (public\\.)?notifications' AND prosrc ~ 'app_is_moderator\\(\\)' ORDER BY 1`);
    // A door that is new, or that stopped asking, changes this list on purpose: the owner's rule is that what a moderator decides always
    // shows, so a new door decides its type here — `moderation`, unless what it writes is no decision about anybody.
    assert.deepEqual(rows.map((r) => r.proname), ['account_unsuspend', 'ad_review', 'listing_review', 'property_review', 'request_review', 'review_delete', 'verification_decide', 'verification_remove']);
    const ANNOUNCEMENT = { request_review: ['matchingProject'] };
    const wrong = [];
    for (const { proname, prosrc } of rows) {
      const statements = writtenBy(prosrc, labels);
      assert.ok(statements.length > 0 && statements.every((s) => s.length > 0), `${proname}: a statement writes no type this test can read`);
      for (const written of statements) {
        const allowed = ['moderation', ...(ANNOUNCEMENT[proname] ?? [])];
        if (!written.every((w) => allowed.includes(w))) wrong.push(`${proname} writes ${written.join('/')}`);
      }
      assert.ok(statements.some((s) => s.includes('moderation')), `${proname} writes no moderation notice at all`);
    }
    assert.deepEqual(wrong, []);
  });
});

// ======================================================================================================================================
describe('B4 the facts and the grants are as they were', () => {
  test('security definer, the search path, the return type, the volatility, the owner, and who may call each', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig, p.prosecdef AS definer, p.proconfig AS cfg, p.provolatile AS vol, p.prorettype::regtype::text AS ret,
              pg_get_userbyid(p.proowner) AS owner,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1) ORDER BY 1`, [ALL]);
    const want = Object.entries(FACTS).map(([sig, [ret, app_, worker_]]) => (
      { sig, definer: true, cfg: ['search_path=public'], vol: 'v', ret, owner: 'mokawlon_owner', app: app_, worker: worker_, ro: false, anyone: false }));
    assert.deepEqual(rows, want.sort((a, b) => (a.sig < b.sig ? -1 : 1)));
  });

  test('built, not only read: Postgres itself refuses the helpers to the app and the worker, the doors to the worker, the sweep to the app', async () => {
    const refused = async (client, sql, params) => {
      await client.query('BEGIN');
      try { await client.query(sql, params); return null; } catch (e) { return e.code; } finally { await client.query('ROLLBACK'); }
    };
    const id = randomUUID();
    const helpers = ['SELECT report_tells_owner($1, true)', 'SELECT report_tells_reporter($1)', 'SELECT report_restore_tells_reporter($1)', 'SELECT review_tells_subject($1, true)'];
    for (const sql of helpers) {
      assert.equal(await refused(app, sql, [id]), '42501', `app: ${sql}`);
      assert.equal(await refused(worker, sql, [id]), '42501', `worker: ${sql}`);
    }
    const doors = ['SELECT account_unsuspend($1, NULL)', 'SELECT review_delete($1)', "SELECT request_review($1, 'open')",
      "SELECT verification_decide($1, 1, 'verified', NULL)", "SELECT ad_review($1, 'approved', NULL, NULL)",
      "SELECT listing_review($1, 'approved', NULL, NULL)", "SELECT property_review($1, 'approved', NULL, NULL)"];
    for (const sql of doors) assert.equal(await refused(worker, sql, [id]), '42501', `worker: ${sql}`);
    assert.equal(await refused(app, 'SELECT suspension_end_sweep(1)', []), '42501', 'app: the sweep');
    // CONTROL: the refusal is the grant's, not a mistake in the call — the owner reaches every one of them past the grant, and the worker its sweep.
    assert.equal(await refused(db, 'SELECT report_tells_reporter($1)', [id]), null);
    assert.equal(await refused(worker, 'SELECT suspension_end_sweep(1)', []), null);
  });
});
