// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0070_reviews.sql`.
//
// The first block is the point of the last two migrations: "you may only review
// someone who hired you, for that job" costs the rules file five helper
// functions and two billed cross-document reads per write, and here it is a
// foreign key. These tests attack it — a stranger, the wrong project, a
// cancelled hire, a second review for the same job — and each is refused by the
// key rather than by code that could forget.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

let db, cols;
before(async () => {
  db = new pg.Client({ connectionString: process.env.DATABASE_URL
    || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon' });
  await db.connect();
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema='public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
});
after(() => db?.end());

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
const has = (t, c) => cols.get(t)?.has(c) ?? false;

/** A completed hire: customer, contractor, request, engagement. */
async function hire(tag, { work = true } = {}) {
  const [cu, co] = (await db.query(
    `INSERT INTO accounts (phone) VALUES ($1),($2) RETURNING id`,
    [`+96655530${tag}1`, `+96655530${tag}2`])).rows.map((r) => r.id);
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1),($2)', [co, cu]);
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at)
     VALUES ($1,$2,'تشطيب','open',now()) RETURNING id`, [cu, `r-rev-${tag}`])).rows[0].id;
  const app = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,50000) RETURNING id`,
    [req, co])).rows[0].id;
  await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [app]);
  const eng = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [req]);
  // DECISION N: a review opens once work is IN PROGRESS, so every hire that will
  // be reviewed needs an accepted schedule with a stage off `pending`. Built
  // through the real doors rather than by writing the columns: `plan_open` is
  // the only creation path in the schema and is what sets `engagement_id`, and
  // the stage move goes through the transition matrix, so it is made AS THE
  // CONTRACTOR — an owner connection is not a party and the matrix would refuse.
  // Each door wants its own party, measured rather than assumed: `plan_open`
  // refuses with "a payment schedule is opened by the customer who asked for the
  // project", so the owner connection is not a shortcut here.
  if (work) await startWork(req, cu, co);
  return { cu, co, req, eng, app };
}

