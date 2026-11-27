// منصة مقاولون — 0503: a hire lays the accepted offer's milestones on the offer's own dates, all moved together when the offer is
// accepted after its start; keeps the offer's period as the hire's; and lists those milestones in the pair's chat as one card.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every hire here is made the way production makes it: the customer's application_decide, as the app role with a session; every
// milestone step through its door. The winner's notice is read in the contractor's own inbox after such a hire (AGENTS.md: a
// notice is proven in the inbox, never in ETL mode). An offer whose start has passed cannot be filed through D13 today (S1's
// start_in_past), so the late offers are the owner's writes, as a quote filed yesterday and accepted today would stand.
// The expected days and their words are worked out here, in JavaScript, never asked of the function under test.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `q503-${process.pid}-`;
const DETAILS = 'بناء ملحق خارجي مع دورة مياه ومطبخ صغير في الحديقة';
const CUSTOMER = 'منيرة';
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
let db, app, n = 0, LABEL, TODAY;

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
  TODAY = (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date)::text AS d")).rows[0].d;
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** The day `k` days after today in Riyadh (negative: before), as the database writes a date. */
const day = (k) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
/** A day as a notice says it: «10 ديسمبر». */
const words = (d) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const project = async (customer) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, $3, 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`, DETAILS])).rows[0].id;

/**
 * An offer, and its milestones through the contractor's own door (quote_stages_set) when they come with end dates or days.
 * `period` is [from, to] or null. The offer itself is the owner's write, so a start already past can stand (see the header).
 */
async function offer({ price = 90000, period = null, stages = [] } = {}) {
  const c = await mk(CUSTOMER, false); const k = await mk('سلمان');
  const req = await project(c);
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, starts_on, ends_on)
     VALUES ($1, $2, 'عرض على مراحل', $3, $4::date, $5::date) RETURNING id`,
    [req, k, price, period?.[0] ?? null, period?.[1] ?? null])).rows[0].id;
  if (stages.length) {
    const sent = stages.map((s, i) => ({ stageKey: s.key ?? `s${i + 1}`, title: s.title, amount: s.amount,
      durationDays: s.days ?? 0, endsOn: s.endsOn ?? null }));
    const set = (await asApp(k, 'SELECT outcome FROM quote_stages_set($1, $2::jsonb)', [req, JSON.stringify(sent)])).rows[0].outcome;
    assert.equal(set, 'set');
  }
  return { c, k, req, q };
}
const decide = (o, status) => asApp(o.c, 'SELECT application_decide($1, $2::application_status)', [o.q, status]);
/** The offer accepted by its customer: the hire, its chat, and the contractor's inbox from the hire alone. */
async function hire(o) {
  await decide(o, 'approved');
  const eng = (await db.query(
    `SELECT id, agreed_starts_on::text AS s, agreed_ends_on::text AS e, offer_shift_days AS shift,
            ((hired_at AT TIME ZONE 'Asia/Riyadh')::date)::text AS hired_on
       FROM engagements WHERE application_id = $1`, [o.q])).rows[0];
  const chat = (await db.query('SELECT engagement_chat($1) AS id', [eng.id])).rows[0].id;
  assert.ok(chat, 'the hire opened the project chat of the two');
  return { ...o, eng, chat };
}
const ms = async (eng) => (await db.query(
  `SELECT title, starts_on::text AS s, ends_on::text AS e, offered_ends_on::text AS was, amount::float8 AS amount, state, from_offer
     FROM milestones WHERE engagement_id = $1 ORDER BY starts_on, created_at, id`, [eng])).rows;
/** The offer cards in a chat, oldest first: [sender, hire, text]. */
const offerCards = async (chat) => (await db.query(
  `SELECT sender_id::text AS who, offer_hire_id::text AS hire, text FROM messages
    WHERE conversation_id = $1 AND offer_hire_id IS NOT NULL ORDER BY sent_at, id`, [chat])).rows.map((r) => [r.who, r.hire, r.text]);
const winnerTold = async (who) => (await db.query(
  `SELECT body FROM notifications WHERE account_id = $1 AND title = 'تم قبول عرضك' ORDER BY created_at, id`, [who])).rows.map((r) => r.body);
