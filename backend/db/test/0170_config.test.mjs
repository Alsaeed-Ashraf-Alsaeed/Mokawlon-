// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Tests for `migrations/0170_config.sql`.
//
// Two of these tables can do damage no other table here can. `app_version` is
// the force-update lever, and one wrong edit walls every iPhone user out of the
// product behind a button that sends them to a store they cannot install from.
// `legacy_slugs` decides where a year of existing links, and every crawler,
// ends up. Neither is writable by the application at all, and the first one now
// refuses the specific edit `SECURITY.md` warns about.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(REPO, p), 'utf8');
// Every statement after 0170's that publishes a version of either text, in migration order. Found by the
// version's value, not by how the statement is spelled; comments are stripped first, so a migration that
// only mentions a version runs nothing.
const VERSION = /(?:terms|privacy)-[0-9a-f]{12}/;
const laterPublications = () => readdirSync(join(REPO, 'backend/db/migrations'))
  .filter((f) => /^\d{4}_.+\.sql$/.test(f) && f > '0170_config.sql').sort()
  .flatMap((f) => read(`backend/db/migrations/${f}`).replace(/--[^\n]*/g, '').split(';')
    .filter((s) => VERSION.test(s)).map((s) => `${s.trim()};`));

let db, app, a, b, city;
before(async () => {
  const url = databaseUrl();
  db = new pg.Client({ connectionString: url });
  // The owner IS a system caller by design — it is what the ETL runs as — so a
  // denial test has to come from the role that is not.
  app = new pg.Client({ connectionString: url.replace('mokawlon_owner', 'mokawlon_app') });
  await db.connect();
  await app.connect();
  // `updated_by` makes these tables dependents of `accounts`, so the truncate
  // every test file opens with takes the seeded rows with it. Restored rather
  // than worked around, because the dependency is correct: somebody changed the
  // lever and the register should say who.
  await db.query('TRUNCATE accounts, legacy_slugs CASCADE');
  // `migration_runs` and `migration_quarantine` hang off nothing, so CASCADE
  // does not reach them and this suite's fixture rows survived every run. Three
  // identical `phone_invalid` rows accumulated in a reviewer's container that
  // had never run a loader — one per `npm test` — and they are what made the
  // `LIMIT 1` read in this file pick somebody else's row. A test that writes
  // to a shared table and does not clean up is how the next one gets written
  // and passes for the wrong reason.
  await db.query('TRUNCATE migration_quarantine, migration_id_map, migration_runs CASCADE');
  await db.query(`INSERT INTO app_version (platform, min_build, note) VALUES
    ('ios',0,''),('android',0,''),('web',0,'') ON CONFLICT DO NOTHING`);
  await db.query(`INSERT INTO app_config (key, value, note) VALUES
    ('wathq', jsonb_build_object('baseUrl','https://api.wathq.sa',
      'crPath','/v5/commercialregistration/info','authHeader','apiKey','authPrefix',''),
     'إعدادات واثق') ON CONFLICT DO NOTHING`);
  await db.query('DELETE FROM legacy_slugs');
  const acc = async (p, n) => (await db.query(
    `INSERT INTO accounts (phone, name) VALUES ($1,$2) RETURNING id`, [p, n])).rows[0].id;
  a = await acc('+966554000001', 'أحمد');
  b = await acc('+966554000002', 'بدر');
  city = (await db.query("SELECT id, region_id FROM cities WHERE name_ar='الرياض'")).rows[0];
});
after(async () => { await app?.end(); await db?.end(); });

const one = async (sql, p = []) => (await db.query(sql, p)).rows[0]?.v;
async function as(who, body) {
  await db.query('BEGIN');
  await db.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)",
                 [who]);
  try { const out = await body(); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}

// ---------------------------------------------------------------------------

