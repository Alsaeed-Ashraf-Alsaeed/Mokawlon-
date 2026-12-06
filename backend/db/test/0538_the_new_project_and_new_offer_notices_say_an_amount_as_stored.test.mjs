// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0538_the_new_project_and_new_offer_notices_say_an_amount_as_stored.sql` (offrw S1, NOTICE-MONEY).
//
// THE RULE (the owner, 4 Dec 2026: money is never guessed; an amount keeps its halalas; 0512's `notice_money`): the last two writers that rounded an amount by hand say it as it is stored. A whole amount reads exactly as it
// always did («300,000 ريال»); 1000.50 reads «1,000.50 ريال», never «1,001 ريال»; 0.40 reads «0.40 ريال», never «0 ريال».
//   A  the new-project announcement, BOTH tiers, through `request_review` as a moderator makes the first approval (the app role, an elevated session; not ETL mode): the RECEIVER's inbox row is read, by value
//   B  the new offer's notice to the customer, through the door core uses (the app role's INSERT, then `quote_filed_tells_customer`, in one transaction): the customer's inbox row is read, by value
//   G  the grants: who may EXECUTE each of the two restated functions (the app role and the owner; nobody else), and that `report_tells_owner` is still the owner's alone
//   M  file against file: each body is the last migration's text with ONLY the counted changes, the file says nothing else, and the database holds the file's text
//   R  R10: the two function comments read back from the database hold the new sentence and no longer hold the false one (and `report_tells_owner` keeps the sentence 0437's test pins)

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
const FILE = FILES.find((f) => f.endsWith('_the_new_project_and_new_offer_notices_say_an_amount_as_stored.sql'));
const FILE_0533 = FILES.find((f) => f.endsWith('_a_moderators_takedown_cancels_the_project_its_offers_and_its_visits_and_tells_both_sides.sql'));
const FILE_0530 = FILES.find((f) => f.endsWith('_the_visit_the_withdrawal_and_the_new_offer_notices_name_the_offer_they_are_about.sql'));

// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552196538', moderator: '+966552196539', fitted: '+966552196540', other: '+966552196541', bidder: '+966552196542' };
const BIDDER_NAME = 'مقاول العرض';
// The phone's copy, written out — not read from the doors under test.
const FIT = 'مشروع جديد يناسب تخصصك', NEW_FOR_ALL = 'مشروع جديد على منصة مقاولون', FILED = 'عرض جديد على طلبك';

let db, app, ids = {}, modSession, cityA, cityName, tradeA, label;
let seq = 0;

before(async () => {
  assert.ok(FILE && FILE_0533 && FILE_0530, 'a migration this test reads is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  const city = (await db.query('SELECT id, name_ar FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0];
  cityA = city.id; cityName = city.name_ar;
  const trade = (await db.query('SELECT id, label FROM trades ORDER BY id LIMIT 1')).rows[0];
  tradeA = trade.id; label = trade.label;
  assert.ok(label.length <= 30, 'the trade label is cut at 30 in the announcement: this test reads it uncut');
  const mk = async (phone, name, { contractor }) => {
    const id = (await db.query('INSERT INTO accounts (phone, name, city_id, is_canary) VALUES ($1, $2, $3, true) RETURNING id', [phone, name, cityA])).rows[0].id;
    if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
    return id;
  };
  ids.customer = await mk(PH.customer, 'سالم العتيبي', { contractor: false });
  ids.moderator = await mk(PH.moderator, 'مشرف', { contractor: false });
  // The one who fits the project's trade (the first tier) and the one who fits nothing (the second tier: any trade, any city).
  ids.fitted = await mk(PH.fitted, 'مقاول مناسب', { contractor: true });
  await db.query('INSERT INTO contractor_trades (account_id, trade_id, ordinal) VALUES ($1, $2, 1)', [ids.fitted, tradeA]);
  ids.other = await mk(PH.other, 'مقاول آخر', { contractor: true });
  ids.bidder = await mk(PH.bidder, BIDDER_NAME, { contractor: true });
  // A LIVE ELEVATION, the way 0243 builds one: a moderators row, a session, an elevation naming the session.
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [ids.moderator]);
  modSession = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days') RETURNING id`, [ids.moderator])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '12 hours')`, [ids.moderator, modSession]);
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.account_id', $1, true), set_config('app.session_id', $2, true)", [ids.moderator, modSession]);
  assert.equal((await app.query('SELECT app_is_moderator() AS v')).rows[0].v, true, 'the moderator fixture is not elevated');
  await app.query('ROLLBACK');
});
async function cleanup() {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Runs `fn` on the APP ROLE's connection, acting for `who`, in one transaction (a moderator passes the elevated session). */
const asApp = async (who, fn, session = null) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    if (session) await app.query("SELECT set_config('app.session_id',$1,true)", [session]);
    const r = await fn(app); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

/** A project of the customer's in the first city, holding the first trade, with this budget (0 = none). */
const project = async (budgetMax, status) => {
  const id = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, budget_max, published_at)
     VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', $3::request_status, $4, $5, CASE WHEN $3::request_status = 'open' THEN now() END) RETURNING id`,
    [ids.customer, `s1-${process.pid}-${++seq}`, status, cityA, budgetMax])).rows[0].id;
  await db.query('INSERT INTO request_trades (request_id, trade_id, ordinal) VALUES ($1, $2, 1)', [id, tradeA]);
  return id;
};
/** What one account's inbox holds about one project under one title. */
const inbox = async (who, p, title) => (await db.query(
  'SELECT type::text AS type, title, body, by_system FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = $3', [ids[who], p, title])).rows;