const told = (rest) => `تم قبول عرضك على مشروع "${LABEL}"${rest} من قبل ${CUSTOMER}، ابدأ المراسلة الآن`;
const ADDED = '، وأُضيفت مراحل عرضك إلى المحادثة';
const moved = (d) => `، ونُقلت مواعيده لأن العرض قُبل في ${words(d)}`;

describe('0503 the offer\'s milestones are laid on its own dates', () => {
  test('D1: hired before its start, each milestone runs from the day after the one before it ends to its own end, nothing moved', async () => {
    // Sent out of order: the door keeps them in end-date order, and so does the hire.
    const h = await hire(await offer({ period: [day(5), day(40)], stages: [
      { title: 'التشطيب', amount: 20000, endsOn: day(40) },
      { title: 'الحفر والقواعد', amount: 30000, endsOn: day(12) },
      { title: 'العظم', amount: 40000, endsOn: day(25) },
    ] }));
    assert.deepEqual(await ms(h.eng.id), [
      { title: 'الحفر والقواعد', s: day(5), e: day(12), was: null, amount: 30000, state: 'active', from_offer: true },
      { title: 'العظم', s: day(13), e: day(25), was: null, amount: 40000, state: 'active', from_offer: true },
      { title: 'التشطيب', s: day(26), e: day(40), was: null, amount: 20000, state: 'active', from_offer: true },
    ]);
    assert.deepEqual([h.eng.s, h.eng.e, h.eng.shift], [day(5), day(40), 0], 'the hire\'s period is the offer\'s');
    assert.deepEqual(await winnerTold(h.k), [told(ADDED)]);
  });

  test('D2: hired after its start, every date moves forward by the delay, each keeping the end the offer had', async () => {
    const h = await hire(await offer({ period: [day(-7), day(20)], stages: [
      { title: 'الحفر والقواعد', amount: 50000, endsOn: day(-2) },
      { title: 'العظم والتشطيب', amount: 40000, endsOn: day(20) },
    ] }));
    assert.deepEqual(await ms(h.eng.id), [
      { title: 'الحفر والقواعد', s: day(0), e: day(5), was: day(-2), amount: 50000, state: 'active', from_offer: true },
      { title: 'العظم والتشطيب', s: day(6), e: day(27), was: day(20), amount: 40000, state: 'active', from_offer: true },
    ]);
    assert.deepEqual([h.eng.s, h.eng.e, h.eng.shift, h.eng.hired_on], [day(0), day(27), 7, TODAY]);
    assert.deepEqual(await winnerTold(h.k), [told(ADDED + moved(TODAY))]);
  });

  test('D3: a period and no milestones, hired late: the period moves alone, with no card; the winner is told it moved', async () => {
    const h = await hire(await offer({ period: [day(-3), day(9)] }));
    assert.deepEqual(await ms(h.eng.id), []);
    assert.deepEqual([h.eng.s, h.eng.e, h.eng.shift], [day(0), day(12), 3]);
    assert.deepEqual(await offerCards(h.chat), []);
    assert.deepEqual(await winnerTold(h.k), [told(moved(TODAY))]);
  });

  test('D4: hired on its start day, nothing moves', async () => {
    const h = await hire(await offer({ period: [day(0), day(10)], stages: [{ title: 'العمل كله', amount: 90000, endsOn: day(10) }] }));
    assert.deepEqual((await ms(h.eng.id)).map((m) => [m.s, m.e, m.was]), [[day(0), day(10), null]]);
    assert.deepEqual([h.eng.s, h.eng.e, h.eng.shift], [day(0), day(10), 0]);
    assert.deepEqual(await winnerTold(h.k), [told(ADDED)]);
  });

  test('D5: an offer in the old shape (milestones by days, no period) is seeded as 0481 does, from the hire day', async () => {
    const h = await hire(await offer({ stages: [
      { title: 'الهدم', amount: 10000, days: 3 },
      { title: 'البناء', amount: 80000, days: 0 },
    ] }));
    assert.deepEqual((await ms(h.eng.id)).map((m) => [m.title, m.s, m.e, m.was]),
      [['الهدم', day(0), day(2), null], ['البناء', day(3), day(3), null]]);
    assert.deepEqual([h.eng.s, h.eng.e, h.eng.shift], [null, null, 0]);
    assert.deepEqual(await winnerTold(h.k), [told(ADDED)]);
  });

  test('D6: a period with a milestone left undated (an owner\'s write) is seeded by 0481\'s rule, from the hire day', async () => {
    const o = await offer({ period: [day(-4), day(30)], stages: [{ title: 'أولى', amount: 40000, endsOn: day(10) }] });
    await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days)
                    VALUES ($1, 2, 'late', 'ثانية', 50000, 2)`, [o.q]);
    const h = await hire(o);
    const got = await ms(h.eng.id);
    assert.deepEqual(got.map((m) => [m.title, m.was]), [['أولى', null], ['ثانية', null]], 'nothing kept as moved: the days rule moves nothing');
    assert.equal(got[0].s, day(0));
    assert.equal(h.eng.shift, 4, 'the period still moves');
  });

  test('D7: a milestone that would start after its end (two on one end date, an owner\'s write) starts on its end, and the hire stands', async () => {
    const o = await offer({ period: [day(2), day(30)], stages: [{ title: 'أ', amount: 40000, endsOn: day(10) }] });
    await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, ends_on)
                    VALUES ($1, 2, 'twin', 'ب', 50000, 0, $2::date)`, [o.q, day(10)]);
    const h = await hire(o);
    assert.deepEqual((await ms(h.eng.id)).map((m) => [m.title, m.s, m.e]), [['أ', day(2), day(10)], ['ب', day(10), day(10)]]);
  });

  test('D8: a loaded hire (ETL) seeds nothing, writes no card, and derives no period from an offer in the old shape', async () => {
    const o = await offer({ stages: [{ title: 'مرحلة', amount: 10, days: 2 }] });
    const eng = (await inEtl(`INSERT INTO engagements (request_id, application_id, customer_id, contractor_id)
                              VALUES ($1, $2, $3, $4) RETURNING id, agreed_starts_on, offer_shift_days`, [o.req, o.q, o.c, o.k])).rows[0];
    assert.deepEqual([eng.agreed_starts_on, eng.offer_shift_days], [null, 0]);
    assert.deepEqual(await ms(eng.id), []);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM messages WHERE offer_hire_id = $1', [eng.id])).rows[0].n, 0);
  });
});