/** As a named party, because each plan door wants its own. */
async function asParty(who, body) {
  await db.query('BEGIN');
  try {
    await db.query(
      "SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [who]);
    const r = await body();
    await db.query('COMMIT');
    return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

/** DECISION N's two facts, separately, because the gate's own tests need each
 *  WITHOUT the other: accepted-but-not-started and started-but-not-accepted are
 *  the states that distinguish the rule from "a plan exists". */
/** `plan_save_structure` derives the key as coalesce(nullif(id,''), title) — a
 *  `stage_key` field in the JSON is IGNORED (`mokawlon-2f`, who lost an hour to
 *  it). These fixtures passed one and worked only because the redraft repeated
 *  the same TITLES, so the keys agreed by accident. They pass `id` now: edit a
 *  title in one place only and a redraft silently becomes delete-plus-insert,
 *  which then trips the started-stage guard and fails for a reason that looks
 *  nothing like the cause. */
async function openPlan(req, cu) {
  await asParty(cu, async () => {
    await db.query('SELECT plan_open($1)', [req]);
    await db.query(`SELECT plan_save_structure($1, $2::jsonb)`, [req, JSON.stringify([
      { id: 'a', title: 'الأساسات', amount: 25000 },
      { id: 'b', title: 'التشطيب', amount: 25000 },
    ])]);
  });
}
/** THROUGH THE DOORS, not by writing the columns (`mokawlon-2f`). The first
 *  version of these set `accepted_by_contractor_at` and `status` directly, which
 *  the gate reads and so the tests passed — but a fixture that writes the
 *  columns cannot notice a door that stops setting them, and my commit message
 *  claimed the doors were being used when two of the three steps were not. */
const acceptPlan = (req, co) => asParty(co, async () => {
  // An acceptance names the version it accepts, or a re-price between opening
  // and tapping accept lands on a schedule the contractor never saw.
  const v = await one('SELECT structure_version AS v FROM project_plans WHERE request_id=$1', [req]);
  return db.query('SELECT plan_accept($1,$2)', [req, v]);
});
const startStage = (req, co) => asParty(co, async () => {
  const st = await one('SELECT id AS v FROM plan_stages WHERE plan_id=$1 AND ordinal=1', [req]);
  return db.query(`SELECT plan_stage_move($1,'inProgress')`, [st]);
});
/** Both facts, which is what an ordinary reviewable hire has. */
async function startWork(req, cu, co) {
  await openPlan(req, cu);
  await acceptPlan(req, co);
  await startStage(req, co);
}

/** File a review the way a request would: as the rater. */
async function reviewAs(rater, cols_) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                   [rater]);
    const k = Object.keys(cols_);
    const r = await db.query(
      `INSERT INTO reviews (${k.join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`)}) RETURNING id`,
      Object.values(cols_));
    await db.query('COMMIT');
    return r.rows[0].id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

// ---------------------------------------------------------------------------

describe('the entitlement is a foreign key, and it holds', () => {
  let h;
  before(async () => { h = await hire(1); });

  test('a customer may review the contractor they hired', async () => {
    const id = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu,
                                      engagement_id: h.eng, rate: 5, body: 'عمل ممتاز' });
    assert.ok(id);
  });

  test('and the contractor may review them back, on the same hire', async () => {
    // engagement_parties holds a row per party naming its counterparty, which
    // is why `hiredTogether` needed TWO lookups and this needs none.
    const id = await reviewAs(h.co, { subject_id: h.cu, rater_id: h.co,
                                      engagement_id: h.eng, rate: 4 });
    assert.ok(id);
  });

  test('a stranger cannot review anybody', async () => {
    const stranger = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555399099') RETURNING id`)).rows[0].id;
    await assert.rejects(() => reviewAs(stranger, { subject_id: h.co, rater_id: stranger,
                                                    engagement_id: h.eng, rate: 1 }),
      (e) => e.code === '23503', 'the composite key should refuse it');
  });

  test('nor can someone review a person they never worked with', async () => {
    // On a FRESH hire, so the foreign key is what refuses it: on h.eng the
    // rater has already reviewed, and the unique index would fire first — a
    // pass for the wrong reason.
    const mine = await hire(2);
    const other = await hire(11);
    await assert.rejects(() => reviewAs(mine.cu, { subject_id: other.co, rater_id: mine.cu,
                                                   engagement_id: mine.eng, rate: 1 }),
      (e) => e.code === '23503', 'the composite key should refuse it, not the unique index');
  });

  test('nor attach a real review to somebody else’s hire', async () => {
    const other = await hire(3);
    await assert.rejects(() => reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu,
                                                engagement_id: other.eng, rate: 1 }),
      (e) => e.code === '23503');
  });

  test('one review per rater per job — the document id, as an index', async () => {
    // `firestore.rules:466` REBUILDS `{raterPhone}|{projectDate}` to prove
    // authorship, because the rules language has no split().
    await assert.rejects(() => reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu,
                                                engagement_id: h.eng, rate: 3 }),
      (e) => e.code === '23505');
  });

  test('but a second job with the same person is a second review', async () => {
    const second = (await db.query(
      `INSERT INTO requests (customer_id, slug, details, status, published_at)
       VALUES ($1,'r-rev-1b','عظم','open',now()) RETURNING id`, [h.cu])).rows[0].id;
    const app2 = (await db.query(
      `INSERT INTO applications (request_id, contractor_id, price) VALUES ($1,$2,9000) RETURNING id`,
      [second, h.co])).rows[0].id;
    await db.query("UPDATE applications SET status='approved', decided_at=now() WHERE id=$1", [app2]);
    const eng2 = await one('SELECT id AS v FROM engagements WHERE request_id=$1', [second]);
    await startWork(second, h.cu, h.co);   // this hire is built inline, so N's gate needs it too
    assert.ok(await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu,
                                     engagement_id: eng2, rate: 5 }));
  });

  test('nobody can review themselves', async () => {
    await assert.rejects(() => reviewAs(h.cu, { subject_id: h.cu, rater_id: h.cu,
                                                engagement_id: h.eng, rate: 5 }),
      (e) => e.code === '23514');
  });

  test('and a review cannot be filed under somebody else’s name', async () => {
    await assert.rejects(() => reviewAs(h.co, { subject_id: h.co, rater_id: h.cu,
                                                engagement_id: h.eng, rate: 1 }),
      (e) => e.code === '42501');
  });

  test('a cancelled hire is not an entitlement', async () => {
    const c = await hire(4);
    // Un-hiring through `applications` is refused once work has started — that
    // is the plan's own guard, and decision S (a moderator settles it) is
    // unbuilt. So the fixture cancels the engagement directly.
    // `cancelled_at IS NULL OR cancelled_by IS NOT NULL` — a cancellation names
    // who made it, as the schema's own path does.
    await db.query('UPDATE engagements SET cancelled_at = now(), cancelled_by = $2 WHERE id=$1',
                   [c.eng, c.cu]);
    // AND THE MESSAGE, NOT ONLY THE CODE. Decision N added a second 23514 raise
    // to this gate, so `code === '23514'` no longer says WHICH arm refused: a
    // hire with no started plan is refused too, and this test would pass having
    // proved nothing about cancellation.
    await assert.rejects(() => reviewAs(c.cu, { subject_id: c.co, rater_id: c.cu,
                                                engagement_id: c.eng, rate: 5 }),
      (e) => e.code === '23514' && /cancelled/.test(e.message));
  });

  test('can_review answers the same question the button asks', async () => {
    const c = await hire(5);
    assert.equal(await one('SELECT can_review($1,$2,$3) AS v', [c.cu, c.co, c.req]), true);
    await reviewAs(c.cu, { subject_id: c.co, rater_id: c.cu, engagement_id: c.eng, rate: 4 });
    assert.equal(await one('SELECT can_review($1,$2,$3) AS v', [c.cu, c.co, c.req]), false);
    const stranger = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555388088') RETURNING id`)).rows[0].id;
    assert.equal(await one('SELECT can_review($1,$2,$3) AS v', [stranger, c.co, c.req]), false);
  });
});