describe('A  the new-project announcement says the budget as stored, in both tiers (request_review, a first approval)', () => {
  // [the budget as the column holds it, the sentence's budget clause as the owner's rule writes it]
  const CASES = [
    ['1000.50', ' بميزانية حتى 1,000.50 ريال', 'half a riyal is kept, never «1,001 ريال»'],
    ['2999.99', ' بميزانية حتى 2,999.99 ريال', 'two halalas short of three thousand is not «3,000 ريال»'],
    ['0.40', ' بميزانية حتى 0.40 ريال', 'forty halalas are not «0 ريال»'],
    ['300000', ' بميزانية حتى 300,000 ريال', 'CONTROL: a whole amount reads as it always did'],
    ['1000', ' بميزانية حتى 1,000 ريال', 'CONTROL: a whole amount carries no decimals'],
    ['0', '', 'CONTROL: no budget, no clause'],
  ];
  for (const [budget, clause, why] of CASES) {
    test(`budget ${budget}: the fitted contractor and another contractor each read their one notice — ${why}`, async () => {
      const p = await project(budget, 'pending');
      const announced = await asApp(ids.moderator, (c) => c.query("SELECT request_review($1, 'open'::request_status, NULL) AS told", [p]), modSession);
      assert.ok(Number(announced.rows[0].told) >= 2, 'the door says it told fewer than the two receivers');
      assert.deepEqual(await inbox('fitted', p, FIT), [{
        type: 'matchingProject', title: FIT, by_system: true,
        body: `تم نشر مشروع "${label}" في ${cityName}${clause}. قدّم عرضك الآن`,
      }], 'the first tier');
      assert.deepEqual(await inbox('other', p, NEW_FOR_ALL), [{
        type: 'matchingProject', title: NEW_FOR_ALL, by_system: true,
        body: `تم نشر مشروع "${label}" في ${cityName}${clause}. اطّلع عليه وقدّم عرضك`,
      }], 'the second tier');
      // Each tier tells a contractor once: the fitted one is not also in the second tier, the other is not in the first.
      assert.deepEqual(await inbox('fitted', p, NEW_FOR_ALL), []);
      assert.deepEqual(await inbox('other', p, FIT), []);
    });
  }
});

