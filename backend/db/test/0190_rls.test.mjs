// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0190_rls.sql`.
//
// A policy that filters nothing looks identical to one that works until
// somebody queries it as the wrong person. So this file never asserts that a
// policy exists — `schema-audit` does that, and it also refuses a `USING (true)`
// that is not named. Here every case is a real query, run three ways: as the
// person the row belongs to, as a stranger, and with no request context at all.
//
// The third is the one that matters most. `app_account_id()` is NULL there, and
// a predicate written `x = NULL` yields NULL rather than true — so a policy that
// fails closed refuses, and one written the other way round admits everybody.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let own, app, worker, ro, A, B, S, city;
before(async () => {
  const url = databaseUrl();
  own = new pg.Client({ connectionString: url });
  app = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_app') });
  worker = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_worker') });
  ro = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_ro') });
  for (const c of [own, app, worker, ro]) await c.connect();
  await own.query('TRUNCATE accounts, legacy_slugs CASCADE');
  await own.query(`INSERT INTO app_version (platform, min_build) VALUES
    ('ios',0),('android',0),('web',0) ON CONFLICT DO NOTHING`);
  const acc = async (p, n) => (await own.query(
    `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
  A = await acc('+966558800101', 'أحمد');
  B = await acc('+966558800102', 'بدر');
  S = await acc('+966558800103', 'غريب');
  city = (await own.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(async () => { for (const c of [ro, worker, app, own]) await c?.end(); });

/** Counts a query three ways: as the owner of the row, as a stranger, unset. */
/**
 * How many rows each of three readers can see. It counts and nothing else, so a
 * probe should name ONE column rather than `*`.
 *
 * That is not style. `mokawlon_app` holds COLUMN-level SELECT on the tables
 * carrying a seller's login phone — `listings`, `properties`, `sponsored_ads` —
 * and no table-level grant, so `SELECT *` on those is "permission denied for
 * table", which is the fail-closed behaviour working rather than a bug. A probe
 * asking about ROW visibility should not be asking for every column.
 */
async function seenBy(sql, params = []) {
  const out = {};
  for (const [label, who] of [['party', A], ['stranger', S], ['unset', null]]) {
    await app.query('BEGIN');
    try {
      if (who) await app.query("SELECT set_config('app.account_id',$1,true)", [who]);
      out[label] = (await app.query(sql, params)).rows.length;
    } finally {
      // ROLLBACK IN A `finally`, because without one a single failing probe
      // left the connection in an aborted transaction and every later test in
      // the file died with "current transaction is aborted". One real error
      // reported as nineteen, eighteen of them noise — measured while adding a
      // column revoke: the one true cause was printed once and buried.
      await app.query('ROLLBACK');
    }
  }
  return out;
}
const asOwner = async (sql, p = []) => (await own.query(sql, p)).rows[0]?.v;

/**
 * The same three ways, for a write. A policy regression does not usually throw:
 * an UPDATE the policy filters to nothing returns success with `rowCount` 0,
 * and one that stops filtering returns success with `rowCount` 1. Only the
 * number tells them apart, so every write case below reads the number.
 */
async function changedBy(sql, params = []) {
  const out = {};
  for (const [label, who] of [['party', A], ['stranger', S], ['unset', null]]) {
    await app.query('BEGIN');
    if (who) await app.query("SELECT set_config('app.account_id',$1,true)", [who]);
    try { out[label] = (await app.query(sql, params)).rowCount; }
    catch (e) { out[label] = e.code; }
    await app.query('ROLLBACK');
  }
  return out;
}

// ---------------------------------------------------------------------------

describe('a private conversation is private', () => {
  before(async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [A]);
    const conv = (await app.query('SELECT conversation_open($1) AS v', [B])).rows[0].v;
    // Through the door since 0273: the app's direct INSERT on messages is revoked.
    await app.query("SELECT message_send($1, 'سر بيننا', NULL)", [conv]);
    await app.query('COMMIT');
  });

  test('the base table refuses everyone but the two people in it', async () => {
    // `SELECT 1`, NOT `SELECT *`, AND THE DIFFERENCE IS THE SUBJECT. This asks
    // which ROWS a role can see, which is row-level security; a wildcard also
    // asks which COLUMNS it may name, which is a grant, and `messages.legacy_key`
    // is now denied to `mokawlon_app` because a message's source path carries
    // both parties' phone numbers. So `SELECT *` here fails with "permission
    // denied" — the right answer to a different question, arriving as a red on
    // this one. `SELECT 1` needs no column at all, so this test stops moving
    // when the grant surface does. The refusal itself is pinned below.
    assert.deepEqual(await seenBy('SELECT 1 FROM messages'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('and a wildcard over any of them is refused, which is what makes the revoke load-bearing',
    async () => {
      // THE POINT OF THE REVOKE IS CODE THAT DOES NOT EXIST YET. No endpoint
      // reads `messages` today; the first one written with `SELECT *` over a
      // `security_invoker` view would have published both parties' phone
      // numbers, exactly as four marketplace views did before `f0a8b4f`. A
      // `security_invoker` view is permission-checked against its OWN
      // definition, and Postgres expands the wildcard at CREATE VIEW — so the
      // view becomes unreadable ENTIRELY rather than returning fewer columns,
      // and the author finds out at once instead of shipping it.
      //
      // Pinned as a behaviour because that is the load-bearing half. A
      // catalogue assertion that the column is ungranted says the privilege is
      // absent; this says what happens to the query somebody will actually
      // write. If a later change re-grants the table to quiet a red, this test
      // is the one that objects.
      // EVERY TABLE THE REVOKE TOUCHES, not just this one. The first version of
      // this pinned `messages` alone — and the same commit converted a
      // four-table loop from `SELECT *` to `SELECT 1`, which removed the only
      // wildcard read of `notifications` anywhere in the suite and replaced it
      // with nothing. So that revoke had no behavioural test at all for the
      // length of one commit: the compensating pin was written for the table I
      // was looking at, which is the same shape as a fix scoped to where the
      // symptom appeared. (`mokawlon-2f` caught it in review.)
      //
      // `accounts` is here too. Its public arms are reader-independent by
      // design — a contractor's row is public signed-out, and so is a reviewer's
      // — so it is the table where a wildcard read costs the most, and
      // `legacy_phone` is denied to the app for the reason in `0020`.
      for (const t of ['messages', 'conversations', 'notifications', 'reviews', 'accounts']) {
        await app.query('BEGIN');
        await app.query("SELECT set_config('app.account_id',$1,true)", [A]);
        await assert.rejects(() => app.query(`SELECT * FROM ${t}`),
          (e) => e.code === '42501' && /permission denied/.test(e.message),
          `a wildcard over ${t} must be refused: it carries a phone-bearing legacy column`);
        await app.query('ROLLBACK');
      }
    });

  test('and so does the view over it, because it runs as its caller', async () => {
    // `firestore.rules:2288` — the thread id was derivable from two published
    // phone numbers, so "an open read here is not «a guest can browse», it is
    // «anyone can read any conversation in the product, signed out»".
    assert.deepEqual(await seenBy('SELECT * FROM chat_threads'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('and a stranger cannot write into it either', async () => {
    const conv = await asOwner('SELECT id AS v FROM conversations LIMIT 1');
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [S]);
    // Both the raw INSERT (the grant refuses it since 0273) and the door (not a party).
    await assert.rejects(() => app.query(
      `INSERT INTO messages (conversation_id, sender_id, text) VALUES ($1,$2,'دخيل')`,
      [conv, S]), (e) => ['42501', '23503'].includes(e.code));
    await app.query('ROLLBACK'); await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [S]);
    await assert.rejects(() => app.query("SELECT message_send($1, 'دخيل', NULL)", [conv]),
      (e) => e.code === '42501' && e.constraint === 'conversation_party');
    await app.query('ROLLBACK');
  });
});

describe('what a person keeps to themselves', () => {
  before(async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [A]);
    await app.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2)', [A, S]);
    await app.query('INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1,$2)',
                    [A, B]);
    await app.query(`INSERT INTO ideabooks (account_id, title) VALUES ($1,'مطبخي')`, [A]);
    await app.query('COMMIT');
    await own.query(
      `INSERT INTO notifications (account_id, type, title) VALUES ($1,'system','عنوان')`, [A]);
    // The block above tells S «تم حظرك» (0467); this suite counts what S can read of A's, so S's own notice goes.
    await own.query("DELETE FROM notifications WHERE account_id = $1 AND title = 'تم حظرك'", [S]);
  });

  test('the shortlist, the block, the book and the inbox are the owner’s alone', async () => {
    // `SELECT 1` again, and here it is also the only spelling that fits all
    // four: `saved_contractors` and `blocks` are keyed by a composite and have
    // no `id`, and `notifications.legacy_target` is denied to the app role
    // because a Firestore `targetId` was a phone number in 83 rows.
    for (const t of ['saved_contractors', 'blocks', 'ideabooks', 'notifications']) {
      assert.deepEqual(await seenBy(`SELECT 1 FROM ${t}`),
                       { party: 1, stranger: 0, unset: 0 }, `${t} leaked`);
    }
    assert.match(read('firestore.rules'), /shortlists and ideabooks are the owner's alone/);
  });

  test('and a book’s photos follow the book', async () => {
    const book = await asOwner('SELECT id AS v FROM ideabooks LIMIT 1');
    await own.query(
      `INSERT INTO ideabook_items (book_id, ordinal, image_url)
       VALUES ($1,1,'https://files.mokawlon.com/public/images/v.webp')`, [book]);
    assert.deepEqual(await seenBy('SELECT * FROM ideabook_items'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('a stranger cannot save something into somebody else’s shortlist', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [S]);
    await assert.rejects(() => app.query(
      'INSERT INTO saved_contractors (account_id, contractor_id) VALUES ($1,$2)', [A, B]),
      (e) => e.code === '42501');
    await app.query('ROLLBACK');
  });
});

describe('the boards are public and the drafts are not', () => {
  before(async () => {
    await own.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,'rls-pending','قيد المراجعة',$2,$3)`, [A, city.id, city.region_id]);
    const live = (await own.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,'rls-live','منشور',$2,$3) RETURNING id`,
      [A, city.id, city.region_id])).rows[0].id;
    await own.query(
      "UPDATE sponsored_ads SET status='approved', reviewed_at=now() WHERE id=$1", [live]);
  });

  test('an approved advert is visible to everyone, including a signed-out reader', async () => {
    assert.deepEqual(await seenBy(`SELECT id FROM sponsored_ads WHERE slug='rls-live'`),
                     { party: 1, stranger: 1, unset: 1 });
  });

  test('a pending one is visible to its author and to nobody else', async () => {
    assert.deepEqual(await seenBy(`SELECT id FROM sponsored_ads WHERE slug='rls-pending'`),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('and the photos on a draft follow the draft', async () => {
    const draft = await asOwner(`SELECT id AS v FROM sponsored_ads WHERE slug='rls-pending'`);
    await own.query(
      `INSERT INTO sponsored_ad_images (ad_id, ordinal, url) VALUES ($1,1,'https://x/1.webp')`,
      [draft]);
    const seen = await seenBy(
      `SELECT i.ad_id FROM sponsored_ad_images i JOIN sponsored_ads a ON a.id = i.ad_id
        WHERE a.slug = 'rls-pending'`);
    assert.deepEqual(seen, { party: 1, stranger: 0, unset: 0 });
  });

  test('a stranger cannot edit an advert that is not theirs', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [S]);
    const r = await app.query(`UPDATE sponsored_ads SET title='مسروق' WHERE slug='rls-live'`);
    assert.equal(r.rowCount, 0, 'a stranger edited somebody else’s advertisement');
    await app.query('ROLLBACK');
  });
});

describe('the register and the queue are nobody’s', () => {
  test('a moderator triages complaints; nobody else sees one', async () => {
    await own.query(`SELECT complaint_register('سعد','0551119999','ad','موضوع الشكوى',
      'تفاصيل كافية عن شكوى مقدمة للاختبار في هذه الحالة.')`);
    assert.deepEqual(await seenBy('SELECT * FROM complaints'),
                     { party: 0, stranger: 0, unset: 0 });
  });

  test('and the outbox is invisible even to the worker that drains it', async () => {
    // CLOSED BY THE GRANT NOW, not by RLS, and this test used to record the
    // weaker of the two. It asserted 0 ROWS: the worker held SELECT from a
    // blanket default privilege and RLS-with-no-policy filtered every row. Since
    // `bootstrap.sql` stopped granting that default the read is refused outright,
    // which is what this test's own name and comment always described — the
    // worker reaches the queue through `outbox_claim`, a definer, and never
    // through the table.
    await assert.rejects(() => worker.query('SELECT * FROM outbox'),
      (e) => e.code === '42501',
      'the worker must not hold a direct read on the queue it drains');
    // AND THE DOOR STILL OPENS, which is the half that makes the refusal above a
    // result rather than a role with nothing granted to it.
    const claimed = (await worker.query('SELECT * FROM outbox_claim(5)')).rows.length;
    assert.ok(claimed >= 1, 'the worker cannot reach its own queue through the door either');
  });

  test('the migration map is closed to every role but the owner', async () => {
    // THREE WAYS OF BEING CLOSED AND ALL THREE ARE THE SAME ONE NOW. This used
    // to say two: the app and analytics refused by the grant, the worker holding
    // SELECT and refused by RLS having no policy, "which returns no rows rather
    // than an error". That was an accurate record of a defence-in-depth wart —
    // the grant was wrong and RLS was carrying it — and `mokawlon-fa` was right
    // to check it before calling the grant an oversight, because a test asserting
    // 0 rows would have gone red if somebody fixed the grant and not the test.
    //
    // This is that fix, and the test moves with it. The map is one row per
    // migrated entity keyed by `users/{phone}/…`, so it is the whole corpus this
    // campaign has been closing, in one table; it should be shut by the grant and
    // now is, for every role that is not the owner.
    for (const c of [app, ro, worker]) {
      await assert.rejects(() => c.query('SELECT * FROM migration_id_map'),
        (e) => e.code === '42501');
    }
  });
});

describe('the three ways a policy is worse than none', () => {
  test('none of them is USING (true) where it should not be', async () => {
    // Asserted in `schema-audit` against a named list; asserted here as a
    // behaviour, on the table where it would matter most. `SELECT 1` for the
    // reason given above: the question is rows, not columns.
    assert.deepEqual(await seenBy('SELECT 1 FROM messages'),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('an unset context refuses rather than admits', async () => {
    // `x = app_account_id()` with no caller is `x = NULL`, which is NULL, which
    // is not true. The inverse — a predicate true because the NULL is on the
    // other side — would admit everybody, and this is what tells them apart.
    await app.query('BEGIN');
    const rows = (await app.query('SELECT count(*)::int AS n FROM notifications')).rows[0].n;
    await app.query('ROLLBACK');
    assert.equal(rows, 0);
  });

  test('and every view runs as its caller, so none of them is a way round', async () => {
    const bad = (await own.query(`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'v'
         AND NOT coalesce((SELECT option_value::boolean
                             FROM pg_options_to_table(c.reloptions)
                            WHERE option_name = 'security_invoker'), false)`)).rows;
    assert.deepEqual(bad, []);
  });
});

describe('which tables have a real security barrier, and which have none', () => {
  // PERMISSIVE POLICIES ARE OR'D, so one `USING (true)` beside any number of
  // others makes a table's read security qual constant true. The table still
  // reports `relrowsecurity = true` and `schema-audit` still finds its policies
  // named, so nothing about it looks unusual — but there is then no barrier, and
  // a user qual no longer has to be LEAKPROOF to be pushed beneath one. Measured
  // on `contractor_portfolio`: `trade_ids @> '{8}'` — `arraycontains`, NOT
  // leakproof — became an `Index Cond` on a GIN index as `mokawlon_app` with RLS
  // active, which the rule says cannot happen behind a real barrier.
  //
  // WHY THIS IS A PINNED LIST RATHER THAN A SENTENCE IN A COMMENT. `ideas.ts`
  // carried exactly such a sentence, naming three collapsing tables and five
  // barriers, and instructing the reader to "check which list it is in". The
  // sweep behind it covered eight hand-picked tables and the sentence read as
  // exhaustive; `mokawlon-2f` found nineteen collapse, not three, so a reader
  // looking up any of the other sixteen was back to guessing — which is what the
  // sweep was supposed to end. A comment cannot red when a policy changes and
  // this can.
  //
  // It is also a catalogue fact with NO BEHAVIOURAL SHADOW: adding a
  // `USING (true)` to a table below changes no query result — every row was
  // already visible — so no functional test anywhere would notice. That is the
  // same reason the enum lists are pinned.
  //
  // ## "IS THIS OPERATOR LEAKPROOF" IS THE WRONG FIRST QUESTION
  //
  // `mokawlon-3a` joined the two halves. The first question is whether the table
  // has a barrier AT ALL, and this assertion is where that answer lives:
  //
  //   no barrier (the list below)  leakproofness is irrelevant. ANY operator can
  //                                be an index condition, `arraycontains` and
  //                                numeric comparison included.
  //   real barrier                 leakproofness governs pushdown, and a
  //                                non-leakproof operator costs a scan.
  //
  // This matters for work ahead rather than work behind. Every performance
  // finding on this branch started from leakproofness — G2 newest, G1 price, G3
  // bbox, the `deal_status` cast — and all four are on `properties`, which HAS a
  // barrier. Carry that reasoning to one of the tables below and you will predict
  // a sequential scan, measure an index scan, and most likely conclude the rule
  // is unreliable rather than that it was applied to a table it does not govern.
  // That is exactly the sequence `ideas.ts` went through.
  //
  // ## AND THE SAME FACT IS AN OWNER QUESTION, AT A SIZE THE PER-TABLE VIEW HIDES
  //
  // `USING (true)` is both why an index works on these tables and why they have
  // no row-level protection. "`contractor_portfolio_read` is `USING (true)`" and
  // "nineteen tables have no read barrier" are the same fact, and only the second
  // is the size of the decision. Raised as YOUR-STEPS AO with the count attached.
  //
  // SEVENTEEN, DOWN FROM NINETEEN (owner decision AO, 14 September 2026).
  // `contractor_portfolio` and `contractor_comments_legacy` left this list in
  // `0201_contractor_visibility_policies.sql`, because each has a real
  // visibility rule — `is_hidden` and `deleted_at` — that lived only in whichever
  // query remembered it, and one of them had ALREADY been forgotten: the
  // contractor detail page published photographs their owner had hidden, and
  // nothing in the database could stop it.
  //
  // The other six contractor tables stay. They are a public directory — trades,
  // service areas, jobs done, criteria averages — where `USING (true)` is the
  // correct spelling of "this is public", and a predicate invented for them
  // would cost query plans and protect nobody.
  const COLLAPSED = [
    'app_config', 'app_version', 'complaint_actions', 'complaint_categories',
    'complaint_statuses', 'content_view_counts',
    'contractor_criteria_avg', 'contractor_jobs_done',
    'contractor_legacy_assessments',
    // contractor_profiles left in 0212: a deleted or suspended contractor's row
    // is refused, because it holds the kept contact numbers.
    'contractor_service_areas', 'contractor_trades',
    'registry_decisions', 'report_reasons', 'report_targets',
    // `stage_transitions` left in 0544: the payment plan is retired, and its matrix, like its four other tables,
    // has row security on and no policy, so nobody but the owner reads it (pathwalk D5b).
    'view_targets',
  ];

  const sweep = async () => (await own.query(`
    SELECT c.relname,
           bool_or(p.polpermissive AND pg_get_expr(p.polqual, p.polrelid) = 'true')
             AS has_true,
           bool_or(NOT p.polpermissive) AS has_restrictive
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
      JOIN pg_policy p ON p.polrelid = c.oid
     WHERE c.relrowsecurity AND p.polcmd IN ('r', '*')
     GROUP BY c.relname ORDER BY c.relname`)).rows;

  test('EXACTLY THESE TABLES HAVE NO READ BARRIER, and no others', async () => {
    const rows = await sweep();
    // A RESTRICTIVE policy would reinstate a barrier however permissive the rest
    // are, so "has a `USING (true)`" is not on its own the question.
    const collapsed = rows.filter((r) => r.has_true && !r.has_restrictive)
      .map((r) => r.relname);
    assert.deepEqual(collapsed, COLLAPSED,
      'the set of tables with no read barrier changed.\n'
      + '  If a table was ADDED, any leakproofness reasoning about it is void and\n'
      + '  `ideas.ts` names the consequence. If one was REMOVED, a barrier appeared\n'
      + '  and a qual that used to reach an index may no longer.');
  });

  test('and the sweep is not vacuous — it sees both kinds', async () => {
    // Without this, an empty COLLAPSED list and a broken query agree.
    const rows = await sweep();
    const barriers = rows.filter((r) => !(r.has_true && !r.has_restrictive));
    assert.ok(rows.length >= 60, `the sweep saw only ${rows.length} tables with RLS`);
    // The two that LEFT the collapsed set must be barriers, or AO's backstop is
    // not there. Named, because "17 instead of 19" is satisfied by any two.
    for (const name of ['contractor_portfolio', 'contractor_comments_legacy']) {
      assert.ok(barriers.some((r) => r.relname === name),
        `${name} has no read barrier — AO's visibility policy is gone, and a query `
        + 'that forgets is_hidden/deleted_at can publish again');
    }
    assert.ok(barriers.length > 0, 'every table came back collapsed, which is the query failing');
    for (const name of ['properties', 'listings', 'accounts', 'requests', 'reviews']) {
      assert.ok(barriers.some((r) => r.relname === name),
        `${name} lost its read barrier — G2/G3/H1 reason from it having one`);
    }
  });
});