describe('the right of reply is singular and belongs to the reviewed party', () => {
  let h, rev;
  before(async () => {
    h = await hire(6);
    rev = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu, engagement_id: h.eng, rate: 2 });
  });

  const replyAs = async (who, text) => {
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                     [who]);
      await db.query('UPDATE reviews SET reply=$1 WHERE id=$2', [text, rev]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };

  test('a review cannot be filed with a reply already in it', async () => {
    const c = await hire(7);
    await assert.rejects(() => reviewAs(c.cu, { subject_id: c.co, rater_id: c.cu,
                                                engagement_id: c.eng, rate: 3, reply: 'شكرا' }),
      (e) => e.code === '42501');
  });

  test('the rater cannot reply to their own review', async () => {
    await assert.rejects(() => replyAs(h.cu, 'أرد على نفسي'), (e) => e.code === '42501');
  });

  test('the reviewed party can, once', async () => {
    await replyAs(h.co, 'شكرا لملاحظاتك، تم التعامل مع الأمر');
    assert.ok(await one('SELECT replied_at AS v FROM reviews WHERE id=$1', [rev]));
    await assert.rejects(() => replyAs(h.co, 'ورد آخر'), (e) => e.code === '23505');
  });

  test('the reply and its moment cannot disagree', async () => {
    await assert.rejects(() => db.query(
      'UPDATE reviews SET replied_at = NULL WHERE id=$1', [rev]), (e) => e.code === '23514');
  });
});

describe('a review is never deleted, only withdrawn', () => {
  let h, rev, mod;
  before(async () => {
    h = await hire(8);
    rev = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu, engagement_id: h.eng, rate: 1 });
    mod = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966555377077') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  });

  const asModerator = async (sql, params) => {
    await db.query('BEGIN');
    try {
      const s = (await db.query(
        `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
         VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now()+interval '1 day')
         RETURNING id`, [mod])).rows[0].id;
      await db.query(
        `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
         VALUES ($1,$2, now()+interval '1 hour')`, [mod, s]);
      await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true), set_config('app.session_id',$2,true)",
                     [mod, s]);
      const r = await db.query(sql, params);
      await db.query('COMMIT');
      return r;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };

  test('the app role cannot DELETE one at all', async () => {
    assert.equal(await one(
      "SELECT has_table_privilege('mokawlon_app','reviews','DELETE') AS v"), false);
  });

  test('a non-moderator cannot withdraw one', async () => {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                   [h.co]);
    await assert.rejects(() => db.query('SELECT review_delete($1)', [rev]), (e) => e.code === '42501');
    await db.query('ROLLBACK');
  });

  test('a moderator can, and the row stays with who and why', async () => {
    // `deleteReview` removes the document today, so a removed review leaves
    // nothing — not the fact of it, not who removed it, not why.
    await asModerator('SELECT review_delete($1, $2)', [rev, 'مراجعة مخالفة']);
    const row = (await db.query(
      'SELECT deleted_at, deleted_by, delete_reason FROM reviews WHERE id=$1', [rev])).rows[0];
    assert.ok(row.deleted_at);
    assert.equal(row.deleted_by, mod);
    assert.equal(row.delete_reason, 'مراجعة مخالفة');
  });

  test('and it leaves the feed', async () => {
    assert.equal(await one('SELECT count(*)::int AS v FROM review_feed WHERE id=$1', [rev]), 0);
  });
});

