// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0030_contractors.sql`.
//
// The ledger here goes a level deeper than `0020`'s. Six of these fields are
// arrays of maps, so "the field has a table" is not the guarantee wanted —
// every KEY of every element has to have a column, or the ETL silently drops
// half a portfolio entry. Each element shape is read out of its own model at
// run time and checked key by key.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

let db, app, cols;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  // Start from nothing. The fixtures below use fixed phone numbers, so a
  // second run would collide with the first — and `npm test` has to be
  // runnable twice without resetting the container. Reference data is not
  // reachable from `accounts`, so the cascade cannot touch the seed.
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  const { rows } = await db.query(
    `SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'`);
  cols = rows.reduce((m, r) => m.set(r.table_name,
    (m.get(r.table_name) ?? new Set()).add(r.column_name)), new Map());
});
after(async () => { await db?.end(); await app?.end(); });

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0].v;
const has = (table, column) => cols.get(table)?.has(column) ?? false;

// ---------------------------------------------------------------------------

describe('the contractor half of the document is fully covered', () => {
  /** The fields `0020`'s ledger deferred here, and where each lands. */
  const LANDS = {
    isAvailable:            ['contractor_profiles', 'is_available'],
    hourlyRate:             ['contractor_profiles', 'hourly_rate_text'],
    quoteResponses:         ['contractor_profiles', 'quote_responses'],
    quoteResponseMinutes:   ['contractor_profiles', 'quote_response_minutes'],
    ratingCount:            ['contractor_profiles', 'rating_count'],
    commulativeRating:      ['contractor_profiles', 'rating_avg'],
    ratingScore:            ['contractor_profiles', 'rating_score'],
    services:               ['contractor_trades', 'trade_id'],
    projects:               ['contractor_portfolio', 'image_url'],
    jobsDone:               ['contractor_jobs_done', 'legacy_job_id'],
    comments:               ['contractor_comments_legacy', 'body'],
    criteriaAvg:            ['contractor_criteria_avg', 'avg_score'],
    assessments:            ['contractor_legacy_assessments', 'payload'],
  };

  test('every deferred field has a table and a column', () => {
    for (const [field, [table, column]] of Object.entries(LANDS)) {
      assert.ok(has(table, column), `${field} was promised ${table}.${column}`);
    }
  });

  test('`ratingUpdatedAt`, which only the rules mention, has one too', () => {
    // It is in `firestore.rules` serverOwnedOnCreate/OnUpdate and in no model.
    assert.match(read('firestore.rules'), /serverOwnedOn\w+\('ratingUpdatedAt'/);
    assert.ok(has('contractor_profiles', 'rating_updated_at'));
  });

  /** Every key of an array element, read from the model that defines it. */
  const elementKeys = (file, iface) => {
    const src = read(file);
    const block = file.endsWith('.ts')
      ? new RegExp(`export interface ${iface} \\{([\\s\\S]*?)\\n\\}`).exec(src)
      : new RegExp(`class ${iface} \\{([\\s\\S]*?)\\n\\}`).exec(src);
    assert.ok(block, `${iface} not found in ${file}`);
    return [...new Set(file.endsWith('.ts')
      ? [...block[1].matchAll(/^\s{2}(\w+)\s*[?:]/gm)].map((m) => m[1])
      : [...block[1].matchAll(/'(\w+)'\s*:/g)].map((m) => m[1]))];
  };

  test('every key of a portfolio entry has a column', () => {
    // ProjectEntry = { name, date, comment, imageUrl }
    const MAP = { name: 'title', date: 'legacy_date_text', comment: 'note', imageUrl: 'image_url' };
    const keys = elementKeys('webapp/src/lib/models/idea.ts', 'ProjectEntry');
    for (const k of keys) {
      assert.ok(k in MAP, `ProjectEntry.${k} is not in the ledger`);
      assert.ok(has('contractor_portfolio', MAP[k]), `${k} -> contractor_portfolio.${MAP[k]}`);
    }
    assert.deepEqual(keys.sort(), Object.keys(MAP).sort());
  });

  test('every key of a legacy comment has a column', () => {
    const MAP = { body: 'body', date: 'legacy_date_text',
                  commenterName: 'author_name', commenterImageUrl: 'author_image_url' };
    const keys = elementKeys('mobile-app/lib/data/models/comment_model.dart', 'CommentModel');
    for (const k of keys) {
      assert.ok(k in MAP, `CommentModel.${k} is not in the ledger`);
      assert.ok(has('contractor_comments_legacy', MAP[k]));
    }
    assert.deepEqual(keys.sort(), Object.keys(MAP).sort());
  });

  test('every key a completed job is written with has a column', () => {
    // `recordCompletedJob` writes exactly {id, title, completedAt}.
    //
    // Brace-balanced rather than lazily matched: a Dart method with named
    // parameters has TWO blocks, and `[\s\S]*?\n  }` finds the end of the
    // parameter list — which parses clean and yields nothing, the worst kind of
    // wrong answer for a coverage test.
    const src = read('mobile-app/lib/data/web_services/users_firestore/users_firestore.dart');
    const start = src.indexOf('Future<void> recordCompletedJob');
    assert.notEqual(start, -1, 'recordCompletedJob was renamed');
    // From `async {`, not from the first `{`: the first one opens the named
    // PARAMETER list, and balancing from there yields the signature — which
    // parses clean and contains none of the keys, the worst kind of wrong
    // answer for a coverage test.
    const bodyOpen = src.indexOf('async {', start);
    assert.notEqual(bodyOpen, -1, 'recordCompletedJob is no longer async');
    let depth = 0, end = start;
    for (let i = src.indexOf('{', bodyOpen); i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) { end = i + 1; break; }
    }
    const body = src.slice(start, end);
    assert.ok(body.includes('arrayUnion'), 'the extracted body is not the method');
    const keys = [...new Set([...body.matchAll(/'(\w+)':/g)].map((m) => m[1]))]
      .filter((k) => k !== 'jobsDone');
    const MAP = { id: 'legacy_job_id', title: 'title', completedAt: 'completed_at' };
    for (const k of keys) {
      assert.ok(k in MAP, `a completed job carries ${k} and nothing takes it`);
      assert.ok(has('contractor_jobs_done', MAP[k]));
    }
    assert.deepEqual(keys.sort(), Object.keys(MAP).sort());
  });

  test('the bounds the rules enforce are the bounds the columns enforce', () => {
    // userListsBounded: services 20, jobsDone 2000, goods 500, projects 200.
    const rules = read('firestore.rules');
    const bound = (name) =>
      Number(new RegExp(`isBoundedList\\('${name}',\\s*(\\d+)\\)`).exec(rules)[1]);
    assert.equal(bound('services'), 20);
    assert.equal(bound('projects'), 200);
    assert.equal(bound('jobsDone'), 2000);
    // services -> ordinal 1..20, projects -> ordinal 1..200
    assert.match(read('backend/db/migrations/0030_contractors.sql'),
      /ordinal\s+smallint NOT NULL CHECK \(ordinal BETWEEN 1 AND 20\)/);
    assert.match(read('backend/db/migrations/0030_contractors.sql'),
      /ordinal\s+smallint NOT NULL CHECK \(ordinal BETWEEN 1 AND 200\)/);
  });
});

