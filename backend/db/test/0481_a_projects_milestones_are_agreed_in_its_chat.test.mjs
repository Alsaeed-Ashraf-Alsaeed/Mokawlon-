// منصة مقاولون — 0481: a project's milestones are agreed in its chat, each step a card there and a notice to the other side; the
// accepted offer's milestones are the project's first ones; the project closes when both agree.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every write here is made the way production makes it: the hire through application_decide as the customer, every step through
// its door as the app role with a session. Every notice is read in the receiver's own inbox after such a write (AGENTS.md: a
// notice is proven in the inbox, never in ETL mode). Refusals are matched by their named outcome or constraint, never their words.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q481-${process.pid}-`;
const DETAILS = 'ترميم فيلا في حي الملقا مع تجديد الواجهات والحديقة';
let db, app, n = 0, LABEL;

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
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  LABEL = (await db.query('SELECT notice_cut($1, 40) AS l', [DETAILS])).rows[0].l;
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const project = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`, DETAILS])).rows[0].id;

/** A hire made as production makes it: a quote (with its milestones, if any) approved by the customer. */
async function hire(stages = []) {
  const c = await mk('عبدالله', false); const k = await mk('خالد');
  const req = await project(c);
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 95000)
                             RETURNING id`, [req, k])).rows[0].id;
  // The offer's milestones through the contractor's own door (0303), as the app sends them.
  if (stages.length) {
    const sent = stages.map((s, i) => ({ stageKey: `s${i + 1}`, title: s.title, amount: s.amount, durationDays: s.days, note: s.note ?? '' }));
    const set = (await asApp(k, 'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [req, JSON.stringify(sent)])).rows[0].outcome;
    assert.equal(set, 'set');
  }
  await asApp(c, 'SELECT application_decide($1, $2::application_status)', [q, 'approved']);
  const eng = (await db.query('SELECT id, hired_at FROM engagements WHERE application_id = $1', [q])).rows[0];
  const chat = (await db.query('SELECT engagement_chat($1) AS id', [eng.id])).rows[0].id;
  assert.ok(chat, 'the hire opened the project chat of the two');
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[c, k]]);
  return { c, k, req, q, eng: eng.id, hiredAt: eng.hired_at, chat };
}

const day = (offset) => { const d = new Date(Date.now() + offset * 86400000); return d.toISOString().slice(0, 10); };
const F = { title: 'أعمال الهدم والإزالة', details: 'إزالة البلاط القديم ونقل المخلفات', from: day(1), to: day(10), amount: 14000 };
const propose = async (who, chat, f = F) => (await asApp(who,
  'SELECT outcome, milestone::text AS m FROM milestone_propose($1, $2, $3, $4::date, $5::date, $6)',
  [chat, f.title, f.details, f.from, f.to, f.amount])).rows[0];
const change = async (who, m, f) => (await asApp(who,
  'SELECT outcome, ask::text AS ask FROM milestone_change($1, $2, $3, $4::date, $5::date, $6)',
  [m, f.title, f.details, f.from, f.to, f.amount])).rows[0];
const askOf = async (who, m, kind) => (await asApp(who, 'SELECT outcome, ask::text AS ask FROM milestone_ask($1, $2)', [m, kind])).rows[0];
const closeAsk = async (who, chat) => (await asApp(who, 'SELECT outcome, ask::text AS ask FROM project_close_ask($1)', [chat])).rows[0];
const answer = async (who, ask, yes, why = null) => (await asApp(who,
  'SELECT outcome FROM project_ask_answer($1, $2, $3)', [ask, yes, why])).rows[0].outcome;
const withdraw = async (who, ask) => (await asApp(who, 'SELECT outcome FROM project_ask_withdraw($1)', [ask])).rows[0].outcome;
const openAsk = async (m) => (await db.query("SELECT id::text AS id FROM project_asks WHERE milestone_id = $1 AND state = 'open'", [m])).rows[0]?.id ?? null;
const ms = async (eng) => (await db.query(
  `SELECT title, details, starts_on::text AS s, ends_on::text AS e, amount::float8 AS amount, state, from_offer, by_contractor
     FROM milestones WHERE engagement_id = $1 ORDER BY starts_on, created_at, id`, [eng])).rows;
