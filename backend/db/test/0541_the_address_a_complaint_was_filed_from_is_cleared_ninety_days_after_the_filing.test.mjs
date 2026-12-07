// منصة مقاولون — 0541 (privacy batch R): the address a complaint was filed from is cleared ninety days after the filing; the register's guard lets that one change through, and no other.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 7 Dec 2026: the addresses stored are cleared ninety days after the process they were recorded with. For the register that process is the filing.
// What this file holds:
//   * `complaint_intake_ips_clear` (the worker's): a complaint registered more than ninety days ago loses `intake_ip` and nothing else; a younger one, and one filed with
//     no address, are untouched; a second run changes nothing; it is bounded, the worker's alone, and reads the index built for it;
//   * the GUARD, which is where the rule lives and which refuses everything else: the address cannot be cleared early by anybody, cannot be changed to another, cannot be
//     cleared together with an edit of any other frozen column, cannot be cleared by a session that is not the worker's or the owner's, and the row cannot be deleted.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const TAG = `p541${process.pid}`;
let db, worker, app, ro, seq = 0;
const PAST = "now() - interval '90 days 1 minute'";
const INSIDE = "now() - interval '89 days 23 hours 59 minutes'";

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
// A Saudi mobile in its local spelling, built at run time: no digits of a number sit in this file.
const PHONE = () => `0${5}${String(process.pid % 1000).padStart(3, '0')}${String(++seq).padStart(5, '0')}`;
const addr = () => `203.0.113.${(++seq % 250) + 1}`; // TEST-NET-3 (RFC 5737): an address that belongs to nobody
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
async function cleanup() {
  const mine = `SELECT id FROM complaints WHERE subject LIKE '${TAG}%'`;
  await inEtl(`DELETE FROM complaint_timeline WHERE complaint_id IN (${mine})`);
  await inEtl(`DELETE FROM complaint_evidence WHERE complaint_id IN (${mine})`);
  await inEtl(`DELETE FROM complaints WHERE subject LIKE '${TAG}%'`);
}
/** Files one complaint through the register's own door, with an address, and ages its filing to `registered` (a SQL expression) the way only the loader may. */
async function file({ registered = null, ip = addr() } = {}) {
  const { case_number } = (await db.query(
    `SELECT * FROM complaint_register(p_name := $1, p_phone := $2, p_category := 'ad', p_subject := $3, p_details := $4, p_ip := $5::inet)`,
    ['سعد', PHONE(), `${TAG} intake ${++seq}`, 'الإعلان يعرض شقة بسعر مختلف تمامًا عن السعر الحقيقي عند الاتصال.', ip])).rows[0];
  if (registered) await inEtl(`UPDATE complaints SET registered_at = ${registered} WHERE case_number = $1`, [case_number]);
  return case_number;
}
const WHOLE = `id, reg_year, reg_seq, case_number, case_token, complainant_name, complainant_phone, complainant_email, against_phone, category, subject, details, reference, source,
  registered_at, due_at, status, last_action, resolution_note, closed_at, source_digest`;
const row = async (n) => (await db.query(`SELECT ${WHOLE}, intake_ip::text AS ip, updated_at FROM complaints WHERE case_number = $1`, [n])).rows[0];
const everythingButAddress = ({ ip, updated_at, ...rest }) => rest;
const timelineCount = async (n) => Number((await db.query('SELECT count(*)::int AS n FROM complaint_timeline t JOIN complaints c ON c.id = t.complaint_id WHERE c.case_number = $1', [n])).rows[0].n);
const sweep = async (limit = 500) => Number((await worker.query('SELECT complaint_intake_ips_clear($1) AS n', [limit])).rows[0].n);
async function drain() { for (let i = 0; i < 1000; i++) if ((await sweep()) === 0) return; throw new Error('the sweep never answered 0'); }

before(async () => {
  db = await connect(OWNER_URL); worker = await connect(WORKER_URL); app = await connect(APP_URL); ro = await connect(RO_URL);
  await cleanup();
  await drain(); // an old complaint some other file left goes first, so every count below is about the rows planted here
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await worker?.end(); await app?.end(); await ro?.end(); } });