describe('the aggregates are recomputed, never incremented', () => {
  let h;
  before(async () => { h = await hire(9); });

  const agg = () => db.query(
    `SELECT rating_count, rating_sum, rating_avg, rating_score, rating_updated_at
       FROM contractor_profiles WHERE account_id=$1`, [h.co]).then((r) => r.rows[0]);

  test('an unrated contractor has no score, so ORDER BY drops them last', async () => {
    const a = await agg();
    assert.equal(a.rating_count, 0);
    assert.equal(a.rating_score, null);
    assert.equal(a.rating_avg, null);
  });

  test('a review moves all of them at once', async () => {
    await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu, engagement_id: h.eng, rate: 4.5 });
    const a = await agg();
    assert.equal(a.rating_count, 1);
    assert.equal(Number(a.rating_avg), 4.5);
    assert.ok(a.rating_updated_at);
    // (avg*n + 4.0*5) / (n+5)
    assert.ok(Math.abs(Number(a.rating_score) - (4.5 * 1 + 20) / 6) < 1e-3);
  });

  test('withdrawing it puts them back to unrated', async () => {
    const rev = await one('SELECT id AS v FROM reviews WHERE subject_id=$1', [h.co]);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('UPDATE reviews SET deleted_at=now(), deleted_by=$1 WHERE id=$2', [h.cu, rev]);
    await db.query('COMMIT');
    const a = await agg();
    assert.equal(a.rating_count, 0);
    assert.equal(a.rating_score, null);
  });

  test('the app role cannot write an aggregate', async () => {
    for (const c of ['rating_count', 'rating_avg', 'rating_score']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','contractor_profiles',$1,'UPDATE') AS v`, [c]),
        false, c);
    }
  });
});

describe('the per-criterion averages stop costing 500 document reads a write', () => {
  let h;
  before(async () => { h = await hire(10) });

  test('the scan limit it replaces is still in the source', () => {
    // REVIEW_CRITERIA_SCAN_LIMIT = 500, paged 200 — four reads per review
    // WRITTEN, because "an aggregation query has to name the field it averages
    // up front" and the criteria are dynamic map keys.
    assert.match(read('functions/index.js'), /REVIEW_CRITERIA_SCAN_LIMIT\s*=\s*500/);
    assert.match(read('functions/index.js'), /REVIEW_CRITERIA_PAGE\s*=\s*200/);
  });

  test('scores land per criterion and average per criterion', async () => {
    const rev = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu,
                                       engagement_id: h.eng, rate: 4 });
    await db.query(`INSERT INTO review_criteria_scores (review_id, criterion, score) VALUES
      ($1,'workmanship',5), ($1,'punctuality',3), ($1,'cleanliness',4), ($1,'priceAccuracy',4)`,
      [rev]);
    const rows = (await db.query(
      `SELECT criterion, avg_score, score_count FROM contractor_criteria_avg
        WHERE account_id=$1 ORDER BY criterion`, [h.co])).rows;
    assert.equal(rows.length, 4);
    assert.equal(Number(rows.find((r) => r.criterion === 'punctuality').avg_score), 3);
    // The count sits beside the average, because "4.8 from 2" and "4.8 from 40"
    // are different claims.
    assert.ok(rows.every((r) => r.score_count === 1));
  });

  test('a criterion nobody defined cannot be scored', async () => {
    const rev = await one('SELECT id AS v FROM reviews WHERE subject_id=$1 LIMIT 1', [h.co]);
    await assert.rejects(() => db.query(
      `INSERT INTO review_criteria_scores (review_id, criterion, score) VALUES ($1,'vibes',5)`,
      [rev]), (e) => e.code === '22P02');
  });

  test('a withdrawn review drops out of the averages too', async () => {
    const rev = await one('SELECT id AS v FROM reviews WHERE subject_id=$1 LIMIT 1', [h.co]);
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('UPDATE reviews SET deleted_at=now(), deleted_by=$1 WHERE id=$2', [h.cu, rev]);
    await db.query('COMMIT');
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM contractor_criteria_avg WHERE account_id=$1', [h.co]), 0);
  });
});