describe('what row-level security does not cover, said plainly', () => {
  test('the owner is not filtered, and FORCE is deliberately off', async () => {
    const forced = (await own.query(`
      SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity`)).rows[0].n;
    assert.equal(forced, 0);
    // Which is why the owner sees everything, and why that is safe: the owner is
    // the ETL and the definer functions, and every definer authorises its own
    // caller — enforced by the standing audit, not by intention.
    assert.ok((await own.query('SELECT count(*)::int AS n FROM messages')).rows[0].n >= 1);
    assert.match(read('backend/db/migrations/0190_rls.sql'), /is deliberately not set/);
  });

  test('but the analytics role cannot name itself a person, and cannot read the messages at all', async () => {
    // It cannot name itself a person: `app_account_id()` is bound to the two
    // logins entitled to claim one, so whatever analytics sets, the answer is
    // nobody. Until 0332 this was shown by a count of zero on `messages`, where
    // every policy keys on that function. 0332 revoked analytics' read, so the
    // count is refused instead of answering zero (GR-1).
    await ro.query('BEGIN');
    try {
      await ro.query("SELECT set_config('app.account_id',$1,true)", [A]);
      assert.equal((await ro.query('SELECT app_account_id() AS v')).rows[0].v, null);
      await assert.rejects(() => ro.query('SELECT count(*)::int AS n FROM messages'),
        (e) => e.code === '42501' && e.message === 'permission denied for table messages');
    } finally { await ro.query('ROLLBACK'); }
  });
});

