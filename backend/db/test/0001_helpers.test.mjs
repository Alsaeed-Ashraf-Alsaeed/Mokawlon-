// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Drift tests for `migrations/0001_helpers.sql`.
//
// Every helper in that migration is a port of code that is still live in
// `functions/` or `mobile-app/lib`, and will stay live until the cutover. Two
// implementations of one rule is exactly the arrangement this repo already
// distrusts — `backend/rules-tests/city-aliases-drift.test.js` exists for the same
// reason — so these tests do not restate the expected behaviour. They read the
// ORIGINAL out of its source file at run time and compare the two.
//
// A change to `normalizePhone` that is not mirrored in SQL fails here, and so
// does the reverse. The corpus below is deliberately hostile: the numbers that
// have actually broken this product are in it by name.
//
//   docker run -d --name mk-pg -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=mokawlon \
//     -p 55432:5432 postgres:18-alpine
//   psql -f sql/bootstrap.sql && npm run migrate
//   DATABASE_URL=postgres://mokawlon_owner@localhost:55432/mokawlon npm test

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');

/**
 * The text of a top-level `function NAME(...) { ... }`, brace-balanced.
 *
 * Regex cannot match nested braces, and every one of these functions has an
 * `if` block in it. Counting is not elegant but it is correct, and it means the
 * test breaks loudly if a function is renamed rather than silently passing
 * against a stale copy.
 */
function extractFn(source, name) {
  const start = source.search(new RegExp(`^\\s*function\\s+${name}\\s*\\(`, 'm'));
  assert.notEqual(start, -1, `function ${name} not found — was it renamed?`);
  let i = source.indexOf('{', start), depth = 0;
  for (let j = i; j < source.length; j++) {
    if (source[j] === '{') depth++;
    else if (source[j] === '}' && --depth === 0) {
      return source.slice(start, j + 1);
    }
  }
  throw new Error(`unbalanced braces in ${name}`);
}

/** Build the live JS helpers in one scope, straight out of the shipped files. */
function liveJs() {
  const index = read('backend/functions/index.js');
  const complaints = read('backend/functions/complaints.js');
  const priorMean = Number(/RATING_PRIOR_MEAN\s*=\s*([\d.]+)/.exec(index)[1]);
  const priorWeight = Number(/RATING_PRIOR_WEIGHT\s*=\s*(\d+)/.exec(index)[1]);

  const src = [
    `const RATING_PRIOR_MEAN = ${priorMean};`,
    `const RATING_PRIOR_WEIGHT = ${priorWeight};`,
    'const DAY_MS = 24 * 60 * 60 * 1000;',
    extractFn(index, 'normalizePhone'),
    extractFn(index, 'ratingScoreFor'),
    extractFn(complaints, 'complaintPhone'),
    extractFn(complaints, 'riyadhWeekday'),
    'const isWeekend = (d) => { const n = riyadhWeekday(d); return n === 5 || n === 6; };',
    extractFn(complaints, 'addBusinessDays'),
    'return { normalizePhone, complaintPhone, ratingScoreFor, addBusinessDays,',
    '         RATING_PRIOR_MEAN, RATING_PRIOR_WEIGHT };',
  ].join('\n');

  return new Function(src)();
}

/** The Dart folding table, parsed rather than retyped. */
function liveDartFolds() {
  const dart = read('mobile-app/lib/data/arabic_text.dart');
  const block = /_letterFoldings\s*=\s*<int,\s*int>\{([\s\S]*?)\n\};/.exec(dart);
  assert.ok(block, '_letterFoldings map not found in arabic_text.dart');
  const folds = [...block[1].matchAll(/0x([0-9A-Fa-f]{4})\s*:\s*0x([0-9A-Fa-f]{4})/g)]
    .map(([, from, to]) => [String.fromCodePoint(parseInt(from, 16)),
                            String.fromCodePoint(parseInt(to, 16))]);
  assert.ok(folds.length >= 9, `expected the nine letter foldings, got ${folds.length}`);

  const codepoint = (n) => parseInt(/=\s*0x([0-9A-Fa-f]+)/.exec(
    new RegExp(`_${n}\\s*=\\s*0x[0-9A-Fa-f]+`).exec(dart)[0])[1], 16);
  return { folds, tatweel: codepoint('tatweel'),
           fathatan: codepoint('fathatan'), sukun: codepoint('sukun') };
}