// ---------------------------------------------------------------------------

describe('a contractor is an account with a profile, not a boolean', () => {
  let contractor, customer;
  before(async () => {
    contractor = (await db.query(
      `INSERT INTO accounts (phone, name, signed_up_as)
       VALUES ('+966551000001','مقاول الاختبار','contractor') RETURNING id`)).rows[0].id;
    customer = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966551000002','عميل') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [contractor]);
  });

  test('the directory is a join, so a customer cannot appear in it', async () => {
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_directory WHERE id = $1', [contractor]), 1);
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_directory WHERE id = $1', [customer]), 0);
  });

  test('there is no discriminator to forget', async () => {
    // `firestore.rules:618` on what happened when the list rule omitted it:
    // "a customer database with a public endpoint".
    assert.ok(!has('accounts', 'was_customer'));
    assert.ok(has('accounts', 'signed_up_as'), 'signup intent is kept, but it is not the filter');
  });

  test('a suspended or deleted account leaves the directory', async () => {
    await db.query("UPDATE accounts SET suspended_at = now() WHERE id = $1", [contractor]);
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_directory WHERE id = $1', [contractor]), 0);
    await db.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [contractor]);
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [contractor]);
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_directory WHERE id = $1', [contractor]), 0);
    await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [contractor]);
  });

  test('the canary never counts', async () => {
    await db.query('UPDATE accounts SET is_canary = true WHERE id = $1', [contractor]);
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_directory WHERE id = $1', [contractor]), 0);
    await db.query('UPDATE accounts SET is_canary = false WHERE id = $1', [contractor]);
  });

  test('deleting the account takes the profile', async () => {
    const gone = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966551000003') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [gone]);
    await db.query('DELETE FROM accounts WHERE id = $1', [gone]);
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_profiles WHERE account_id = $1', [gone]), 0);
  });
});