describe('the review document is fully covered', () => {
  const LANDS = {
    id:          ['reviews', 'legacy_key'],
    raterPhone:  ['reviews', 'rater_id'],
    rate:        ['reviews', 'rate'],
    body:        ['reviews', 'body'],
    date:        ['reviews', 'written_at'],
    reply:       ['reviews', 'reply'],
    replyDate:   ['reviews', 'replied_at'],
  };
  const DROPPED = {
    raterName:     'a snapshot of accounts.name — JOIN',
    raterImageUrl: 'a snapshot of accounts.image_url — JOIN',
  };

  test('every field lands or is dropped with a reason', () => {
    const block = /export interface Review \{([\s\S]*?)\n\}/.exec(read('webapp/src/lib/models/review.ts'));
    const fields = [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1]);
    const unaccounted = fields.filter((f) => !(f in LANDS) && !(f in DROPPED));
    assert.deepEqual(unaccounted, []);
    for (const [f, [t, c]] of Object.entries(LANDS)) assert.ok(has(t, c), `${f} -> ${t}.${c}`);
  });

  test('the two the Dart adds land too', () => {
    // `subjectPhone` and `projectDate` are written only when non-empty, and
    // `criteria` only when it carries something.
    assert.match(read('mobile-app/lib/data/models/rate__model.dart'), /json\['subjectPhone'\]/);
    assert.match(read('mobile-app/lib/data/models/rate__model.dart'), /json\['projectDate'\]/);
    assert.ok(has('reviews', 'subject_id'));
    assert.ok(has('reviews', 'engagement_id'));
    assert.ok(has('review_criteria_scores', 'criterion'));
  });

  test('the caps are the ones the model enforces', () => {
    assert.match(read('mobile-app/lib/data/models/rate__model.dart'),
      /kMaxReviewBodyChars = 400/);
    assert.match(read('mobile-app/lib/data/models/rate__model.dart'),
      /kMaxReviewReplyChars = 300/);
    const sql = read('packages/db/migrations/0070_reviews.sql');
    assert.match(sql, /length\(body\) <= 400/);
    assert.match(sql, /length\(reply\) BETWEEN 1 AND 300/);
  });
});