describe('0503 the card «مراحل المشروع من العرض المقبول»', () => {
  test('C1: ONE message in the pair\'s chat, sent by the customer, naming the hire; its sentence names the first milestone', async () => {
    const h = await hire(await offer({ period: [day(1), day(30)], stages: [
      { title: 'تمديدات السباكة والكهرباء للملحق', amount: 35000, endsOn: day(9) },
      { title: 'البلاط والدهان', amount: 55000, endsOn: day(30) },
    ] }));
    const text = `مراحل المشروع من العرض المقبول، أولها "تمديدات السباكة والكهرباء للملحق" حتى ${words(day(9))}`;
    assert.deepEqual(await offerCards(h.chat), [[h.c, h.eng.id, text]]);
    // It is the chat's last message, unread by the contractor, and no milestone card (0481's ask cards) rides with it.
    const conv = (await db.query(
      `SELECT last_message_text, last_message_sender::text AS who,
              CASE WHEN party_low = $2 THEN unread_low ELSE unread_high END AS unread
         FROM conversations WHERE id = $1`, [h.chat, h.k])).rows[0];
    assert.deepEqual([conv.last_message_text, conv.who, conv.unread], [text, h.c, 1]);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM messages WHERE conversation_id = $1 AND ask_id IS NOT NULL',
      [h.chat])).rows[0].n, 0);
  });

  test('C2: one milestone is said as one, and a long name is cut at a word', async () => {
    const title = 'توريد وتركيب الأبواب والنوافذ الألمنيوم مع الزجاج المزدوج العازل';
    const h = await hire(await offer({ period: [day(3), day(15)], stages: [{ title, amount: 90000, endsOn: day(15) }] }));
    const cut = (await db.query('SELECT notice_cut($1, 40) AS c', [title])).rows[0].c;
    assert.notEqual(cut, title, 'the control: the name is long enough to be cut');
    assert.deepEqual((await offerCards(h.chat)).map((c) => c[2]), [`مرحلة المشروع من العرض المقبول: "${cut}" حتى ${words(day(15))}`]);
  });

  test('C3: no milestones, no card, and the winner is told as before', async () => {
    const h = await hire(await offer());
    assert.deepEqual(await offerCards(h.chat), []);
    assert.deepEqual(await winnerTold(h.k), [told('')]);
  });

  test('C4: a re-hire keeps the milestones and their dates, clears the dates they kept as offered, and writes no second card', async () => {
    const h = await hire(await offer({ period: [day(-2), day(10)], stages: [{ title: 'الكل', amount: 90000, endsOn: day(10) }] }));
    assert.deepEqual((await ms(h.eng.id)).map((m) => [m.s, m.e, m.was]), [[day(0), day(12), day(10)]]);
    await decide(h, 'pending');
    // Back to pending, the offer is its contractor's again: its dates a day earlier, as an edit would leave them.
    await inEtl('UPDATE applications SET starts_on = starts_on - 1, ends_on = ends_on - 1 WHERE id = $1', [h.q]);
    await decide(h, 'approved');
    assert.deepEqual((await ms(h.eng.id)).map((m) => [m.s, m.e, m.was]), [[day(0), day(12), null]]);
    assert.equal((await offerCards(h.chat)).length, 1, 'the first hire\'s card only');
    const again = (await db.query(
      'SELECT agreed_starts_on::text AS s, agreed_ends_on::text AS e, offer_shift_days AS shift FROM engagements WHERE id = $1',
      [h.eng.id])).rows[0];
    assert.deepEqual([again.s, again.e, again.shift], [day(0), day(12), 3], 'the re-hire\'s own period, moved by its own delay');
    assert.deepEqual(await winnerTold(h.k), [told(ADDED + moved(TODAY)), told(moved(TODAY))],
      'the re-hire seeded nothing: it says only that the dates moved');
  });

  test('C5: the hire wakes an open chat with the card\'s id', async () => {
    const listener = new pg.Client({ connectionString: OWNER_URL });
    await listener.connect();
    const heard = [];
    listener.on('notification', (m) => { if (m.channel === 'realtime') heard.push(JSON.parse(m.payload)); });
    await listener.query('LISTEN realtime');
    try {
      const h = await hire(await offer({ period: [day(1), day(5)], stages: [{ title: 'كل العمل', amount: 90000, endsOn: day(5) }] }));
      const card = (await db.query('SELECT id::text AS id FROM messages WHERE offer_hire_id = $1', [h.eng.id])).rows[0].id;
      for (let i = 0; i < 50 && !heard.some((x) => x.id === card); i++) await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(heard.filter((x) => x.id === card), [{ t: 'message', conv: h.chat, id: card }]);
    } finally { await listener.end(); }
  });

  test('C6: the app cannot write a card, and a message is never both kinds of card', async () => {
    const h = await hire(await offer({ period: [day(1), day(5)], stages: [{ title: 'كل العمل', amount: 90000, endsOn: day(5) }] }));
    assert.deepEqual(await refusal(() => asApp(h.c,
      'INSERT INTO messages (conversation_id, sender_id, text, offer_hire_id) VALUES ($1, $2, $3, $4)',
      [h.chat, h.c, 'بطاقة مزوّرة', h.eng.id])), { code: '42501', constraint: null });
    const ask = (await db.query(`INSERT INTO project_asks (engagement_id, kind, by_contractor) VALUES ($1, 'close', false) RETURNING id`,
      [h.eng.id])).rows[0].id;
    assert.deepEqual(await refusal(() => inEtl(
      `INSERT INTO messages (conversation_id, sender_id, text, ask_id, ask_step, offer_hire_id) VALUES ($1, $2, 'x', $3, 'asked', $4)`,
      [h.chat, h.c, ask, h.eng.id])), { code: '23514', constraint: 'messages_one_card' });
  });

  test('C7: the two people read the card\'s hire, the period and the offered dates; a stranger reads none of it', async () => {
    const h = await hire(await offer({ period: [day(-1), day(8)], stages: [{ title: 'كل العمل', amount: 90000, endsOn: day(8) }] }));
    const stranger = await mk('غريب');
    const read = async (who) => (await asApp(who,
      `SELECT m.offer_hire_id::text AS hire, e.agreed_starts_on::text AS s, e.agreed_ends_on::text AS e, e.offer_shift_days AS shift,
              (SELECT ms.offered_ends_on::text FROM milestones ms WHERE ms.engagement_id = e.id) AS was
         FROM messages m JOIN engagements e ON e.id = m.offer_hire_id WHERE m.conversation_id = $1`, [h.chat])).rows;
    const both = [{ hire: h.eng.id, s: day(0), e: day(9), shift: 1, was: day(8) }];
    assert.deepEqual(await read(h.c), both);
    assert.deepEqual(await read(h.k), both);
    assert.deepEqual(await read(stranger), []);
    assert.deepEqual((await asApp(stranger, 'SELECT count(*)::int AS n FROM milestones WHERE engagement_id = $1', [h.eng.id])).rows[0].n, 0);
  });
});