describe('the rating aggregates cannot contradict themselves', () => {
  let c;
  before(async () => {
    c = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966551000010') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [c]);
  });

  test('an unrated contractor has no score, and sorts last rather than at zero', async () => {
    assert.equal(await one('SELECT rating_score AS v FROM contractor_profiles WHERE account_id = $1', [c]), null);
    // The Firestore trigger DELETED the field so orderBy would drop the row.
    // NULLS LAST is the same behaviour, said out loud.
    const order = await one(`SELECT array_agg(x ORDER BY s DESC NULLS LAST) AS v
      FROM (VALUES ('rated', 4.2::numeric), ('unrated', NULL)) t(x, s)`);
    assert.deepEqual(order, ['rated', 'unrated']);
  });

  test('a score without reviews is refused', async () => {
    await assert.rejects(() => db.query(
      'UPDATE contractor_profiles SET rating_score = 4.5 WHERE account_id = $1', [c]),
      (e) => e.code === '23514');
  });

  test('reviews without a score are refused too', async () => {
    await assert.rejects(() => db.query(
      'UPDATE contractor_profiles SET rating_count = 3 WHERE account_id = $1', [c]),
      (e) => e.code === '23514');
  });

  test('a consistent set is accepted, and matches rating_score()', async () => {
    await db.query(`UPDATE contractor_profiles
      SET rating_count = 4, rating_sum = 18, rating_avg = 4.5,
          rating_score = rating_score(4, 4.5), rating_updated_at = now()
      WHERE account_id = $1`, [c]);
    const score = Number(await one(
      'SELECT rating_score AS v FROM contractor_profiles WHERE account_id = $1', [c]));
    assert.ok(Math.abs(score - (4.5 * 4 + 4 * 5) / 9) < 1e-4);
  });

  test('the average response time computes itself', async () => {
    await db.query(`UPDATE contractor_profiles
      SET quote_responses = 4, quote_response_minutes = 250 WHERE account_id = $1`, [c]);
    assert.equal(Number(await one(
      'SELECT avg_response_minutes AS v FROM contractor_profiles WHERE account_id = $1', [c])), 62.5);
  });

  test('the app role cannot write any of them', async () => {
    for (const col of ['rating_count', 'rating_avg', 'rating_score', 'quote_responses']) {
      assert.equal(await one(
        `SELECT has_column_privilege('mokawlon_app','contractor_profiles',$1,'UPDATE') AS v`, [col]),
        false, col);
    }
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','contractor_profiles','is_available','UPDATE') AS v"),
      true);
  });
});

