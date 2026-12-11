// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0120_reports.sql`.
//
// A report is the App Store's Guideline 1.2 obligation and the platform's only
// route out of published content, so the two questions are: can it be made to
// disappear, and does closing one actually remove anything. Both are asked as
// grants and as a takedown that runs, not as a promise in a comment.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
const DART = 'mobile-app/lib/data/models/content_report_model.dart';
const TS = 'webapp/src/lib/models/report.ts';
const SQL = 'backend/db/migrations/0120_reports.sql';

let db, cols, riyadh;
before(async () => {
  db = new pg.Client({ connectionString: databaseUrl() });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
  riyadh = (await db.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

let seq = 0;
const account = async () => (await db.query(
  `INSERT INTO accounts (phone, name) VALUES ($1,'خالد') RETURNING id`,
  [`+9665620${String(++seq).padStart(4, '0')}`])).rows[0].id;

// The sign-in each elevation was made on: a moderator acts through one, and the
// database has to be told which.
const sessionOf = new Map();
async function elevate() {
  const mod = await account();
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day')
     RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                  VALUES ($1,$2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
}
/** Runs `body` inside a transaction that is elevated to a moderator. */
async function asModerator(body) {
  const mod = await elevate();
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                 [mod, sessionOf.get(mod)]);
  try { const out = await body(mod); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}

async function report(over = {}) {
  const base = { reporter_id: over.reporter_id ?? await account(),
                 reported_id: over.reported_id ?? await account(),
                 kind: 'profile', reason: 'spam',
                 content_summary: 'نص البلاغ', ...over };
  const k = Object.keys(base);
  return (await db.query(
    `INSERT INTO reports (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
    Object.values(base))).rows[0].id;
}
const status = (id) => one(`SELECT status::text AS v FROM reports WHERE id=$1`, [id]);

/** One published advertisement, so a takedown has something to take down. */
async function advert(owner) {
  const id = (await db.query(
    `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
     VALUES ($1,$2,'إعلان للاختبار',$3,$4) RETURNING id`,
    [owner, `rep-${++seq}`, riyadh.id, riyadh.region_id])).rows[0].id;
  await db.query(
    "UPDATE sponsored_ads SET status='approved', reviewed_at=now() WHERE id=$1", [id]);
  return id;
}

// ---------------------------------------------------------------------------

describe('every surface that can be reported has a kind, and every kind a home', () => {
  test('the ten kinds are the ten the clients know', async () => {
    const dart = [...read(DART).matchAll(/^\s{2}(\w+),?\n/gm)].map((m) => m[1]);
    const ts = [...read(TS).matchAll(/^\s{2}\| "(\w+)";?$/gm)].map((m) => m[1]);
    const rows = (await db.query(
      'SELECT kind::text FROM report_targets ORDER BY ordinal')).rows.map((r) => r.kind);
    assert.equal(rows.length, 10);
    for (const k of rows) assert.ok(ts.includes(k), `${k} is unknown to the website`);
    for (const k of rows) assert.ok(dart.includes(k), `${k} is unknown to the app`);
  });

  // The reasons are the APP's (legal issue 20, 11 Dec 2026): the reference seed writes them from `ReportReason` and its labels, so
  // the server does not wait on the site, which is paused (owner, 24 Nov 2026) and is the site lane's to edit. Read here by
  // plain text, not through the seed's own reader (seeds/report-reasons.mjs), so a fault in that reader cannot agree with itself.
  test('and the seven reasons are the app\'s, in the order its sheet shows them, in its words', async () => {
    const src = read(DART);
    const declared = /enum ReportReason \{([^}]*)\}/.exec(src)[1].split('\n')
      .map((l) => l.trim()).filter((l) => /^\w+,?$/.test(l)).map((l) => l.replace(',', ''));
    const rows = (await db.query(
      'SELECT reason::text, label_ar FROM report_reasons ORDER BY ordinal')).rows;
    assert.equal(rows.length, 7);
    assert.deepEqual(rows.map((r) => r.reason), declared, 'the server\'s reasons are not the app\'s, in its order');
    for (const r of rows) {
      assert.ok(new RegExp(`case ReportReason\\.${r.reason}:\\s*return '${r.label_ar}';`).test(src),
        `the app does not call ${r.reason} «${r.label_ar}»`);
    }
  });

  // The site's list, while it is paused: the server's, less the reasons it owes (each has its entry in
  // .git/mokawlon-2a/site-phase2/CATCH-UP.md). An owed reason is checked ABSENT from the site, so the site lane, adding it, is
  // told to take it off this list; the rest are held to the server's order and words as before.
  const SITE_OWES = ['fakeBusiness'];   // legal issue 20, 11 Dec 2026
  test('the website lists the same reasons in the same order and words, less the ones it owes', async () => {
    const listed = [...read(TS).matchAll(/\{ value: "(\w+)", label: "([^"]+)" \}/g)]
      .map((m) => [m[1], m[2]]);
    const rows = (await db.query(
      'SELECT reason::text, label_ar FROM report_reasons ORDER BY ordinal')).rows;
    for (const owed of SITE_OWES) {
      assert.ok(rows.some((r) => r.reason === owed), `${owed} is owed by the site but is no reason of the server's`);
      assert.ok(!listed.some(([v]) => v === owed), `the website lists ${owed} now: take it off SITE_OWES`);
    }
    assert.deepEqual(listed, rows.filter((r) => !SITE_OWES.includes(r.reason)).map((r) => [r.reason, r.label_ar]));
  });

  test('«سبب آخر» is last, because it must not be the easy answer', async () => {
    assert.equal(await one(
      'SELECT reason::text AS v FROM report_reasons ORDER BY ordinal DESC LIMIT 1'), 'other');
  });

  test('the labels the app shows and the website shows are the same words', () => {
    const dart = read(DART);
    for (const [, label] of [...read(TS).matchAll(/\{ value: "\w+", label: "([^"]+)" \}/g)]
      .map((m) => [m[0], m[1]])) {
      assert.ok(dart.includes(`'${label}'`), `the app does not say «${label}»`);
    }
  });

  test('and the push copy in the functions had already drifted from both', () => {
    // Recorded rather than reconciled: `REASON_LABELS` is push text on a
    // handler being deleted, and its copy of `scam` and `profile` is shorter
    // than the one users pick from. `review` is missing outright, so a report
    // of a review pushes the English word to a moderator's lock screen.
    const funcs = read('backend/functions/index.js');
    assert.ok(funcs.includes("scam: 'محاولة احتيال'"));
    assert.ok(!read(TS).includes('محاولة احتيال"'));
    const kindLabels = /const KIND_LABELS = \{([\s\S]*?)\};/.exec(funcs)[1];
    assert.ok(!kindLabels.includes('review:'), 'the drift this test records is gone; delete it');
  });

  test('every takedown target names a table that exists, and a column on it', async () => {
    const rows = (await db.query(`
      SELECT kind::text, target_table, hide_at_column, hide_flag_column, actor_column
        FROM report_targets WHERE target_table IS NOT NULL`)).rows;
    for (const r of rows) {
      assert.ok(has(r.target_table, 'id'), `${r.kind} -> ${r.target_table} has no id`);
      for (const c of [r.hide_at_column, r.hide_flag_column, r.actor_column]) {
        if (c) assert.ok(has(r.target_table, c), `${r.target_table}.${c} does not exist`);
      }
    }
  });

  test('and the kinds with no table yet are named, so they cannot be forgotten', async () => {
    const pending = (await db.query(
      'SELECT kind::text FROM report_targets WHERE target_table IS NULL ORDER BY 1')).rows
      .map((r) => r.kind);
    // `chatMessage` waited for `0140_messaging`, which filled its row in — so
    // this list is empty, which is what it was written to say.
    assert.deepEqual(pending, []);
  });
});

describe('a report is filed, not closed', () => {
  test('it arrives pending, whatever it claims', async () => {
    for (const over of [{ status: 'resolved' }, { resolution_note: 'تم' }, { took_down: true }]) {
      await assert.rejects(() => report(over), (e) => e.code === '23514',
        `insert accepted ${Object.keys(over)[0]}`);
    }
    assert.equal(await status(await report()), 'pending');
  });

  test('a guest may file one — the rules could not say that', async () => {
    // "Empty for a guest — guests can browse, so they can report." The rule had
    // to require a session, because a phone in a field is not a caller.
    assert.ok(await report({ reporter_id: null }));
  });

  test('but nobody reports themselves', async () => {
    const me = await account();
    await assert.rejects(() => report({ reporter_id: me, reported_id: me }),
      (e) => e.code === '23514');
  });

  test('a reason or a kind outside the two vocabularies is not storable', async () => {
    await assert.rejects(() => report({ reason: 'annoying' }), (e) => e.code === '22P02');
    await assert.rejects(() => report({ kind: 'tiktok' }), (e) => e.code === '22P02');
  });

  test('and once filed, the application role cannot touch it at all', async () => {
    for (const priv of ['UPDATE', 'DELETE', 'TRUNCATE']) {
      // UPDATE of any column, which a column grant can carry; DELETE and TRUNCATE have no column form.
      const ask = priv === 'UPDATE' ? 'has_any_column_privilege' : 'has_table_privilege';
      assert.equal(await one(
        `SELECT ${ask}('mokawlon_app','reports',$1) AS v`, [priv]), false,
        `the app role holds ${priv} on reports`);
    }
    assert.equal(await one("SELECT has_table_privilege('mokawlon_app','reports','INSERT') AS v"),
                 true);
    // "a report that can vanish is a moderation log that cannot be audited"
    assert.match(read('firestore.rules'), /a report that can vanish is a\n\s*\/\/ moderation log that cannot be audited/);
  });

  test('analytics gets the shape of the queue and none of the words', async () => {
    for (const col of ['details', 'content_summary', 'resolution_note', 'content_key']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_ro','reports',$1,'SELECT') AS v`, [col]), false,
        `analytics reads reports.${col}`);
    }
    for (const col of ['kind', 'reason', 'status', 'filed_at']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_ro','reports',$1,'SELECT') AS v`, [col]), true);
    }
  });
});

describe('closing one', () => {
  test('a moderator resolves it, and signs the verdict', async () => {
    const id = await report();
    const mod = await asModerator(async (m) => {
      await db.query(`SELECT report_resolve($1,'resolved','تم حظر الحساب')`, [id]);
      return m;
    });
    const r = (await db.query(
      `SELECT status::text, resolved_by, resolved_at, resolution_note, took_down
         FROM reports WHERE id=$1`, [id])).rows[0];
    assert.equal(r.status, 'resolved');
    assert.equal(r.resolved_by, mod);
    assert.ok(r.resolved_at);
    assert.equal(r.resolution_note, 'تم حظر الحساب');
    assert.equal(r.took_down, false);
  });

  test('and nobody else can', async () => {
    const id = await report();
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                   [await account()]);
    await assert.rejects(() => db.query(`SELECT report_resolve($1,'dismissed')`, [id]),
      (e) => e.code === '42501');
    await db.query('ROLLBACK');
    assert.equal(await status(id), 'pending');
  });

  test('reopening is allowed, and it un-signs the verdict', async () => {
    // "Reopening (back to pending) is allowed" — a moderator who dismissed
    // something in error has to be able to say so.
    const id = await report();
    await asModerator(() => db.query(`SELECT report_resolve($1,'dismissed')`, [id]));
    await asModerator(() => db.query(`SELECT report_resolve($1,'pending')`, [id]));
    const r = (await db.query(
      'SELECT status::text, resolved_by, resolved_at FROM reports WHERE id=$1', [id])).rows[0];
    assert.deepEqual([r.status, r.resolved_by, r.resolved_at], ['pending', null, null]);
  });

  test('a report that does not exist is not resolvable', async () => {
    await assert.rejects(() => asModerator(() => db.query(
      `SELECT report_resolve('00000000-0000-7000-8000-000000000000'::uuid,'resolved')`)),
      (e) => e.code === '23503');
  });
});

describe('the takedown', () => {
  test('removes the advertisement it names, in the same statement', async () => {
    const owner = await account();
    const ad = await advert(owner);
    const id = await report({ reported_id: owner, kind: 'sponsoredAd', content_id: ad });
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM sponsored_ads_live WHERE id=$1', [ad]), 1);
    await asModerator(() => db.query(`SELECT report_resolve($1,'resolved','مخالف',true)`, [id]));
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM sponsored_ads_live WHERE id=$1', [ad]), 0);
    assert.ok(await one('SELECT deleted_at AS v FROM sponsored_ads WHERE id=$1', [ad]));
    assert.equal(await one('SELECT took_down AS v FROM reports WHERE id=$1', [id]), true);
  });

  test('and a review, which also moves the rating it was counted in', async () => {
    // The part a console delete used to miss: `reviews_aggregate` fires on
    // `deleted_at`, so the contractor's score moves with the review.
    const customer = await account();
    const worker = await account();
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [worker]);
    // Written the way the ETL writes the five hundred legacy ones: a review
    // with no engagement behind it exists only because Firestore had none.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    const review = (await db.query(
      `INSERT INTO reviews (subject_id, rater_id, legacy, rate, body)
       VALUES ($1,$2,true,5,'ممتاز') RETURNING id`, [worker, customer])).rows[0].id;
    await db.query('COMMIT');
    assert.equal(await one(
      'SELECT rating_count AS v FROM contractor_profiles WHERE account_id=$1', [worker]), 1);

    // The reported party is the review's AUTHOR — `reviews.rater_id` — not the
    // contractor it is about. Naming the subject was this test's own mistake and
    // the ownership check is what caught it.
    const id = await report({ reporter_id: worker, reported_id: customer,
                              kind: 'review', content_id: review });
    const mod = await asModerator(async (m) => {
      await db.query(`SELECT report_resolve($1,'resolved','تشهير',true)`, [id]);
      return m;
    });
    const r = (await db.query(
      'SELECT deleted_at, deleted_by FROM reviews WHERE id=$1', [review])).rows[0];
    assert.ok(r.deleted_at);
    assert.equal(r.deleted_by, mod, 'the takedown did not sign the deletion');
    assert.equal(await one(
      'SELECT rating_count AS v FROM contractor_profiles WHERE account_id=$1', [worker]), 0);
  });

  test('a flag column works as well as a timestamp', async () => {
    const worker = await account();
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [worker]);
    const photo = (await db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, image_url)
       VALUES ($1, 1, 'https://files.mokawlon.com/public/images/p.webp') RETURNING id`,
      [worker])).rows[0].id;
    const id = await report({ reported_id: worker, kind: 'ideaPhoto', content_id: photo });
    await asModerator(() => db.query(`SELECT report_resolve($1,'resolved',NULL,true)`, [id]));
    assert.equal(await one(
      'SELECT is_hidden AS v FROM contractor_portfolio WHERE id=$1', [photo]), true);
  });

  test('a kind with no automatic takedown says so rather than pretending', async () => {
    // "an account is suspended, which is its own tool"
    const id = await report({ kind: 'profile' });
    await assert.rejects(() => asModerator(
      () => db.query(`SELECT report_resolve($1,'resolved',NULL,true)`, [id])),
      (e) => e.code === '23514' && e.constraint === 'takedown_unavailable');
    assert.equal(await status(id), 'pending', 'the refusal still closed the report');
  });

  test('and neither does one that names no row', async () => {
    const id = await report({ kind: 'sponsoredAd', content_id: null });
    await assert.rejects(() => asModerator(
      () => db.query(`SELECT report_resolve($1,'resolved',NULL,true)`, [id])),
      (e) => e.code === '23514' && e.constraint === 'takedown_target_required');
  });

  test('taking down something already gone changes nothing and still closes', async () => {
    const owner = await account();
    const ad = await advert(owner);
    await db.query('UPDATE sponsored_ads SET deleted_at=now() WHERE id=$1', [ad]);
    const id = await report({ reported_id: owner, kind: 'sponsoredAd', content_id: ad });
    await asModerator(() => db.query(`SELECT report_resolve($1,'resolved',NULL,true)`, [id]));
    const r = (await db.query(
      'SELECT status::text, took_down FROM reports WHERE id=$1', [id])).rows[0];
    assert.equal(r.status, 'resolved');
    assert.equal(r.took_down, false, 'it claimed to have removed something it did not');
  });

  test('only the tables the catalogue names can be touched', () => {
    // The identifier interpolated into the dynamic statement is `%I` over a
    // value this migration wrote, and the row is addressed by primary key.
    const sql = read(SQL);
    assert.match(sql, /EXECUTE format\('UPDATE %I SET %I = %s%s WHERE id = \$2/);
    assert.ok(!/\|\|\s*r\.|\|\|\s*p_/.test(sql.split('EXECUTE format')[1].slice(0, 400)),
      'the dynamic statement concatenates something that is not an identifier');
  });
});

describe('the queue a moderator reads', () => {
  test('is newest first, and the index is partial on pending', () => {
    assert.match(read('webapp/src/lib/data/moderation.ts'),
      /past\n\s*\/\/ 100 pending reports, which ones a moderator could see/);
    assert.match(read(SQL),
      /reports_queue\s+ON reports \(filed_at DESC, id\) WHERE status = 'pending'/);
  });

  test('and carries the count of every report open against the same account, this one included', async () => {
    const bad = await account();
    await report({ reported_id: bad });
    await report({ reported_id: bad });
    assert.equal(await one('SELECT reports_open_against($1) AS v', [bad]), 2);
    const row = (await db.query(
      `SELECT open_against_reported, kind_label, reason_label
         FROM report_queue WHERE reported_id=$1 LIMIT 1`, [bad])).rows[0];
    assert.equal(Number(row.open_against_reported), 2);
    assert.equal(row.kind_label, 'حساب');
    assert.equal(row.reason_label, 'محتوى مكرر أو إعلان مزعج');
  });

  test('and analytics cannot read it, because it carries phones', async () => {
    // The view runs with the caller's own privileges, so the phone column it
    // selects is refused rather than served — a `security_invoker` view cannot
    // hand out what its reader could not have asked for directly.
    assert.match(read(SQL), /CREATE VIEW report_queue WITH \(security_invoker = true\)/);
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_ro','accounts','phone','SELECT') AS v"), false);
  });
});

describe('the report document is fully covered', () => {
  const LANDS = {
    reporterPhone: ['reports', 'reporter_id'], reportedPhone: ['reports', 'reported_id'],
    kind: ['reports', 'kind'], reason: ['reports', 'reason'],
    details: ['reports', 'details'], contentId: ['reports', 'content_id'],
    contentSummary: ['reports', 'content_summary'], createdAt: ['reports', 'filed_at'],
    status: ['reports', 'status'], resolvedBy: ['reports', 'resolved_by'],
    resolvedAt: ['reports', 'resolved_at'], resolutionNote: ['reports', 'resolution_note'],
    id: ['reports', 'id'],
  };

  test('every field the Dart reads back lands somewhere', () => {
    const block = /factory ContentReport\.fromJson[\s\S]*?\n  \}/.exec(read(DART))[0];
    const fields = [...new Set([...block.matchAll(/json\['(\w+)'\]/g)].map((m) => m[1]))];
    assert.ok(fields.length >= 11, `fromJson parsed as ${fields.length} fields`);
    const unaccounted = fields.filter((f) => !(f in LANDS));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('and every field the website queue renders', () => {
    const block = /export interface ReportRow \{([\s\S]*?)\n\}/.exec(
      read('webapp/src/lib/data/moderation.ts'));
    const fields = [...block[1].matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);
    const unaccounted = fields.filter((f) => !(f in LANDS));
    assert.deepEqual(unaccounted, [], `unaccounted: ${unaccounted.join(', ')}`);
  });

  test('the caps are the ones the rules and the website enforce', () => {
    const ts = read(TS);
    const cap = (n) => Number(new RegExp(`MAX_REPORT_${n} = (\\d+)`).exec(ts)[1]);
    const sql = read(SQL);
    assert.match(sql, new RegExp(`length\\(details\\) <= ${cap('DETAILS')}`));
    assert.match(sql, new RegExp(`length\\(content_summary\\) <= ${cap('SUMMARY')}`));
    assert.match(sql, new RegExp(`length\\(content_key\\) <= ${cap('CONTENT_ID')}`));
    const rules = /match \/reports\/\{reportId\} \{[\s\S]*?\n    \}/.exec(read('firestore.rules'))[0];
    assert.match(rules, new RegExp(`isString\\('details', ${cap('DETAILS')}\\)`));
    assert.match(rules, /isString\('resolutionNote', 300\)/);
    assert.match(sql, /length\(resolution_note\) <= 300/);
  });
});

describe('a moderator does not resolve a report they are part of', () => {
  // Decision W. The tie used throughout is a report the MODERATOR filed against
  // the party — one-directional on purpose. `accounts_related` is asymmetric,
  // so a MUTUAL tie reads true both ways and a test built on one would pass
  // whether or not the door has the argument order right (`mokawlon-3a`).
  const asGiven = async (mod, body) => {
    await db.query('BEGIN');
    await db.query(
      `SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true),
              set_config('app.session_id',$2,true)`, [mod, sessionOf.get(mod)]);
    try { const out = await body(); await db.query('COMMIT'); return out; }
    catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const routed = (e) => e.code === '42501' && e.constraint === 'report_routed';
  const statusOf = async (id) => (await db.query(
    'SELECT status::text AS v FROM reports WHERE id = $1', [id])).rows[0].v;

  test('related to the REPORTED party: refused, and an unrelated moderator is not',
    async () => {
      const mod = await elevate(), other = await elevate();
      const reported = await account();
      await report({ reporter_id: mod, reported_id: reported });   // the moderator's own act
      const id = await report({ reporter_id: await account(), reported_id: reported });
      await assert.rejects(
        () => asGiven(mod, () => db.query(`SELECT report_resolve($1,'resolved')`, [id])), routed);
      // The control. Without it a refusal proves only that the door is broken.
      await asGiven(other, () => db.query(`SELECT report_resolve($1,'resolved')`, [id]));
      assert.equal(await statusOf(id), 'resolved');
    });

  test('and related to the REPORTER: refused too', async () => {
    // Barring only on the reported side leaves protect-my-side open: a
    // moderator tied to the reporter who upholds the report has favoured their
    // own counterparty. Dropping this one check reds only this test.
    const mod = await elevate();
    const reporter = await account();
    await report({ reporter_id: mod, reported_id: reporter });
    const id = await report({ reporter_id: reporter, reported_id: await account() });
    await assert.rejects(
      () => asGiven(mod, () => db.query(`SELECT report_resolve($1,'resolved')`, [id])), routed);
  });

  test('and the REPORTER filing against the moderator does not bar either', async () => {
    // The SECOND arm's own direction test. Without it this arm's direction is
    // asserted only implicitly — the coverage test above happens to use a
    // one-directional tie, so a swap dies on it. Make that fixture mutual for
    // some later reason and the swap survives while coverage still passes, and
    // this arm's direction silently stops being asserted (`mokawlon-e6`). Each
    // arm carries its own, so the invariant survives a fixture edit.
    const mod = await elevate();
    const reporter = await account();
    await report({ reporter_id: reporter, reported_id: mod });   // the REPORTER's act
    const id = await report({ reporter_id: reporter, reported_id: await account() });
    await asGiven(mod, () => db.query(`SELECT report_resolve($1,'resolved')`, [id]));
    assert.equal(await statusOf(id), 'resolved');
  });

  test('but a report the PARTY filed against the moderator does not bar', async () => {
    // The direction test. Swap the arguments in the door and this reds, because
    // it would then count arms the PARTY created — handing them a veto over
    // their own case by filing (`mokawlon-e6`).
    const mod = await elevate();
    const reported = await account();
    await report({ reporter_id: reported, reported_id: mod });    // the party's act
    const id = await report({ reporter_id: await account(), reported_id: reported });
    await asGiven(mod, () => db.query(`SELECT report_resolve($1,'resolved')`, [id]));
    assert.equal(await statusOf(id), 'resolved');
  });
});