describe('0503 a milestone\'s offered date goes with its dates', () => {
  const change = async (who, m, f) => (await asApp(who,
    'SELECT outcome, ask::text AS ask FROM milestone_change($1, $2, $3, $4::date, $5::date, $6)',
    [m, f.title, f.details, f.from, f.to, f.amount])).rows[0];
  const answer = async (who, ask, yes) => (await asApp(who, 'SELECT outcome FROM project_ask_answer($1, $2, $3)', [ask, yes, null]))
    .rows[0].outcome;

  test('M1: a change of the name alone keeps it; a change agreed that moves a date clears it; one refused clears nothing', async () => {
    const h = await hire(await offer({ period: [day(-5), day(20)], stages: [
      { title: 'الحفر', amount: 30000, endsOn: day(4) },
      { title: 'البناء', amount: 60000, endsOn: day(20) },
    ] }));
    const [first, second] = (await db.query(
      'SELECT id::text AS id FROM milestones WHERE engagement_id = $1 ORDER BY starts_on', [h.eng.id])).rows.map((r) => r.id);
    const was = async () => (await ms(h.eng.id)).map((m) => [m.title, m.s, m.e, m.was]);
    assert.deepEqual(await was(), [['الحفر', day(0), day(9), day(4)], ['البناء', day(10), day(25), day(20)]]);

    let r = await change(h.k, first, { title: 'الحفر والردم', details: '', from: day(0), to: day(9), amount: 30000 });
    assert.equal(r.outcome, 'asked');
    assert.equal(await answer(h.c, r.ask, true), 'accepted');
    r = await change(h.c, second, { title: 'البناء', details: '', from: day(10), to: day(30), amount: 60000 });
    assert.equal(r.outcome, 'asked');
    assert.equal(await asApp(h.k, 'SELECT outcome FROM project_ask_answer($1, false, $2)', [r.ask, 'التاريخ لا يناسب'])
      .then((x) => x.rows[0].outcome), 'rejected');
    assert.deepEqual(await was(), [['الحفر والردم', day(0), day(9), day(4)], ['البناء', day(10), day(25), day(20)]]);

    r = await change(h.c, second, { title: 'البناء', details: '', from: day(10), to: day(30), amount: 60000 });
    assert.equal(await answer(h.k, r.ask, true), 'accepted');
    assert.deepEqual(await was(), [['الحفر والردم', day(0), day(9), day(4)], ['البناء', day(10), day(30), null]]);
  });

  test('M2: the hint is cleared by any write that moves a date (the owner\'s too), and kept by one that moves none', async () => {
    const h = await hire(await offer({ period: [day(-1), day(6)], stages: [{ title: 'كل العمل', amount: 90000, endsOn: day(6) }] }));
    await db.query('UPDATE milestones SET amount = 80000 WHERE engagement_id = $1', [h.eng.id]);
    assert.deepEqual((await ms(h.eng.id)).map((m) => m.was), [day(6)]);
    await db.query('UPDATE milestones SET starts_on = starts_on WHERE engagement_id = $1', [h.eng.id]);
    assert.deepEqual((await ms(h.eng.id)).map((m) => m.was), [day(6)], 'a date written unchanged moves nothing');
    await db.query('UPDATE milestones SET starts_on = starts_on + 1 WHERE engagement_id = $1', [h.eng.id]);
    assert.deepEqual((await ms(h.eng.id)).map((m) => m.was), [null]);
    assert.deepEqual(await refusal(() => db.query(
      'UPDATE milestones SET offered_ends_on = ends_on WHERE engagement_id = $1', [h.eng.id])),
      { code: '23514', constraint: 'milestones_offered_end' }, 'an offered end is before the moved one');
  });
});