describe('trades, and the query that used to be five queries', () => {
  let a, b;
  before(async () => {
    const rows = (await db.query(
      `INSERT INTO accounts (phone) VALUES ('+966551000020'), ('+966551000021') RETURNING id`)).rows;
    [a, b] = rows.map((r) => r.id);
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1), ($2)', [a, b]);
    await db.query(`INSERT INTO contractor_trades (account_id, trade_id, ordinal, is_primary)
      SELECT $1, id, row_number() OVER (ORDER BY ordinal), ordinal = 1
        FROM trades WHERE label IN ('كهربائي', 'سباك')`, [a]);
    await db.query(`INSERT INTO contractor_trades (account_id, trade_id, ordinal)
      SELECT $1, id, 1 FROM trades WHERE label = 'سباك'`, [b]);
  });

  test('one query answers what five array-contains queries answered', async () => {
    // findContractorsForTrades: one query per trade, at most five, then a Map
    // dedupe — up to sixty reads to publish one project.
    const found = await one(`SELECT count(DISTINCT ct.account_id)::int AS v
      FROM contractor_trades ct JOIN trades t ON t.id = ct.trade_id
     WHERE t.label = ANY(ARRAY['كهربائي','سباك','نجار'])`);
    assert.equal(found, 2);
  });

  test('a trade must exist in the catalogue', async () => {
    await assert.rejects(() => db.query(
      'INSERT INTO contractor_trades (account_id, trade_id, ordinal) VALUES ($1, 32000, 9)', [a]),
      (e) => e.code === '23503');
  });

  test('a contractor cannot list the same trade twice', async () => {
    await assert.rejects(() => db.query(
      `INSERT INTO contractor_trades (account_id, trade_id, ordinal)
       SELECT $1, id, 9 FROM trades WHERE label = 'سباك'`, [b]), (e) => e.code === '23505');
  });

  test('at most twenty, as userListsBounded says', async () => {
    // By id rather than by label: `نجار` is not a trade — the catalogue has
    // نجار مسلح, نجار موبليا and نجار باب و شباك — and a SELECT that matches
    // nothing inserts nothing and raises nothing, which passes for the wrong
    // reason.
    const trade = await one("SELECT id AS v FROM trades WHERE label = 'نجار مسلح'");
    assert.ok(trade, 'expected نجار مسلح in the catalogue');
    await assert.rejects(() => db.query(
      'INSERT INTO contractor_trades (account_id, trade_id, ordinal) VALUES ($1, $2, 21)',
      [b, trade]), (e) => e.code === '23514');
  });

  test('only one trade can be the primary one', async () => {
    await assert.rejects(() => db.query(
      `UPDATE contractor_trades SET is_primary = true WHERE account_id = $1`, [a]),
      (e) => e.code === '23505');
  });

  test('freetext services that match no trade are kept, not lost', async () => {
    // One account stores its entire company bio and phone number as a service.
    await db.query(`UPDATE contractor_profiles
      SET services_freetext = ARRAY['مؤسسة ضحى القمة للمقاولات - 0555555555']
      WHERE account_id = $1`, [a]);
    assert.equal((await one(
      'SELECT services_freetext AS v FROM contractor_profiles WHERE account_id = $1', [a])).length, 1);
  });
});

describe('the portfolio, which used to cost six hundred document reads', () => {
  let c;
  before(async () => {
    c = (await db.query(`INSERT INTO accounts (phone) VALUES ('+966551000030') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [c]);
    await db.query(`INSERT INTO contractor_portfolio (account_id, ordinal, title, note, image_url, trade_ids)
      SELECT $1, 1, 'فيلا بحي الملقا', 'تشطيب كامل',
             'https://files.mokawlon.com/public/images/a.webp',
             ARRAY(SELECT id FROM trades WHERE label = 'تشطيب')`, [c]);
  });

  test('the gallery is a table with an index, not a scan of every contractor', async () => {
    // ideas.ts:26-31 — "there is no index over its contents and no way to ask
    // Firestore for users with at least one project" — which is why the
    // gallery reads six hundred whole user documents today.
    //
    // Asserting the index exists rather than that the planner chose it: on a
    // table with one row a sequential scan IS the right plan, so an EXPLAIN
    // here would test the planner's arithmetic and not this schema.
    assert.equal(await one(`SELECT count(*)::int AS v FROM pg_indexes
      WHERE tablename = 'contractor_portfolio' AND indexname = 'contractor_portfolio_gallery'`), 1);
    assert.ok(await one(`SELECT count(*)::int AS v FROM contractor_portfolio
      WHERE NOT is_hidden`) >= 1);
  });

  test('a photo cannot be published twice by the same contractor', async () => {
    await assert.rejects(() => db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, image_url)
       VALUES ($1, 2, 'https://files.mokawlon.com/public/images/a.webp')`, [c]),
      (e) => e.code === '23505');
  });

  test('at most two hundred, as the rules say', async () => {
    await assert.rejects(() => db.query(
      `INSERT INTO contractor_portfolio (account_id, ordinal, image_url)
       VALUES ($1, 201, 'https://x/b.webp')`, [c]), (e) => e.code === '23514');
  });

  test('it is searchable in Arabic, through the fold', async () => {
    assert.equal(await one(`SELECT count(*)::int AS v FROM contractor_portfolio
      WHERE search @@ plainto_tsquery('simple', ar_fold('فيلا'))`), 1);
  });

  test('the derived legacy photo id has somewhere to live, for the 301', async () => {
    // `/ideas/{id}` embeds the percent-encoded storage URL today and breaks the
    // day storage moves.
    assert.ok(has('contractor_portfolio', 'legacy_photo_id'));
  });
});