describe('B  the new offer\'s notice to the customer says the price as stored (quote_filed_tells_customer)', () => {
  /** A quote filed as core files one — the app role's INSERT, then the door, in ONE transaction. */
  const file = (p, price) => asApp(ids.bidder, async (c) => {
    const a = (await c.query('INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, app_account_id(), $2) RETURNING id', [p, price])).rows[0].id;
    const told = (await c.query('SELECT quote_filed_tells_customer($1) AS told', [a])).rows[0].told;
    return { a, told };
  });
  const CASES = [
    ['1000.50', `${BIDDER_NAME} قدّم عرضًا بـ 1,000.50 ريال على طلبك`, 'half a riyal is kept, never «1,001 ريال»'],
    ['2999.99', `${BIDDER_NAME} قدّم عرضًا بـ 2,999.99 ريال على طلبك`, 'two halalas short of three thousand is not «3,000 ريال»'],
    ['0.40', `${BIDDER_NAME} قدّم عرضًا بـ 0.40 ريال على طلبك`, 'forty halalas are not «0 ريال»'],
    ['5000', `${BIDDER_NAME} قدّم عرضًا بـ 5,000 ريال على طلبك`, 'CONTROL: a whole amount reads as it always did'],
    ['0', `${BIDDER_NAME} قدّم عرضًا على طلبك، اطّلع عليه الآن`, 'CONTROL: no price, the invitation to look'],
  ];
  for (const [price, body, why] of CASES) {
    test(`price ${price}: the customer reads one notice — ${why}`, async () => {
      const p = await project(0, 'open');
      const { a, told } = await file(p, price);
      assert.equal(told, 1, 'the door says it told nobody');
      const rows = (await db.query(
        'SELECT type::text AS type, title, body, actor_id, by_system, application_id FROM notifications WHERE account_id = $1 AND target_id = $2 AND title = $3', [ids.customer, p, FILED])).rows;
      assert.deepEqual(rows, [{ type: 'serviceRequested', title: FILED, body, actor_id: ids.bidder, by_system: false, application_id: a }]);
    });
  }
});

describe('G  the grants: the app role and the owner execute each restated function, nobody else; report_tells_owner stays the owner\'s alone', () => {
  const WHO = { 'request_review(uuid,request_status,text)': ['mokawlon_app', 'mokawlon_owner'], 'quote_filed_tells_customer(uuid)': ['mokawlon_app', 'mokawlon_owner'], 'report_tells_owner(uuid,boolean)': ['mokawlon_owner'] };
  for (const [sig, want] of Object.entries(WHO)) {
    test(`${sig}: EXECUTE is held by exactly ${want.join(' and ')}; a definer of the owner, search_path = public, one overload`, async () => {
      const { rows } = await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                (SELECT coalesce(array_agg(h.who ORDER BY h.who), '{}'::text[]) FROM (SELECT (CASE WHEN e.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(e.grantee)::text END) AS who FROM aclexplode(p.proacl) e WHERE e.privilege_type = 'EXECUTE') h) AS holders,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.oid::regprocedure::text = $1`, [sig]);
      assert.equal(rows.length, 1, 'one overload');
      assert.deepEqual(rows[0], {
        definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], holders: want,
        app: want.includes('mokawlon_app'), worker: false, ro: false, public: false,
      });
    });
  }
});

describe('M  file against file: each body is the last one with ONLY the counted changes; the file says nothing else', () => {
  /** The body of the LAST `CREATE [OR REPLACE] FUNCTION name(` in `file`: the text between its dollar quotes. */
  const lastBody = (file, name) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8'); let out = null;
    for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
      const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index)); const start = m.index + open.index + open[0].length;
      out = sql.slice(start, sql.indexOf(open[1], start));
    }
    assert.ok(out, `${file}: no ${name}`);
    return out;
  };
  const occurrences = (text, part) => text.split(part).length - 1;
  const WRITERS = [
    { name: 'request_review', previous: FILE_0533, swaps: [[
      "to_char(round(r.budget_max), 'FM999,999,999,999') || ' ريال'", 'notice_money(r.budget_max)', 2]] },
    { name: 'quote_filed_tells_customer', previous: FILE_0530, swaps: [
      ["to_char(round(a.price), 'FM999,999,999,999') || ' ريال على طلبك'", "notice_money(a.price) || ' على طلبك'", 1],
      ['-- rounded and grouped as the phone printed it («420,000 ريال»), else the invitation to look.',
        '-- as it is stored, halalas kept, through notice_money (0512; 0538: «420,000 ريال», «1,000.50 ريال»), else the invitation to look.', 1]] },
  ];
  for (const w of WRITERS) {
    test(`${w.name}: this file's body is ${w.previous.slice(0, 4)}'s with the counted changes, and the database holds this file's`, async () => {
      let want = lastBody(w.previous, w.name);
      for (const [from, to, count] of w.swaps) {
        assert.equal(occurrences(want, from), count, `${w.name}: ${JSON.stringify(from.slice(0, 60))} is not in ${w.previous}'s body ${count} time(s)`);
        want = want.split(from).join(to);
      }
      assert.equal(lastBody(FILE, w.name), want, `${FILE} is not ${w.previous}'s body with the counted changes: the restatement changed something else`);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [w.name]);
      assert.equal(rows.length, 1, `exactly one ${w.name} is installed`);
      const latest = [...FILES].reverse().find((f) => new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${w.name}\\(`, 'm').test(readFileSync(join(MIGRATIONS, f), 'utf8')));
      assert.equal(rows[0].prosrc, lastBody(latest, w.name), `the installed text is not the last migration's (${latest})`);
    });
  }

  test('the file defines the two, in that order, each with its REVOKE and GRANT, then the two comments, and says nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), WRITERS.map((w) => w.name));
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT', 'CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT', 'COMMENT', 'COMMENT']);
    assert.deepEqual([...top.matchAll(/^COMMENT ON FUNCTION ([a-z_]+\([^)]*\))/gm)].map((m) => m[1]), ['request_review(uuid, request_status, text)', 'report_tells_owner(uuid, boolean)']);
  });
});

