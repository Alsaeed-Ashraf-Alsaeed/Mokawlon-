// منصة مقاولون — 0353: a complaint's upload that can no longer finish gives its place back (rev11's SI-a).
//
// The door caps every row it signed; a row whose PUT died held its place until the worker's hourly sweep while the
// uploaders counted it free. These are the three functions Q6a and Q2 call, as the app login holding the pair:
// which rows are dead, releasing one, and what is left by the door's own count.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const phone = (n) => '+9665' + String(6360 + n).padStart(8, '0');
const MINE = "SELECT id FROM complaints WHERE complainant_phone LIKE '+96650000636%'";
let db, app, seq = 0;

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await etl(async () => {
    await db.query(`DELETE FROM outbox WHERE aggregate = 'complaint' AND aggregate_id IN (SELECT id::text FROM (${MINE}) m)`);
    await db.query(`DELETE FROM complaint_evidence WHERE complaint_id IN (${MINE})`);
    await db.query(`DELETE FROM complaint_timeline WHERE complaint_id IN (${MINE})`);
    await db.query(`DELETE FROM complaints WHERE id IN (${MINE})`);
  });
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** A case filed through Q1's door, as the app login. */
async function file() {
  const p = phone(++seq);
  const { rows: [r] } = await app.query(
    `SELECT case_number FROM complaint_register($1, $2, 'ad'::complaint_category, $3, $4)`,
    ['مشتكٍ للاختبار', p, 'شكوى للاختبار', 'تفاصيل الشكوى للاختبار بما يكفي لقيدها في السجل.']);
  return { n: r.case_number, p };
}
const attach = async (n, p, bytes) => (await app.query("SELECT complaint_attach($1, $2, 'ملف', 'image/png', $3) AS k", [n, p, bytes])).rows[0].k;
const dead = async (n, p) => (await app.query('SELECT ordinal, object_path FROM complaint_evidence_dead($1, $2)', [n, p])).rows;
const release = async (n, p, o) => (await app.query('SELECT complaint_evidence_release($1, $2, $3) AS done', [n, p, o])).rows[0].done;
const left = async (n, p) => (await app.query('SELECT complaint_evidence_slots_left($1, $2) AS n', [n, p])).rows[0].n;
/** As the loader may: a file's signing moment moved back. */
const age = (n, o, minutes) => etl(() => db.query(
  `UPDATE complaint_evidence SET at = now() - make_interval(mins => $3)
    WHERE complaint_id = (SELECT id FROM complaints WHERE case_number = $1) AND ordinal = $2`, [n, o, minutes]));

describe('0353 a dead upload gives its place back', () => {
  test('a signature lives fifteen minutes in the register', async () => {
    assert.equal((await db.query("SELECT complaint_evidence_signature_life() = interval '15 minutes' AS v")).rows[0].v, true);
  });

  test('dead, released and counted: only past the life, only pending, only for the pair', async () => {
    const { n, p } = await file();
    const other = phone(50);
    assert.equal(await left(n, p), 5);
    assert.equal(await left(n, other), null, 'another pair was told what is left');
    const k1 = await attach(n, p, 10);
    const k2 = await attach(n, p, 11);
    assert.deepEqual([k1, k2], [`evidence/${n}/1.png`, `evidence/${n}/2.png`]);
    assert.equal(await left(n, p), 3, 'a file still able to finish was counted free');
    assert.deepEqual(await dead(n, p), [], 'a live file was dead');
    await age(n, 1, 14);
    assert.deepEqual(await dead(n, p), [], 'inside its life a file was dead');
    assert.equal(await release(n, p, 1), false, 'a file inside its life was released');
    await age(n, 1, 16);
    assert.deepEqual(await dead(n, p), [{ ordinal: 1, object_path: k1 }]);
    assert.equal(await left(n, p), 4, 'a dead file was counted as a place taken');
    assert.deepEqual(await dead(n, other), [], 'another pair saw the dead file');
    assert.equal(await release(n, other, 1), false, 'another pair released a file');
    assert.equal(await release(n, p, 2), false, 'a live file was released by its own pair');
    assert.equal(await release(n, p, 1), true);
    assert.deepEqual(await dead(n, p), []);
    assert.equal(await left(n, p), 4);
    // The door takes the freed place again, the lowest first.
    assert.equal(await attach(n, p, 12), `evidence/${n}/1.png`);
  });

  test('a listed file is never dead, never released, and always counted', async () => {
    const { n, p } = await file();
    const k = await attach(n, p, 10);
    await app.query("SELECT complaint_evidence_complete($1, $2, 1, 10, 'image/png')", [n, p]);
    assert.equal((await db.query('SELECT completed_at IS NOT NULL AS v FROM complaint_evidence WHERE object_path = $1', [k])).rows[0].v, true,
      'CONTROL: the file completed');
    await age(n, 1, 120);
    assert.deepEqual(await dead(n, p), []);
    assert.equal(await release(n, p, 1), false);
    assert.equal(await left(n, p), 4);
  });

  test('handed nothing, each answers nothing and writes nothing', async () => {
    assert.deepEqual((await app.query('SELECT * FROM complaint_evidence_dead(NULL, NULL)')).rows, []);
    assert.equal((await app.query('SELECT complaint_evidence_release(NULL, NULL, NULL) AS n')).rows[0].n, false);
    assert.equal((await app.query('SELECT complaint_evidence_slots_left(NULL, NULL) AS n')).rows[0].n, null);
  });

  test('the grants: the app executes all three, and neither analytics nor the worker does', async () => {
    const { rows } = await db.query(`SELECT f,
        has_function_privilege('mokawlon_app', f, 'EXECUTE') AS app,
        has_function_privilege('mokawlon_ro', f, 'EXECUTE') AS ro,
        has_function_privilege('mokawlon_worker', f, 'EXECUTE') AS worker
      FROM unnest(ARRAY['complaint_evidence_dead(text,text)', 'complaint_evidence_release(text,text,integer)',
                        'complaint_evidence_slots_left(text,text)']) f`);
    assert.deepEqual(rows.map((r) => [r.f, r.app, r.ro, r.worker]), [
      ['complaint_evidence_dead(text,text)', true, false, false],
      ['complaint_evidence_release(text,text,integer)', true, false, false],
      ['complaint_evidence_slots_left(text,text)', true, false, false],
    ]);
  });
});