describe('completed jobs are idempotent by the id that made them so', () => {
  let c;
  before(async () => {
    c = (await db.query(`INSERT INTO accounts (phone) VALUES ('+966551000040') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [c]);
  });

  test('recording the same job twice is refused, as the transaction intended', async () => {
    // recordCompletedJob reads the array first and returns if the id is there.
    await db.query(`INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title)
      VALUES ($1, '2026-09-01 10:00:00.000000', 'فيلا')`, [c]);
    await assert.rejects(() => db.query(
      `INSERT INTO contractor_jobs_done (account_id, legacy_job_id, title)
       VALUES ($1, '2026-09-01 10:00:00.000000', 'فيلا')`, [c]), (e) => e.code === '23505');
  });

  test('the customer who recorded it has a column, which the document never had', async () => {
    assert.ok(has('contractor_jobs_done', 'recorded_by'));
  });
});

describe('the two legacy lists are loaded and never added to', () => {
  test('comments are read-only to the application', async () => {
    for (const verb of ['INSERT', 'UPDATE', 'DELETE']) {
      // Of any column where a column grant can carry the privilege; DELETE has no column form.
      const ask = verb === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
      assert.equal(await one(
        `SELECT ${ask}('mokawlon_app','contractor_comments_legacy',$1) AS v`, [verb]),
        false, verb);
    }
    assert.equal(await one(
      "SELECT has_table_privilege('mokawlon_app','contractor_comments_legacy','SELECT') AS v"), true);
  });

  test('assessments are not readable by the application at all', async () => {
    // Expected to load zero rows: REVIEWS_MIGRATION.md records all 18
    // survivors deleted as untrustworthy. The table exists so that if the ETL
    // finds one, it is visible rather than dropped.
    assert.equal(await one(
      "SELECT has_any_column_privilege('mokawlon_app','contractor_legacy_assessments','SELECT') AS v"), false);
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_legacy_assessments'), 0);
  });

  test('a legacy comment keeps the author it was written with', async () => {
    const c = (await db.query(`INSERT INTO accounts (phone) VALUES ('+966551000050') RETURNING id`)).rows[0].id;
    await db.query(`INSERT INTO contractor_comments_legacy
      (account_id, ordinal, body, author_name, author_image_url, legacy_date_text)
      VALUES ($1, 1, 'عمل ممتاز', 'أبو محمد', 'https://x/p.webp', '2025-03-02 11:00:00.000000')`, [c]);
    // The author is a name and a photo with no phone: there is nothing to join.
    assert.equal(await one(
      'SELECT author_name AS v FROM contractor_comments_legacy WHERE account_id = $1', [c]), 'أبو محمد');
  });
});

describe('capacity that is new is empty and says so', () => {
  test('service areas start empty — a contractor has one location today', async () => {
    assert.equal(await one('SELECT count(*)::int AS v FROM contractor_service_areas'), 0);
  });

  test('and can hold the second city the document cannot', async () => {
    const c = (await db.query(`INSERT INTO accounts (phone) VALUES ('+966551000060') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [c]);
    await db.query(`INSERT INTO contractor_service_areas (account_id, city_id, is_primary)
      SELECT $1, id, name_ar = 'الرياض' FROM cities WHERE name_ar IN ('الرياض','الخرج')`, [c]);
    assert.equal(await one(
      'SELECT count(*)::int AS v FROM contractor_service_areas WHERE account_id = $1', [c]), 2);
  });

  test('the [new] columns are all NULL until something writes them', async () => {
    const c = (await db.query(`INSERT INTO accounts (phone) VALUES ('+966551000061') RETURNING id`)).rows[0].id;
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [c]);
    const row = (await db.query(`SELECT contact_phone, whatsapp_phone, website, team_size,
      founded_year, min_project_value, max_project_value, travel_radius_km
      FROM contractor_profiles WHERE account_id = $1`, [c])).rows[0];
    for (const [k, v] of Object.entries(row)) assert.equal(v, null, k);
  });

  test('a project value band cannot be the wrong way round', async () => {
    const c = (await db.query(`INSERT INTO accounts (phone) VALUES ('+966551000062') RETURNING id`)).rows[0].id;
    await assert.rejects(() => db.query(
      `INSERT INTO contractor_profiles (account_id, min_project_value, max_project_value)
       VALUES ($1, 500000, 1000)`, [c]), (e) => e.code === '23514');
  });
});