describe('the force-update lever cannot be pulled halfway', () => {
  test('SECURITY.md names the trap, and it is the one that matters', () => {
    assert.match(read('docs/SECURITY.md'),
      /Raise\n?`?minBuildIos`? before setting|Raise\s+`minBuildIos` before setting/);
    assert.match(read('docs/SECURITY.md'), /a store they cannot install from/);
  });

  test('a minimum build with no destination is refused', async () => {
    await assert.rejects(() => db.query(
      "UPDATE app_version SET min_build = 34 WHERE platform = 'ios'"),
      (e) => e.code === '23514', 'every iPhone user could be walled out of the app');
  });

  test('and the two move together', async () => {
    await db.query(`UPDATE app_version
                       SET min_build = 34, update_url = 'https://apps.apple.com/app/id123'
                     WHERE platform = 'ios'`);
    const row = (await db.query(
      "SELECT min_build, update_url FROM app_version WHERE platform='ios'")).rows[0];
    assert.equal(row.min_build, 34);
    assert.match(row.update_url, /^https:\/\//);
  });

  test('a destination that is not a store address is refused', async () => {
    await assert.rejects(() => db.query(
      "UPDATE app_version SET update_url = 'set this later' WHERE platform='android'"),
      (e) => e.code === '23514');
  });

  test('and lowering the minimum back to zero is always allowed', async () => {
    // The rollback path: "lower `minBuild*` to 33 — old builds resume".
    await db.query("UPDATE app_version SET min_build = 0 WHERE platform='ios'");
    assert.equal(await one("SELECT min_build AS v FROM app_version WHERE platform='ios'"), 0);
  });

  test('every platform the gate asks about has a row', async () => {
    const rows = (await db.query(
      'SELECT platform::text FROM app_version ORDER BY 1')).rows.map((r) => r.platform);
    assert.deepEqual(rows, ['android', 'ios', 'web']);
  });
});

describe('settings are read by everyone and written by nobody', () => {
  test('which is what the rule said', () => {
    assert.match(read('firestore.rules'),
      /match \/config\/\{docId\} \{\s*\n\s*allow read: if true;\s*\n\s*allow write: if false;/);
  });

  test('so the application role may read and not write', async () => {
    for (const t of ['app_config', 'app_version']) {
      assert.equal(await one(`SELECT has_table_privilege('mokawlon_app',$1,'SELECT') AS v`, [t]),
                   true);
      for (const p of ['INSERT', 'UPDATE', 'DELETE']) {
        // Of any column where a column grant can carry the privilege; DELETE has no column form.
        const ask = p === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
        assert.equal(await one(`SELECT ${ask}('mokawlon_app',$1,$2) AS v`, [t, p]),
                     false, `the app role can ${p} ${t} — behaviour without a deploy`);
      }
    }
  });

  test('the OTP pepper does not land here at all', async () => {
    // "A secret in a table is a secret in every backup and every replica of
    // that table." `serverConfig` is denied to every client in both directions
    // today; here it simply has no row.
    assert.match(read('firestore.rules'), /match \/serverConfig\/\{document\} \{[\s\S]*?if false/);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM app_config WHERE value::text ILIKE '%pepper%'`), 0);
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM app_config WHERE key ILIKE '%secret%'
         OR key ILIKE '%pepper%' OR key ILIKE '%key%'`), 0);
  });

  test('and the wathq settings arrive seeded, as they did in Firestore', async () => {
    const v = await one(`SELECT value AS v FROM app_config WHERE key='wathq'`);
    assert.equal(v.baseUrl, 'https://api.wathq.sa');
    assert.equal(v.authHeader, 'apiKey');
    assert.match(read('backend/functions/index.js'), /document seeds itself on first use/);
  });
});

describe('a redirect points at your own row, or at none', () => {
  let mine, theirs;
  before(async () => {
    const ad = async (who, slug) => (await db.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,$2,'إعلان',$3,$4) RETURNING id`, [who, slug, city.id, city.region_id])).rows[0].id;
    mine = await ad(a, 'mine-now');
    theirs = await ad(b, 'theirs-now');
  });

  test('the table takes nothing from the application role', async () => {
    for (const p of ['INSERT', 'UPDATE', 'DELETE']) {
      // Of any column where a column grant can carry the privilege; DELETE has no column form.
      const ask = p === 'DELETE' ? 'has_table_privilege' : 'has_any_column_privilege';
      assert.equal(await one(
        `SELECT ${ask}('mokawlon_app','legacy_slugs',$1) AS v`, [p]), false);
    }
  });

  test('the slug is derived from the row, so there is none to claim', async () => {
    // The first version took the old slug as a parameter and checked only the
    // destination — so any account could claim any address in the sitemap,
    // pointed at its own page, and a genuine ETL run afterwards was discarded
    // silently. The value is in the slug, not the destination.
    assert.equal(await one(`SELECT count(*)::int AS v FROM pg_proc
       WHERE proname = 'slug_retire' AND pronargs <> 2`), 0,
      'slug_retire still accepts a slug string');
  });

  test('and the door refuses to retire somebody else’s address', async () => {
    await assert.rejects(() => as(a, () => db.query(
      `SELECT slug_retire('sponsoredAd',$1)`, [theirs])),
      (e) => e.code === '42501', 'an address its owner earned could be taken');
  });

  test('but the owner may retire their own', async () => {
    const slug = await as(a, () => one(`SELECT slug_retire('sponsoredAd',$1) AS v`, [mine]));
    assert.equal(slug, 'mine-now');
    assert.equal(await one(
      `SELECT entity_id AS v FROM legacy_slugs WHERE old_slug='mine-now'`), mine);
  });

  test('retiring twice is idempotent', async () => {
    await as(a, () => db.query(`SELECT slug_retire('sponsoredAd',$1)`, [mine]));
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM legacy_slugs WHERE old_slug='mine-now'`), 1);
  });

  test('and a clash with an address that already redirects is refused, not swallowed', async () => {
    // `ON CONFLICT DO NOTHING` returning success is how a real mapping was lost
    // without the loader being told — and `migration_runs`' acceptance check
    // would have counted the row as loaded.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(
      `INSERT INTO legacy_slugs (entity, old_slug, entity_id) VALUES ('sponsoredAd','theirs-now',$1)`,
      [mine]);
    await db.query('COMMIT');
    await assert.rejects(() => as(b, () => db.query(
      `SELECT slug_retire('sponsoredAd',$1)`, [theirs])), (e) => e.code === '23505');
  });

  test('and so is one from a row that never had an address', async () => {
    // `accounts.slug` is nullable — an account that never had a directory page
    // is an ordinary caller mistake, not a constraint violation.
    const noSlug = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ('+966554000009','بلا رابط') RETURNING id`))
      .rows[0].id;
    await assert.rejects(() => as(noSlug, () => db.query(
      `SELECT slug_retire('worker',$1)`, [noSlug])),
      (e) => e.code === '42704' && !/null value in column/.test(e.message));
  });

  test('a redirect from a row that is not there is refused', async () => {
    await assert.rejects(() => as(a, () => db.query(
      `SELECT slug_retire('sponsoredAd',gen_random_uuid())`)), (e) => e.code === '23503');
  });

  test('and a live row cannot take an address that already redirects elsewhere', async () => {
    // Deriving the slug at retirement moved the trust boundary to the row's own
    // slug — which the same caller supplies, one statement earlier. So the
    // legacy namespace is reserved at assignment: otherwise the clash guard
    // refuses the retire, the caller keeps the live slug, and one address means
    // two things depending on the handler's lookup order.
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(
      `INSERT INTO legacy_slugs (entity, old_slug, entity_id)
       VALUES ('sponsoredAd','valuable-old-address',$1)`, [mine]);
    await db.query('COMMIT');

    await assert.rejects(() => as(b, () => db.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,'valuable-old-address','إعلان',$2,$3)`, [b, city.id, city.region_id])),
      (e) => e.code === '23505', 'the address could be taken by creating a row holding it');

    // And the same address cannot be moved onto by an edit either.
    const theirsRow = (await db.query(
      `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id)
       VALUES ($1,'something-else','إعلان',$2,$3) RETURNING id`,
      [b, city.id, city.region_id])).rows[0].id;
    await assert.rejects(() => db.query(
      `UPDATE sponsored_ads SET slug='valuable-old-address' WHERE id=$1`, [theirsRow]),
      (e) => e.code === '23505');
  });

  test('but the row the address belongs to may keep it', async () => {
    // The redirect points at this row, so holding the address is not a claim.
    await db.query(`UPDATE sponsored_ads SET slug='valuable-old-address' WHERE id=$1`, [mine]);
    assert.equal(await one(
      `SELECT slug AS v FROM sponsored_ads WHERE id=$1`, [mine]), 'valuable-old-address');
  });

  test('and the ETL writes the legacy map directly, because only it knows what a path meant', async () => {
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(
      `INSERT INTO legacy_slugs (entity, old_slug, entity_id)
       VALUES ('listing','/marketplace/+966501234567__2024-01-01',$1)`, [theirs]);
    await db.query('COMMIT');
    assert.equal(await one(
      `SELECT count(*)::int AS v FROM legacy_slugs WHERE old_slug LIKE '/marketplace/%'`), 1);
  });
});