describe('the sweep: ninety days after the filing the address goes, the complaint stays', () => {
  test('an old complaint loses its address and nothing else; a young one, one with no address, and a fresh one are untouched; a second run changes nothing', async () => {
    const old = await file({ registered: PAST });
    const oldOpenElsewhere = await file({ registered: "now() - interval '400 days'" });
    const young = await file({ registered: INSIDE });
    const fresh = await file();
    const noAddress = await file({ registered: PAST, ip: null });
    const all = [old, oldOpenElsewhere, young, fresh, noAddress];
    const before = Object.fromEntries(await Promise.all(all.map(async (n) => [n, await row(n)])));
    const timelines = Object.fromEntries(await Promise.all(all.map(async (n) => [n, await timelineCount(n)])));
    assert.ok(before[old].ip && before[oldOpenElsewhere].ip && before[young].ip && before[fresh].ip, 'the fixtures carry an address');
    assert.equal(before[noAddress].ip, null);
    assert.equal(await sweep(), 2, 'the sweep did not clear exactly the two complaints filed more than ninety days ago');
    const after = Object.fromEntries(await Promise.all(all.map(async (n) => [n, await row(n)])));
    for (const n of all) assert.deepEqual(everythingButAddress(after[n]), everythingButAddress(before[n]), 'a complaint changed in something other than its address');
    assert.equal(after[old].ip, null, 'an address from ninety days ago was kept');
    assert.equal(after[oldOpenElsewhere].ip, null);
    assert.equal(after[young].ip, before[young].ip, 'an address inside its ninety days was cleared');
    assert.equal(after[fresh].ip, before[fresh].ip);
    assert.equal(after[noAddress].ip, null);
    for (const n of all) assert.equal(await timelineCount(n), timelines[n], 'the timeline was touched');
    // The digest the register proves a filing with does not cover the address, so every proof is as good as it was.
    assert.deepEqual(all.map((n) => after[n].source_digest.toString('hex')), all.map((n) => before[n].source_digest.toString('hex')));
    assert.equal(await sweep(), 0, 'a second run found something to do');
    assert.deepEqual(await row(old), after[old]);
  });

  test('it handles at most the batch it is given, a hundred thousand is clamped to 500, and it runs out', async () => {
    for (let i = 0; i < 7; i++) await file({ registered: PAST });
    assert.deepEqual([await sweep(3), await sweep(3), await sweep(3), await sweep(3)], [3, 3, 1, 0], 'seven due complaints in batches of three should answer 3, 3, 1, 0');
    // The ceiling: 510 due rows cleared by hand-planting is too slow through the door, so plant them in one statement (the loader's way) and ask for far more than 500.
    await inEtl(`INSERT INTO complaints (reg_year, reg_seq, case_token, complainant_name, complainant_phone, category, subject, details, source, registered_at, due_at, intake_ip, source_digest)
      SELECT 2000, 900000 + g, translate(lpad(g::text, 4, '0'), '01', 'AB'), 'سعد', '+999' || lpad(g::text, 8, '0'), 'ad', '${TAG} bulk ' || g, repeat('x', 30), 'web', ${PAST}, now(), '203.0.113.9'::inet, sha256(g::text::bytea)
        FROM generate_series(1, 510) g`);
    assert.equal(await sweep(100000), 500, 'a caller asking for a hundred thousand handled more (or fewer) than the 500 ceiling');
    assert.equal(await sweep(100000), 10);
    assert.equal(await sweep(100000), 0);
  });

  test('it skips a complaint somebody else holds instead of waiting for it', async () => {
    for (let i = 0; i < 3; i++) await file({ registered: PAST });
    const holder = await connect(OWNER_URL);
    try {
      await holder.query('BEGIN');
      assert.equal((await holder.query("SELECT 1 FROM complaints WHERE intake_ip IS NOT NULL AND registered_at < now() - interval '90 days' FOR UPDATE")).rowCount, 3, 'the holder did not lock the three due rows');
      await worker.query("SET lock_timeout = '1500ms'");
      try { assert.equal(await sweep(), 0, 'a sweep handled a complaint another transaction held'); } finally { await worker.query('RESET lock_timeout'); }
      await holder.query('COMMIT');
      assert.equal(await sweep(), 3, 'the rows were not left for the next round');
    } finally { await holder.query('ROLLBACK').catch(() => {}); await holder.end(); }
  });

  test('it refuses no batch size and a batch of nothing, and it is the worker\'s alone: not the application, not analytics, not PUBLIC', async () => {
    for (const bad of ['NULL', '0', '-3']) await assert.rejects(() => worker.query(`SELECT complaint_intake_ips_clear(${bad})`), (e) => e.code === '22023', bad);
    const { rows: [p] } = await db.query(
      `SELECT has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker, has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, p.prosecdef AS definer, p.prosrc ~ 'app_is_system' AS checks,
              EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0) AS public
         FROM pg_proc p WHERE p.oid = 'complaint_intake_ips_clear(integer)'::regprocedure`);
    assert.deepEqual(p, { worker: true, app: false, ro: false, definer: true, checks: true, public: false });
    await assert.rejects(() => app.query('SELECT complaint_intake_ips_clear(10)'), (e) => e.code === '42501');
    await assert.rejects(() => ro.query('SELECT complaint_intake_ips_clear(10)'), (e) => e.code === '42501');
  });

  test('its predicate is the one its index was built for, so a round with nothing to do is one probe', async () => {
    const { rows: [{ prosrc }] } = await db.query("SELECT prosrc FROM pg_proc WHERE oid = 'complaint_intake_ips_clear(integer)'::regprocedure");
    assert.ok(prosrc.includes('c.registered_at < now() - identity_record_retention()') && prosrc.includes('c.intake_ip IS NOT NULL'), 'the sweep\'s predicate has drifted from the one this test plans');
    await db.query('SET enable_seqscan = off'); await db.query('SET enable_bitmapscan = off');
    try {
      const plan = (await db.query(`EXPLAIN SELECT c.id FROM complaints c WHERE c.intake_ip IS NOT NULL AND c.registered_at < now() - identity_record_retention()
                                    ORDER BY c.registered_at, c.id LIMIT 500`)).rows.map((r) => r['QUERY PLAN']).join('\n');
      assert.match(plan, /Index (Only )?Scan using complaints_intake_ip_sweep\b/, plan);
      // The range must be the index's own condition, and nothing sorts: an index on a wrong key would be scanned whole with the range as a filter.
      assert.match(plan, /Index Cond: \(.*registered_at < \(now\(\) - '90 days'::interval\)\)/, plan);
      assert.doesNotMatch(plan, /\bSort\b/, plan);
    } finally { await db.query('RESET enable_seqscan'); await db.query('RESET enable_bitmapscan'); }
  });
});

