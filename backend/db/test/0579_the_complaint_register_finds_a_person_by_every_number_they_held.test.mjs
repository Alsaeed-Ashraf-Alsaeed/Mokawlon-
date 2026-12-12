// منصة مقاولون — 0579 (legal issue 28-a, batch B): the complaint register finds a person by every number they have held.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// After a change of number (0578):
//   * each of the six restated definers is the previous definition's text with only its counted number changes, and the
//     database holds the last migration's;
//   * WHO SEES AND IS TOLD: a case filed with the old number while it was the person's is still theirs, and its steps still
//     tell them; one filed with the old number AFTER they left it is not theirs, and tells them nothing;
//   * WHO IS BARRED: a moderator who filed a complaint with a number they have since left is still tied to its other side;
//   * WHO A COMPLAINT IS AGAINST: a number an account left names that account.
// Every write is made the way production makes it: the complaint doors as the app with nobody signed in, the change through
// its two doors, a decision by an elevated moderator. Notices are read in the inbox.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const FILE = '0579_the_complaint_register_finds_a_person_by_every_number_they_held.sql';

// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  person: '+966552185811', personNew: '+966552185812', other: '+966552185813',
  mod: '+966552185814', modNew: '+966552185815', decider: '+966552185816',
  unheld: '+966552185817', stranger: '+966552185818', modLater: '+966552185819', otherNew: '+966552185820',
};
const LOCAL = (p) => `0${p.slice(4)}`;
const h = (s) => createHash('sha256').update(s).digest();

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
  await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1) OR against_phone = ANY($1)', [phones]);
  const ids = '(SELECT id FROM accounts WHERE phone = ANY($1) UNION SELECT account_id FROM account_phones WHERE phone = ANY($1))';
  await db.query(`DELETE FROM moderators WHERE account_id IN ${ids}`, [phones]);
  await db.query(`DELETE FROM accounts WHERE id IN ${ids}`, [phones]);
  await db.query("DELETE FROM rate_limits WHERE scope IN ('phone_change_code', 'phone_change_to')");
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
async function file(from, against = null) {
  const [row] = await asApp(null, `SELECT * FROM complaint_register(p_name => 'سعد العتيبي', p_phone => $1, p_category => 'ad',
      p_subject => 'إعلان عقاري بسعر غير صحيح', p_details => 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.',
      p_against_phone => $2)`, [LOCAL(from), against ? LOCAL(against) : null]);
  const { rows: [c] } = await db.query('SELECT id, case_number, against_id FROM complaints WHERE case_number = $1', [row.case_number]);
  return { no: c.case_number, id: c.id, againstId: c.against_id };
}
/** The number change, through its two doors, as the API calls them. */
async function change(who, to) {
  const [i] = await asApp(who, 'SELECT * FROM phone_change_issue($1, $2, $3)', [to, h(`old-${who}`), h(`new-${who}`)]);
  assert.equal(i.outcome, 'sent');
  const [c] = await asApp(who, 'SELECT * FROM phone_change_confirm($1, $2)', [h(`old-${who}`), h(`new-${who}`)]);
  assert.equal(c.outcome, 'changed');
}
const caseFor = async (who, c) => (await asApp(who, 'SELECT * FROM complaint_case_for_me($1)', [c.id]))[0]?.role ?? null;
const decide = (no) => asApp('decider', "SELECT complaint_decide($1, 'inReview'::complaint_status, 'underStudy'::complaint_action, 'تم النظر.')",
  [no], 'moderator');
const told = async (who, c) => Number((await db.query(
  'SELECT count(*) FROM notifications WHERE account_id = $1 AND target_id = $2', [id[who], c.id])).rows[0].count);

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  await cleanup();
  // The live moderators are this file's own for the run (a decision needs a decider who is tied to neither side).
  strangers = (await db.query('SELECT account_id FROM moderators WHERE revoked_at IS NULL')).rows.map((r) => r.account_id);
  await db.query('UPDATE moderators SET revoked_at = now() WHERE revoked_at IS NULL');
  for (const who of ['person', 'other', 'mod', 'decider']) {
    id[who] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'طرف', true) RETURNING id", [PH[who]])).rows[0].id;
    session[who] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id[who]])).rows[0].id;
  }
  for (const who of ['mod', 'decider']) {
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [id[who]]);
    await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
      [id[who], session[who]]);
  }
});
after(async () => {
  try {
    if (db) {
      await cleanup();
      await db.query('UPDATE moderators SET revoked_at = NULL WHERE account_id = ANY($1)', [strangers]);
    }
  } finally { await db?.end(); await app?.end(); }
});

