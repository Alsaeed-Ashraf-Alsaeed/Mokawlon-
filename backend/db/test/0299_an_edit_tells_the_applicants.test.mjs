// منصة مقاولون — 0299: an edit tells the applicants (H4g-1c). Who is told and who is not, the
// quarter hour one notice stands for, the refusals that are one answer, the ETL's silence, the
// door's grants, and the index the "told already" check reads.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  customer: '+966552160001', stranger: '+966552160002', pending: '+966552160003',
  hired: '+966552160004', withdrawn: '+966552160005', rejected: '+966552160006',
};
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const TITLE = 'تم تعديل تفاصيل الطلب';
const BODY = 'عدّل سالم العتيبي تفاصيل الطلب الذي قدّمت عليه، راجع العرض الذي أرسلته';
let db, app, cityId;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, who === 'customer' ? 'سالم العتيبي' : `مقاول ${who}`])).rows[0].id;
    if (!['customer', 'stranger'].includes(who)) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Runs `sql` as the APP ROLE acting for `who` — the connection a door is reached from. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** 0511 (L4): request_resubmit and request_edit_tells_applicants have no caller, and EXECUTE is revoked from every app-facing role. What these tests hold is
 *  the BODY, so it is called as the owner role (the definer runs as its owner either way), with the session settings the API gives a request. */