describe('the guard: the register lets ONE change through, and refuses the rest', () => {
  const refused = (e) => e.code === '42501';
  test('the address of an old complaint may be cleared by the owner or the worker, once, and that is all', async () => {
    const n = await file({ registered: PAST });
    await db.query('UPDATE complaints SET intake_ip = NULL WHERE case_number = $1', [n]);
    assert.equal((await row(n)).ip, null);
  });

  test('NOT EARLY: a complaint inside its ninety days keeps its address against everybody, the owner included', async () => {
    const n = await file({ registered: INSIDE });
    await assert.rejects(() => db.query('UPDATE complaints SET intake_ip = NULL WHERE case_number = $1', [n]), refused, 'a recent complaint\'s address was cleared');
    assert.ok((await row(n)).ip);
    const fresh = await file();
    await assert.rejects(() => db.query('UPDATE complaints SET intake_ip = NULL WHERE case_number = $1', [fresh]), refused);
  });

  test('NEVER CHANGED: an address is cleared or it stays; another address over it is refused, old complaint or not', async () => {
    const n = await file({ registered: PAST });
    const was = (await row(n)).ip;
    await assert.rejects(() => db.query("UPDATE complaints SET intake_ip = '10.0.0.1'::inet WHERE case_number = $1", [n]), refused);
    assert.equal((await row(n)).ip, was);
  });

  test('NOTHING BESIDE IT: clearing the address in the same statement as an edit of any other frozen column is refused whole', async () => {
    const n = await file({ registered: PAST });
    const before = await row(n);
    for (const set of ["subject = 'x edited'", "details = 'x'", "complainant_name = 'x'", "category = 'other'", "source = 'app'", "registered_at = now()"]) {
      await assert.rejects(() => db.query(`UPDATE complaints SET intake_ip = NULL, ${set} WHERE case_number = $1`, [n]), refused, `cleared together with ${set}`);
    }
    assert.deepEqual(await row(n), before, 'a refused statement left a trace');
  });

  test('NOT BY THE APPLICATION: a session that is neither the worker nor the owner cannot clear it, even through a definer that tries', async () => {
    const n = await file({ registered: PAST });
    // The application role has no UPDATE on the register (0130), and its definers never write this column. The one way to ask the guard is a definer that DOES: here a probe
    // that is dropped at once. It runs as the owner (current_user), and the guard reads session_user, which is the application's login.
    assert.equal((await db.query("SELECT has_table_privilege('mokawlon_app', 'complaints', 'UPDATE') AS u")).rows[0].u, false);
    await db.query(`CREATE FUNCTION probe_${TAG}(p text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$ UPDATE complaints SET intake_ip = NULL WHERE case_number = p $$`);
    try {
      await db.query(`GRANT EXECUTE ON FUNCTION probe_${TAG}(text) TO mokawlon_app`);
      await assert.rejects(() => app.query(`SELECT probe_${TAG}($1)`, [n]), refused, 'the application cleared an address through a definer');
      assert.ok((await row(n)).ip);
      await db.query(`SELECT probe_${TAG}($1)`, [n]); // the same call from the owner's own login is the policy
      assert.equal((await row(n)).ip, null);
    } finally { await db.query(`DROP FUNCTION IF EXISTS probe_${TAG}(text)`); }
  });

  test('and nothing else about the register moved: a row is still never deleted, and an edit of any other column is still refused', async () => {
    const n = await file({ registered: PAST });
    await assert.rejects(() => db.query('DELETE FROM complaints WHERE case_number = $1', [n]), refused);
    await assert.rejects(() => db.query("UPDATE complaints SET subject = 'x edited' WHERE case_number = $1", [n]), refused);
    assert.ok(await row(n));
  });
});