// ---- the restatement --------------------------------------------------------------------------------------------------------------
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
const HOLDS = "app_phone_holder(c.complainant_phone, c.registered_at)";
// Each definer's counted changes: [from, to, how many times `from` is in the previous body].
const SUBS = {
  accounts_conflict_arms: [
    [`c.complainant_phone = (SELECT a.phone FROM accounts a
                                                    WHERE a.id = p_subject)`,
     'c.complainant_phone IN (SELECT n.phone FROM app_account_numbers(p_subject) n)', 1],
    [`c.against_phone = (SELECT b.phone FROM accounts b
                                                    WHERE b.id = p_moderator)`,
     'c.against_phone IN (SELECT n.phone FROM app_account_numbers(p_moderator) n)', 1]],
  accounts_related: [
    [`c.complainant_phone = (SELECT a.phone FROM accounts a
                                                WHERE a.id = p_moderator)`,
     'c.complainant_phone IN (SELECT n.phone FROM app_account_numbers(p_moderator) n)', 1],
    [`c.against_phone = (SELECT b.phone FROM accounts b
                                                WHERE b.id = p_subject)`,
     'c.against_phone IN (SELECT n.phone FROM app_account_numbers(p_subject) n)', 1]],
  complaint_conflict: [
    ["(SELECT a.id FROM accounts a WHERE a.phone = nullif(c.against_phone, ''))", "app_phone_holder(nullif(c.against_phone, ''), '-infinity')", 1],
    ['(SELECT a.id FROM accounts a WHERE a.phone = c.complainant_phone)', "app_phone_holder(c.complainant_phone, '-infinity')", 1],
    [`m.complainant_phone = (SELECT a.phone FROM accounts a
                                                WHERE a.id = p_moderator)`,
     'm.complainant_phone IN (SELECT n.phone FROM app_account_numbers(p_moderator) n)', 1]],
  complaint_case_for_me: [
    ['WHERE a.id = app_account_id() AND a.phone = c.complainant_phone AND a.deleted_at IS NULL',
     `WHERE a.id = app_account_id() AND a.id = ${HOLDS}\n                           AND a.deleted_at IS NULL`, 1]],
  trg_complaint_step_tells: [
    ['SELECT a.id INTO v_complainant FROM accounts a WHERE a.phone = c.complainant_phone AND a.deleted_at IS NULL;',
     `SELECT a.id INTO v_complainant FROM accounts a\n   WHERE a.id = ${HOLDS} AND a.deleted_at IS NULL;`, 1],
    ['(SELECT a.id FROM accounts a WHERE a.phone = c.complainant_phone AND a.deleted_at IS NULL)',
     `(SELECT a.id FROM accounts a WHERE a.id = ${HOLDS} AND a.deleted_at IS NULL)`, 1]],
  complaint_register: [
    ['PERFORM 1 FROM accounts WHERE phone = v_against AND deleted_at IS NULL FOR SHARE;',
     "PERFORM 1 FROM accounts WHERE id = app_phone_holder(v_against, '-infinity') AND deleted_at IS NULL FOR SHARE;", 1],
    ['(SELECT id FROM accounts WHERE phone = v_against AND deleted_at IS NULL)',
     "(SELECT id FROM accounts WHERE id = app_phone_holder(v_against, '-infinity') AND deleted_at IS NULL)", 1]],
};

describe('0579 the six definers are restated with their number matches changed and nothing else', () => {
  test('the migration defines the helper and the six, once each', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const defined = [...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]);
    assert.deepEqual(defined, ['app_phone_holder', ...Object.keys(SUBS)]);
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
      const { rows } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = \'public\'::regnamespace', [name]);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].prosrc, last.body, `the installed ${name} is not the last migration's (${last.file})`);
    });
  }

  test('the grants are as they were: the app reaches complaint_case_for_me and complaint_register only, and the helper nobody', async () => {
    const { rows } = await db.query(
      `SELECT p.proname, has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') OR has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE')
                OR has_function_privilege('public', p.oid, 'EXECUTE') AS others
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = ANY($1) ORDER BY 1`,
      [['app_phone_holder', ...Object.keys(SUBS)]]);
    assert.deepEqual(rows.map((r) => [r.proname, r.app, r.others]), [
      ['accounts_conflict_arms', false, false], ['accounts_related', false, false], ['app_phone_holder', false, false],
      ['complaint_case_for_me', true, false], ['complaint_conflict', false, false], ['complaint_register', true, false],
      ['trg_complaint_step_tells', false, false]]);
  });
});