const asBody = async (who, sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => {
  try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
};
const tell = async (who, project) =>
  (await asBody(who, 'SELECT request_edit_tells_applicants($1) AS told', [project])).rows[0].told;

/** An open project of the customer's with a quote in each state: pending, approved (the hire), withdrawn, rejected. */
const project = async ({ customer = id.customer } = {}) => {
  const p = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at)
     VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'open', $3, now()) RETURNING id`,
    [customer, `edit-${process.pid}-${++seq}`, cityId])).rows[0].id;
  // Filed as the ETL files them: a quote is born pending through the gate, and the states
  // beside pending are the load's to write — the approval trigger fires on UPDATE, not here.
  for (const [who, status] of [['pending', 'pending'], ['hired', 'approved'], ['withdrawn', 'withdrawn'], ['rejected', 'rejected']]) {
    await asEtl(
      `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
       VALUES ($1, $2, 'عرض', 1000, $3::application_status,
               CASE WHEN $3 IN ('approved', 'rejected') THEN now() END, CASE WHEN $3 = 'withdrawn' THEN now() END)`,
      [p, id[who], status]);
  }
  return p;
};
const told = async (project) => (await db.query(
  `SELECT a.phone, n.title, n.body, n.actor_id, n.by_system, n.target_type::text AS target_type
     FROM notifications n JOIN accounts a ON a.id = n.account_id
    WHERE n.target_id = $1 AND n.type = 'requestUpdate' ORDER BY a.phone`, [project])).rows;
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);

describe('0299 an edit tells the applicants', () => {
  test('the pending quote and the hire are told once each, by the customer\'s name, pointing at the project; the withdrawn, the rejected and the customer are not', async () => {
    const p = await project();
    assert.equal(await tell(id.customer, p), 2, 'the door did not say two were told');
    const rows = await told(p);
    assert.deepEqual(rows.map((r) => r.phone), [PH.pending, PH.hired].sort());
    for (const r of rows) {
      assert.deepEqual([r.title, r.body, r.actor_id, r.by_system, r.target_type], [TITLE, BODY, id.customer, false, 'request'], r.phone);
    }
  });

  test('within the quarter hour a second save is the same edit — nobody is told again; past it, they are', async () => {
    const p = await project();
    assert.equal(await tell(id.customer, p), 2);
    assert.equal(await tell(id.customer, p), 0, 'a second save within the quarter hour told somebody');
    assert.equal((await told(p)).length, 2);
    await db.query("UPDATE notifications SET created_at = now() - interval '16 minutes' WHERE target_id = $1", [p]);
    assert.equal(await tell(id.customer, p), 2, 'past the quarter hour, an edit told nobody');
    assert.equal((await told(p)).length, 4);
  });

  test('a stranger, a withdrawn project and no project are ONE refusal; a project unnamed is another; the ETL tells nobody', async () => {
    const p = await project();
    assert.deepEqual(await refusalOf(() => tell(id.stranger, p)), { code: '23503', constraint: 'request_is_yours' }, 'a stranger');
    assert.deepEqual(await refusalOf(() => tell(id.customer, NOWHERE)), { code: '23503', constraint: 'request_is_yours' }, 'no such project');
    const gone = await project(); await db.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
    assert.deepEqual(await refusalOf(() => tell(id.customer, gone)), { code: '23503', constraint: 'request_is_yours' }, 'a withdrawn project');
    assert.deepEqual(await refusalOf(() => tell(id.customer, null)), { code: '22023', constraint: 'request_required' });
    assert.equal((await asEtl('SELECT request_edit_tells_applicants($1) AS told', [p])).rows[0].told, 0, 'the ETL told somebody');
    assert.equal((await told(p)).length + (await told(gone)).length, 0, 'a refusal or the ETL told somebody');
  });

  test('every refusal is named and none is a real constraint; the door is a definer with its path pinned, and the app\'s alone', async () => {
    const { rows: [r] } = await db.query(
      `SELECT count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE proname = 'request_edit_tells_applicants'`);
    assert.deepEqual([Number(r.raises), Number(r.named)], [2, 2]);
    for (const name of ['request_required', 'request_is_yours']) {
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, `${name} collides with a real constraint`);
    }
    const sig = 'request_edit_tells_applicants(uuid)';
    const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
    // 0511 (L4): no caller any more, so no app-facing role may execute it; the owner role (these tests) still can.
    assert.deepEqual(g, { app: false, worker: false, ro: false });
    assert.equal((await refusalOf(() => asApp(id.customer, 'SELECT request_edit_tells_applicants($1)', [NOWHERE]))).code, '42501', 'the app role was not refused by Postgres');
    const { rows: [{ prosecdef, config }] } = await db.query(
      "SELECT prosecdef, proconfig::text AS config FROM pg_proc WHERE proname = 'request_edit_tells_applicants'");
    assert.deepEqual([prosecdef, config], [true, '{search_path=public}']);
  });

  test('"told already" reads the applicant\'s few RECENT edit notices — not their whole inbox, and not a month of old ones', async () => {
    await fresh();
    const p = await project();
    // NON-DEGENERATE, IN BOTH DIRECTIONS (0298's fixture): three thousand ordinary notices the
    // partial index leaves out — that proves the predicate — and three hundred OLD edit notices
    // of this very project, sixteen minutes and older, which the index HOLDS — that proves the
    // created_at range is what bounds the read.
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, created_at)
       SELECT $1, 'newMessage', 'رسالة', 'نص', now() - (g || ' minutes')::interval FROM generate_series(1, 3000) g`, [id.pending]);
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, created_at)
       SELECT $1, 'requestUpdate', $2, 'نص', 'request', $3, $4, now() - interval '16 minutes' - (g || ' minutes')::interval
         FROM generate_series(1, 300) g`, [id.pending, TITLE, p, id.customer]);
    await db.query('ANALYZE notifications');
    // POSITIVE CONTROL: the index really holds the old ones before the plan is read.
    assert.equal((await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND target_id = $2 AND type = 'requestUpdate' AND NOT by_system`,
      [id.pending, p])).rows[0].n, 300);
    // THE INDEX'S SHAPE, not its name (H4b-1).
    const { rows: [{ indexdef }] } = await db.query(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'notifications_request_told'");
    assert.match(indexdef, /\(account_id, target_id, title, created_at\) WHERE \(\(type = 'requestUpdate'::notification_type\) AND \(NOT by_system\)\)/,
      `notifications_request_told is not the shape the check reads: ${indexdef}`);
    // The check's own predicate, as the definer runs it — the owner, so no policy in the way.
    const plan = (await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
       SELECT 1 FROM notifications n
        WHERE n.account_id = $1 AND n.target_id = $2 AND n.type = 'requestUpdate' AND NOT n.by_system
          AND n.title = $3 AND n.created_at > now() - interval '15 minutes'`, [id.pending, p, TITLE])).rows[0]['QUERY PLAN'][0].Plan;
    const nodes = []; (function walk(x) { nodes.push(x); (x.Plans ?? []).forEach(walk); })(plan);
    const scan = nodes.find((x) => x['Relation Name'] === 'notifications');
    // The index node whatever shape the plan takes — an Index Scan carries its relation and its
    // index, a bitmap plan splits them over two nodes — and NO node filters anything away.
    const probe = nodes.find((x) => x['Index Name'] !== undefined);
    assert.equal(probe?.['Index Name'], 'notifications_request_told', `the check read notifications by ${nodes.map((x) => x['Node Type']).join(' > ')}`);
    assert.equal(scan['Actual Rows'], 0);
    for (const x of nodes) assert.equal(x['Rows Removed by Filter'] ?? 0, 0,
      'the check examined old notices the index should have kept it from — the range is not in the index');
    // And on that inbox the door still tells the applicant: three hundred old notices are not "already".
    assert.equal(await tell(id.customer, p), 2);
    await fresh();
  });
});