describe('the ETL keeps its own books', () => {
  test('a run that cannot account for every source row is not finished', async () => {
    // "source − target − quarantined = 0", as a CHECK.
    await assert.rejects(() => db.query(
      `INSERT INTO migration_runs (collection, finished_at, source_rows, loaded_rows, quarantined)
       VALUES ('users', now(), 100, 98, 1)`), (e) => e.code === '23514');
    await db.query(
      `INSERT INTO migration_runs (collection, finished_at, source_rows, loaded_rows, quarantined)
       VALUES ('users', now(), 100, 98, 2)`);
  });

  test('and an unfinished one may say nothing yet', async () => {
    assert.ok(await db.query(`INSERT INTO migration_runs (collection) VALUES ('listings')`));
  });

  test('a quarantined row carries the line it came from', async () => {
    const run = await one(`SELECT id AS v FROM migration_runs WHERE collection='users' LIMIT 1`);
    await db.query(
      `INSERT INTO migration_quarantine (run_id, collection, source_path, reason, source_json)
       VALUES ($1,'users','users/9663000000000','phone_invalid',$2)`,
      [run, JSON.stringify({ phone: '9663000000000', name: 'اختبار' })]);
    // Selected by the path it was inserted with, not `LIMIT 1`. The first
    // version read whichever row came back first, which is the row it inserted
    // only while the table is empty — and the table stops being empty the
    // moment an ETL run has touched this database, which is now an ordinary
    // thing to have happened. It failed exactly that way and read a
    // `phone_duplicate` row from a real load.
    const row = (await db.query(
      `SELECT reason, source_json FROM migration_quarantine
        WHERE source_path = 'users/9663000000000'`)).rows[0];
    assert.equal(row.reason, 'phone_invalid');
    assert.equal(row.source_json.phone, '9663000000000');
  });

  test('and a reason is a code, not a sentence', async () => {
    await assert.rejects(() => db.query(
      `INSERT INTO migration_quarantine (collection, source_path, reason)
       VALUES ('users','x','the phone number could not be parsed')`), (e) => e.code === '23514');
  });

  test('none of it is readable by the application or by analytics', async () => {
    for (const t of ['migration_runs', 'migration_id_map', 'migration_quarantine']) {
      for (const role of ['mokawlon_app', 'mokawlon_ro']) {
        assert.equal(await one(
          `SELECT has_any_column_privilege($1,$2,'SELECT') AS v`, [role, t]), false,
          `${role} reads ${t}, which names Firestore paths — which are phone numbers`);
      }
    }
  });
});