describe('a moderator does not withdraw a review they are part of', () => {
  // Decision W, and this door moves BOTH interests: the subject's reputation
  // and the author's word. A moderator tied to either has a side, so both are
  // checked and dropping either check reds exactly one test below.
  //
  // The tie is a report the MODERATOR filed — one-directional, because
  // `accounts_related` is asymmetric and a mutual tie reads true in both
  // directions, which would make the direction test pass whatever the door does
  // (`mokawlon-3a`).
  let seqW = 0;
  const mkAccount = async () => (await db.query(
    `INSERT INTO accounts (phone) VALUES ($1) RETURNING id`,
    [`+966556${String(++seqW).padStart(5, '0')}`])).rows[0].id;
  const elevateW = async () => {
    const mod = await mkAccount();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const s = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day')
       RETURNING id`, [mod])).rows[0].id;
    await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at)
                    VALUES ($1, $2, now() + interval '1 hour')`, [mod, s]);
    return { mod, s };
  };
  const asGiven = async ({ mod, s }, sql, params) => {
    await db.query('BEGIN');
    try {
      await db.query(
        `SELECT set_config('app.account_id',$1,true), set_config('app.role','moderator',true),
                set_config('app.session_id',$2,true)`, [mod, s]);
      const r = await db.query(sql, params);
      await db.query('COMMIT');
      return r;
    } catch (e) { await db.query('ROLLBACK'); throw e; }
  };
  const tie = (from, to) => db.query(
    `INSERT INTO reports (reporter_id, reported_id, kind, reason, content_summary)
     VALUES ($1, $2, 'profile', 'spam', 'بلاغ')`, [from, to]);
  const routed = (e) => e.code === '42501' && /another moderator decides/.test(e.message);
  const gone = async (rev) => (await db.query(
    'SELECT deleted_at IS NOT NULL AS v FROM reviews WHERE id = $1', [rev])).rows[0].v;

  test('related to the SUBJECT: refused, and an unrelated moderator is not', async () => {
    const h = await hire(90);
    const rev = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu, engagement_id: h.eng, rate: 2 });
    const m = await elevateW(), other = await elevateW();
    await tie(m.mod, h.co);
    await assert.rejects(
      () => asGiven(m, 'SELECT review_delete($1, $2)', [rev, 'مخالف']), routed);
    assert.equal(await gone(rev), false, 'refused, and it must not have deleted anyway');
    await asGiven(other, 'SELECT review_delete($1, $2)', [rev, 'مخالف']);
    assert.equal(await gone(rev), true, 'the control did not delete, so the refusal proved nothing');
  });

  test('and related to the AUTHOR: refused too', async () => {
    const h = await hire(91);
    const rev = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu, engagement_id: h.eng, rate: 2 });
    const m = await elevateW();
    await tie(m.mod, h.cu);
    await assert.rejects(
      () => asGiven(m, 'SELECT review_delete($1, $2)', [rev, 'مخالف']), routed);
    assert.equal(await gone(rev), false);
  });

  test('and the AUTHOR filing against the moderator does not bar either', async () => {
    // The SECOND arm's own direction test. Without it this arm's direction is
    // asserted only implicitly — the coverage test above happens to use a
    // one-directional tie, so a swap dies on it. Make that fixture mutual for
    // some later reason and the swap survives while coverage still passes, and
    // this arm's direction silently stops being asserted (`mokawlon-e6`). Each
    // arm carries its own, so the invariant survives a fixture edit.
    const h = await hire(93);
    const rev = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu, engagement_id: h.eng, rate: 2 });
    const m = await elevateW();
    await tie(h.cu, m.mod);                      // the AUTHOR's act, not the moderator's
    await asGiven(m, 'SELECT review_delete($1, $2)', [rev, 'مخالف']);
    assert.equal(await gone(rev), true);
  });

  test('but a report a PARTY filed against the moderator does not bar', async () => {
    const h = await hire(92);
    const rev = await reviewAs(h.cu, { subject_id: h.co, rater_id: h.cu, engagement_id: h.eng, rate: 2 });
    const m = await elevateW();
    await tie(h.co, m.mod);
    await asGiven(m, 'SELECT review_delete($1, $2)', [rev, 'مخالف']);
    assert.equal(await gone(rev), true);
  });
});

