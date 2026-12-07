// منصة مقاولون — 0548 (pathwalk, L7): a complaint withdrawn while it waits for the complainant banks its open pause, as a decision does.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   F  file against file: `complaint_withdraw` is 0527's body with the two counted changes below, the installed text is 0548's, and the
//      grants are the app's alone, restated in the migration.
//   B  behaviour: a case withdrawn while it waits on its complainant stores the processing time WITHOUT the wait, the same time a
//      moderator's closure of a twin case stores, and `sla_paused` takes the wait on top of what it already held. A case withdrawn while
//      it was not waiting is measured as before.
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
const FILE = FILES.find((f) => f.endsWith('_a_withdrawn_complaint_banks_its_open_pause.sql'));
const BEFORE = FILE ? FILES.filter((f) => f < FILE) : FILES;

const TAG = 'l7-0548-';
const YEAR = 2106;   // a register year no other test writes
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(7500 + n).padStart(8, '0');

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
    assert.equal(occurrences(out, from), count, `«${from.slice(0, 70)}» is in the previous body ${occurrences(out, from)} time(s), the list says ${count}`);
    out = out.split(from).join(to);
  }
  assert.notEqual(out, body, 'the substitutions changed nothing');
  return out;
};
// The counted changes, applied to the PREVIOUS MIGRATION'S TEXT: a body that changed anywhere else shows as a difference.
const SUBS = [
  [`  c.closed_at := v_now;
  clock := complaint_processing(c, v_now);
`, `  -- 0548: THE PAUSE THE CASE IS IN IS BANKED FIRST, as complaint_decide banks it when a case leaves \`awaitingComplainant\` and
  -- complaint_respond when the answer resumes it. The clock counts an open pause only while the case is open (0328), so with the
  -- closure stamped first the days spent waiting on the complainant were counted as processing, in the stored label and minutes.
  c.sla_paused := c.sla_paused + CASE WHEN c.sla_paused_since IS NOT NULL THEN v_now - c.sla_paused_since ELSE interval '0' END;
  c.sla_paused_since := NULL;
  c.closed_at := v_now;
  clock := complaint_processing(c, v_now);
`, 1],
  [`    status = 'withdrawn', closed_at = v_now, sla_paused_since = NULL,
`, `    status = 'withdrawn', closed_at = v_now, sla_paused = c.sla_paused, sla_paused_since = NULL,
`, 1],
];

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
    await db.query('DELETE FROM complaint_timeline WHERE complaint_id IN (SELECT id FROM complaints WHERE reg_year = $1)', [YEAR]);
    await db.query('DELETE FROM complaints WHERE reg_year = $1', [YEAR]);
    await db.query('DELETE FROM accounts WHERE legacy_phone LIKE $1', [`${TAG}%`]);
  });
}

/** One complaint, as loaded: filed 40 days ago, in `status`; `pausedAgo` set when it waits on its complainant, `banked` already counted. */
async function load(seq, { status = 'inReview', pausedAgo = null, banked = '0' } = {}) {
  return etl(async () => (await db.query(
    `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details,
                             source_digest, registered_at, due_at, status, sla_paused_since, sla_paused)
     VALUES ($1, $2, 'مشتكٍ للاختبار', $3, 'ad', 'شكوى للاختبار', 'تفاصيل الشكوى للاختبار',
             sha256(convert_to($4, 'UTF8')), now() - interval '40 days', now() + interval '4 days', $5::complaint_status,
             CASE WHEN $6::text IS NULL THEN NULL ELSE clock_timestamp() - $6::interval END, $7::interval)
     RETURNING case_number`,
    [YEAR, seq, phone(seq), `${TAG}${seq}`, status, pausedAgo, banked])).rows[0].case_number);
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

/** The complainant's withdrawal, as the app calls it (anon: the case number and the phone are the key). */
async function withdraw(n, seq) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','anon',true), set_config('app.account_id','',true), set_config('app.session_id','',true)");
    const ok = (await app.query('SELECT complaint_withdraw($1, $2, $3) AS ok', [n, phone(seq), 'سحب للاختبار'])).rows[0].ok;
    await app.query('COMMIT');
    return ok;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
/** A moderator's closure of the case, as the app calls it. */
async function close(n) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','moderator',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)",
      [moderator, session]);
    await app.query("SELECT complaint_decide($1, 'resolved'::complaint_status, 'adRemoved'::complaint_action, 'أزيل الإعلان.')", [n]);
    await app.query('COMMIT');
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
/** The stored clock of a case, in minutes, with its label. */
const row = async (n) => (await db.query(
  `SELECT status::text, sla_paused_since, round(extract(epoch FROM sla_paused) / 60)::int AS paused_min,
          processing_minutes, processing_label
     FROM complaints WHERE case_number = $1`, [n])).rows[0];