describe('every term of the ETL gate is measured, not reported', () => {
  // `migration_runs_check` is `source_rows = loaded_rows + quarantined`, and the
  // lesson it taught costs a paragraph to state and three commits to learn.
  //
  // `loaded_rows` was once whatever the loader returned. `contractors` returned
  // `docs.length - quarantined`, which satisfies the CHECK for every possible
  // input; the runner was changed to count `migration_id_map` instead, a table
  // the loader writes and does not summarise. A reviewer verified that, and both
  // of us then described the tautology as dead. It was not. It moved into the two
  // operands neither of us looked at: `source_rows` was the length of what the
  // loader had chosen to read, and `quarantined` was a counter in memory.
  //
  // THE GENERAL FORM, which is why this test exists rather than a comment:
  // making one input of an N-input check independent is closing one of N. It is
  // not progress toward closing the class, and it reads exactly like progress.
  // The question to ask of any invariant is how many terms it has and where each
  // one comes from. (`mokawlon-40`, correcting their own verification of it.)
  //
  // So the terms are read from the constraint itself. Add a fourth column to the
  // arithmetic and this goes red until somebody writes down what measures it.
  const MEASURED_BY = new Map([
    ['source_rows', 'the export manifest, written by the exporter against '
                  + "Firestore's server-side count; a loader declares which "
                  + 'collections it consumes, never how many documents are in them'],
    ['loaded_rows', 'count(*) over migration_id_map for the run — one row per '
                  + 'source document that landed, written by the loader and '
                  + 'summarised by the runner'],
    ['quarantined', 'count(*) over migration_quarantine for the run where '
                  + 'counts_as_document — the register, not a counter in memory'],
  ]);

  test('the arithmetic still has exactly the terms we have accounted for', async () => {
    const { rows: [{ d }] } = await db.query(
      `SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint
        WHERE conrelid = 'migration_runs'::regclass AND conname = 'migration_runs_check'`);
    // The equality, not the null-guards: `a = b + c` is the part with terms.
    //
    // Balanced-paren scan, not `[^)]*`. The first version used the latter and
    // stopped at the first `)` — so a term written `coalesce(x, 0)` was invisible
    // to it and a fourth operand would have passed unnoticed. A test about
    // silently-satisfied checks, silently satisfied. Verified by adding such a
    // term to a scratch database and watching it report nothing.
    const at = d.search(/source_rows\s*=/);
    assert.ok(at >= 0, `could not find the equality in: ${d}`);
    let i = d.indexOf('=', at) + 1, depth = 0, rhs = '';
    for (; i < d.length; i++) {
      const c = d[i];
      if (c === '(') depth++;
      else if (c === ')') { if (depth === 0) break; depth--; }
      rhs += c;
    }
    // `coalesce`, `least` and friends are SQL, not columns. Only names that are
    // actually columns of this table count as terms.
    const { rows: cols } = await db.query(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'migration_runs'`);
    const isColumn = new Set(cols.map((c) => c.column_name));
    const terms = new Set(['source_rows',
                           ...(rhs.match(/[a-z_]+/g) ?? []).filter((n) => isColumn.has(n))]);

    const unaccounted = [...terms].filter((t) => !MEASURED_BY.has(t));
    assert.deepEqual(unaccounted, [],
      'these terms of the ETL gate have nobody saying what measures them:\n  '
      + `${unaccounted.join('\n  ')}\n`
      + '  A term the loader reports about itself makes the CHECK true by construction.');

    const stale = [...MEASURED_BY.keys()].filter((k) => !terms.has(k));
    assert.deepEqual(stale, [],
      `these are documented as measured but are no longer in the check: ${stale.join(', ')}`);
  });

  test('and the runner writes those three from its own counts, not the loader’s', async () => {
    // Static, because the regression is a one-word edit — `inSource` back to
    // `r.sourceRows` — that no run would fail on, since a loader that counts
    // honestly produces the same number. It only diverges for the loader that
    // is wrong, which is the one nobody is looking at.
    const src = readFileSync(new URL('../../etl/src/load.mjs', import.meta.url), 'utf8');
    const call = src.match(/UPDATE migration_runs[\s\S]*?WHERE id = \$1`,\s*\n\s*\[([^\]]*)\]/);
    assert.ok(call, 'could not find the migration_runs UPDATE in backend/etl/src/load.mjs');
    const params = call[1].split(',').map((x) => x.trim());
    const fromLoader = params.filter((x) => /\br\.(sourceRows|loaded|quarantined)\b/.test(x));
    assert.deepEqual(fromLoader, [],
      'the runner is writing a number the loader supplied:\n  ' + fromLoader.join('\n  ')
      + '\n  The loader\'s figures are a cross-check that refuses on mismatch. They are'
      + '\n  not the figures of record, because a loader cannot audit itself.');
  });
});

