// منصة مقاولون — 0487: a hire that ends ends the requests still open on it, by every door that ends it; and an answer names the
// version of the request it saw, so a proposal revised since is not agreed by a «قبول» tapped on the card before.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The 18 Nov audit of the project journey (lanes 2, 3 and 4). Every write is made the way production makes it: the hire through
// application_decide as the customer, every step and every ending through its door as the app role with a session.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const MIGRATION = '0487_an_ended_hire_ends_its_open_asks_and_an_answer_names_its_revision.sql';
const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q487-${process.pid}-`;
let db, app, n = 0;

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

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};

/** A hire made as production makes it, on a quote with one milestone of its own: `{ c, k, req, eng, chat, m }`. */
async function hire() {
  const c = await mk('عبدالله', false); const k = await mk('خالد');
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'ترميم فيلا في حي الملقا مع تجديد الواجهات', 'open', now(), now()) RETURNING id`, [c, `${TAG}${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 95000)
                             RETURNING id`, [req, k])).rows[0].id;
  const sent = [{ stageKey: 's1', title: 'التشطيبات', amount: 20000, durationDays: 20, note: '' }];
  assert.equal((await asApp(k, 'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [req, JSON.stringify(sent)])).rows[0].outcome, 'set');
  await asApp(c, 'SELECT application_decide($1, $2::application_status)', [q, 'approved']);
  const eng = (await db.query('SELECT id FROM engagements WHERE application_id = $1', [q])).rows[0].id;
  const chat = (await db.query('SELECT engagement_chat($1) AS id', [eng])).rows[0].id;
  const m = (await db.query('SELECT id::text AS id FROM milestones WHERE engagement_id = $1', [eng])).rows[0].id;
  return { c, k, req, eng, chat, m };
}

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const F = { title: 'أعمال الهدم والإزالة', details: '', from: day(1), to: day(10), amount: 10000 };
const propose = async (who, chat, f = F) => (await asApp(who,
  'SELECT outcome, milestone::text AS m FROM milestone_propose($1, $2, $3, $4::date, $5::date, $6)',
  [chat, f.title, f.details, f.from, f.to, f.amount])).rows[0];
const change = async (who, m, f) => (await asApp(who,
  'SELECT outcome, ask::text AS ask FROM milestone_change($1, $2, $3, $4::date, $5::date, $6)',
  [m, f.title, f.details, f.from, f.to, f.amount])).rows[0];
const askDone = async (who, m) => (await asApp(who, "SELECT outcome, ask::text AS ask FROM milestone_ask($1, 'done')", [m])).rows[0];
const closeAsk = async (who, chat) => (await asApp(who, 'SELECT outcome, ask::text AS ask FROM project_close_ask($1)', [chat])).rows[0];
/** The answer as the API makes it since 0487: the revision it saw, NULL for a caller that names none. */
const answer = async (who, ask, yes, why = null, revision = null) => (await asApp(who,
  'SELECT outcome FROM project_ask_answer($1, $2, $3, $4)', [ask, yes, why, revision])).rows[0].outcome;
const withdraw = async (who, ask) => (await asApp(who, 'SELECT outcome FROM project_ask_withdraw($1)', [ask])).rows[0].outcome;
const openAsk = async (m) => (await db.query("SELECT id::text AS id FROM project_asks WHERE milestone_id = $1 AND state = 'open'", [m])).rows[0]?.id ?? null;
const ask = async (id) => (await db.query(
  'SELECT state, revision, answered_at IS NOT NULL AS answered FROM project_asks WHERE id = $1', [id])).rows[0];
const milestone = async (id) => (await db.query('SELECT state, amount::float8 AS amount FROM milestones WHERE id = $1', [id])).rows[0];
const openOn = async (eng) => (await db.query("SELECT count(*)::int AS n FROM project_asks WHERE engagement_id = $1 AND state = 'open'", [eng])).rows[0].n;
const told = async (who) => (await db.query('SELECT count(*)::int AS n FROM notifications WHERE account_id = $1', [who])).rows[0].n;

describe('0487 a hire that ends ends the asks still open on it', () => {
  test('a close accepted: the requests asked before it end with it, answered at that moment, and the close itself is accepted', async () => {
    const h = await hire();
    const p = await propose(h.c, h.chat);
    const pa = await openAsk(p.m);
    const d = await askDone(h.k, h.m);
    assert.equal(d.outcome, 'asked');
    const x = await closeAsk(h.k, h.chat);
    assert.equal(x.outcome, 'asked');
    assert.equal(await answer(h.c, x.ask, true), 'accepted');
    assert.deepEqual(await ask(x.ask), { state: 'accepted', revision: 1, answered: true }, 'the close is the answer, not an ending');
    assert.deepEqual(await ask(pa), { state: 'ended', revision: 1, answered: true });
    assert.deepEqual(await ask(d.ask), { state: 'ended', revision: 1, answered: true });
    assert.equal(await openOn(h.eng), 0);
    assert.equal((await milestone(p.m)).state, 'proposed', 'a proposal never agreed stays one, as history');
    assert.equal((await milestone(h.m)).state, 'active', 'a «done» never confirmed confirms nothing');
  });

  test('«تم إنجاز المشروع» (request_complete) and «إلغاء المشروع» (request_cancel): each ends what was still asked', async () => {
    for (const end of ['SELECT request_complete($1)', 'SELECT request_cancel($1)']) {
      const h = await hire();
      const p = await propose(h.k, h.chat);
      const pa = await openAsk(p.m);
      const d = await askDone(h.k, h.m);
      assert.equal(await answer(h.c, d.ask, true), 'accepted');
      // 0491: the customer's door finishes alone only once the contractor can no longer answer (suspended here).
      if (end.includes('request_complete')) await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [h.k]);
      await asApp(h.c, end, [h.req]);
      assert.equal((await ask(pa)).state, 'ended', end);
      assert.equal(await openOn(h.eng), 0, end);
      assert.equal((await ask(d.ask)).state, 'accepted', `${end}: an ask answered before the end is history`);
    }
  });

  test('an ended ask is the hire\'s end, not an answer: answering it or taking it back is told not_live, and writes nothing', async () => {
    const h = await hire();
    const p = await propose(h.k, h.chat);
    const pa = await openAsk(p.m);
    await asApp(h.c, 'SELECT request_cancel($1)', [h.req]);
    const before = await told(h.k);
    assert.equal(await answer(h.c, pa, true), 'not_live');
    assert.equal(await answer(h.c, pa, false, 'لا'), 'not_live');
    assert.equal(await withdraw(h.k, pa), 'not_live');
    assert.equal((await ask(pa)).state, 'ended');
    assert.equal(await told(h.k), before, 'nobody was told');
  });

  test('a hire still under way is not touched, and no ask anywhere is left open on a hire that ended (the backfill and the trigger)', async () => {
    const h = await hire();
    const p = await propose(h.k, h.chat);
    // The trigger's own columns written without ending anything: its WHEN holds it back.
    await db.query('UPDATE engagements SET completed_at = completed_at, cancelled_at = cancelled_at WHERE id = $1', [h.eng]);
    assert.equal((await ask(await openAsk(p.m))).state, 'open', 'an update that ends nothing ends nothing');
    const { rows: [left] } = await db.query(
      `SELECT count(*)::int AS n FROM project_asks k JOIN engagements e ON e.id = k.engagement_id
        WHERE k.state = 'open' AND (e.completed_at IS NOT NULL OR e.cancelled_at IS NOT NULL)`);
    assert.equal(left.n, 0);
  });

  test('THE BACKFILL, as the migration wrote it: an ask left open on a hire that ended before 0487 (cancelled or completed) is '
    + 'ended; one on a hire under way stays open, and one already answered stays as it was answered', async () => {
    const text = readFileSync(new URL(`../migrations/${MIGRATION}`, import.meta.url), 'utf8');
    const start = text.indexOf('-- The asks already open on hires that ended.\n');
    const end = text.indexOf('\n\n-- 2. An answer names the revision it saw.');
    assert.ok(start > 0 && end > start, 'the backfill is where the migration puts it');
    const backfill = text.slice(start, end);
    assert.match(backfill, /^-- The asks already open on hires that ended\.\nUPDATE project_asks k [^;]+;$/, 'one statement: the UPDATE');
    const cancelled = await hire(); const completed = await hire(); const live = await hire();
    const a1 = await openAsk((await propose(cancelled.k, cancelled.chat)).m);
    const a2 = await openAsk((await propose(completed.k, completed.chat)).m);
    const a3 = await openAsk((await propose(live.k, live.chat)).m);
    const d = await askDone(cancelled.k, cancelled.m);
    assert.equal(await answer(cancelled.c, d.ask, true), 'accepted');
    // The two hires end as they did before 0487: with no trigger to end their asks.
    await db.query('ALTER TABLE engagements DISABLE TRIGGER engagement_ends_open_asks');
    try {
      await inEtl('UPDATE engagements SET cancelled_at = now() WHERE id = $1', [cancelled.eng]);
      await inEtl('UPDATE engagements SET completed_at = now() WHERE id = $1', [completed.eng]);
    } finally {
      await db.query('ALTER TABLE engagements ENABLE TRIGGER engagement_ends_open_asks');
    }
    assert.deepEqual([(await ask(a1)).state, (await ask(a2)).state], ['open', 'open'], 'CONTROL: left open, as before 0487');
    await db.query(backfill);
    assert.deepEqual(await ask(a1), { state: 'ended', revision: 1, answered: true }, 'the cancelled hire\'s');
    assert.deepEqual(await ask(a2), { state: 'ended', revision: 1, answered: true }, 'the completed hire\'s');
    assert.deepEqual(await ask(a3), { state: 'open', revision: 1, answered: false }, 'a hire under way is not touched');
    assert.equal((await ask(d.ask)).state, 'accepted', 'an answered ask is history');
  });
});

describe('0487 an answer names the revision it saw', () => {
  test('a proposal revised in place moves its revision; a «قبول» or a «لا» naming the one before is stale and writes nothing; '
    + 'naming the current one lands, at the revised amount', async () => {
    const h = await hire();
    const p = await propose(h.k, h.chat, { ...F, amount: 10000 });
    const pa = await openAsk(p.m);
    assert.equal((await ask(pa)).revision, 1);
    assert.equal((await change(h.k, p.m, { ...F, amount: 50000 })).outcome, 'revised');
    assert.equal((await ask(pa)).revision, 2);
    const before = await told(h.k);
    assert.equal(await answer(h.c, pa, true, null, 1), 'stale');
    assert.equal(await answer(h.c, pa, false, 'المبلغ مرتفع', 1), 'stale');
    assert.deepEqual(await ask(pa), { state: 'open', revision: 2, answered: false });
    assert.deepEqual(await milestone(p.m), { state: 'proposed', amount: 50000 });
    assert.equal(await told(h.k), before, 'a stale answer told nobody');
    assert.equal(await answer(h.c, pa, true, null, 2), 'accepted');
    assert.deepEqual(await milestone(p.m), { state: 'active', amount: 50000 });
    assert.equal(await answer(h.c, pa, true, null, 1), 'not_open', 'answered already: told that, not stale');
  });

  test('a caller that names no revision (NULL, the three-argument call of the API before 0487) is not checked', async () => {
    const h = await hire();
    const p = await propose(h.k, h.chat);
    const pa = await openAsk(p.m);
    assert.equal((await change(h.k, p.m, { ...F, amount: 12000 })).outcome, 'revised');
    assert.equal((await asApp(h.c, 'SELECT outcome FROM project_ask_answer($1, $2, $3)', [pa, true, null])).rows[0].outcome, 'accepted');
    assert.deepEqual(await milestone(p.m), { state: 'active', amount: 12000 });
  });

  test('the other kinds are never revised: a change, a «done» and a close stay at revision 1 and answer by it', async () => {
    const h = await hire();
    const d = await askDone(h.k, h.m);
    assert.equal((await ask(d.ask)).revision, 1);
    assert.equal(await answer(h.c, d.ask, true, null, 1), 'accepted');
    const x = await closeAsk(h.c, h.chat);
    assert.equal(await answer(h.k, x.ask, false, 'لم ننته', 2), 'stale');
    assert.equal(await answer(h.k, x.ask, false, 'لم ننته', 1), 'rejected');
  });
});