describe('the directory was a `get`, never a `list`', () => {
  // `firestore.rules:618` spends a paragraph splitting the two, because
  // "an open `list` published their name, city, photo and phone number (the
  // document id) as a bulk, downloadable feed, to anyone, signed out."
  //
  // A policy has no `get`. It sees rows, so the reasons `get` stayed open have
  // to be named one at a time: you are in the directory, you are me, your name
  // is already printed under a review, or we are actually dealing with each
  // other. Each of those is a row somewhere, and each is a test here.
  let contractor, rater, subject, mod, modSession;
  before(async () => {
    const acc = async (p, n) => (await own.query(
      `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
    contractor = await acc('+966558800201', 'مقاول');
    rater      = await acc('+966558800202', 'مقيّم');
    subject    = await acc('+966558800203', 'مقيَّم');
    mod        = await acc('+966558800204', 'مشرف');
    await own.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
    // A legacy review, written the way the ETL writes the five hundred that
    // have no engagement behind them — and legacy ON PURPOSE, not for
    // convenience. A review filed through `trg_reviews_gate` needs a completed
    // engagement behind it, which would put its two parties in
    // `engagement_parties` and make them visible to each other through THAT
    // arm. The test would then pass with the review arm deleted. A review with
    // no engagement is the only fixture that isolates the arm it is named for,
    // so making this one "more realistic" would quietly stop it testing
    // anything.
    await own.query('BEGIN');
    await own.query("SELECT set_config('app.role','etl',true)");
    await own.query(
      `INSERT INTO reviews (subject_id, rater_id, legacy, rate, body)
       VALUES ($1,$2,true,5,'عمل ممتاز')`, [subject, rater]);
    await own.query('COMMIT');
    await own.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const sid = (await own.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256('rls-mod'::bytea), now() + interval '90 days')
       RETURNING id`, [mod])).rows[0].id;
    // The elevation itself is `0020`'s subject; here it is only the fact that
    // makes `app_is_moderator()` true.
    await own.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`, [mod, sid]);
    modSession = sid;
  });

  test('a contractor is public, signed out, exactly as before', async () => {
    assert.deepEqual(await seenBy('SELECT 1 FROM accounts WHERE id = $1', [contractor]),
                     { party: 1, stranger: 1, unset: 1 });
  });

  test('a customer is not, which is the whole of the finding', async () => {
    // S is a customer nobody here has dealt with. Under `USING (true)` this
    // read was `{ party: 1, stranger: 1, unset: 1 }` — the feed.
    assert.deepEqual(await seenBy('SELECT 1 FROM accounts WHERE id = $1', [S]),
                     { party: 0, stranger: 1, unset: 0 },
                     'a customer row is readable by somebody who is not them');
  });

  test('and the bulk read a scraper actually writes returns none of them', async () => {
    // The distinction the rules drew is a `WHERE`-less query. This is it.
    const bulk = await seenBy(
      'SELECT 1 FROM accounts WHERE id = ANY($1)', [[A, B, S, subject, mod]]);
    // A sees itself and B, because those two have a conversation. S sees only
    // itself. A signed-out reader sees none of the five. Nobody sees `subject`,
    // who is a customer somebody wrote a review about — being reviewed does not
    // publish you, only writing one does.
    assert.deepEqual(bulk, { party: 2, stranger: 1, unset: 0 });
    // And the contractor is still there, in the same query, for all three.
    const withContractor = await seenBy(
      'SELECT 1 FROM accounts WHERE id = ANY($1)', [[A, B, S, subject, mod, contractor]]);
    assert.deepEqual(withContractor, { party: 3, stranger: 2, unset: 1 });
  });

  test('the person you are in a chat with is visible, because that was the `get`', async () => {
    // A opened a conversation with B in the first suite. Neither is a
    // contractor; without this arm a chat would render a name it cannot read.
    assert.deepEqual(await seenBy('SELECT 1 FROM accounts WHERE id = $1', [B]),
                     { party: 1, stranger: 0, unset: 0 });
  });

  test('so is the author of a review, because the feed prints their name', async () => {
    // `raterName` was a denormalised snapshot and is now a join. Dropping it
    // moved this read from the review row onto `accounts`, which is why the arm
    // exists at all.
    assert.deepEqual(await seenBy('SELECT 1 FROM accounts WHERE id = $1', [rater]),
                     { party: 1, stranger: 1, unset: 1 });
    // The person reviewed is not published by that: only the author's name is.
    assert.deepEqual(await seenBy('SELECT 1 FROM accounts WHERE id = $1', [subject]),
                     { party: 0, stranger: 0, unset: 0 });
    assert.equal((await own.query(
      `SELECT count(*)::int AS n FROM review_feed WHERE rater_id = $1`, [rater])).rows[0].n, 1);
  });

  test('a deleted review takes its author back out of view', async () => {
    await own.query(
      'UPDATE reviews SET deleted_at = now(), deleted_by = $1 WHERE rater_id = $1', [rater]);
    assert.deepEqual(await seenBy('SELECT 1 FROM accounts WHERE id = $1', [rater]),
                     { party: 0, stranger: 0, unset: 0 });
    await own.query(
      'UPDATE reviews SET deleted_at = NULL, deleted_by = NULL WHERE rater_id = $1', [rater]);
  });

  test('and a moderator sees the person they are being asked about', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
                    [mod, modSession]);
    const n = (await app.query(
      'SELECT count(*)::int AS n FROM accounts WHERE id = ANY($1)', [[A, B, S]])).rows[0].n;
    await app.query('ROLLBACK');
    assert.equal(n, 3, 'a moderator cannot see the accounts they moderate');
  });

  test('but seeing a row is still not editing it', async () => {
    // The read arms are wide by design — a contractor is public. Nothing about
    // that should make the row writable, and the number is what says so.
    assert.deepEqual(
      await changedBy(`UPDATE accounts SET name = 'مسروق' WHERE id = $1`, [contractor]),
      { party: 0, stranger: 0, unset: 0 });
    assert.equal(await asOwner('SELECT name AS v FROM accounts WHERE id = $1', [contractor]),
                 'مقاول');
  });

  test('and this is the one policy in the port that is stricter than its rule',
    async () => {
      // Worth pinning, because every other finding this review turned up ran the
      // other way: a port that was weaker than the thing it replaced. This one
      // is not parity. `firestore.rules` allows a targeted read of ANY account —
      // customer included — to anyone, signed out; only the bulk `list` was
      // refused. A policy has no `get`, so the choice was between granting the
      // `list` the rules refuse and refusing some of the `get` they allow.
      //
      // The second was chosen, which means a future reader comparing the two and
      // finding they disagree is looking at a decision, not a bug. The original
      // is read out of the file rather than remembered, so if that file ever
      // says something else this stops being true out loud.
      const rules = read('firestore.rules');
      assert.match(rules, /allow get: if true;/);
      assert.match(rules, /allow list: if \('wasCustomer' in resource\.data/);
      assert.match(read('backend/db/migrations/0190_rls.sql'),
                   /strictly stronger than the rule it ports/);

      // And the divergence, as a number: a stranger with no relationship to a
      // customer reads nothing here, where `get: if true` handed them the row.
      assert.deepEqual(await seenBy('SELECT 1 FROM accounts WHERE id = $1', [subject]),
                       { party: 0, stranger: 0, unset: 0 });
    });

  test('the file no longer says the directory is a join with no discriminator', async () => {
    // It said that while the policy had no discriminator in it. The
    // discriminator is `contractor_profiles`, and now the policy names it.
    const rls = read('backend/db/migrations/0190_rls.sql');
    assert.match(rls, /FROM contractor_profiles c WHERE c\.account_id = accounts\.id/);
    assert.doesNotMatch(rls, /CREATE POLICY accounts_read[\s\S]{0,400}USING \(true\)/);
  });
});

describe('a view is a thing a person did, not a thing about an advert', () => {
  let ad;
  before(async () => {
    ad = await asOwner(`SELECT id AS v FROM sponsored_ads WHERE slug='rls-live'`);
    for (const who of [A, S]) {
      await app.query('BEGIN');
      await app.query("SELECT set_config('app.account_id',$1,true)", [who]);
      await app.query(`SELECT content_view('sponsoredAd', $1)`, [ad]);
      await app.query('COMMIT');
    }
  });

  test('the counters are public and the ledger behind them is not', async () => {
    // The two sat next to each other in the migration, in the loop that opens
    // reference tables, and on the exemption list — whose stated reason, "the
    // directory, the catalogue and the counters", covers one of them.
    assert.deepEqual(await seenBy(
      'SELECT * FROM content_view_counts WHERE content_id = $1', [ad]),
                     { party: 1, stranger: 1, unset: 1 });
    assert.deepEqual(await seenBy(
      'SELECT * FROM content_views WHERE content_id = $1', [ad]),
                     { party: 1, stranger: 1, unset: 0 });
  });

  test('and each of those two rows is a different person’s', async () => {
    // Same shape as the line above, which is the point: `{1, 1, 0}` is what a
    // per-viewer policy and a wide-open one both look like when there are two
    // rows and you only count. This is the assertion that separates them.
    for (const [who, other] of [[A, S], [S, A]]) {
      await app.query('BEGIN');
      await app.query("SELECT set_config('app.account_id',$1,true)", [who]);
      const rows = (await app.query(
        'SELECT viewer_key FROM content_views WHERE content_id = $1', [ad])).rows;
      await app.query('ROLLBACK');
      assert.deepEqual(rows.map((r) => r.viewer_key), [who],
                       'a signed-in viewer can read somebody else’s browsing history');
      assert.ok(!rows.some((r) => r.viewer_key === other));
    }
  });

  test('the count on the advert is still the count of both of them', async () => {
    // Scoping the ledger must not scope the counter: the boards read the
    // counter, `content_view()` is a definer, and the two do not meet.
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true)", [A]);
    const n = (await app.query(
      `SELECT views AS v FROM content_view_counts WHERE target='sponsoredAd' AND content_id=$1`,
      [ad])).rows[0].v;
    await app.query('ROLLBACK');
    assert.equal(Number(n), 2);
  });

  test('and a viewer cannot rewrite what they looked at', async () => {
    assert.deepEqual(await changedBy(
      `UPDATE content_views SET day = '2020-01-01' WHERE content_id = $1`, [ad]),
                     { party: '42501', stranger: '42501', unset: '42501' });
  });
});