describe('one identity, one account', () => {
  test('the second account to claim a national id is told, and told nothing else', async () => {
    const hmac = Buffer.from('9'.repeat(32));
    await db.query('BEGIN');
    await db.query("SELECT set_config('app.role','etl',true)");
    assert.equal((await db.query('SELECT nafath_assert($1,$2,$3,$4) AS v',
      [a, hmac, null, 'أحمد بن سعيد'])).rows[0].v, 'verified');
    assert.equal((await db.query('SELECT nafath_assert($1,$2,$3,$4) AS v',
      [b, hmac, null, 'بدر'])).rows[0].v, 'identity_taken');
    // The provider is the one writer of the name, and a fresh assertion carries
    // a fresh one — the other side of the app losing the column
    // (`mokawlon-3a`).
    assert.equal(await one('SELECT full_name_ar AS v FROM account_identity WHERE account_id=$1', [a]),
      'أحمد بن سعيد');
    assert.equal((await db.query('SELECT nafath_assert($1,$2,$3,$4) AS v',
      [a, hmac, null, 'أحمد بن سعيد القحطاني'])).rows[0].v, 'verified');
    assert.equal(await one('SELECT full_name_ar AS v FROM account_identity WHERE account_id=$1', [a]),
      'أحمد بن سعيد القحطاني');
    await db.query('COMMIT');
    assert.ok(await one('SELECT nafath_verified_at IS NOT NULL AS v FROM accounts WHERE id=$1', [a]));
    assert.equal(await one('SELECT nafath_verified_at IS NULL AS v FROM accounts WHERE id=$1', [b]),
                 true);
  });

  test('and a caller who is not the provider cannot assert one', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','system',true)",
                    [a]);
    try {
      await assert.rejects(() => app.query(
        'SELECT nafath_assert($1,$2,NULL,NULL)', [a, Buffer.from('8'.repeat(32))]),
        (e) => e.code === '42501', 'saying system was enough to assert an identity');
    } finally { await app.query('ROLLBACK'); }
  });

  test('the blind index is what makes the answer possible without a lookup table', () => {
    assert.match(read('backend/db/migrations/0020_identity.sql'),
      /national_id_hmac  bytea NOT NULL\s+CONSTRAINT account_identity_national_id_hmac_key UNIQUE/);
  });

  let seq = 0;
  const account = async () => (await db.query(
    `INSERT INTO accounts (phone, name) VALUES ($1, 'حساب') RETURNING id`,
    [`+9665596${String(++seq).padStart(5, '0')}`])).rows[0].id;
  const identity = (mark) => Buffer.from(String(mark).repeat(32));
  const assertAs = (client, who, hmac, name = null) => client.query(
    'SELECT nafath_assert($1,$2,NULL,$3) AS v', [who, hmac, name]).then((r) => r.rows[0].v);
  // `one` answers undefined for no row; a binding that is not there reads as null.
  const bound = async (who) => (await one(
    `SELECT encode(national_id_hmac, 'escape') AS v FROM account_identity WHERE account_id = $1`, [who])) ?? null;

  // Two assertions in flight together: the first holds its transaction open,
  // and it commits only once pg_locks shows the second waiting (or the second
  // has finished without waiting, which the assertions then catch).
  async function inFlight(firstCall, secondCall) {
    const first = new pg.Client({ connectionString: databaseUrl() });
    await first.connect();
    try {
      await first.query('BEGIN');
      const firstAnswer = await firstCall(first);
      let settled = false;
      const second = secondCall(db).finally(() => { settled = true; });
      second.catch(() => {});
      for (const until = Date.now() + 5000; !settled && Date.now() < until;) {
        if ((await first.query(
          'SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS v',
          [db.processID])).rows[0].v) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await first.query('COMMIT');
      return [firstAnswer, await second];
    } finally {
      await first.query('ROLLBACK').catch(() => {});
      await first.end();
    }
  }

  test('two accounts claiming one identity at the same moment: the second is told, not errored', async () => {
    // The holder check cannot see a claim still in flight, so the second insert
    // waited on the unique index and failed raw (`mokawlon-e6`).
    const x = await account();
    const y = await account();
    const [firstAnswer, secondAnswer] = await inFlight(
      (c) => assertAs(c, x, identity(7)), (c) => assertAs(c, y, identity(7)));
    assert.equal(firstAnswer, 'verified');
    assert.equal(secondAnswer, 'identity_taken', 'a concurrent claim got an error instead of an answer');
    assert.equal(await bound(y), null);
    assert.equal(await one('SELECT nafath_verified_at IS NULL AS v FROM accounts WHERE id = $1', [y]), true);
  });

  test('an account bound to one identity is not re-bound to another', async () => {
    const x = await account();
    assert.equal(await assertAs(db, x, identity(6), 'الأول'), 'verified');
    assert.equal(await assertAs(db, x, identity(5), 'الثاني'), 'identity_mismatch',
      'passing Nafath as a different person replaced the identity silently');
    assert.equal(await bound(x), '6'.repeat(32));
    assert.equal(await one('SELECT full_name_ar AS v FROM account_identity WHERE account_id = $1', [x]),
      'الأول');
  });

  test('not even when the two assertions arrive together', async () => {
    const x = await account();
    const [firstAnswer, secondAnswer] = await inFlight(
      (c) => assertAs(c, x, identity(4)), (c) => assertAs(c, x, identity(3)));
    assert.equal(firstAnswer, 'verified');
    assert.equal(secondAnswer, 'identity_mismatch',
      'the second assertion read no binding and replaced the first');
    assert.equal(await bound(x), '4'.repeat(32));
  });

  test('the mismatch is answered before the holder, so it never says who holds the other identity', async () => {
    const x = await account();
    const y = await account();
    assert.equal(await assertAs(db, y, identity(2)), 'verified');
    assert.equal(await assertAs(db, x, identity(1)), 'verified');
    assert.equal(await assertAs(db, x, identity(2)), 'identity_mismatch');
  });

  test('an assertion names a real account and an identity, and is refused by name when it does not', async () => {
    const nobody = await one('SELECT gen_random_uuid() AS v');
    await assert.rejects(() => assertAs(db, null, identity('a')),
      (e) => e.code === '22023', 'an assertion for no account reached the insert');
    await assert.rejects(() => db.query('SELECT nafath_assert($1,NULL,NULL,NULL)', [a]),
      (e) => e.code === '22023', 'an assertion of no identity reached the insert');
    await assert.rejects(() => assertAs(db, nobody, identity('b')),
      (e) => e.code === '23503' && /no such account/.test(e.message),
      'an assertion for an account that does not exist failed on a constraint instead');
  });

  test('the name the state returned is kept whole, to the column’s own width', async () => {
    const x = await account();
    const long = 'عبدالرحمن '.repeat(15).trim();
    assert.equal(await assertAs(db, x, identity('c'), long), 'verified');
    assert.equal(await one(
      'SELECT length(full_name_ar) AS v FROM account_identity WHERE account_id = $1', [x]), long.length);
  });
});