describe('R  R10: the two function comments hold the new sentence and no longer the false one', () => {
  const comment = async (sig) => (await db.query("SELECT obj_description($1::regprocedure, 'pg_proc') AS c", [sig])).rows[0].c;

  test('request_review: a refusal of a project that was ever published is a cancel, the budget is said through notice_money; the true parts stay; the turned-down half of D4 is gone', async () => {
    const c = await comment('request_review(uuid, request_status, text)');
    for (const part of [
      '0533 (MOD-CANCEL): a refusal of a project that was EVER published (published_at, not the status) is a CANCEL, not a refusal',
      'project_cancel_by_moderator closes the project and ends its visits and its offers',
      'the customer hears W1', 'each offer-holder W2', 'each invited contractor who never quoted W3',
      '0538 (S1): the announcement says the budget through notice_money, as stored',
      // The true parts of the last comment (0400's), kept word for word.
      'The moderator\'s decision on a project (0264, 0392).', 'on FIRST publication announces the project in two tiers',
      'DECIDED (Elsaid, 2026-09-23)', 'Returns the number told, both tiers.',
      'D4 (0400), as 0533 leaves it: a rejected project that was published once, put back, also tells the contractors with a PENDING quote on it',
    ]) assert.ok(c.includes(part), `the comment lost: ${part}`);
    // The false half: «an open project turned down … also tells the contractors with a PENDING quote on it».
    assert.ok(!c.includes('an open project turned down, or a rejected one that was published once put back, also tells the contractors with a PENDING quote on it'), 'the old sentence is still there');
    assert.ok(!c.includes('an open project turned down, or'), 'the old «turned down» half is still there');
  });

  test('report_tells_owner: G3 holds only for a project the cancel does not take; a published project\'s takedown is a cancel that tells its own; 0437\'s pinned sentence is kept word for word', async () => {
    const c = await comment('report_tells_owner(uuid,boolean)');
    for (const part of [
      'G3 (0437): for a project it also tells the contractors',   // the substring 0437's test pins with LIKE
      'with a pending quote or the hire, while the project is on the board apart from the report, and, since 0533, each contractor whose live visit the takedown just ended, whatever the board says',
      '0533 (MOD-CANCEL): G3 holds for a project the cancel does not take (a completed one, one the customer already cancelled, one never published) and for a put-back',
      'the takedown of a PUBLISHED project is a CANCEL (project_cancel_by_moderator)',
      'each offer-holder W2 and each invited contractor who never quoted W3 from the cancel itself, so G3 tells none of them a second time',
      // The true parts, kept.
      'NOTIFY-ALL C2/C3 (0377): a takedown, or its undoing, tells the content\'s owner; called by report_resolve and report_restore only.',
      'D3 (0400): for a review it also asks review_tells_subject to tell the account the review is about.',
    ]) assert.ok(c.includes(part), `the comment lost: ${part}`);
    // The false sentence ended «apart from the report.» with nothing after it, as if that were all G3 did.
    assert.ok(!c.includes('apart from the report.'), 'the old sentence is still there');
    // 0452's pin (the comment names no target) holds for this comment too.
    assert.doesNotMatch(c, /opens|myChats|myOffers|myRequests|«عروضي»/);
  });
});
