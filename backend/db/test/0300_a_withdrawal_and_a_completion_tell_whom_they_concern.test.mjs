// منصة مقاولون — 0300: a withdrawal tells the applicants, a completion tells the hire (H4h-2).
// Who is told and who is not, what each refusal is, the ETL's silence, the order core relies on
// (tell, then withdraw), the once-for-ever of a completion notice and the index it reads, and the
// doors' grants.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  customer: '+966552160007', stranger: '+966552160008', pending: '+966552160009',
  hired: '+966552160010', withdrawn: '+966552160011', rejected: '+966552160012',
};
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
const GONE_TITLE = 'تم حذف الطلب';
const GONE_BODY = 'تم حذف الطلب الذي قدّمت عليه من قبل سالم';   // 0521: his FIRST name, no verb for it
const DONE_TITLE = 'تم إنجاز المشروع';
const DONE_BODY = 'تأكيد من سالم لإنجاز المشروع الذي عملت عليه، وأضيف إلى أعمالك المنجزة';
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

/** Runs `fn` on the APP ROLE's connection, acting for `who`, in one transaction. */
const asApp = async (who, fn) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await fn(app); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const call = (who, sql, params) => asApp(who, (c) => c.query(sql, params));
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
const tellGone = async (who, p) =>
  (await call(who, 'SELECT request_withdraw_tells_applicants($1) AS told', [p])).rows[0].told;
const tellDone = async (who, p) =>
  (await call(who, 'SELECT request_complete_tells_contractor($1) AS told', [p])).rows[0].told;