const js = liveJs();
const dart = liveDartFolds();

const OWNER_URL = process.env.DATABASE_URL
  || 'postgres://mokawlon_owner:dev@localhost:55432/mokawlon';
// The app role needs its own connection. `SET LOCAL ROLE mokawlon_app` from the
// owner is refused — the owner is not a member of it — and that refusal is the
// isolation this schema is built on, so the test honours it rather than working
// around it with a GRANT that production would not have.
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');

let db, app;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect();
  await app.connect();
});
after(async () => { await db?.end(); await app?.end(); });

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0].v;

// ---------------------------------------------------------------------------

describe('ar_fold — mobile-app/lib/data/arabic_text.dart normalizeArabic', () => {
  test('folds every letter the Dart map folds, and only to the same target', async () => {
    for (const [from, to] of dart.folds) {
      const got = await one('SELECT ar_fold($1) AS v', [`ب${from}ب`]);
      assert.equal(got, `ب${to}ب`, `${from} (U+${from.codePointAt(0).toString(16)}) should fold to ${to}`);
    }
  });

  test('strips tatweel and the harakat range, shadda included', async () => {
    const marks = [dart.tatweel];
    for (let c = dart.fathatan; c <= dart.sukun; c++) marks.push(c);
    for (const c of marks) {
      const got = await one('SELECT ar_fold($1) AS v', [`ب${String.fromCodePoint(c)}ب`]);
      assert.equal(got, 'بب', `U+${c.toString(16)} should be stripped`);
    }
  });

  test('the worked example from the doc comment', async () => {
    // "searching اشراف finds nothing when the category is spelled إشراف هندسي"
    assert.equal(await one('SELECT ar_fold($1) AS v', ['إشراف هندسي']), 'اشراف هندسي');
    assert.equal(await one('SELECT ar_fold($1) AS v', ['كهرباىي']),
                 await one('SELECT ar_fold($1) AS v', ['كهربائي']));
    // The two spellings of Jeddah the directory is split across.
    assert.equal(await one('SELECT ar_fold($1) AS v', ['جده']),
                 await one('SELECT ar_fold($1) AS v', ['جدة']));
  });

  test('lowercases Latin, keeps digits, and is idempotent', async () => {
    // `lower()` is a no-op on Arabic and is what makes `name_folded` usable for
    // the Latin names the directory also carries: without it the folded column
    // only helps a query that remembers `ILIKE`.
    assert.equal(await one('SELECT ar_fold($1) AS v', ['Riyadh 2026']), 'riyadh 2026');
    const once = await one('SELECT ar_fold($1) AS v', ['  أإآ ة ى ئ ؤ ء  ']);
    assert.equal(await one('SELECT ar_fold($1) AS v', [once]), once);
  });

  test('collapses an internal run of whitespace, as canonicalCity does', async () => {
    // `city_aliases.js:230` — `raw.trim().replace(/\s+/g, ' ')`. A location
    // typed with two spaces should resolve to a city rather than land in
    // `location_raw` for somebody to repair by hand.
    assert.equal(await one('SELECT ar_fold($1) AS v', ['دومة  الجندل']),
                 await one('SELECT ar_fold($1) AS v', ['دومة الجندل']));
    assert.match(read('webapp/src/lib/cities.ts') + read('backend/functions/city_aliases.js'),
                 /replace\(\/\\s\+\/g, ' '\)/);
  });

  test('trims the whitespace Dart trims, including U+00A0', async () => {
    assert.equal(await one("SELECT ar_fold(U&'\\00A0' || 'مقاول' || U&'\\00A0') AS v"), 'مقاول');
    assert.equal(await one("SELECT ar_fold(E'  \\t مقاول \\n ') AS v"), 'مقاول');
  });

  test('is IMMUTABLE, so it can carry a generated column and an index', async () => {
    assert.equal(await one(
      "SELECT provolatile AS v FROM pg_proc WHERE proname = 'ar_fold'"), 'i');
  });
});

