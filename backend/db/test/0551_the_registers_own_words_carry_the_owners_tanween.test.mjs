// منصة مقاولون — 0551 (pathwalk, T2): the complaints register writes its own words with the owner's tanween, «ًا» on the letter before the alef.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   F  file against file: `arabic_duration` is 0130's text and `complaint_evidence_complete` 0278's, each with its one counted change;
//      the installed text is 0551's; the grants are what they were (the definer's restated).
//   B  where each sentence lands, written the way production writes it: the processing time a moderator's closure stores, and the
//      timeline line a complainant's file adds once the store has it.
//   S  the server's set: no function body the database runs says «اً», except a stored answer quoted whole, as the app's guard allows.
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
const FILE = FILES.find((f) => f.endsWith('_the_registers_own_words_carry_the_owners_tanween.sql'));
const BEFORE = FILE ? FILES.filter((f) => f < FILE) : FILES;

const TAG = 't2-0551-';
const YEAR = 2107;   // a register year no other test writes
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(7700 + n).padStart(8, '0');

// ---- file against file ----------------------------------------------------------------------------------------------------------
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
const lastDefinition = (name, files) => {
  for (const f of [...files].reverse()) {
    const found = bodies(f, name);
    if (found.length) return { file: f, body: found.at(-1) };
  }
  return null;
};
const occurrences = (text, part) => text.split(part).length - 1;
const apply = (body, subs) => {
  let out = body;
  for (const [from, to, count] of subs) {
    assert.equal(occurrences(out, from), count, `«${from}» is in the previous body ${occurrences(out, from)} time(s), the list says ${count}`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, 'the substitutions changed nothing');
  return out;
};
// The counted changes, applied to the PREVIOUS MIGRATION'S TEXT: a body that changed anywhere else shows as a difference.
const CHANGES = [
  { name: 'arabic_duration', previous: '0130_complaints.sql', subs: [[`ELSE n || ' يوماً' END;`, `ELSE n || ' يومًا' END;`, 1]] },
  { name: 'complaint_evidence_complete', previous: '0278_a_closed_case_takes_its_file_quietly.sql',
    subs: [[`'أرفق مقدم الشكوى مستنداً.'`, `'أرفق مقدم الشكوى مستندًا.'`, 1]] },
];

// The stored answers a body may quote as stored, the same phrases the app's guard keeps (mobile-app/test/arabic_tanween_words_test.dart).
const KEPT = ['مسكون حالياً', 'نهاراً فقط', 'ليلاً فقط', 'فوراً', 'مشطب جزئياً', 'دكت معزول مسبقاً'];
const withoutKept = (src) => KEPT.reduce((s, k) => s.split(`'${k}'`).join("''"), src);

// ---- the database ---------------------------------------------------------------------------------------------------------------
let db, app, moderator, session;

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await etl(async () => {
    await db.query('DELETE FROM notifications WHERE target_id IN (SELECT id FROM complaints WHERE reg_year = $1)', [YEAR]);
    await db.query('DELETE FROM complaint_evidence WHERE complaint_id IN (SELECT id FROM complaints WHERE reg_year = $1)', [YEAR]);
    await db.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE reg_year = $1)', [YEAR]);
    await db.query('DELETE FROM complaints WHERE reg_year = $1', [YEAR]);
    await db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}

/** One complaint, as loaded: filed `ago` before now, in review. */
async function load(seq, ago) {
  return etl(async () => (await db.query(
    `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details,
                             source_digest, registered_at, due_at, status)
     VALUES ($1, $2, 'مشتكٍ للاختبار', $3, 'ad', 'شكوى للاختبار', 'تفاصيل الشكوى للاختبار',
             sha256(convert_to($4, 'UTF8')), now() - $5::interval, now() + interval '4 days', 'inReview')
     RETURNING case_number`,
    [YEAR, seq, phone(seq), `${TAG}${seq}`, ago])).rows[0].case_number);
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await Promise.all([db.connect(), app.connect()]);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  await etl(async () => {
    moderator = (await db.query(
      "INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, 'مشرف الاختبار', true) RETURNING id", [`${TAG}moderator`])).rows[0].id;
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [moderator]);
    session = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256($2::bytea), now() + interval '1 day') RETURNING id`,
      [moderator, Buffer.from(`${TAG}session`)])).rows[0].id;
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [moderator, session]);
  });
}, { timeout: 60000 });
after(async () => {
  try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); }
}, { timeout: 60000 });

/** Runs `work` on the app's connection as `role`, in one transaction, as the API does. */
async function as(role, work) {
  await app.query('BEGIN');
  try {
    if (role === 'moderator') {
      await app.query("SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
        [moderator, session]);
    } else {
      await app.query("SELECT set_config('app.role','anon',true), set_config('app.account_id','',true), set_config('app.session_id','',true)");
    }
    const out = await work();
    await app.query('COMMIT');
    return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
const close = (n) => as('moderator', () =>
  app.query("SELECT complaint_decide($1, 'resolved'::complaint_status, 'adRemoved'::complaint_action, 'أزيل الإعلان.')", [n]));
const label = async (n) => (await db.query('SELECT processing_label FROM complaints WHERE case_number = $1', [n])).rows[0].processing_label;

describe('0551 the register\'s own words carry the owner\'s tanween', { timeout: 60000 }, () => {
  describe('F: the text and the grants', () => {
    for (const { name, previous, subs } of CHANGES) {
      test(`${name} is ${previous.slice(0, 4)}'s body with its one counted change, and the installed text is this migration's`, async () => {
        assert.ok(FILE, 'the migration is not in the migrations directory under its name');
        const last = lastDefinition(name, BEFORE);
        assert.equal(last?.file, previous, `the previous body of ${name} is ${last?.file}'s`);
        const mine = bodies(FILE, name);
        assert.equal(mine.length, 1);
        assert.equal(mine[0], apply(last.body, subs), `${name} in ${FILE} is not ${previous}'s body with the counted change`);
        const { rows } = await db.query('SELECT prosrc FROM pg_proc WHERE proname = $1', [name]);
        assert.equal(rows.length, 1);
        assert.equal(rows[0].prosrc, mine[0], `the installed ${name} is not ${FILE}'s`);
        assert.equal(lastDefinition(name, FILES).file, FILE, `a later migration restates ${name}: this test must name it`);
      });
    }

    const grants = async (name) => (await db.query(
      `SELECT coalesce(r.rolname, 'PUBLIC') AS grantee FROM pg_proc p, aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid = a.grantee
        WHERE p.proname = $1 AND a.privilege_type = 'EXECUTE' ORDER BY 1`, [name])).rows.map((r) => r.grantee);
    test('arabic_duration keeps its grants (not a definer: the event trigger takes only PUBLIC and the read-only role from it)', async () => {
      assert.deepEqual(await grants('arabic_duration'), ['mokawlon_app', 'mokawlon_owner', 'mokawlon_worker']);
    });
    test('complaint_evidence_complete is the app\'s alone, restated in the migration', async () => {
      assert.deepEqual(await grants('complaint_evidence_complete'), ['mokawlon_app', 'mokawlon_owner']);
      const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
      assert.match(sql, /REVOKE ALL ON FUNCTION complaint_evidence_complete\(text, text, int, bigint, text\) FROM PUBLIC, mokawlon_ro, mokawlon_worker;/);
      assert.match(sql, /GRANT EXECUTE ON FUNCTION complaint_evidence_complete\(text, text, int, bigint, text\) TO mokawlon_app;/);
    });
  });

  describe('B: where each sentence lands', () => {
    test('A CASE A MODERATOR CLOSES forty days after it was filed stores «40 يومًا», the owner\'s spelling', async () => {
      const n = await load(1, '40 days');
      await close(n);
      assert.equal(await label(n), '40 يومًا');
    });

    test('with hours past the days: «25 يومًا و3 ساعات»', async () => {
      const n = await load(2, '25 days 3 hours');
      await close(n);
      assert.equal(await label(n), '25 يومًا و3 ساعات');
    });

    test('CONTROL: the words with no tanween are as they were («10 أيام», «يومان», «يوم واحد»)', async () => {
      const { rows: [r] } = await db.query(
        "SELECT arabic_duration('10 days') AS ten, arabic_duration('2 days') AS two, arabic_duration('1 day') AS one, arabic_duration('11 days') AS eleven");
      assert.deepEqual(r, { ten: '10 أيام', two: 'يومان', one: 'يوم واحد', eleven: '11 يومًا' });
    });

    test('A FILE THE COMPLAINANT ATTACHES, once the store has it, adds «أرفق مقدم الشكوى مستندًا.» to the case\'s timeline', async () => {
      const n = await load(3, '2 days');
      const key = await as('anon', async () =>
        (await app.query("SELECT complaint_attach($1, $2, 'صورة.png', 'image/png', 2048) AS k", [n, phone(3)])).rows[0].k);
      assert.ok(key, 'CONTROL: the store was given a key for the file');
      const done = await as('anon', async () =>
        (await app.query("SELECT complaint_evidence_complete($1, $2, 1, 2048, 'image/png') AS r", [n, phone(3)])).rows[0].r);
      assert.equal(done, 'completed');
      const { rows } = await db.query(
        `SELECT t.note FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id WHERE c.case_number = $1 ORDER BY t.ordinal DESC LIMIT 1`, [n]);
      assert.equal(rows[0]?.note, 'أرفق مقدم الشكوى مستندًا.');
    });
  });

  describe('S: the server\'s set', () => {
    test('NO FUNCTION BODY the database runs says «اً» (a stored answer quoted whole aside), as the app says none since T1', async () => {
      const { rows } = await db.query(
        "SELECT p.oid::regprocedure::text AS fn, p.prosrc FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prosrc LIKE '%اً%'");
      assert.deepEqual(rows.filter((r) => withoutKept(r.prosrc).includes('اً')).map((r) => r.fn), []);
    });

    test('CONTROL: the check sees a body that says it (a planted «اً» is found, and a quoted stored answer is not)', () => {
      assert.ok(withoutKept("RETURN 'حاول لاحقاً';").includes('اً'));
      assert.ok(!withoutKept("IF a = 'فوراً' THEN").includes('اً'));
      assert.ok(withoutKept('-- فوراً without its quotes').includes('اً'));
    });
  });
});
