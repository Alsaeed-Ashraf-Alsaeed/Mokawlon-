// منصة مقاولون — 0317: the projects board gains a closed tab (the owner, 29 September 2026).
//
// `request_shown` is every project a visitor may open — open, closed, under way, finished — and
// never a pending, rejected or deleted one; a deleted or suspended customer's project is nobody's
// but its customer's. The closed tab reads it for the three closed states, so `published_at`, its
// sort key, is promised for `closed` too. Every read is made AS THE ROLE THAT READS IT (the app
// login, the reporting login), connected as that role and asserted to be it: the view runs as its
// caller, and a test connected as the owner would see everything whatever the view did.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { customer: '+966552160200', gone: '+966552160201', browser: '+966552160202' };
let db, app, ro, cityId;
const id = {};
const project = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await ro.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await ro.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_ro');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, `حساب ${who}`])).rows[0].id;
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
  // One project in each state, written as the ETL writes history (the doors that move a project
  // between states have their own tests). Each published state carries its publication time.
  for (const status of ['open', 'closed', 'inProgress', 'completed', 'pending', 'rejected']) {
    project[status] = await make(id.customer, status);
  }
  project.deleted = await make(id.customer, 'closed', true);
  project.goneCustomers = await make(id.gone, 'closed');
});

async function make(customer, status, deleted = false) {
  const published = !['pending', 'rejected'].includes(status);
  return etl(async () => (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, reviewed_at, completed_at, deleted_at)
     VALUES ($1, $2, 'مشروع للاختبار', $3::request_status, $4, ${published ? 'now()' : 'NULL'},
             ${status === 'pending' ? 'NULL' : 'now()'}, ${status === 'completed' ? 'now()' : 'NULL'},
             ${deleted ? 'now()' : 'NULL'}) RETURNING id`,
    [customer, `shown-${process.pid}-${++seq}`, status, cityId])).rows[0].id);
}

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await etl(() => db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)])); }
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await ro?.end(); });

/** One statement on the app login, as `who` (an account id) or as nobody. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    if (who) await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const shownTo = async (who, ids) => (await asApp(who,
  'SELECT id, status::text AS status FROM request_shown WHERE id = ANY($1::uuid[]) ORDER BY status::text', [ids]))
  .map((r) => [r.id, r.status]);

describe('0317 the board gains a closed tab', () => {
  test('THE SHOWN VIEW holds every project a visitor may open — open, closed, under way, finished — and never a pending, rejected or deleted one, for a guest, a signed-in stranger and the reporting login alike', async () => {
    const all = Object.values(project);
    const want = [[project.closed, 'closed'], [project.completed, 'completed'], [project.inProgress, 'inProgress'], [project.open, 'open']];
    // The gone customer's project is in this set too, and is shown while its customer is live.
    const wantAll = [...want, [project.goneCustomers, 'closed']].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
    const norm = (rows) => rows.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
    assert.deepEqual(norm(await shownTo(null, all)), wantAll, 'a guest');
    assert.deepEqual(norm(await shownTo(id.browser, all)), wantAll, 'a signed-in stranger');
    const viaRo = (await ro.query('SELECT id, status::text AS status FROM request_shown WHERE id = ANY($1::uuid[])', [all])).rows.map((r) => [r.id, r.status]);
    assert.deepEqual(norm(viaRo), wantAll, 'the reporting login');
    // And its own customer — the one reader the row policy shows a pending, rejected or deleted
    // project to (its own arm) — is shown the same four states and no more: the VIEW keeps the rest
    // out, not the policy (their own are D10's). Strangers alone could not tell the two apart.
    const theirs = all.filter((p) => p !== project.goneCustomers);
    assert.deepEqual(norm(await shownTo(id.customer, theirs)), norm([...want]), 'its own customer');
    assert.equal((await asApp(id.customer, 'SELECT count(*)::int AS n FROM requests WHERE id = ANY($1::uuid[])', [theirs]))[0].n, theirs.length,
      'the CONTROL: the row policy does show the customer all seven of their own');
    // And the open board is unchanged: the open project alone.
    assert.deepEqual((await asApp(null, 'SELECT id FROM request_board WHERE id = ANY($1::uuid[])', [all])).map((r) => r.id), [project.open]);
  });

  // Its own customer too, since 0340: the row policy's own arm still admits the row, and the view leaves it out, whoever
  // reads it (a deleted or suspended caller is refused before any read in any case, withActor 0221). Until 0340 this read
  // its own customer the project through the own arm.
  test('A DELETED CUSTOMER\'S project is nobody\'s to open, its customer\'s included — and everyone\'s again when the account is live', async () => {
    await etl(() => db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [id.gone]));
    assert.equal((await db.query('SELECT owner_visible FROM requests WHERE id = $1', [project.goneCustomers])).rows[0].owner_visible, false,
      'the CONTROL: the account\'s state reached the stored flag the row policy reads');
    assert.deepEqual(await shownTo(null, [project.goneCustomers]), [], 'a guest is shown a gone customer\'s project');
    assert.deepEqual(await shownTo(id.browser, [project.goneCustomers]), [], 'a stranger is shown it');
    assert.equal((await asApp(id.gone, 'SELECT count(*)::int AS n FROM requests WHERE id = $1', [project.goneCustomers]))[0].n, 1,
      'the CONTROL: the row policy\'s own arm still admits the row to its customer, so the view is what leaves it out');
    assert.deepEqual(await shownTo(id.gone, [project.goneCustomers]), [], 'its own customer is shown it');
    await etl(() => db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [id.gone]));
    assert.deepEqual(await shownTo(null, [project.goneCustomers]), [[project.goneCustomers, 'closed']], 'live again, shown again');
  });

  test('NO PROJECT IS SHOWN WITHOUT A PUBLICATION TIME, a closed one included — the tab\'s sort key cannot be NULL', async () => {
    const refused = async (status) => {
      try {
        // reviewed_at and completed_at as each state's own CHECKs want them, so the one refusal left
        // to make is the publication time's.
        await etl(() => db.query(`UPDATE requests SET status = $2::request_status, published_at = NULL, reviewed_at = now(),
                                    completed_at = CASE WHEN $2 = 'completed' THEN now() END WHERE id = $1`, [project.pending, status]));
        return null;
      } catch (e) { return [e.code, e.constraint]; }
    };
    for (const status of ['open', 'closed', 'inProgress', 'completed']) {
      assert.deepEqual(await refused(status), ['23514', 'requests_published_when_shown'], `${status} without a publication time`);
    }
    assert.equal(await refused('rejected'), null, 'the CONTROL: a state that is never shown needs none');
    await etl(() => db.query(`UPDATE requests SET status = 'pending', reviewed_at = NULL, completed_at = NULL WHERE id = $1`, [project.pending]));
    const names = (await db.query(`SELECT conname FROM pg_constraint WHERE conrelid = 'requests'::regclass AND conname IN ('requests_check4', 'requests_published_when_shown')`)).rows.map((r) => r.conname);
    assert.deepEqual(names, ['requests_published_when_shown'], 'the old promise is still there beside the new one');
  });

  test('THE VIEW RUNS AS ITS CALLER and holds request_board\'s grants exactly', async () => {
    const { rows } = await db.query(`SELECT relname, reloptions::text AS opts, relacl::text AS acl FROM pg_class
      WHERE relname IN ('request_board', 'request_shown') AND relnamespace = 'public'::regnamespace ORDER BY relname`);
    assert.equal(rows.length, 2);
    const [board, shown] = rows;
    assert.match(shown.opts ?? '', /security_invoker=true/, 'request_shown runs as its owner, so the row policy reads nobody');
    assert.equal(shown.acl, board.acl, 'request_shown is granted differently from request_board');
  });

  test('THE CLOSED TAB\'S INDEXES ARE REACHABLE FOR THE APP LOGIN under row security — newest first, and by city', async () => {
    // With sequential scans priced out, a plan that still scans means the index cannot serve the
    // tab's query as the app login runs it: a predicate the planner cannot prove, or a qual row
    // security keeps off an index. Bitmap scans are priced out too, as 0321's test does: on the
    // few rows here the planner took a bitmap of the CITY index and a top-N sort for the newest
    // page in one full run (PL2's gates), and passed alone three times — a tipping point, not an
    // answer. What is asked is whether an index CAN give the page its order, so the page must also
    // come back unsorted: since 0319 one can, and a sort means it cannot.
    //
    // Sorts are priced out too, incremental ones included (enable_sort leaves an Incremental Sort
    // enabled), for the same reason one step on. On these few rows the ordered index and the city index
    // with a sort of a row or two tie to within a few hundredths, and what is left in the heap decides
    // it. In a state built to match the failure, a heap swollen by rows written and deleted and
    // statistics taken while publication times followed the heap's order, the planner charges the
    // ordered index for reading a slice of that heap and the city index per row: measured in one build
    // of it, 95.3 against 32.5 for the newest page, which came back sorted through the city index. The
    // whole suite went red on this test in 2 of about 17 full runs on 15 October 2026 (mokawlon-2a's
    // reviewer's count; one logged with this plan), and the test passed alone afterwards. A sort that
    // is priced out still appears when no index can give the order (the control at the end), so a plan
    // without one answers what is asked.
    const plan = async (sql, params) => {
      await app.query('BEGIN');
      try {
        await app.query('SET LOCAL enable_seqscan = off');
        await app.query('SET LOCAL enable_bitmapscan = off');
        await app.query('SET LOCAL enable_sort = off');
        await app.query('SET LOCAL enable_incremental_sort = off');
        const r = await app.query(`EXPLAIN ${sql}`, params);
        return r.rows.map((x) => x['QUERY PLAN']).join('\n');
      } finally { await app.query('ROLLBACK'); }
    };
    const tab = `SELECT b.id FROM request_shown b WHERE b.status IN ('closed', 'inProgress', 'completed')`;
    const newest = await plan(`${tab} ORDER BY b.published_at DESC, b.id DESC LIMIT 16`, []);
    assert.match(newest, /requests_board_closed\b/, `the tab's query does not use its index:\n${newest}`);
    assert.doesNotMatch(newest, /Sort/, `the tab's newest page is sorted, so its index cannot give it its order:\n${newest}`);
    const byCity = await plan(`${tab} AND b.city_id = $1 ORDER BY b.published_at DESC, b.id DESC LIMIT 16`, [cityId]);
    assert.match(byCity, /requests_board_closed(_city)?\b/, `the tab's city query uses neither index:\n${byCity}`);
    assert.doesNotMatch(byCity, /Sort/, `the tab's city page is sorted, so neither index gives it its order:\n${byCity}`);
    // THE CONTROL: pricing a sort out discourages it and cannot remove it. A page no index can order
    // still comes back sorted, so the absence of a sort above is the indexes' doing.
    const unordered = await plan(`${tab} ORDER BY b.details, b.id LIMIT 16`, []);
    assert.match(unordered, /Sort/, `a page no index can order came back unsorted, so an unsorted plan proves nothing:\n${unordered}`);
  });
});