describe('ar_digits — toLatinDigits, same file', () => {
  test('converts both keyboard ranges and nothing else', async () => {
    assert.equal(await one('SELECT ar_digits($1) AS v', ['٠١٢٣٤٥٦٧٨٩']), '0123456789');
    assert.equal(await one('SELECT ar_digits($1) AS v', ['۰۱۲۳۴۵۶۷۸۹']), '0123456789');
    assert.equal(await one('SELECT ar_digits($1) AS v', ['رقم ٥٥٥']), 'رقم 555');
    assert.equal(await one('SELECT ar_digits($1) AS v', ['abc 123']), 'abc 123');
  });
});

// ---------------------------------------------------------------------------

const PHONES = [
  '+966500000185', '966500000185', '0500000185', '500000185', '50 00 00 185',
  '+966 50 000 0185', '00966500000185', '٠٥٠٠٠٠٠١٨٥',        // Arabic-Indic
  '9663000000000',                                             // the 401 from the gateway
  '966123456789', '96655587618', '9665000001850',              // wrong Saudi shapes
  '+393802027466', '00393802027466', '393802027466',           // the owner's Italian number
  '1234567', '1234567890123456', '', '   ', 'abc', '+', '0', null,
];

describe('norm_phone — backend/functions/index.js normalizePhone, plus the + its caller adds', () => {
  test('agrees with the live JS on every number in the corpus', async () => {
    for (const raw of PHONES) {
      const digits = js.normalizePhone(raw);
      const expected = digits === null ? null : `+${digits}`;
      const got = await one('SELECT norm_phone($1) AS v', [raw]);
      assert.equal(got, expected, `norm_phone(${JSON.stringify(raw)})`);
    }
  });

  test('does NOT compose Saudi local forms — the faithful behaviour', async () => {
    // Inventing this conversion would merge two accounts Firebase keeps apart.
    assert.equal(await one('SELECT norm_phone($1) AS v', ['0500000185']), '+0500000185');
    assert.notEqual(await one('SELECT norm_phone($1) AS v', ['0500000185']),
                    await one('SELECT norm_phone($1) AS v', ['+966500000185']));
  });

  test('rejects a 966 number that is not 9665 plus eight digits', async () => {
    assert.equal(await one('SELECT norm_phone($1) AS v', ['9663000000000']), null);
  });

  test('returns the key shape documented at the uid site: + then digits', async () => {
    assert.equal(await one('SELECT norm_phone($1) AS v', ['+966 500 000 185']), '+966500000185');
  });
});

describe('complaint_phone — backend/functions/complaints.js complaintPhone', () => {
  test('agrees with the live JS on every number in the corpus', async () => {
    for (const raw of PHONES) {
      assert.equal(await one('SELECT complaint_phone($1) AS v', [raw]),
                   js.complaintPhone(raw), `complaint_phone(${JSON.stringify(raw)})`);
    }
  });

  test('composes the local form the complaint form actually receives', async () => {
    assert.equal(await one('SELECT complaint_phone($1) AS v', ['0512345678']), '+966512345678');
    assert.equal(await one('SELECT complaint_phone($1) AS v', ['512345678']),  '+966512345678');
  });

  test('leaves a foreign number carrying a trunk zero alone', async () => {
    assert.equal(await one('SELECT complaint_phone($1) AS v', ['00393802027466']),
                 js.complaintPhone('00393802027466'));
  });
});

// ---------------------------------------------------------------------------

