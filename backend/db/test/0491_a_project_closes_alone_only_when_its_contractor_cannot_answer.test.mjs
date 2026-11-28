// منصة مقاولون — 0491: a project closes alone only when its contractor can no longer answer; while they can, it closes when both
// agree.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 19 Nov 2026, first-hand: «A-a», then «1-yes 2 a» (a contractor gone is one deleted OR suspended). Every write here is
// made the way production makes it: the hire through application_decide as the customer, the finish through core's completeRequest
// (D6) or the door itself as the app role with a session, the close through 0481's doors. A notice is read in the receiver's own
// inbox after such a write. Refusals are matched by their named outcome or constraint, never their words.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';
import { completeRequest } from '../../core/src/request-write.ts';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q490-${process.pid}-`;
let db, app, w, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** D6 as the API runs it: core's completeRequest in the caller's transaction, as the app role. */
const viaCore = async (who, work) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const out = await work({ query: async (sql, params = []) => ({ rows: (await app.query(sql, [...params])).rows }) });
    await app.query('COMMIT'); return out;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  w = new pg.Client({ connectionString: OWNER_URL });
  await db.connect(); await app.connect(); await w.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await w?.end(); });

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const project = async (customer, status = 'open') => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'ترميم فيلا في حي الملقا مع تجديد الواجهات', $3::request_status, now(), now()) RETURNING id`,
  [customer, `${TAG}${++n}`, status])).rows[0].id;