// ---------------------------------------------------------------------------

describe('the directory lists everyone, and its rating order can reach an index', () => {
  // TWO HALVES OF ONE DECISION, and they have to be pinned together because
  // either one alone can be satisfied by breaking the other.
  //
  // `contractor_profiles_rank` was `WHERE is_available`, built for exactly C1's
  // `rating_score DESC NULLS LAST, id DESC` — and unusable, because neither the
  // route nor `contractor_directory` filters that column. Selecting it, which
  // `contractors.ts` does twice, proves nothing to the planner. Measured on
  // 20,001 directory rows: 40,004 rows scanned and a full sort, against 22 rows
  // through the index once it is reachable.
  //
  // The two ways to fix it were opposites. Adding `WHERE is_available` to C1
  // reaches the index and drops every unavailable contractor off the board;
  // reissuing the index without the predicate reaches it and changes nothing a
  // visitor sees. The owner chose the second: the directory lists everyone and
  // returns `isAvailable` for the client to render.
  //
  // So a later hand "restoring" the predicate would make the first test pass and
  // the second fail, and adding the clause to C1 would do the reverse.
  test('the rating index is not partial, so the sort can use it', async () => {
    const { rows } = await db.query(
      `SELECT pg_get_expr(i.indpred, i.indrelid) AS pred
         FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
        WHERE c.relname = 'contractor_profiles_rank'`);
    assert.equal(rows.length, 1, 'contractor_profiles_rank is gone');
    assert.equal(rows[0].pred, null,
      `contractor_profiles_rank is partial again (${rows[0].pred}); C1 does not filter `
      + 'that column, so the index is unusable and the rating board sorts every row');
    // The control: the index still orders the way the route asks, or reaching it
    // buys nothing. `indoption` 1 is DESC NULLS LAST, measured not remembered.
    const key = await db.query(
      `SELECT pg_get_indexdef(i.indexrelid, 1, true) AS k, i.indoption[0] AS opt
         FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
        WHERE c.relname = 'contractor_profiles_rank'`);
    assert.equal(key.rows[0].k, 'rating_score');
    assert.equal(Number(key.rows[0].opt), 1, 'the rating index is no longer DESC NULLS LAST');
  });

  test('and an unavailable contractor is still on the board', async () => {
    // The half the index change was chosen to protect. `is_available` is a field
    // the client renders, not a filter the server applies.
    await db.query('BEGIN');
    try {
      const { rows: [a] } = await db.query(
        `INSERT INTO accounts (phone, name, slug)
         VALUES ('+966559000731','مقاول','ct-unavail') RETURNING id`);
      await db.query(
        'INSERT INTO contractor_profiles (account_id, is_available) VALUES ($1, false)',
        [a.id]);
      const { rows } = await db.query(
        "SELECT is_available FROM contractor_directory WHERE slug = 'ct-unavail'");
      assert.equal(rows.length, 1,
        'an unavailable contractor dropped off the directory');
      assert.equal(rows[0].is_available, false,
        'the row is there but the flag is wrong, so a client cannot render the state');
    } finally {
      await db.query('ROLLBACK');
    }
  });
});