describe('rating_score — backend/functions/index.js ratingScoreFor', () => {
  test('agrees with the live JS wherever the field is written at all', async () => {
    for (let n = 1; n <= 40; n++) {
      for (const avg of [1, 2.5, 3.75, 4, 4.9, 5]) {
        const got = await one('SELECT rating_score($1, $2) AS v', [n, avg]);
        assert.ok(Math.abs(Number(got) - js.ratingScoreFor(avg, n)) < 1e-4,
          `rating_score(${n}, ${avg}) = ${got}, JS = ${js.ratingScoreFor(avg, n)}`);
      }
    }
  });

  test('the prior is still 4.0 at weight 5', () => {
    assert.equal(js.RATING_PRIOR_MEAN, 4.0);
    assert.equal(js.RATING_PRIOR_WEIGHT, 5);
  });

  test('NULL at zero reviews — the deliberate divergence', async () => {
    // Firestore's trigger DELETES ratingScore at zero so `orderBy` drops the row.
    // NULL plus `NULLS LAST` is the same behaviour, expressed rather than implied.
    assert.equal(await one('SELECT rating_score(0, NULL) AS v'), null);
    assert.equal(await one('SELECT rating_score(0, 4.2) AS v'), null);
  });

  test('one five-star review cannot outrank a well-reviewed contractor', async () => {
    const newcomer = Number(await one('SELECT rating_score(1, 5) AS v'));
    const veteran  = Number(await one('SELECT rating_score(40, 4.6) AS v'));
    assert.ok(newcomer < veteran, `${newcomer} should sort below ${veteran}`);
  });
});

describe('add_business_days — backend/functions/complaints.js addBusinessDays', () => {
  test('agrees with the live JS across a full week of start times', async () => {
    for (let d = 1; d <= 14; d++) {
      for (const hour of [0, 9, 21]) {
        const from = new Date(Date.UTC(2026, 8, d, hour, 30, 0));
        for (const days of [1, 5, 15]) {
          const got = await one('SELECT add_business_days($1::timestamptz, $2) AS v',
                                [from.toISOString(), days]);
          assert.equal(new Date(got).getTime(), js.addBusinessDays(from, days).getTime(),
            `add_business_days(${from.toISOString()}, ${days})`);
        }
      }
    }
  });

  test('skips Riyadh Friday and Saturday', async () => {
    // 2026-09-10 is a Thursday in Riyadh; one business day lands on Sunday.
    const thu = '2026-09-10T09:00:00+03:00';
    const got = await one('SELECT add_business_days($1::timestamptz, 1) AS v', [thu]);
    const dow = await one("SELECT extract(dow FROM ($1::timestamptz AT TIME ZONE 'Asia/Riyadh')) AS v", [got]);
    assert.equal(Number(dow), 0, 'a Thursday plus one business day is Sunday');
  });

  test('the published SLA lands a Sunday complaint on the following Sunday', async () => {
    // SLA_BUSINESS_DAYS = 5, and the count surprises people: Mon Tue Wed Thu is
    // only four, Friday and Saturday are skipped, so the fifth is the next
    // Sunday — a full seven calendar days. Worth knowing before anyone quotes
    // «٥ أيام عمل» as "within a week".
    const sun = '2026-09-06T10:00:00+03:00';
    const got = await one('SELECT add_business_days($1::timestamptz, 5) AS v', [sun]);
    const dow = await one("SELECT extract(dow FROM ($1::timestamptz AT TIME ZONE 'Asia/Riyadh')) AS v", [got]);
    assert.equal(Number(dow), 0, 'the fifth business day after a Sunday is the next Sunday');
    assert.equal(Math.round((new Date(got) - new Date(sun)) / 86400000), 7);
  });
});

// ---------------------------------------------------------------------------