const DAY = 24 * 60;
const near = (got, want, why) => assert.ok(Math.abs(got - want) <= 2, `${why}: ${got} minutes, expected about ${want}`);

describe('0548 a withdrawn complaint banks its open pause', { timeout: 60000 }, () => {
  describe('F: the text and the grants', () => {
    test('complaint_withdraw is 0527\'s body with the two counted changes, and the installed text is this migration\'s', async () => {
      assert.ok(FILE, 'the migration is not in the migrations directory under its name');
      const previous = lastDefinition('complaint_withdraw', BEFORE);
      assert.ok(previous?.file.endsWith('_a_complaint_door_reads_the_clock_after_it_holds_its_case.sql'), `the previous body is ${previous?.file}'s, not 0527's`);
      const mine = bodies(FILE, 'complaint_withdraw');
      assert.equal(mine.length, 1);
      assert.equal(mine[0], apply(previous.body, SUBS), `complaint_withdraw in ${FILE} is not 0527's body with the counted changes`);
      const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'complaint_withdraw'");
      assert.equal(rows.length, 1);
      assert.equal(rows[0].prosrc, mine[0], `the installed complaint_withdraw is not ${FILE}'s`);
      assert.equal(lastDefinition('complaint_withdraw', FILES).file, FILE, 'a later migration restates complaint_withdraw: this test must name it');
    });

    test('its grants are the app\'s alone, restated in the migration', async () => {
      const { rows } = await db.query(
        `SELECT coalesce(r.rolname, 'PUBLIC') AS grantee, a.privilege_type
           FROM pg_proc p, aclexplode(p.proacl) a LEFT JOIN pg_roles r ON r.oid = a.grantee WHERE p.proname = 'complaint_withdraw' ORDER BY 1`);
      assert.deepEqual(rows, [{ grantee: 'mokawlon_app', privilege_type: 'EXECUTE' }, { grantee: 'mokawlon_owner', privilege_type: 'EXECUTE' }]);
      const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
      assert.match(sql, /REVOKE ALL ON FUNCTION complaint_withdraw\(text, text, text\) FROM PUBLIC, mokawlon_ro, mokawlon_worker;/);
      assert.match(sql, /GRANT EXECUTE ON FUNCTION complaint_withdraw\(text, text, text\) TO mokawlon_app;/);
    });
  });

  describe('B: what a withdrawal stores', () => {
    test('WITHDRAWN WHILE IT WAITS three days on its complainant: the wait is banked, and the processing time is the forty days less the wait', async () => {
      const n = await load(1, { status: 'awaitingComplainant', pausedAgo: '3 days' });
      assert.equal(await withdraw(n, 1), true);
      const r = await row(n);
      assert.equal(r.status, 'withdrawn');
      assert.equal(r.sla_paused_since, null);
      near(r.paused_min, 3 * DAY, 'the pause banked');
      near(r.processing_minutes, 37 * DAY, 'the processing time');
    });

    test('THE SAME AS A DECISION: a twin case a moderator closes from the same state stores the same time and the same label', async () => {
      const [w, d] = [await load(2, { status: 'awaitingComplainant', pausedAgo: '3 days' }), await load(3, { status: 'awaitingComplainant', pausedAgo: '3 days' })];
      await withdraw(w, 2);
      await close(d);
      const [rw, rd] = [await row(w), await row(d)];
      assert.equal(rd.status, 'resolved', 'CONTROL: the moderator closed the twin');
      near(rw.processing_minutes, rd.processing_minutes, 'the withdrawal against the decision');
      near(rw.paused_min, rd.paused_min, 'the banked pause, withdrawal against decision');
      assert.equal(rw.processing_label, rd.processing_label);
    });

    test('A PAUSE ALREADY BANKED is kept, and the open one is added to it', async () => {
      const n = await load(4, { status: 'awaitingComplainant', pausedAgo: '2 days', banked: '1 day' });
      await withdraw(n, 4);
      const r = await row(n);
      near(r.paused_min, 3 * DAY, 'the two pauses');
      near(r.processing_minutes, 37 * DAY, 'the processing time');
    });

    test('CONTROL: withdrawn while NOT waiting, nothing is banked and the forty days are the processing time, as before', async () => {
      const n = await load(5, { status: 'inReview', banked: '1 day' });
      await withdraw(n, 5);
      const r = await row(n);
      assert.equal(r.status, 'withdrawn');
      near(r.paused_min, DAY, 'the pause banked before');
      near(r.processing_minutes, 39 * DAY, 'the processing time');
    });
  });
});