/** A project of the customer's, with a quote in each state: pending, approved (the hire), withdrawn, rejected. */
const project = async ({ status = 'open' } = {}) => {
  const p = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, completed_at)
     VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', $3::request_status, $4,
             now(), CASE WHEN $3::request_status = 'completed' THEN now() END) RETURNING id`,
    [id.customer, `tell-${process.pid}-${++seq}`, status, cityId])).rows[0].id;
  // Filed as the ETL files them: the gate files a quote pending on an open project only, and the
  // approval trigger fires on UPDATE, not here.
  for (const [who, st] of [['pending', 'pending'], ['hired', 'approved'], ['withdrawn', 'withdrawn'], ['rejected', 'rejected']]) {
    await asEtl(
      `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at, withdrawn_at)
       VALUES ($1, $2, 'عرض', 1000, $3::application_status,
               CASE WHEN $3 IN ('approved', 'rejected') THEN now() END, CASE WHEN $3 = 'withdrawn' THEN now() END)`,
      [p, id[who], st]);
  }
  return p;
};
/** The hire as an engagement — live for `hired`, and a cancelled one for `withdrawn`, which must not be told. */
const engage = async (p) => {
  await db.query('INSERT INTO engagements (request_id, customer_id, contractor_id) VALUES ($1, $2, $3)', [p, id.customer, id.hired]);
  await db.query(
    'INSERT INTO engagements (request_id, customer_id, contractor_id, cancelled_at, cancelled_by) VALUES ($1, $2, $3, now(), $2)',
    [p, id.customer, id.withdrawn]);
};
const notices = async (title) => (await db.query(
  `SELECT a.phone, n.body, n.actor_id, n.by_system, n.target_type::text AS target_type, n.target_id
     FROM notifications n JOIN accounts a ON a.id = n.account_id
    WHERE a.phone = ANY($1) AND n.type = 'requestUpdate' AND n.title = $2 ORDER BY a.phone, n.created_at`,
  [Object.values(PH), title])).rows;
const fresh = () => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(id)]);

describe('0300 a withdrawal tells the applicants', () => {
  test('the pending quote and the hire are told, by the customer\'s name, pointing at nothing; the withdrawn, the rejected and the customer are not', async () => {
    await fresh();
    const p = await project();
    assert.equal(await tellGone(id.customer, p), 2, 'the door did not say two were told');
    const rows = await notices(GONE_TITLE);
    assert.deepEqual(rows.map((r) => r.phone), [PH.pending, PH.hired].sort());
    for (const r of rows) {
      assert.deepEqual([r.body, r.actor_id, r.by_system, r.target_type, r.target_id], [GONE_BODY, id.customer, false, null, null], r.phone);
    }
  });

  test('THE ORDER CORE RELIES ON: told, then withdrawn, in one transaction — and the second time both are refused, so nobody is told twice', async () => {
    await fresh();
    const p = await project();
    const first = await asApp(id.customer, async (c) => {
      const told = (await c.query('SELECT request_withdraw_tells_applicants($1) AS n', [p])).rows[0].n;
      const out = (await c.query('SELECT request_withdraw($1) AS o', [p])).rows[0].o;
      return [told, out];
    });
    assert.deepEqual(first, [2, 'withdrawn']);
    assert.ok((await db.query('SELECT deleted_at FROM requests WHERE id = $1', [p])).rows[0].deleted_at);
    assert.deepEqual(await refusalOf(() => tellGone(id.customer, p)), { code: '23503', constraint: 'request_is_yours' },
      'a withdrawn project was announced as withdrawn again');
    assert.equal((await notices(GONE_TITLE)).length, 2);
  });

  test('a stranger and no project are ONE refusal; a project unnamed is another; the ETL tells nobody', async () => {
    await fresh();
    const p = await project();
    assert.deepEqual(await refusalOf(() => tellGone(id.stranger, p)), { code: '23503', constraint: 'request_is_yours' }, 'a stranger');
    assert.deepEqual(await refusalOf(() => tellGone(id.customer, NOWHERE)), { code: '23503', constraint: 'request_is_yours' }, 'no such project');
    assert.deepEqual(await refusalOf(() => tellGone(id.customer, null)), { code: '22023', constraint: 'request_required' });
    assert.equal((await asEtl('SELECT request_withdraw_tells_applicants($1) AS n', [p])).rows[0].n, 0, 'the ETL told somebody');
    assert.equal((await notices(GONE_TITLE)).length, 0, 'a refusal or the ETL told somebody');
  });
});

describe('0300 a completion tells the hire', () => {
  test('only a completed project is announced as completed', async () => {
    await fresh();
    const p = await project({ status: 'inProgress' });
    await engage(p);
    assert.deepEqual(await refusalOf(() => tellDone(id.customer, p)), { code: '23514', constraint: 'request_completed' });
    assert.equal((await notices(DONE_TITLE)).length, 0);
  });

  test('the live hire is told once, pointing at the project — never the cancelled one, never the customer, and never twice, however late the second call', async () => {
    await fresh();
    const p = await project({ status: 'completed' });
    await engage(p);
    assert.equal(await tellDone(id.customer, p), 1);
    const rows = await notices(DONE_TITLE);
    assert.deepEqual(rows.map((r) => r.phone), [PH.hired]);
    assert.deepEqual([rows[0].body, rows[0].actor_id, rows[0].by_system, rows[0].target_type, rows[0].target_id],
      [DONE_BODY, id.customer, false, 'request', p]);
    assert.equal(await tellDone(id.customer, p), 0, 'a second call told the hire again');
    await db.query("UPDATE notifications SET created_at = now() - interval '30 days' WHERE target_id = $1", [p]);
    assert.equal(await tellDone(id.customer, p), 0, 'a month later, the completion was announced again');
    assert.equal((await notices(DONE_TITLE)).length, 1);
  });

  test('a stranger and no project are ONE refusal; a project unnamed is another; the ETL tells nobody', async () => {
    await fresh();
    const p = await project({ status: 'completed' });
    await engage(p);
    assert.deepEqual(await refusalOf(() => tellDone(id.stranger, p)), { code: '23503', constraint: 'request_is_yours' }, 'a stranger');
    assert.deepEqual(await refusalOf(() => tellDone(id.customer, NOWHERE)), { code: '23503', constraint: 'request_is_yours' }, 'no such project');
    assert.deepEqual(await refusalOf(() => tellDone(id.customer, null)), { code: '22023', constraint: 'request_required' });
    assert.equal((await asEtl('SELECT request_complete_tells_contractor($1) AS n', [p])).rows[0].n, 0, 'the ETL told somebody');
    assert.equal((await notices(DONE_TITLE)).length, 0, 'a refusal or the ETL told somebody');
  });

  test('"told already" reads this contractor\'s notices about THIS project — not their inbox, and not their other projects', async () => {
    await fresh();
    const p = await project({ status: 'completed' });
    await engage(p);
    // NON-DEGENERATE, IN BOTH DIRECTIONS (0298, 0299): three thousand ordinary notices the partial
    // index leaves out — that proves the predicate — and three hundred requestUpdate notices of
    // OTHER projects, which the index HOLDS under other target ids — that proves the target is
    // what bounds the read.
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, created_at)
       SELECT $1, 'newMessage', 'رسالة', 'نص', now() - (g || ' minutes')::interval FROM generate_series(1, 3000) g`, [id.hired]);
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, created_at)
       SELECT $1, 'requestUpdate', $2, 'نص', 'request', gen_random_uuid(), $3, now() - (g || ' minutes')::interval
         FROM generate_series(1, 300) g`, [id.hired, DONE_TITLE, id.customer]);
    await db.query('ANALYZE notifications');
    // POSITIVE CONTROL: the index really holds the other projects' notices before the plan is read.
    assert.equal((await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND type = 'requestUpdate' AND NOT by_system`,
      [id.hired])).rows[0].n, 300);
    // THE INDEX'S SHAPE, not its name (H4b-1): 0300's, with the title in the key.
    const { rows: [{ indexdef }] } = await db.query(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'notifications_request_told'");
    assert.match(indexdef, /\(account_id, target_id, title, created_at\) WHERE \(\(type = 'requestUpdate'::notification_type\) AND \(NOT by_system\)\)/,
      `notifications_request_told is not the shape the check reads: ${indexdef}`);
    // The check's own predicate, as the definer runs it — the owner, so no policy in the way.
    const plan = (await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
       SELECT 1 FROM notifications n
        WHERE n.account_id = $1 AND n.target_id = $2 AND n.type = 'requestUpdate' AND NOT n.by_system
          AND n.title = $3`, [id.hired, p, DONE_TITLE])).rows[0]['QUERY PLAN'][0].Plan;
    const nodes = []; (function walk(x) { nodes.push(x); (x.Plans ?? []).forEach(walk); })(plan);
    const scan = nodes.find((x) => x['Relation Name'] === 'notifications');
    // The index node whatever shape the plan takes — an Index Scan carries its relation and its
    // index, a bitmap plan splits them over two nodes — and NO node filters anything away.
    const probe = nodes.find((x) => x['Index Name'] !== undefined);
    assert.equal(probe?.['Index Name'], 'notifications_request_told', `the check read notifications by ${nodes.map((x) => x['Node Type']).join(' > ')}`);
    assert.equal(scan['Actual Rows'], 0);
    for (const x of nodes) assert.equal(x['Rows Removed by Filter'] ?? 0, 0,
      'the check examined other projects\' notices the index should have kept it from');
    // And on that inbox the door still tells the hire: other projects' notices are not "already".
    assert.equal(await tellDone(id.customer, p), 1);
    await fresh();
  });
});

describe('0300 the "told already" index carries the title', () => {
  test('the edit\'s check reads none of the open/close notices on the same applicant and project, however many (rev, B2)', async () => {
    await fresh();
    const p = await project();
    // The customer closes and reopens 200 times inside the quarter hour: `request_set_open`'s
    // notices exactly as 0264 writes them — same type, same target, by_system false, other titles.
    // 0299's index held them under the same (account, target) and the check threw each one away.
    await db.query(
      `INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, created_at)
       SELECT $1, 'requestUpdate', CASE WHEN g % 2 = 0 THEN 'تم إغلاق الطلب' ELSE 'تم إعادة فتح الطلب' END, 'نص',
              'request', $2, $3, now() - (g || ' seconds')::interval
         FROM generate_series(1, 200) g`, [id.pending, p, id.customer]);
    await db.query('ANALYZE notifications');
    // POSITIVE CONTROL: all 200 sit inside the quarter hour, on this applicant and this project.
    assert.equal((await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND target_id = $2 AND type = 'requestUpdate'
          AND NOT by_system AND created_at > now() - interval '15 minutes'`, [id.pending, p])).rows[0].n, 200);
    const plan = (await db.query(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
       SELECT 1 FROM notifications n
        WHERE n.account_id = $1 AND n.target_id = $2 AND n.type = 'requestUpdate' AND NOT n.by_system
          AND n.title = 'تم تعديل تفاصيل الطلب' AND n.created_at > now() - interval '15 minutes'`, [id.pending, p])).rows[0]['QUERY PLAN'][0].Plan;
    const nodes = []; (function walk(x) { nodes.push(x); (x.Plans ?? []).forEach(walk); })(plan);
    const probe = nodes.find((x) => x['Index Name'] !== undefined);
    assert.equal(probe?.['Index Name'], 'notifications_request_told', `the check read notifications by ${nodes.map((x) => x['Node Type']).join(' > ')}`);
    assert.equal(nodes.find((x) => x['Relation Name'] === 'notifications')['Actual Rows'], 0);
    for (const x of nodes) {
      assert.equal(x['Rows Removed by Filter'] ?? 0, 0, `${x['Node Type']} fetched open/close notices and threw them away — the title is not in the key`);
    }
    // And the edit's door still tells: two hundred toggles are not an edit notice.
    assert.equal((await asBody(id.customer, 'SELECT request_edit_tells_applicants($1) AS n', [p])).rows[0].n, 2);
    await fresh();
  });
});

describe('0300 the doors themselves', () => {
  test('every refusal is named and none is a real constraint; each door is a definer with its path pinned, and the app\'s alone', async () => {
    const counts = (await db.query(
      `SELECT proname, count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises,
              count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE proname IN ('request_withdraw_tells_applicants', 'request_complete_tells_contractor')
        GROUP BY 1 ORDER BY 1`)).rows.map((r) => [r.proname, Number(r.raises), Number(r.named)]);
    assert.deepEqual(counts, [['request_complete_tells_contractor', 3, 3], ['request_withdraw_tells_applicants', 2, 2]]);
    for (const name of ['request_required', 'request_is_yours', 'request_completed']) {
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0,
        `${name} collides with a real constraint`);
    }
    for (const sig of ['request_withdraw_tells_applicants(uuid)', 'request_complete_tells_contractor(uuid)']) {
      const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app,
        has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
      assert.deepEqual(g, { app: true, worker: false, ro: false }, sig);
      const { rows: [{ prosecdef, config }] } = await db.query(
        'SELECT prosecdef, proconfig::text AS config FROM pg_proc WHERE oid = $1::regprocedure', [sig]);
      assert.deepEqual([prosecdef, config], [true, '{search_path=public}'], sig);
    }
  });

  test('neither body of the doors 0256 made was touched: the withdrawal family and the completion stay as pinned', async () => {
    // The point of two new doors rather than two edits (0300's header). A migration that "fixed"
    // this by editing either body would show here before the family pin or 0256's own diff did.
    const body = async (sig) => (await db.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [sig])).rows[0].prosrc;
    for (const sig of ['request_withdraw(uuid)', 'request_complete(uuid,text)']) {
      assert.doesNotMatch(await body(sig), /notifications/, `${sig} writes notices itself — a second teller beside 0300's door`);
    }
  });
});