describe('consent is recorded by the platform, to the texts it published', () => {
  // `mokawlon-3a`: the three consent columns were in the app's UPDATE grant, so a
  // client could date its acceptance 2000 or 2099, to a terms version never
  // published. Production has never recorded consent at all, so these are the
  // platform's first consent records.
  before(async () => {
    // Every test file opens with `TRUNCATE accounts CASCADE`, and `app_config`
    // hangs off `accounts` through `updated_by`, so the seeded version is gone by
    // the time this runs. It is put back from the migration that seeds it rather
    // than typed here, because a copy in the test would only agree with itself.
    const seed = /INSERT INTO app_config \(key, value, note\) VALUES\s*\('legal',[\s\S]*?\);/
      .exec(read('backend/db/migrations/0170_config.sql'));
    assert.ok(seed, 'the migration no longer seeds the published legal versions');
    await db.query("DELETE FROM app_config WHERE key = 'legal'");
    await db.query(seed[0]);
    // And every later publication, in order: a text that changes moves its version in a migration of its
    // own (0330 was the first), and the seed alone would put back a version no text has any more.
    for (const statement of laterPublications()) await db.query(statement);
  });

  const asUser = async (id, sql, params = []) => {
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [id]);
      const r = await app.query(sql, params);
      await app.query('COMMIT');
      return r;
    } catch (e) { await app.query('ROLLBACK'); throw e; }
  };
  const published = async (text) =>
    (await db.query("SELECT value->>$1 AS v FROM app_config WHERE key = 'legal'", [text])).rows[0]?.v;

  test('each published version names the text it is a fingerprint of', async () => {
    // Change a text and this fails until its version moves with it: the moment
    // consent has to be asked for again. The website's drift test holds the two
    // generated copies to the Dart they come from.
    const { createHash } = await import('node:crypto');
    const { TERMS, PRIVACY } = await import('@/lib/generated/legal');
    const sha12 = (t) => createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 12);
    // The generator once read the app's triple quote as a quote plus two
    // characters of text, at both ends of the terms.
    assert.doesNotMatch(TERMS, /^'|'$/, 'the terms begin or end with a stray quote again');
    assert.equal(await published('terms'), `terms-${sha12(TERMS)}`);
    assert.equal(await published('privacy'), `privacy-${sha12(PRIVACY)}`);
  });

  test('and the app and the website show the published texts, by the published versions', async () => {
    // The website's drift test holds the copy above and the app's version constants to the Dart, but the push hook
    // does not run the site's checks while the site is paused (owner, 24 Nov 2026). This suite it does run, so an
    // edit to the app's terms that leaves the copy or a version behind is red here too (legal issue 12, 9 Dec 2026).
    const { TERMS } = await import('@/lib/generated/legal');
    const { LEGAL_VERSIONS } = await import('@/lib/legalVersions');
    const dart = read('mobile-app/lib/data.dart');
    const open = "String conditions = '''";
    const at = dart.indexOf(open);
    assert.ok(at >= 0, 'the terms are no longer `conditions` in mobile-app/lib/data.dart');
    assert.equal(dart.slice(at + open.length, dart.indexOf("'''", at + open.length)), TERMS,
      'the app\'s terms are not the website\'s copy: copy them to webapp/src/lib/generated/legal.ts and move the version');
    const declared = (file, name) => new RegExp(`const String ${name} = '([^']*)';`).exec(read(file))?.[1];
    assert.equal(declared('mobile-app/lib/data.dart', 'termsVersion'), await published('terms'));
    assert.equal(declared('mobile-app/lib/data/privacy_policy.dart', 'privacyPolicyVersion'), await published('privacy'));
    assert.deepEqual({ ...LEGAL_VERSIONS }, { terms: await published('terms'), privacy: await published('privacy') });
  });

  test('a session naming an account that is not there is told so, not shown a constraint',
    async () => {
      // `app.account_id` is a string the API sets, and the function checked only
      // that it was present — so an id that never existed reached the INSERT and
      // came back as `account_consents_account_id_fkey`, a bare constraint name
      // where every other refusal here is a sentence. (`mokawlon-e6` found it,
      // `mokawlon-2f` measured the raw error.)
      const version = await published('terms');
      await assert.rejects(
        () => asUser('00000000-0000-7000-8000-000000000000',
                     "SELECT account_record_consent('terms', $1)", [version]),
        (e) => {
          assert.equal(e.code, '23503');
          assert.match(e.message, /no such account/);
          return true;
        });
    });

  test('and a deleted account agrees to nothing', async () => {
    // This SUCCEEDED before: the platform recorded a fresh agreement on behalf
    // of somebody it had deleted, and wrote the row. Wrong under either branch
    // of decision L, which is why it did not wait for one. (`mokawlon-e6`,
    // measured by `mokawlon-2f`.)
    const version = await published('terms');
    const gone = (await db.query(
      `INSERT INTO accounts (phone, name) VALUES ($1, 'محذوف') RETURNING id`,
      [`+9665598${String(3).padStart(5, '0')}`])).rows[0].id;
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [gone]);
    await assert.rejects(
      () => asUser(gone, "SELECT account_record_consent('terms', $1)", [version]),
      (e) => {
        assert.equal(e.code, '42501');
        assert.match(e.message, /deleted account/);
        return true;
      });
    assert.equal((await db.query(
      'SELECT count(*)::int AS v FROM account_consents WHERE account_id = $1', [gone])).rows[0].v,
      0, 'a refusal that still wrote the row would be worse than no refusal');
  });

  test('the terms are accepted on their own, stamped by the server, and so is the privacy policy', async () => {
    const version = await published('terms');
    const stamped = (await asUser(a, "SELECT account_record_consent('terms', $1) AS v", [version])).rows[0].v;
    const row = (await db.query(
      `SELECT terms_version, terms_accepted_at, privacy_version, privacy_accepted_at,
              abs(extract(epoch FROM now() - terms_accepted_at)) < 60 AS fresh
         FROM accounts WHERE id = $1`, [a])).rows[0];
    assert.equal(row.terms_version, version);
    assert.equal(row.fresh, true, 'consent carried a clock that was not the server’s');
    assert.equal(row.terms_accepted_at.getTime(), new Date(stamped).getTime());
    assert.equal(row.privacy_accepted_at, null,
      'accepting the terms recorded consent to a privacy policy nobody was shown');
    assert.equal(row.privacy_version, null);
    // The privacy policy is accepted where it is shown, on its own.
    const privacy = await published('privacy');
    const pstamp = (await asUser(a, "SELECT account_record_consent('privacy', $1) AS v", [privacy])).rows[0].v;
    const after = (await db.query(
      'SELECT privacy_version, privacy_accepted_at FROM accounts WHERE id = $1', [a])).rows[0];
    assert.equal(after.privacy_version, privacy);
    assert.equal(after.privacy_accepted_at.getTime(), new Date(pstamp).getTime());
  });

  test('accepting a version again keeps its first date, and a new version is a second record', async () => {
    const version = await published('terms');
    const first = (await asUser(b, "SELECT account_record_consent('terms', $1) AS v", [version])).rows[0].v;
    await new Promise((r) => setTimeout(r, 20));
    const again = (await asUser(b, "SELECT account_record_consent('terms', $1) AS v", [version])).rows[0].v;
    assert.equal(new Date(again).getTime(), new Date(first).getTime(), 'accepting again moved the date');
    assert.equal(Number(await one('SELECT count(*) AS v FROM account_consents WHERE account_id = $1', [b])), 1);
    await db.query(`UPDATE app_config SET value = jsonb_set(value, '{terms}', '"terms-000000000001"')
                     WHERE key = 'legal'`);
    try {
      await asUser(b, "SELECT account_record_consent('terms', $1)", ['terms-000000000001']);
    } finally {
      await db.query(`UPDATE app_config SET value = jsonb_set(value, '{terms}', to_jsonb($1::text))
                       WHERE key = 'legal'`, [version]);
    }
    assert.deepEqual((await db.query(
      `SELECT version FROM account_consents WHERE account_id = $1 AND document = 'terms'
        ORDER BY accepted_at`, [b])).rows.map((r) => r.version), [version, 'terms-000000000001'],
      'a new version rewrote the record of the old one');
    assert.equal(await one('SELECT terms_version AS v FROM accounts WHERE id = $1', [b]), 'terms-000000000001');
  });

  test('two acceptances in flight together leave one record and one date', async () => {
    const c = (await db.query(`INSERT INTO accounts (phone, name) VALUES ($1, 'قبول') RETURNING id`,
      [`+9665598${String(1).padStart(5, '0')}`])).rows[0].id;
    const version = await published('terms');
    const other = new pg.Client({ connectionString: (databaseUrl()).replace('mokawlon_owner', 'mokawlon_app') });
    await other.connect();
    try {
      await other.query('BEGIN');
      await other.query("SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true)", [c]);
      const firstStamp = (await other.query("SELECT account_record_consent('terms', $1) AS v", [version])).rows[0].v;
      let settled = false;
      const second = asUser(c, "SELECT account_record_consent('terms', $1) AS v", [version])
        .then((r) => r.rows[0].v).finally(() => { settled = true; });
      second.catch(() => {});
      for (const until = Date.now() + 5000; !settled && Date.now() < until;) {
        if ((await other.query(
          'SELECT EXISTS (SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS v',
          [app.processID])).rows[0].v) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      await other.query('COMMIT');
      assert.equal(new Date(await second).getTime(), new Date(firstStamp).getTime(),
        'two acceptances in flight recorded two dates');
    } finally {
      await other.query('ROLLBACK').catch(() => {});
      await other.end();
    }
    assert.equal(Number(await one('SELECT count(*) AS v FROM account_consents WHERE account_id = $1', [c])), 1);
  });

  test('and nothing else records it, edits it, or reads another person’s', async () => {
    await assert.rejects(() => asUser(b,
      `UPDATE accounts SET terms_accepted_at = '2000-01-01', privacy_accepted_at = '2099-01-01',
                           terms_version = 'v999-never-shown', privacy_version = 'v999' WHERE id = $1`, [b]),
      (e) => e.code === '42501', 'a client wrote its own consent record');
    await assert.rejects(() => asUser(b, "SELECT account_record_consent('privacy', $1)", ['privacy-000000000000']),
      (e) => e.code === '23514', 'consent to a version never published was recorded');
    const version = await published('terms');
    // A name that is neither text is the caller's mistake. Read as a stale
    // screen, it would be told to show the text again, forever.
    await assert.rejects(() => asUser(b, "SELECT account_record_consent('cookies', $1)", [version]),
      (e) => e.code === '22023', 'a document that is neither text read as a stale screen');
    await assert.rejects(() => app.query("SELECT account_record_consent('terms', $1)", [version]),
      (e) => e.code === '42501', 'consent was recorded for nobody');
    await assert.rejects(() => asUser(b,
      `INSERT INTO account_consents (account_id, document, version) VALUES ($1, 'terms', 'x')`, [b]),
      (e) => e.code === '42501', 'the app wrote a consent record directly');
    // A record is a record, for the owner too.
    await assert.rejects(() => db.query(
      `UPDATE account_consents SET accepted_at = '2000-01-01' WHERE account_id = $1`, [b]),
      (e) => e.code === '42501' && e.constraint === 'append_only', 'a consent record was edited');
    await assert.rejects(() => db.query('DELETE FROM account_consents WHERE account_id = $1', [b]),
      (e) => e.code === '42501', 'a consent record was deleted');
    // A person reads their own records, and nobody else's.
    assert.ok(Number((await asUser(b, 'SELECT count(*) AS n FROM account_consents')).rows[0].n) >= 1);
    assert.equal(Number((await asUser(a,
      'SELECT count(*) AS n FROM account_consents WHERE account_id = $1', [b])).rows[0].n), 0,
      'one account read another’s consent records');
  });

  test('and deleting an account does not take its consent records with it', async () => {
    // Decision L keeps a deleted account as a record, consents and all, so a hard
    // delete is refused rather than erasing the evidence (`mokawlon-e6`).
    const d = (await db.query(`INSERT INTO accounts (phone, name) VALUES ($1, 'سجل') RETURNING id`,
      [`+9665598${String(2).padStart(5, '0')}`])).rows[0].id;
    await asUser(d, "SELECT account_record_consent('terms', $1)", [await published('terms')]);
    await assert.rejects(() => db.query('DELETE FROM accounts WHERE id = $1', [d]),
      (e) => e.code === '23001', 'deleting an account erased its consent records');
    assert.equal(Number(await one('SELECT count(*) AS v FROM account_consents WHERE account_id = $1', [d])), 1);
  });

  test('and a published version has to fit the column that records it', async () => {
    await assert.rejects(() => db.query(
      `UPDATE app_config SET value = jsonb_set(value, '{privacy}', to_jsonb(repeat('p', 41)))
        WHERE key = 'legal'`),
      (e) => e.code === '23514', 'a version too long to record was published');
  });
});