describe('0579 after a change of number', () => {
  test('a case filed with the old number while it was the person\'s is still theirs and still tells them; one filed after is not', async () => {
    const before = await file(PH.person);
    assert.equal(await caseFor('person', before), 'complainant');
    await change('person', PH.personNew);
    assert.equal(await caseFor('person', before), 'complainant', 'their case, after the change');
    await decide(before.no);
    assert.equal(await told('person', before), 1, 'its step told them, at their new number\'s account');
    // Somebody types the number the person left: it is not the person's case, and tells them nothing.
    const afterwards = await file(PH.person);
    assert.equal(await caseFor('person', afterwards), null);
    await decide(afterwards.no);
    assert.equal(await told('person', afterwards), 0);
    // And a case filed with the new number is theirs, as always.
    const now = await file(PH.personNew);
    assert.equal(await caseFor('person', now), 'complainant');
  });

  test('a number an account left names that account when a complaint is filed against it', async () => {
    const c = await file(PH.other, PH.person);
    assert.equal(c.againstId, id.person);
    assert.equal(await caseFor('person', c), 'respondent');
  });

  test('a moderator who filed a complaint with a number they have since left is still tied to its other side', async () => {
    const c = await file(PH.mod, PH.other);
    await change('mod', PH.modNew);
    const { rows: [r] } = await db.query('SELECT accounts_related($1, $2) AS related, accounts_conflict_arms($2, $1) AS arms',
      [id.mod, id.other]);
    assert.equal(r.related, true, 'accounts_related');
    // The other side files a case of its own: the moderator is barred from it by the complaint filed with the old number.
    const theirs = await file(PH.other);
    const { rows: [k] } = await db.query('SELECT complaint_conflict($1, $2) AS barred', [id.mod, theirs.id]);
    assert.equal(k.barred, true, 'complaint_conflict');
    // accounts_conflict_arms(moderator, subject) asks about an OPEN complaint the subject filed against the moderator.
    const against = await file(PH.other, PH.mod);
    const { rows: [a] } = await db.query('SELECT accounts_conflict_arms($1, $2) AS arms', [id.mod, id.other]);
    assert.ok(a.arms.includes('complaint'), `the arms were ${JSON.stringify(a.arms)}`);
    assert.ok(c.no && against.no);
  });

  test('a case filed against a number nobody held bars the moderator who took that number, and still once they have left it', async () => {
    const c = await file(PH.stranger, PH.unheld);
    assert.equal(c.againstId, null, 'nobody held the number when the case was filed');
    const barred = async () => (await db.query('SELECT complaint_conflict($1, $2) AS b', [id.mod, c.id])).rows[0].b;
    assert.equal(await barred(), false, 'CONTROL: nothing ties the moderator to the case yet');
    await db.query("DELETE FROM rate_limits WHERE scope IN ('phone_change_code', 'phone_change_to')");
    await change('mod', PH.unheld);
    assert.equal(await barred(), true, 'the number the case is against is the moderator\'s now');
    await db.query("DELETE FROM rate_limits WHERE scope IN ('phone_change_code', 'phone_change_to')");
    await change('mod', PH.modLater);
    assert.equal(await barred(), true, 'and it still bars them once they have left it');
  });

  test('an open complaint the subject filed against the moderator stays a conflict arm after the subject leaves the number it was filed with', async () => {
    const against = await file(PH.other, PH.mod);
    assert.equal(against.againstId, id.mod, 'filed against a number the moderator held');
    const arms = async () => (await db.query('SELECT accounts_conflict_arms($1, $2) AS arms', [id.mod, id.other])).rows[0].arms;
    assert.ok((await arms()).includes('complaint'), 'CONTROL: filed with the subject\'s current number');
    await db.query("DELETE FROM rate_limits WHERE scope IN ('phone_change_code', 'phone_change_to')");
    await change('other', PH.otherNew);
    assert.ok((await arms()).includes('complaint'), `filed with a number the subject has since left; the arms were ${JSON.stringify(await arms())}`);
  });
});