describe('decision N — a review opens once work is in progress', () => {
  const refused = (e) => e.code === '23514' && /work has not started/.test(e.message);
  const file = (h, rater, subject) => reviewAs(rater, {
    subject_id: subject, rater_id: rater, engagement_id: h.eng, rate: 5, body: 'رأي' });

  test('not on the day of the hire, which is what changed', async () => {
    // The owner's answer is a THIRD option: not "any time after the hire", and
    // not "wait for completion" either. This is the state the old rule allowed.
    const h = await hire(20, { work: false });
    await assert.rejects(() => file(h, h.cu, h.co), refused);
  });

  test('the door will not start a milestone before the schedule is agreed', async () => {
    // `mokawlon-2f`: this state is UNREACHABLE through the product. The earlier
    // version of the next test built it by writing `status` directly and then
    // showed the gate refusing it — proving the gate refuses something nobody
    // can produce, which reads like coverage and is not. So the door's refusal
    // is pinned here, where it actually lives.
    const h = await hire(21, { work: false });
    await openPlan(h.req, h.cu);
    await assert.rejects(() => startStage(h.req, h.co),
      (e) => /accepted before a milestone starts/.test(e.message));
  });

  test('and the gate refuses that state anyway, if anything ever produced it', async () => {
    // FORGED AS THE IMPORTER, because nothing else can make this state: the door
    // refuses it, and a direct UPDATE fires the same matrix trigger on
    // `plan_stages`, which refuses it too (`plan_role_of` is NULL for the owner
    // connection). Only `app_is_etl()` bypasses both.
    //
    // AND THE FORGERY DOES NOT TRIP THE CLEARER — true of the schema, and NOT
    // something this test depends on, which is what an earlier version of this
    // comment claimed. `trg_plan_stages_structure` nulls the acceptance on any
    // structural change, but its column list is (plan_id, stage_key, ordinal,
    // title, amount, due_at) and `status` sits outside it, so a status write
    // never disturbs an acceptance.
    //
    // This fixture has no acceptance to disturb. It never calls `acceptPlan`, and
    // probed either side of the forgery the column is null both times, so the
    // gate refuses on its ACCEPTANCE arm and never reaches the stage arm the
    // forgery builds (`mokawlon-3a`). Measured by adding `status` to that column
    // list and rebuilding: this test is ✔ before and ✔ after, while SEVENTEEN
    // others in this file go red (`mokawlon-2f`). Load-bearing for the schema,
    // inert for this test.
    //
    // Kept anyway, and worth the forgery: a gate should not lean on another
    // function's guard for its own invariant. If `plan_stage_move` ever loosens,
    // this clause is what still holds. What it must NOT do is read as coverage of
    // something a user can reach — hence this comment (`mokawlon-2f`).
    const h = await hire(25, { work: false });
    await openPlan(h.req, h.cu);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true)");
      await db.query(`UPDATE plan_stages SET status='inProgress'
                       WHERE plan_id=$1 AND ordinal=1`, [h.req]);
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    await assert.rejects(() => file(h, h.cu, h.co), refused);
  });

  test('nor once it is agreed but no stage has moved', async () => {
    const h = await hire(22, { work: false });
    await openPlan(h.req, h.cu);
    await acceptPlan(h.req, h.co);                // accepted, NOT started
    await assert.rejects(() => file(h, h.cu, h.co), refused);
  });

  test('but once both hold, the same hire reviews fine', async () => {
    // The control. Without it every refusal above is equally consistent with the
    // gate refusing this fixture for some other reason entirely.
    const h = await hire(23, { work: false });
    await openPlan(h.req, h.cu);
    await acceptPlan(h.req, h.co);
    await startStage(h.req, h.co);
    assert.ok(await file(h, h.cu, h.co));
  });

  test('and a redraft of a LATER milestone takes reviewability away again', async () => {
    // Found by `mokawlon-3a`, measured by `mokawlon-2f` after they had reported
    // the opposite — and their diagnosis is why this test exists in this shape.
    // Their disproof used a fixture with ONE stage, where the only possible
    // redraft is of the STARTED stage, which `plan_save_structure` genuinely
    // refuses. A one-sided fixture hiding the case it was built to test.
    //
    // With TWO stages the guards do not apply: they forbid removing a started
    // stage or changing its amount, title or date, and say nothing about a
    // pending one beside it — while the clear is scoped by `request_id` alone.
    // So a customer editing a FUTURE milestone revokes a review entitlement that
    // already existed, on a job whose work has visibly begun, and neither party
    // is told. Whether that is right is the owner's, on the register as AI.
    //
    // The control and the assertion use different directions because a review is
    // once per rater per job; the gate does not distinguish them, which the
    // symmetry test above pins.
    // A CHARACTERISATION TEST: it pins what the hole does today, not what it
    // should do. If AI comes back and the clear is scoped by stage status, this
    // reds — correctly, and it is not a regression (`mokawlon-2f`).
    const h = await hire(26, { work: false });
    await openPlan(h.req, h.cu);
    await acceptPlan(h.req, h.co);
    await startStage(h.req, h.co);
    assert.ok(await file(h, h.co, h.cu), 'the fixture was not reviewable to begin with');

    await asParty(h.cu, () => db.query('SELECT plan_save_structure($1,$2::jsonb)', [h.req,
      JSON.stringify([{ id: 'a', title: 'الأساسات', amount: 25000 },
                      { id: 'b', title: 'التشطيب', amount: 31000 }])]));
    assert.equal(await one(
      'SELECT accepted_by_contractor_at IS NULL AS v FROM project_plans WHERE request_id=$1',
      [h.req]), true, 'the redraft did not clear the acceptance');
    // AND THE STARTED STAGE MUST STILL BE STARTED, or the refusal below is the
    // OTHER arm (`mokawlon-3a`). The gate raises one message for two facts —
    // acceptance non-null AND a stage off pending — and `refused` matches only
    // that string. If a redraft ever reset the started stage, this test would go
    // on passing while silently becoming a test of the stage arm. It survives
    // today, and NOT for the reason an earlier version of this comment gave.
    // It said the status survives by omission, because the UPDATE writes
    // ordinal/title/amount/due_at and not status. `mokawlon-2f` measured that
    // the case is unreachable a step earlier: drift the started stage's title and
    // "a milestone that has been started keeps the amount, title and date it was
    // started with" fires; drift its key so it is absent from the submitted list
    // and "cannot be removed" fires. No submitted schedule reaches the re-insert
    // path for a started row, so the status survives because every structural
    // edit of it is REFUSED. A reader trying to construct the omission case
    // would have failed and wondered why.
    //
    // The assertion stays regardless: the gate raises one message for two facts,
    // and whoever scopes the clear when AI is answered can touch the status path.
    // Keyed on stage_key rather than ordinal, and NOT as hygiene against a
    // hypothetical: a pure reorder is ACCEPTED by the door. Guard 1 fires only on
    // a started stage's ABSENCE from the submitted list, guard 2 compares amount,
    // title and due_at — neither looks at ordinal — and the UPDATE then writes the
    // new one. Measured, same ids, titles and amounts, order swapped:
    //
    //     BEFORE   {1,a,inProgress} {2,b,pending}
    //     reorder  ACCEPTED   (and the acceptance clears, as a redraft should)
    //     AFTER    {1,b,pending} {2,a,inProgress}
    //
    // So `ordinal=1` read the other stage and would have failed TODAY with "the
    // redraft reset the started stage" on a redraft that reset nothing. An earlier
    // version of this comment called that reorder refused; it is not
    // (`mokawlon-3a`, `mokawlon-2f`, both reproduced here).
    assert.equal(await one(
      `SELECT status::text AS v FROM plan_stages WHERE plan_id=$1 AND stage_key='a'`, [h.req]),
      'inProgress', 'the redraft reset the started stage, so the refusal is the other arm');
    await assert.rejects(() => file(h, h.cu, h.co), refused);
  });

  test('and it holds in the other direction too, which is an inference', async () => {
    // The answer named a customer reviewing a contractor. Timing is a property
    // of the JOB rather than of who is writing, so the gate is symmetric — and
    // that reading is asserted here rather than left implicit, so narrowing it
    // to one direction would red a test instead of passing silently.
    const h = await hire(24, { work: false });
    await assert.rejects(() => file(h, h.co, h.cu), refused);
    await startWork(h.req, h.cu, h.co);
    assert.ok(await file(h, h.co, h.cu));
  });
});