const one = async (m) => (await db.query(
  `SELECT title, details, starts_on::text AS s, ends_on::text AS e, amount::float8 AS amount, state FROM milestones WHERE id = $1`, [m])).rows[0];
const ask = async (id) => (await db.query('SELECT kind, state, reason, by_contractor, answered_at FROM project_asks WHERE id = $1', [id])).rows[0];
/** The cards in a chat, oldest first: [sender, ask_step, text]. */
const cards = async (chat) => (await db.query(
  `SELECT sender_id::text AS who, ask_step, text FROM messages WHERE conversation_id = $1 AND ask_id IS NOT NULL ORDER BY sent_at, id`,
  [chat])).rows.map((r) => [r.who, r.ask_step, r.text]);
/** Everything `who` was told, oldest first: [type, title, body, target_type, target_id, actor]. */
const inbox = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, target_type::text AS tt, target_id::text AS tid, actor_id::text AS actor
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows
  .map((r) => [r.type, r.title, r.body, r.tt, r.tid, r.actor]);
const quiet = (ids) => db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [ids]);

describe('0481 the offer\'s milestones are the project\'s first ones', () => {
  test('S1: a hire on a quote with milestones seeds them, agreed, dated end to end from the hire day', async () => {
    const h = await hire([
      { title: 'الهدم والإزالة', amount: 14000, days: 10, note: 'يشمل نقل المخلفات' },
      { title: 'معاينة المهندس', amount: 0, days: 0 },
      { title: 'السباكة والكهرباء', amount: 31000.5, days: 5 },
    ]);
    const d0 = (await db.query("SELECT (($1::timestamptz AT TIME ZONE 'Asia/Riyadh')::date)::text AS d", [h.hiredAt])).rows[0].d;
    const at = async (k) => (await db.query('SELECT ($1::date + $2::int)::text AS d', [d0, k])).rows[0].d;
    assert.deepEqual(await ms(h.eng), [
      { title: 'الهدم والإزالة', details: 'يشمل نقل المخلفات', s: await at(0), e: await at(9), amount: 14000, state: 'active', from_offer: true, by_contractor: true },
      { title: 'معاينة المهندس', details: '', s: await at(10), e: await at(10), amount: 0, state: 'active', from_offer: true, by_contractor: true },
      { title: 'السباكة والكهرباء', details: '', s: await at(11), e: await at(15), amount: 31000.5, state: 'active', from_offer: true, by_contractor: true },
    ]);
    // Seeding is part of the hire, which already tells the contractor: no milestone notice, and none of the asks' cards. The hire
    // lists them in the chat as ONE card of its own since 0503 (the owner, 20 Nov 2026: «these milstoones should be added to the
    // chat»): sent by the customer, naming the hire.
    assert.deepEqual(await cards(h.chat), []);
    assert.deepEqual((await db.query(
      `SELECT sender_id::text AS who, offer_hire_id::text AS hire FROM messages WHERE conversation_id = $1 AND offer_hire_id IS NOT NULL`,
      [h.chat])).rows, [{ who: h.c, hire: h.eng }]);
  });

  test('S2: a quote with no milestones seeds none; a loaded hire (ETL) seeds none', async () => {
    const h = await hire();
    assert.deepEqual(await ms(h.eng), []);
    const c = await mk('عميل', false); const k = await mk('مقاول');
    const req = await project(c);
    const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 1) RETURNING id`,
      [req, k])).rows[0].id;
    await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days)
                    VALUES ($1, 1, 's1', 'مرحلة', 10, 3)`, [q]);
    const eng = (await inEtl(`INSERT INTO engagements (request_id, application_id, customer_id, contractor_id)
                              VALUES ($1, $2, $3, $4) RETURNING id`, [req, q, c, k])).rows[0].id;
    assert.deepEqual(await ms(eng), []);
  });

  test('S3: a re-hire that clears cancelled_at seeds an engagement that has none, and leaves one that has some', async () => {
    const h = await hire([{ title: 'مرحلة أولى', amount: 100, days: 2 }]);
    assert.equal((await ms(h.eng)).length, 1);
    await db.query("UPDATE engagements SET cancelled_at = now(), cancelled_by = $2 WHERE id = $1", [h.eng, h.c]);
    await db.query('UPDATE engagements SET cancelled_at = NULL, cancelled_by = NULL WHERE id = $1', [h.eng]);
    assert.equal((await ms(h.eng)).length, 1, 'milestones already there are kept, not seeded again');
    const h2 = await hire();
    await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days)
                    VALUES ($1, 1, 's1', 'مرحلة بعد العودة', 10, 1)`, [h2.q]);
    // An update of cancelled_at that is not a re-hire (the hire stays live) seeds nothing.
    await db.query('UPDATE engagements SET cancelled_at = NULL WHERE id = $1', [h2.eng]);
    assert.deepEqual(await ms(h2.eng), []);
    await db.query("UPDATE engagements SET cancelled_at = now(), cancelled_by = $2 WHERE id = $1", [h2.eng, h2.c]);
    await db.query('UPDATE engagements SET cancelled_at = NULL, cancelled_by = NULL WHERE id = $1', [h2.eng]);
    assert.deepEqual((await ms(h2.eng)).map((m) => [m.title, m.state, m.from_offer]), [['مرحلة بعد العودة', 'active', true]]);
  });
});

describe('0481 a milestone is proposed, and answered by the other side', () => {
  test('P1: a proposal is a proposed milestone, an open ask, a card from the proposer, and a notice to the other side only', async () => {
    const h = await hire();
    const r = await propose(h.k, h.chat);
    assert.equal(r.outcome, 'proposed');
    assert.deepEqual(await one(r.m), { title: F.title, details: F.details, s: F.from, e: F.to, amount: 14000, state: 'proposed' });
    const a = await openAsk(r.m);
    assert.deepEqual({ ...(await ask(a)), answered_at: undefined }, { kind: 'add', state: 'open', reason: null, by_contractor: true, answered_at: undefined });
    assert.deepEqual(await cards(h.chat), [[h.k, 'asked', `طلب إضافة مرحلة: ${F.title}`]]);
    assert.deepEqual(await inbox(h.c), [['projectMilestone', 'مرحلة جديدة تنتظر موافقتك',
      `أضاف المقاول مرحلة "${F.title}". وافق عليها أو ارفضها من المحادثة.`, 'chat', h.chat, h.k]]);
    assert.deepEqual(await inbox(h.k), [], 'the person who acted is not told');
  });

  test('P2: accepted, the milestone is agreed and the proposer is told, by a card from the answerer', async () => {
    const h = await hire();
    const r = await propose(h.c, h.chat);
    const a = await openAsk(r.m);
    await quiet([h.c, h.k]);
    assert.equal(await answer(h.k, a, true), 'accepted');
    assert.equal((await one(r.m)).state, 'active');
    assert.equal((await ask(a)).state, 'accepted');
    assert.deepEqual((await cards(h.chat)).at(-1), [h.k, 'accepted', `تمت الموافقة على المرحلة: ${F.title}`]);
    assert.deepEqual(await inbox(h.c), [['projectMilestone', 'تمت الموافقة على المرحلة',
      `وافق المقاول على مرحلة "${F.title}".`, 'chat', h.chat, h.k]]);
    assert.deepEqual(await inbox(h.k), []);
    assert.equal(await answer(h.k, a, true), 'not_open', 'an ask is answered once');
  });

  test('P3: refused, it needs a reason, which the proposer reads; the milestone is dropped', async () => {
    const h = await hire();
    const r = await propose(h.k, h.chat);
    const a = await openAsk(r.m);
    await quiet([h.c, h.k]);
    assert.equal(await answer(h.c, a, false), 'reason_required');
    assert.equal(await answer(h.c, a, false, '  \n '), 'reason_required');
    assert.equal(await answer(h.c, a, false, 'ث'.repeat(281)), 'reason_too_long');
    assert.equal(await answer(h.c, a, false, 'المبلغ أعلى من المتفق عليه'), 'rejected');
    assert.equal((await one(r.m)).state, 'dropped');
    assert.deepEqual({ ...(await ask(a)), answered_at: undefined },
      { kind: 'add', state: 'rejected', reason: 'المبلغ أعلى من المتفق عليه', by_contractor: true, answered_at: undefined });
    assert.deepEqual((await cards(h.chat)).at(-1),
      [h.c, 'rejected', `لم تتم الموافقة على المرحلة: ${F.title}\nالسبب: المبلغ أعلى من المتفق عليه`]);
    assert.deepEqual(await inbox(h.k), [['projectMilestone', 'لم تتم الموافقة على المرحلة',
      `رفض العميل مرحلة "${F.title}": المبلغ أعلى من المتفق عليه`, 'chat', h.chat, h.c]]);
  });

  test('P4: whoever asked does not answer; only whoever asked withdraws; a withdrawn proposal is dropped and told', async () => {
    const h = await hire();
    const r = await propose(h.k, h.chat);
    const a = await openAsk(r.m);
    await quiet([h.c, h.k]);
    assert.equal(await answer(h.k, a, true), 'yours');
    assert.equal(await withdraw(h.c, a), 'unknown');
    assert.equal(await withdraw(h.k, a), 'withdrawn');
    assert.equal((await one(r.m)).state, 'dropped');
    assert.equal(await answer(h.c, a, true), 'not_open');
    assert.equal(await withdraw(h.k, a), 'not_open');
    assert.deepEqual(await inbox(h.c), [['projectMilestone', 'سُحب طلب مرحلة',
      `سحب المقاول طلب مرحلة "${F.title}".`, 'chat', h.chat, h.k]]);
  });

  test('P5: a proposal still waiting is revised by its proposer in place; the other side answers it and cannot revise it', async () => {
    const h = await hire();
    const r = await propose(h.k, h.chat);
    const a = await openAsk(r.m);
    await quiet([h.c, h.k]);
    const g = { ...F, title: 'الهدم فقط', amount: 12000 };
    assert.equal((await change(h.c, r.m, g)).outcome, 'not_yours');
    assert.equal((await change(h.k, r.m, F)).outcome, 'unchanged');
    const x = await change(h.k, r.m, g);
    assert.deepEqual(x, { outcome: 'revised', ask: a }, 'the same proposal, still open');
    assert.deepEqual(await one(r.m), { title: 'الهدم فقط', details: F.details, s: F.from, e: F.to, amount: 12000, state: 'proposed' });
    assert.equal((await ask(a)).state, 'open');
    assert.deepEqual((await cards(h.chat)).at(-1), [h.k, 'revised', 'تعديل المرحلة المقترحة: الهدم فقط']);
    assert.deepEqual(await inbox(h.c), [['projectMilestone', 'عُدّلت مرحلة تنتظر موافقتك',
      'عدّل المقاول المرحلة المقترحة "الهدم فقط". راجعها ثم وافق عليها أو ارفضها من المحادثة.', 'chat', h.chat, h.k]]);
  });
});

describe('0481 an agreed milestone changes, is removed or is done only when the other side agrees', () => {
  async function agreed() {
    const h = await hire([{ title: 'التشطيبات', amount: 20000, days: 20, note: 'دهان وأرضيات' }]);
    const m = (await db.query('SELECT id::text AS id FROM milestones WHERE engagement_id = $1', [h.eng])).rows[0].id;
    return { ...h, m };
  }
  const G = { title: 'التشطيبات والدهان', details: 'دهان فقط', from: day(3), to: day(30), amount: 21500 };

  test('C1: a change keeps the old values until it is accepted, and its ask keeps both', async () => {
    const h = await agreed();
    const before_ = await one(h.m);
    const x = await change(h.c, h.m, G);
    assert.equal(x.outcome, 'asked');
    assert.deepEqual(await one(h.m), before_, 'nothing moves before the other side agrees');
    const row = (await db.query(`SELECT title, was_title, amount::float8 AS amount, was_amount::float8 AS was_amount,
                                        starts_on::text AS s, was_starts_on::text AS ws FROM project_asks WHERE id = $1`, [x.ask])).rows[0];
    assert.deepEqual(row, { title: G.title, was_title: 'التشطيبات', amount: 21500, was_amount: 20000, s: G.from, ws: before_.s });
    assert.deepEqual(await inbox(h.k), [['projectMilestone', 'طلب تعديل مرحلة',
      'يطلب العميل تعديل مرحلة "التشطيبات". وافق على التعديل أو ارفضه من المحادثة.', 'chat', h.chat, h.c]]);
    assert.equal((await change(h.k, h.m, G)).outcome, 'open_ask', 'one open ask per milestone');
    assert.equal((await askOf(h.k, h.m, 'done')).outcome, 'open_ask');
    await quiet([h.c, h.k]);
    assert.equal(await answer(h.k, x.ask, true), 'accepted');
    assert.deepEqual(await one(h.m), { title: G.title, details: G.details, s: G.from, e: G.to, amount: 21500, state: 'active' });
    assert.deepEqual(await inbox(h.c), [['projectMilestone', 'تمت الموافقة على التعديل',
      `وافق المقاول على تعديل مرحلة "${G.title}".`, 'chat', h.chat, h.k]]);
  });

  test('C2: a change refused leaves the milestone as it was', async () => {
    const h = await agreed();
    const before_ = await one(h.m);
    const x = await change(h.k, h.m, G);
    assert.equal(await answer(h.c, x.ask, false, 'نبقى على الاتفاق الأول'), 'rejected');
    assert.deepEqual(await one(h.m), before_);
    assert.deepEqual((await inbox(h.k)).at(-1), ['projectMilestone', 'لم تتم الموافقة على التعديل',
      'رفض العميل تعديل مرحلة "التشطيبات": نبقى على الاتفاق الأول', 'chat', h.chat, h.c]);
  });

  test('D1: done is asked by either side and confirmed by the other; asked of a milestone not agreed, it is refused', async () => {
    const h = await agreed();
    const p = await propose(h.k, h.chat);
    assert.equal((await askOf(h.k, p.m, 'done')).outcome, 'not_active');
    await quiet([h.c, h.k]);
    const x = await askOf(h.k, h.m, 'done');
    assert.equal(x.outcome, 'asked');
    assert.deepEqual(await inbox(h.c), [['projectMilestone', 'طلب تأكيد إنجاز مرحلة',
      'يطلب المقاول تأكيد إنجاز مرحلة "التشطيبات". أكّد الإنجاز أو ارفضه من المحادثة.', 'chat', h.chat, h.k]]);
    assert.equal(await answer(h.c, x.ask, false, 'بقي دهان الغرفة الأخيرة'), 'rejected');
    assert.equal((await one(h.m)).state, 'active', 'a «no» leaves it agreed, not done');
    const y = await askOf(h.c, h.m, 'done');
    assert.equal(await answer(h.k, y.ask, true), 'accepted');
    assert.equal((await one(h.m)).state, 'done');
    assert.equal((await change(h.c, h.m, G)).outcome, 'not_active', 'a done milestone is not changed');
    assert.equal((await askOf(h.c, h.m, 'remove')).outcome, 'not_active');
    assert.deepEqual((await cards(h.chat)).at(-1), [h.k, 'accepted', 'تم إنجاز المرحلة: التشطيبات']);
  });

  test('R1: a milestone is removed only by agreement, and stays as a mark', async () => {
    const h = await agreed();
    const x = await askOf(h.c, h.m, 'remove');
    assert.equal(x.outcome, 'asked');
    assert.equal((await one(h.m)).state, 'active');
    assert.equal(await answer(h.k, x.ask, true), 'accepted');
    assert.equal((await one(h.m)).state, 'dropped');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM milestones WHERE id = $1', [h.m])).rows[0].n, 1, 'marked, never deleted');
    assert.deepEqual((await inbox(h.c)).at(-1), ['projectMilestone', 'تمت الموافقة على حذف المرحلة',
      'وافق المقاول على حذف مرحلة "التشطيبات".', 'chat', h.chat, h.k]);
    const bad = await refusal(() => asApp(h.c, 'SELECT * FROM milestone_ask($1, $2)', [h.m, 'paid']));
    assert.deepEqual(bad, { code: '22023', constraint: 'ask_kind_known' });
  });
});

describe('0481 the project closes when both agree', () => {
  test('X1: while a close is asked nothing new is asked; accepted, the project is complete, credited and closed to every door', async () => {
    const h = await hire([{ title: 'التسليم', amount: 5000, days: 1 }]);
    const m = (await db.query('SELECT id::text AS id FROM milestones WHERE engagement_id = $1', [h.eng])).rows[0].id;
    const p = await propose(h.k, h.chat);
    const pa = await openAsk(p.m);
    const x = await closeAsk(h.k, h.chat);
    assert.equal(x.outcome, 'asked');
    assert.deepEqual(await inbox(h.c), [
      ['projectMilestone', 'مرحلة جديدة تنتظر موافقتك', `أضاف المقاول مرحلة "${F.title}". وافق عليها أو ارفضها من المحادثة.`, 'chat', h.chat, h.k],
      ['projectMilestone', 'طلب إغلاق المشروع',
        `يطلب المقاول إغلاق مشروع "${LABEL}". الإغلاق نهائي ولا يمكن التراجع عنه. أكّد أو ارفض من المحادثة.`,
        'chat', h.chat, h.k]]);
    assert.equal((await closeAsk(h.c, h.chat)).outcome, 'closing');
    assert.equal((await propose(h.c, h.chat)).outcome, 'closing');
    assert.equal((await askOf(h.c, m, 'done')).outcome, 'closing');
    assert.equal((await change(h.c, m, F)).outcome, 'closing');
    await quiet([h.c, h.k]);
    assert.equal(await answer(h.c, x.ask, true), 'accepted');
    const e = (await db.query('SELECT completed_at IS NOT NULL AS done, cancelled_at FROM engagements WHERE id = $1', [h.eng])).rows[0];
    assert.deepEqual(e, { done: true, cancelled_at: null });
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [h.req])).rows[0].s, 'completed');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM contractor_jobs_done WHERE account_id = $1', [h.k])).rows[0].n, 1);
    assert.deepEqual(await inbox(h.k), [['projectMilestone', 'تم إغلاق المشروع',
      `وافق العميل على إغلاق مشروع "${LABEL}". يمكنك الآن تقييم الطرف الآخر من المحادثة.`,
      'chat', h.chat, h.c]]);
    // Closed: every door answers not_live, and what was still asked ended with the hire (0487): nobody can answer it any more.
    assert.equal((await propose(h.c, h.chat)).outcome, 'not_live');
    assert.equal((await change(h.c, m, F)).outcome, 'not_live');
    assert.equal((await askOf(h.c, m, 'done')).outcome, 'not_live');
    assert.equal((await ask(pa)).state, 'ended');
    assert.equal(await answer(h.c, pa, true), 'not_live');
    assert.equal(await withdraw(h.k, pa), 'not_live');
  });

  test('X2: a close refused or withdrawn leaves the project open', async () => {
    const h = await hire();
    const x = await closeAsk(h.c, h.chat);
    assert.equal(await answer(h.k, x.ask, false, 'لم ننته من التشطيبات'), 'rejected');
    assert.deepEqual((await inbox(h.c)).at(-1), ['projectMilestone', 'لم تتم الموافقة على إغلاق المشروع',
      `رفض المقاول إغلاق مشروع "${LABEL}": لم ننته من التشطيبات`, 'chat', h.chat, h.k]);
    const y = await closeAsk(h.c, h.chat);
    assert.equal(y.outcome, 'asked');
    assert.equal(await withdraw(h.c, y.ask), 'withdrawn');
    assert.deepEqual((await inbox(h.k)).at(-1), ['projectMilestone', 'سُحب طلب إغلاق المشروع',
      `سحب العميل طلب إغلاق مشروع "${LABEL}".`, 'chat', h.chat, h.c]);
    assert.equal((await db.query('SELECT completed_at FROM engagements WHERE id = $1', [h.eng])).rows[0].completed_at, null);
    assert.equal((await propose(h.c, h.chat)).outcome, 'proposed');
  });

  test('X3: cancelled by the customer, every door answers not_live', async () => {
    const h = await hire([{ title: 'مرحلة', amount: 10, days: 1 }]);
    const m = (await db.query('SELECT id::text AS id FROM milestones WHERE engagement_id = $1', [h.eng])).rows[0].id;
    const p = await propose(h.k, h.chat);
    const pa = await openAsk(p.m);
    await db.query("UPDATE engagements SET cancelled_at = now(), cancelled_by = $2 WHERE id = $1", [h.eng, h.c]);
    assert.equal((await propose(h.k, h.chat)).outcome, 'not_live');
    assert.equal((await closeAsk(h.k, h.chat)).outcome, 'not_live');
    assert.equal((await askOf(h.k, m, 'done')).outcome, 'not_live');
    assert.equal((await ask(pa)).state, 'ended', 'the cancel ended what was still asked (0487)');
    assert.equal(await answer(h.c, pa, true), 'not_live');
  });
});

describe('0481 who may ask, and what a door refuses', () => {
  test('W1: a stranger, a non-project chat, no session', async () => {
    const h = await hire([{ title: 'مرحلة', amount: 10, days: 1 }]);
    const m = (await db.query('SELECT id::text AS id FROM milestones WHERE engagement_id = $1', [h.eng])).rows[0].id;
    const p = await propose(h.k, h.chat);
    const a = await openAsk(p.m);
    const s = await mk('غريب');
    assert.equal((await propose(s, h.chat)).outcome, 'unknown');
    assert.equal((await closeAsk(s, h.chat)).outcome, 'unknown');
    assert.equal((await change(s, m, F)).outcome, 'unknown');
    assert.equal((await askOf(s, m, 'done')).outcome, 'unknown');
    assert.equal(await answer(s, a, true), 'unknown');
    assert.equal(await withdraw(s, a), 'unknown');
    // The pair's general chat (no project) is not where a project's milestones are agreed.
    await asApp(h.c, 'SELECT conversation_open($1, $2, NULL, NULL, NULL)', [h.k, '']);
    const general = (await db.query(`SELECT id::text AS id FROM conversations WHERE party_low = least($1::uuid, $2::uuid)
                                       AND party_high = greatest($1::uuid, $2::uuid) AND advert_kind IS NULL`, [h.c, h.k])).rows[0]?.id;
    if (general) assert.equal((await propose(h.c, general)).outcome, 'unknown');
    for (const sql of ["SELECT * FROM milestone_propose($1, 'x', '', current_date, current_date, 1)", 'SELECT * FROM project_close_ask($1)']) {
      await app.query('BEGIN');
      try {
        await app.query("SELECT set_config('app.role','user',true)");
        const e = await refusal(() => app.query(sql, [h.chat]));
        assert.deepEqual(e, { code: '42501', constraint: 'signed_in' });
      } finally { await app.query('ROLLBACK'); }
    }
    // Reads: the two see their milestones and asks; a stranger sees none.
    const seen = async (who) => [
      Number((await asApp(who, 'SELECT count(*) AS n FROM milestones WHERE engagement_id = $1', [h.eng])).rows[0].n),
      Number((await asApp(who, 'SELECT count(*) AS n FROM project_asks WHERE engagement_id = $1', [h.eng])).rows[0].n)];
    assert.deepEqual(await seen(h.c), [2, 1]);
    assert.deepEqual(await seen(h.k), [2, 1]);
    assert.deepEqual(await seen(s), [0, 0]);
  });

  test('W2: the fields, counted in code points', async () => {
    const h = await hire();
    const at = (o) => propose(h.c, h.chat, { ...F, ...o }).then((r) => r.outcome);
    assert.equal(await at({ title: '   ' }), 'bad_title');
    assert.equal(await at({ title: null }), 'bad_title');
    assert.equal(await at({ title: 'ب'.repeat(121) }), 'bad_title');
    assert.equal(await at({ details: 'د'.repeat(501) }), 'bad_details');
    assert.equal(await at({ from: day(5), to: day(4) }), 'dates_reversed');
    assert.equal(await at({ from: null }), 'bad_dates');
    assert.equal(await at({ to: day(4000) }), 'bad_dates');
    assert.equal(await at({ from: day(-4000) }), 'bad_dates');
    assert.equal(await at({ amount: -1 }), 'bad_amount');
    assert.equal(await at({ amount: null }), 'bad_amount');
    assert.equal(await at({ amount: 100000000.01 }), 'bad_amount');
    // 120 code points of letters with marks (240 UTF-16 units in the app), and 120 emoji: both fit.
    assert.equal(await at({ title: 'مَ'.repeat(60) }), 'proposed');
    assert.equal(await at({ title: '😀'.repeat(120), details: 'ش'.repeat(500), from: day(2), to: day(2), amount: 0 }), 'proposed');
    const t = await at({ title: '  حفر   الأساسات  ' });
    assert.equal(t, 'proposed');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM milestones WHERE engagement_id = $1 AND title = 'حفر الأساسات'", [h.eng])).rows[0].n, 1);
  });

  test('W3: a blocked pair, a person who left, the cap of forty', async () => {
    const h = await hire([{ title: 'مرحلة', amount: 10, days: 1 }]);
    // 0525: a block through the app is REFUSED while the hire is under way (`block_hired`), so the pair this test blocks is one the LOADER blocked (a hire under a block: history keeps its state, 0261); the
    // doors keep refusing it (`blocked`). The refusal itself is tested in 0525's own file.
    await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [h.c, h.k]);
    assert.equal((await propose(h.k, h.chat)).outcome, 'blocked');
    assert.equal((await closeAsk(h.c, h.chat)).outcome, 'blocked');
    await inEtl('DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2', [h.c, h.k]);
    const p = await propose(h.k, h.chat);
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [h.c]);
    assert.equal((await propose(h.k, h.chat)).outcome, 'other_gone');
    await quiet([h.c, h.k]);
    assert.equal(await withdraw(h.k, await openAsk(p.m)), 'withdrawn', 'taking one\'s own ask back needs nobody');
    assert.deepEqual(await inbox(h.c), [], 'an account that left is told nothing');
    await inEtl('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [h.c]);
    for (let i = 0; i < 39; i++) {
      await db.query(`INSERT INTO milestones (engagement_id, by_contractor, title, starts_on, ends_on, amount, state)
                      VALUES ($1, false, $2, current_date, current_date, 0, 'active')`, [h.eng, `م${i}`]);
    }
    assert.equal((await propose(h.c, h.chat)).outcome, 'too_many');
  });
});