describe('app_account_id / app_role — the RLS request context', () => {
  test('absent context reads as anonymous, not as an error', async () => {
    await db.query('BEGIN');
    assert.equal(await one('SELECT app_account_id() AS v'), null);
    assert.equal(await one('SELECT app_role() AS v'), 'anon');
    await db.query('ROLLBACK');
  });

  test('set_config with local=true is visible in the transaction', async () => {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.account_id', $1, true), set_config('app.role', 'user', true)",
                   ['0199a5c2-0000-7000-8000-000000000001']);
    assert.equal(await one('SELECT app_account_id()::text AS v'), '0199a5c2-0000-7000-8000-000000000001');
    assert.equal(await one('SELECT app_role() AS v'), 'user');
    await db.query('ROLLBACK');
  });

  test('and is gone after the transaction — a pooled connection cannot leak it', async () => {
    assert.equal(await one('SELECT app_account_id() AS v'), null);
    assert.equal(await one('SELECT app_role() AS v'), 'anon');
  });
});

describe('app_lock_cols — column-level UPDATE locking', () => {
  before(async () => {
    await db.query(`
      DROP TABLE IF EXISTS lock_probe;
      CREATE TABLE lock_probe (
        id uuid PRIMARY KEY DEFAULT uuidv7(),
        owned_by_server text NOT NULL DEFAULT '',
        editable text NOT NULL DEFAULT '',
        derived text GENERATED ALWAYS AS (upper(editable)) STORED);
      GRANT SELECT, INSERT, UPDATE, DELETE ON lock_probe TO mokawlon_app;`);
    await db.query("SELECT app_lock_cols('lock_probe', '{id,owned_by_server}')");
  });
  after(() => db.query('DROP TABLE IF EXISTS lock_probe'));

  test('grants UPDATE on the columns that were not locked', async () => {
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','lock_probe','editable','UPDATE') AS v"), true);
  });

  test('withholds it on the locked ones, whatever the WHERE clause says', async () => {
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','lock_probe','owned_by_server','UPDATE') AS v"), false);
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','lock_probe','id','UPDATE') AS v"), false);
  });

  test('skips generated columns, which cannot be granted', async () => {
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','lock_probe','derived','UPDATE') AS v"), false);
  });

  test('is idempotent — re-running a migration does not widen the grant', async () => {
    await db.query("SELECT app_lock_cols('lock_probe', '{id,owned_by_server}')");
    assert.equal(await one(
      "SELECT has_column_privilege('mokawlon_app','lock_probe','owned_by_server','UPDATE') AS v"), false);
  });
});

describe('deny_change — the append-only guard', () => {
  before(async () => {
    await db.query(`
      DROP TABLE IF EXISTS append_probe;
      CREATE TABLE append_probe (id int PRIMARY KEY, note text);
      CREATE TRIGGER append_probe_guard BEFORE UPDATE OR DELETE ON append_probe
        FOR EACH ROW EXECUTE FUNCTION deny_change();
      GRANT SELECT, INSERT, UPDATE, DELETE ON append_probe TO mokawlon_app;
      INSERT INTO append_probe VALUES (1, 'filed');`);
  });
  after(() => db.query('DROP TABLE IF EXISTS append_probe'));

  test('lets the ETL through, and only when it says it is the ETL', async () => {
    // Ownership alone is not the bypass: a psql session poking at the database
    // would inherit it, and so does every test — which is how a set of gate
    // tests once passed without ever running a gate.
    await assert.rejects(() => db.query("UPDATE append_probe SET note = 'x' WHERE id = 1"),
      (e) => e.code === '42501');
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await db.query("UPDATE append_probe SET note = 'loaded' WHERE id = 1");
    await db.query('COMMIT');
    assert.equal(await one('SELECT note AS v FROM append_probe WHERE id = 1'), 'loaded');
  });

  test('refuses the application role with a permission error', async () => {
    await assert.rejects(() => app.query("UPDATE append_probe SET note = 'edited' WHERE id = 1"),
      (e) => e.code === '42501' && /append_only/.test(e.message));
    assert.equal(await one('SELECT note AS v FROM append_probe WHERE id = 1'), 'loaded');
  });

  test('and refuses the delete too', async () => {
    await assert.rejects(() => app.query('DELETE FROM append_probe WHERE id = 1'),
      (e) => e.code === '42501');
    assert.equal(await one('SELECT count(*)::int AS v FROM append_probe'), 1);
  });
});