/** A hire made as production makes it: a quote approved by the customer, which opens the pair's project chat. */
async function hire() {
  const c = await mk('عبدالله', false); const k = await mk('خالد');
  const req = await project(c);
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 95000)
                             RETURNING id`, [req, k])).rows[0].id;
  await asApp(c, 'SELECT application_decide($1, $2::application_status)', [q, 'approved']);
  const eng = (await db.query('SELECT id FROM engagements WHERE application_id = $1', [q])).rows[0].id;
  const chat = (await db.query('SELECT engagement_chat($1) AS id', [eng])).rows[0].id;
  assert.ok(chat, 'the hire opened the project chat of the two');
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[c, k]]);
  return { c, k, req, eng, chat };
}
const closeAsk = async (who, chat) => (await asApp(who, 'SELECT outcome, ask::text AS ask FROM project_close_ask($1)', [chat])).rows[0];
const answer = async (who, ask, yes) => (await asApp(who,
  'SELECT outcome FROM project_ask_answer($1, $2, NULL, NULL)', [ask, yes])).rows[0].outcome;
const askState = async (id) => (await db.query('SELECT state FROM project_asks WHERE id = $1', [id])).rows[0].state;
/** The project, its hire's end, and the contractor's credits for it. */
const state = async (req) => (await db.query(
  `SELECT r.status::text AS status, coalesce(e.completed_at IS NOT NULL, false) AS done,
          (SELECT count(*)::int FROM contractor_jobs_done j WHERE j.engagement_id = e.id) AS credits
     FROM requests r LEFT JOIN engagements e ON e.request_id = r.id
    WHERE r.id = $1`, [req])).rows[0];
const titles = async (who) => (await db.query(
  'SELECT title FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows.map((r) => r.title);
const REFUSED = { code: '23514', constraint: 'request_close_by_both' };
const OPEN = { status: 'inProgress', done: false, credits: 0 };
const DONE = { status: 'completed', done: true, credits: 1 };

/** Waits until `client`'s backend is blocked by `holder`'s, so the overlap is real and not a guess at timing (0456). */
async function blockedBy(client, holder) {
  const [wp, hp] = [client.processID, holder.processID];
  for (let i = 0; i < 200; i++) {
    const { rows: [r] } = await db.query('SELECT $2::int = ANY(pg_blocking_pids($1::int)) AS v', [wp, hp]);
    if (r.v) return;
    await new Promise((res) => setTimeout(res, 25));
  }
  assert.fail('the racing call never waited on the holder');
}
/** The customer's door, racing `w`'s open change to the contractor's account; the answer once `w` commits. */
async function finishWhile(h, change) {
  await w.query('BEGIN');
  await w.query("SELECT set_config('app.role','etl',true)");
  await w.query(change, [h.k]);
  await app.query('BEGIN');
  await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [h.c]);
  // A QUERY OBJECT, so the suite's null probe passes it through and the waiter is the door itself (LESSONS, 14 Nov). Its answer
  // is taken at once: a door that does not wait answers before the holder commits, and that must fail this test, not leave a
  // rejection nobody handles and both transactions open (the run then hangs in the cleanup, on the holder's lock).
  const racing = app.query({ text: 'SELECT request_complete($1)', values: [h.req] })
    .then(() => null, (e) => ({ code: e.code, constraint: e.constraint ?? null }));
  let waited = true;
  try { await blockedBy(app, w); } catch { waited = false; } finally { await w.query('COMMIT'); }
  const answer = await racing;
  await app.query(answer ? 'ROLLBACK' : 'COMMIT');
  assert.ok(waited, 'the racing call never waited on the holder');
  return answer;
}

describe('0491 while the contractor can answer, the customer does not finish alone', () => {
  test('the door refuses request_close_by_both and core says close_by_both; nothing is written and nobody told; the close '
    + 'request, accepted, is what finishes it', async () => {
    const h = await hire();
    assert.deepEqual(await refusal(() => asApp(h.c, 'SELECT request_complete($1)', [h.req])), REFUSED);
    assert.deepEqual(await viaCore(h.c, (tx) => completeRequest(tx, h.req)), { outcome: 'close_by_both' });
    assert.deepEqual(await state(h.req), OPEN);
    assert.deepEqual([...await titles(h.c), ...await titles(h.k)], [], 'a refusal told somebody');
    const x = await closeAsk(h.c, h.chat);
    assert.equal(x.outcome, 'asked');
    assert.equal(await answer(h.k, x.ask, true), 'accepted');
    assert.deepEqual(await state(h.req), DONE);
  });

  test('a blocked pair: the finish is refused all the same, the close request is refused blocked, and cancelling still works',
    async () => {
      const h = await hire();
      // 0528: the block through the app is refused while the hire is under way, so this pair is blocked by the loader (history keeps its state, 0261).
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [h.c, h.k]);
      assert.deepEqual(await refusal(() => asApp(h.c, 'SELECT request_complete($1)', [h.req])), REFUSED);
      assert.equal((await closeAsk(h.c, h.chat)).outcome, 'blocked');
      assert.deepEqual(await state(h.req), OPEN);
      await asApp(h.c, 'SELECT request_cancel($1)', [h.req]);
      assert.deepEqual(await state(h.req), { status: 'closed', done: false, credits: 0 });
    });

  test('a stranger\'s call is the one answer, and waits on nobody\'s account', async () => {
    const h = await hire();
    const s = await mk('غريب', false);
    await w.query('BEGIN');
    // A change to the contractor's account in flight: a door that locked it for a stranger would wait here.
    await w.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [h.k]);
    let r;
    try {
      await app.query('BEGIN');
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), "
        + "set_config('lock_timeout','2s',true)", [s]);
      r = await refusal(() => app.query({ text: 'SELECT request_complete($1)', values: [h.req] }));
      await app.query('ROLLBACK');
    } finally { await w.query('COMMIT'); }
    assert.deepEqual(r, { code: '23503', constraint: 'request_is_yours' });
    assert.deepEqual(await state(h.req), OPEN);
  });
});

describe('0491 a contractor who can no longer answer: the customer finishes alone', () => {
  test('left or suspended (Q2: never told apart): finished through core as before, and told as before', async () => {
    for (const gone of ['deleted', 'suspended']) {
      const h = await hire();
      if (gone === 'deleted') await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [h.k]);
      else await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [h.k]);
      assert.deepEqual(await viaCore(h.c, (tx) => completeRequest(tx, h.req)), { outcome: 'completed' }, gone);
      assert.deepEqual(await state(h.req), DONE, gone);
      // 0300's notice to the hire: a suspended account is written it; a deleted one is written nothing (0464).
      assert.deepEqual(await titles(h.k), gone === 'deleted' ? [] : ['تم إنجاز المشروع'], gone);
    }
  });

  test('a close still open when the contractor left — theirs or the customer\'s: finished alone, and the close ends with the '
    + 'hire (0487)', async () => {
    for (const by of ['contractor', 'customer']) {
      const h = await hire();
      const x = await closeAsk(by === 'contractor' ? h.k : h.c, h.chat);
      assert.equal(x.outcome, 'asked', by);
      await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [h.k]);
      if (by === 'contractor') assert.equal(await answer(h.c, x.ask, true), 'other_gone', 'the close of one who left is not accepted');
      assert.deepEqual(await viaCore(h.c, (tx) => completeRequest(tx, h.req)), { outcome: 'completed' }, by);
      assert.deepEqual(await state(h.req), DONE, by);
      assert.equal(await askState(x.ask), 'ended', by);
    }
  });

  test('a project in progress with no live hire row has nobody to answer, and finishes alone', async () => {
    const c = await mk('عميل', false);
    const req = await project(c, 'inProgress');
    await asApp(c, 'SELECT request_complete($1)', [req]);
    assert.equal((await state(req)).status, 'completed');
  });

  test('the loader is history: in ETL mode a contractor who can answer does not stop the finish', async () => {
    const h = await hire();
    await inEtl('SELECT request_complete($1)', [h.req]);
    assert.deepEqual(await state(h.req), DONE);
  });
});

describe('0491 the liveness read is the one a change in flight decided (0440: the account FOR SHARE first)', () => {
  test('a suspension lifted while the customer finishes: the finish waits for it, then refuses — the contractor can answer '
    + 'again', async () => {
    const h = await hire();
    await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [h.k]);
    assert.deepEqual(await finishWhile(h, 'UPDATE accounts SET suspended_at = NULL WHERE id = $1'), REFUSED);
    assert.deepEqual(await state(h.req), OPEN);
  });

  test('a deletion in flight: the finish waits for it, then finishes alone', async () => {
    const h = await hire();
    assert.equal(await finishWhile(h, 'UPDATE accounts SET deleted_at = now() WHERE id = $1'), null);
    assert.deepEqual(await state(h.req), DONE);
  });
});