describe('the two criteria recomputes are one block, kept in step by this', () => {
  // `trg_reviews_aggregate` and `trg_review_criteria_touch` carry the SAME
  // recompute, character for character — measured in three trees after the
  // comment above the second claimed it re-touched the parent so that only one
  // copy existed. It does not, and there are two (`mokawlon-2f`, `mokawlon-3a`).
  //
  // Collapsing them is a change with its own test surface and has deliberately
  // NOT been made. So this pins the part that must stay in step, and says
  // nothing about the part that must not: the subject resolution differs on
  // purpose — the aggregate takes it from the firing row, this one looks it up
  // and tolerates a missing parent — and that difference is why two functions
  // exist at all. Hashing the block rather than the bodies is what lets the
  // guard ignore it.
  const BLOCK = /DELETE FROM contractor_criteria_avg[\s\S]*?GROUP BY c\.criterion;/;
  const norm = (src) => {
    const m = BLOCK.exec(src ?? '');
    return m ? m[0].replace(/\s+/g, ' ').trim() : null;
  };

  test('the recompute is identical in both trigger functions', async () => {
    const src = (name) => one('SELECT prosrc AS v FROM pg_proc WHERE proname = $1', [name]);
    const a = norm(await src('trg_reviews_aggregate'));
    const b = norm(await src('trg_review_criteria_touch'));
    // THE EXTRACTION MUST PROVE IT RAN. Two nulls compare equal, so a pattern
    // that stopped matching would pass this silently — which is the failure
    // this file has spent a night learning to refuse.
    assert.ok(a && a.length > 100, 'the recompute was not found in trg_reviews_aggregate');
    assert.ok(b && b.length > 100, 'the recompute was not found in trg_review_criteria_touch');
    assert.equal(b, a,
      'the two copies of the criteria recompute have diverged. They are duplicated on '
      + 'purpose and unified by nobody, so editing one means editing the other. '
      + 'Collapsing them into one call site is a fair change — but it is its own '
      + 'change, with its own tests, and not a fix for this red.');
  });
});
