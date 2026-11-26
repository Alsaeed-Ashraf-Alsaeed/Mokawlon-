// منصة مقاولون — 0514: the schedule talk of an offer («موعد جديد», both sides), a customer's first name in a contractor's notice, «أم» in a first name (offrw B4b,
// the owner, 23 Nov 2026). Every move through the door as the app role, signed in, in a transaction of its own; ETL controls; the race tests MAKE each overlap and
// PROVE it (the second door seen queued on the project's row in pg_locks, not granted, before the first commits), both orders.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   SR        schedule_rounds: shape, CHECKs, grants, policies, nothing indexed beyond the key, append only, the rows' disclosure by direct SELECT.
//   SC        the door: propose by each side, the other's inbox with the offer's id, nothing moved; answers (accept applies, refuse moves nothing, a counter answers).
//   SC-AS-CUSTOMER  the customer's accept writes the milestones' dates through the exemption and through nothing else (forgery attempts refused).
//   SC-AFTER-START  an accept after the proposed start has passed shifts, both directions, Riyadh against another zone; an end-only proposal never shifts.
//   SC-VALIDATE     every date rule at a proposal, by name; the unwind leaves no row changed; sums are never asked at an accept.
//   SC-KEYS / TOO-SHORT / TURN / CAP / AFTER-AGREED / STALE / NOTE / PRICELESS / STATE / METER
//   SC-CLOSED       closings are derived: the rows stay, every door answers by the offer's state, a put-back brings the talk back.
//   SC-NT           the notices by value: first name to a contractor (incl. «أم خالد»), full name to a customer, none to the actor, none in ETL, none to a deleted account.
//   SC-LOCK         the project, then the quote: both orders against the hire, a refusal, a rival's hire, a withdrawal, both account deletions, the visit door, the round
//                   door, and B4a's door.
//   SC-AT           the row's moment is read after the locks.
//   DT-MERGE        a schedule row is an event of the path for the details merge (LOW-4); the grants of the restated function hold.
//   FN              «أم» in first_name_of and notice_first_name; the stored first names are derived again by the migration's statement.
//   G               one door, its grants; the helpers.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p514-${process.pid}-`;
let db, app, n = 0;
const session = {};

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = [], tz = null) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who, session[who] ?? '']);
    if (tz) await app.query("SELECT set_config('TimeZone', $1, true)", [tz]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const named = (code, constraint) => ({ code, constraint });

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE scope IN ('schedule', 'offer_details', 'quote_withdraw') AND (key IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine})) OR key ~ '^(contractor|customer):')`,
    `DELETE FROM blocks WHERE blocker_id IN (${mine}) OR blocked_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM moderators WHERE account_id IN (${mine})`,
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
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const label = (iso) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const FSI = String.fromCodePoint(0x2068), PDI = String.fromCodePoint(0x2069);

const STAGES3 = [{ k: 'a', title: 'الأساسات', amount: 60000 }, { k: 'b', title: 'الهيكل', amount: 50000 }, { k: 'c', title: 'التشطيب', amount: 40000 }];
/** A customer, a contractor, an open project, and the contractor's pending offer: 150,000, the period day 10..day 40, and (o.stages) three milestones ending day 20, 30, 40. */
async function talk(o = {}) {
  const customer = await mk(o.customerName ?? 'سالم الحربي', false), contractor = await mk('مؤسسة البناء الحديث');
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
  const price = o.price ?? 150000;
  const hasDates = o.dates !== false;
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on) VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, $4, $5) RETURNING id`,
    [req, contractor, price, hasDates ? await day(o.start ?? 10) : null, hasDates ? await day(o.end ?? 40) : null])).rows[0].id;
  if (o.stages) {
    const ends = [await day(20), await day(30), await day(40)];
    await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
                 SELECT $1, w.n::smallint, w.v->>'k', w.v->>'title', (w.v->>'amount')::numeric, (w.v->>'d')::smallint, '', ($2::jsonb->>(w.n::int - 1))::date
                   FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS w(v, n)`,
      [q, JSON.stringify(ends), JSON.stringify(STAGES3.map((s, i) => ({ ...s, d: 10 * (i + 1) })))]);
  }
  return { customer, contractor, req, q };
}
const SCHED = 'SELECT application_schedule($1, $2, $3::date, $4::date, $5::jsonb, $6, $7::int) AS n';
const schedArgs = (q, kind, o = {}) => [q, kind, o.start ?? null, o.end ?? null, o.stages === undefined ? null : JSON.stringify(o.stages), o.note ?? null, o.seen ?? null];
const sched = (who, t, kind, o = {}) => asApp(who, SCHED, schedArgs(t.q, kind, o), o.tz ?? null).then((r) => r.rows[0].n);
const schedRefused = (who, t, kind, o = {}) => refusal(() => asApp(who, SCHED, schedArgs(t.q, kind, o)));
const propose = (who, t, s, e, o = {}) => sched(who, t, 'proposed', { start: s, end: e, note: 'أحتاج هذا الموعد للتنفيذ', ...o });
const rowsOf = async (q) => (await db.query(
  `SELECT ordinal, kind, by_role, starts_on::text AS s, ends_on::text AS e, was_starts_on::text AS ws, was_ends_on::text AS we, shift_days, stage_dates, note, at
     FROM schedule_rounds WHERE application_id = $1 ORDER BY ordinal`, [q])).rows;
const offerOf = async (q) => (await db.query(
  `SELECT starts_on::text AS s, ends_on::text AS e, duration_days AS days, price::float AS price, negotiation::text AS negotiation, status::text AS status FROM applications WHERE id = $1`, [q])).rows[0];
const stagesOf = async (q) => (await db.query(
  'SELECT stage_key AS k, title, amount::float AS amount, duration_days AS d, ends_on::text AS ends FROM proposed_stages WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const inbox = async (who) => (await db.query(
  'SELECT title, body, actor_id, target_type::text AS target_type, target_id, application_id, by_system FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;
const told = async (t) => [(await inbox(t.customer)).length, (await inbox(t.contractor)).length];
const stageDates = async (...offs) => [{ stageKey: 'a', endsOn: await day(offs[0]) }, { stageKey: 'b', endsOn: await day(offs[1]) }, { stageKey: 'c', endsOn: await day(offs[2]) }];
/** A row the loader or an old state could have left: written as the table's owner, so a proposal with a start in the past exists to be answered. */
const putRow = (q, o) => db.query(
  `INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, starts_on, ends_on, was_starts_on, was_ends_on, shift_days, stage_dates, note, at)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, now() - interval '1 minute')`,
  [q, o.ordinal ?? 1, o.kind ?? 'proposed', o.by, o.s ?? null, o.e ?? null, o.ws ?? null, o.we ?? null, o.shift ?? null, o.stages ? JSON.stringify(o.stages) : null, o.note ?? 'ملاحظة']);

/** An elevated moderator, signed in on a session of its own. */
const mkModerator = async () => {
  const mod = await mk('مشرف', false);
  session[mod] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
    VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  await db.query("INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1, $2, now() + interval '1 hour')", [mod, session[mod]]);
  return mod;
};
const mkNone = '00000000-0000-4000-8000-000000000001';
const YOURS = named('23503', 'quote_is_yours'), ENDED = named('23514', 'schedule_ended'), OPEN = named('23514', 'project_open');
const BLOCKED = named('23514', 'schedule_blocked'), AWAY = named('23514', 'contractor_away'), NEEDS = named('23514', 'schedule_needs_terms');
const MOVED = named('23514', 'schedule_moved'), AGREED = named('23514', 'schedule_agreed'), TURN = named('23514', 'schedule_not_your_turn');
const FULL = named('23514', 'schedule_rounds_full'), NOTHING = named('23514', 'schedule_nothing_waiting'), NOTE_REQ = named('22023', 'schedule_note_required');
const NOTE_LONG = named('22023', 'schedule_note_long'), UNCHANGED = named('23514', 'schedule_unchanged'), LIMIT = named('54000', 'schedule_limit');
const INCOMPLETE = named('22023', 'period_incomplete'), PAST = named('23514', 'start_in_past'), FAR = named('23514', 'start_too_far');
const END_PAST = named('23514', 'end_in_past'), SIZE = named('23514', 'schedule_rounds_stage_dates_size');
const UNDATED = named('23514', 'stages_undated'), KEYS = named('23514', 'stages_changed'), OUTSIDE = named('23514', 'stage_outside_period');
const SAME_END = named('23514', 'stage_same_end'), SHORT = named('23514', 'period_too_short'), BACKWARDS = named('23514', 'applications_period_order');
const TOO_LONG = named('23514', 'applications_period_length'), SHAPE = named('22023', 'schedule_shape'), NAFATH = named('42501', 'nafath_required');

describe('0514 SR the schedule rows', () => {
  test('SR: nothing indexed beyond the key; append only; the app role reads but cannot write; each CHECK holds a kind to its columns', async () => {
    const idx = (await db.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'schedule_rounds'")).rows.map((r) => r.indexname);
    assert.deepEqual(idx, ['schedule_rounds_pkey']);
    const t = await talk();
    const d = await day(15), e = await day(45);
    const ins = (o) => refusal(() => db.query(
      `INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, starts_on, ends_on, was_starts_on, was_ends_on, shift_days, stage_dates, note, at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, now())`,
      [t.q, o.ordinal ?? 1, o.kind, o.by ?? 'contractor', o.s ?? null, o.e ?? null, o.ws ?? null, o.we ?? null, o.shift ?? null, o.stages ? JSON.stringify(o.stages) : null, o.note ?? '']));
    const by = async (what, o, c) => assert.deepEqual(await ins(o), named('23514', c), what);
    assert.equal(await ins({ kind: 'proposed', s: d, e, note: 'رسالة' }), null, 'a good proposed row is accepted (the control)');
    assert.equal(await ins({ ordinal: 2, kind: 'refused', by: 'customer' }), null, 'a good refused row');
    assert.equal(await ins({ ordinal: 3, kind: 'accepted', s: d, e, ws: d, we: e, shift: 0 }), null, 'a good accepted row');
    await by('a refused row names no date', { ordinal: 4, kind: 'refused', s: d, e }, 'schedule_rounds_dates');
    await by('a proposed row names both dates', { ordinal: 4, kind: 'proposed', s: d, note: 'x' }, 'schedule_rounds_dates');
    await by('the end is not before the start', { ordinal: 4, kind: 'proposed', s: e, e: d, note: 'x' }, 'schedule_rounds_dates');
    await by('only an accepted row carries was and shift', { ordinal: 4, kind: 'proposed', s: d, e, ws: d, we: e, shift: 0, note: 'x' }, 'schedule_rounds_was');
    await by('an accepted row carries the dates it replaced', { ordinal: 4, kind: 'accepted', s: d, e, shift: 0 }, 'schedule_rounds_was');
    await by('a proposal comes with a message', { ordinal: 4, kind: 'proposed', s: d, e, note: '   ' }, 'schedule_rounds_note');
    await by('a customer\'s proposal carries no milestone dates', { ordinal: 4, kind: 'proposed', by: 'customer', s: d, e, note: 'x', stages: [{ stageKey: 'a', endsOn: d }] }, 'schedule_rounds_stage_dates');
    await by('a refusal carries none', { ordinal: 4, kind: 'refused', stages: [{ stageKey: 'a', endsOn: d }] }, 'schedule_rounds_stage_dates');
    await by('the tenth row is an answer', { ordinal: 10, kind: 'proposed', s: d, e, note: 'x' }, 'schedule_rounds_last_is_an_answer');
    const wide = Array.from({ length: 12 }, (_, i) => ({ stageKey: `${i}${'k'.repeat(400)}`, endsOn: d }));
    assert.deepEqual(await ins({ ordinal: 4, kind: 'proposed', s: d, e, note: 'x', stages: wide }), SIZE, 'twelve entries of 400-character keys are past the 4,000 bytes the list may take');
    assert.equal(await ins({ ordinal: 4, kind: 'proposed', s: d, e, note: 'x', stages: wide.map((x) => ({ ...x, stageKey: x.stageKey.slice(0, 60) })) }), null, 'and keys of the length the milestones allow are within them');
    assert.deepEqual(await refusal(() => db.query(
      `INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, note, at) VALUES ($1, 11, 'refused', 'customer', '', now())`, [t.q])),
      named('23514', 'schedule_rounds_ordinal_check'), 'no eleventh row');
    assert.deepEqual(await refusal(() => db.query(
      `INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, note, at) VALUES ($1, 5, 'refused', 'customer', $2, now())`, [t.q, 'ب'.repeat(281)])),
      named('23514', 'schedule_rounds_note_check'), 'a note is 280 characters at most');
    // Append only: even the owner's connection cannot change or delete a row outside ETL mode.
    assert.equal((await refusal(() => db.query('UPDATE schedule_rounds SET note = $2 WHERE application_id = $1', [t.q, 'x'])))?.constraint, 'append_only');
    assert.equal((await refusal(() => db.query('DELETE FROM schedule_rounds WHERE application_id = $1', [t.q])))?.constraint, 'append_only');
    // The app role: SELECT only.
    for (const sql of [`INSERT INTO schedule_rounds (application_id, ordinal, kind, by_role, note, at) VALUES ($1, 9, 'refused', 'customer', '', now())`,
                       'UPDATE schedule_rounds SET note = $2 WHERE application_id = $1', 'DELETE FROM schedule_rounds WHERE application_id = $1']) {
      const r = await refusal(() => asApp(t.customer, sql, sql.startsWith('UPDATE') ? [t.q, 'x'] : [t.q]));
      assert.equal(r?.code, '42501', `the app role wrote: ${sql}`);
    }
    const acl = (await db.query("SELECT relacl::text AS a, relrowsecurity AS rls FROM pg_class WHERE relname = 'schedule_rounds'")).rows[0];
    assert.equal(acl.rls, true);
    assert.ok(!/mokawlon_worker|mokawlon_ro/.test(acl.a) && /mokawlon_app=r\//.test(acl.a), `grants: ${acl.a}`);
  });

  test('SR-RLS: the offer\'s two parties and an elevated moderator read its rows; a rival, a stranger and a moderator who has not elevated read none', async () => {
    const t = await talk();
    await propose(t.contractor, t, await day(12), await day(42));
    const rival = await mk('مقاول منافس'), stranger = await mk('زائر', false), listed = await mk('مشرف غير مرفوع', false);
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [listed]);
    const mod = await mkModerator();
    const count = (who) => asApp(who, 'SELECT count(*)::int AS c FROM schedule_rounds WHERE application_id = $1', [t.q]).then((r) => r.rows[0].c);
    assert.deepEqual([await count(t.contractor), await count(t.customer), await count(mod)], [1, 1, 1], 'the contractor, the customer, an elevated moderator');
    assert.deepEqual([await count(rival), await count(stranger), await count(listed)], [0, 0, 0], 'a rival, a stranger, a listed moderator who has not elevated');
    for (const role of ['mokawlon_worker', 'mokawlon_ro']) {
      const c = new pg.Client({ connectionString: OWNER_URL.replace('mokawlon_owner', role) }); await c.connect();
      try { assert.equal((await refusal(() => c.query('SELECT 1 FROM schedule_rounds LIMIT 1')))?.code, '42501', `${role} reads nothing`); } finally { await c.end(); }
    }
  });
});

describe('0514 SC the door', () => {
  test('SC-PROPOSE: each side proposes; the other is told once, with the offer\'s id; the offer is not moved; the actor is told nothing', async () => {
    const t = await talk({ stages: true });
    const before = [await offerOf(t.q), await stagesOf(t.q)];
    const s = await day(12), e = await day(42);
    assert.equal(await propose(t.customer, t, s, e, { note: 'أريد البدء بعد أسبوعين', stages: await stageDates(22, 32, 42) }), 1);
    assert.deepEqual(await told(t), [0, 1], 'only the contractor is told of the customer\'s proposal');
    let [m] = await inbox(t.contractor);
    assert.equal(m.title, 'اقتراح موعد جديد');
    assert.equal(m.body, `موعد جديد للتنفيذ مقترح من سالم: من ${label(s)} إلى ${label(e)}: "${FSI}أريد البدء بعد أسبوعين${PDI}"`);
    assert.equal(m.application_id, t.q); assert.equal(m.target_id, t.req); assert.equal(m.target_type, 'request'); assert.equal(m.actor_id, t.customer); assert.equal(m.by_system, false);
    assert.deepEqual([await offerOf(t.q), await stagesOf(t.q)], before, 'a proposal moves nothing');
    assert.equal((await rowsOf(t.q))[0].by_role, 'customer');
    assert.equal((await rowsOf(t.q))[0].stage_dates, null, 'a customer\'s proposal stores no milestone dates, whatever was sent');
    // The contractor answers with his own proposal: a counter, to the customer, by his name, with the milestones' dates.
    const s2 = await day(14), e2 = await day(44);
    assert.equal(await propose(t.contractor, t, s2, e2, { stages: await stageDates(24, 34, 44), note: 'هذا الأنسب للمواد' }), 2);
    assert.deepEqual(await told(t), [1, 1], 'the customer is told of the counter; the contractor of nothing more');
    [m] = await inbox(t.customer);
    assert.equal(m.title, 'موعد جديد مقابل');
    assert.equal(m.body, `موعد جديد للتنفيذ مقترح من مؤسسة البناء الحديث: من ${label(s2)} إلى ${label(e2)}: "${FSI}هذا الأنسب للمواد${PDI}"`);
    assert.equal(m.application_id, t.q);
    assert.equal((await rowsOf(t.q))[1].stage_dates.length, 3);
    assert.deepEqual([await offerOf(t.q), await stagesOf(t.q)], before);
  });

  test('SC-ANSWER: an accept applies the dates, the length, each milestone\'s date and days in one transaction and keeps the `was` pair; a refusal moves nothing; both answer the other side', async () => {
    const t = await talk({ stages: true });
    const s = await day(12), e = await day(42);
    await propose(t.contractor, t, s, e, { stages: await stageDates(22, 32, 42) });
    const n = await sched(t.customer, t, 'accepted', { note: 'موافق' });
    assert.equal(n, 2);
    const o = await offerOf(t.q);
    assert.deepEqual([o.s, o.e, o.days, o.price, o.negotiation], [s, e, 31, 150000, 'none'], 'the dates and their length; the price and the talk are not touched');
    assert.deepEqual(await stagesOf(t.q), [
      { k: 'a', title: 'الأساسات', amount: 60000, d: 11, ends: await day(22) },
      { k: 'b', title: 'الهيكل', amount: 50000, d: 10, ends: await day(32) },
      { k: 'c', title: 'التشطيب', amount: 40000, d: 10, ends: await day(42) }], 'ends and days by key; titles and amounts untouched');
    const r = (await rowsOf(t.q))[1];
    assert.deepEqual([r.kind, r.by_role, r.s, r.e, r.ws, r.we, r.shift_days, r.note], ['accepted', 'customer', s, e, await day(10), await day(40), 0, 'موافق']);
    assert.equal(r.stage_dates.length, 3);
    assert.equal(await sched(t.contractor, t, 'refused').then(() => 'x', (e2) => e2.constraint), 'schedule_agreed', 'an agreement is final: nothing is answered after it');
    const [m] = await inbox(t.contractor);
    assert.equal(m.title, 'تم قبول الموعد الجديد');
    assert.equal(m.body, `موافقة من سالم على الموعد الجديد: من ${label(s)} إلى ${label(e)}: "${FSI}موافق${PDI}"`);
    // A refusal: nothing moves, the proposer is told with the reason.
    const u = await talk({ stages: true });
    const before = [await offerOf(u.q), await stagesOf(u.q)];
    await propose(u.customer, u, await day(12), await day(42));
    assert.equal(await sched(u.contractor, u, 'refused', { note: 'المواد لا تصل قبل ذلك' }), 2);
    assert.deepEqual([await offerOf(u.q), await stagesOf(u.q)], before);
    const rr = (await rowsOf(u.q))[1];
    assert.deepEqual([rr.kind, rr.s, rr.e, rr.ws, rr.shift_days, rr.stage_dates], ['refused', null, null, null, null, null]);
    const [rm] = await inbox(u.customer);
    assert.equal(rm.title, 'تم رفض الموعد الجديد');
    assert.equal(rm.body, `رفض من مؤسسة البناء الحديث للموعد الجديد: "${FSI}المواد لا تصل قبل ذلك${PDI}"`);
    // After a refusal either side may propose again.
    assert.equal(await propose(u.contractor, u, await day(13), await day(43), { stages: await stageDates(23, 33, 43) }), 3);
  });

  test('SC-ANSWER-CONTRACTOR: the contractor accepts a customer\'s proposal with the fit of his milestones, in the same call; without them it is stages_undated', async () => {
    const t = await talk({ stages: true });
    const s = await day(12), e = await day(42);
    await propose(t.customer, t, s, e);
    assert.deepEqual(await schedRefused(t.contractor, t, 'accepted'), UNDATED);
    assert.deepEqual(await schedRefused(t.contractor, t, 'accepted', { stages: [{ stageKey: 'a', endsOn: await day(22) }] }), KEYS);
    assert.deepEqual(await schedRefused(t.contractor, t, 'accepted', { stages: await stageDates(22, 22, 42) }), SAME_END);
    assert.deepEqual(await schedRefused(t.contractor, t, 'accepted', { stages: await stageDates(22, 32, 43) }), OUTSIDE);
    assert.equal(await rowsOf(t.q).then((x) => x.length), 1, 'each refusal wrote nothing');
    assert.equal(await sched(t.contractor, t, 'accepted', { stages: await stageDates(22, 32, 42) }), 2);
    const o = await offerOf(t.q);
    assert.deepEqual([o.s, o.e], [s, e]);
    assert.deepEqual((await stagesOf(t.q)).map((x) => [x.ends, x.d]), [[await day(22), 11], [await day(32), 10], [await day(42), 10]]);
    const [m] = await inbox(t.customer);
    assert.match(m.body, /^موافقة من مؤسسة البناء الحديث على الموعد الجديد/);
    // A customer's accept of a CONTRACTOR's own proposal, and a contractor's accept of his own, are not answers.
    const u = await talk();
    await propose(u.customer, u, await day(12), await day(42));
    assert.deepEqual(await schedRefused(u.customer, u, 'accepted'), NOTHING, 'the proposer cannot answer his own proposal');
    assert.deepEqual(await schedRefused(u.customer, u, 'refused'), NOTHING);
  });

  test('SC-AS-CUSTOMER (H3): the customer\'s accept moves the milestones\' dates through the exemption and through nothing else', async () => {
    const t = await talk({ stages: true });
    await propose(t.contractor, t, await day(12), await day(42), { stages: await stageDates(22, 32, 42) });
    // WHICH LAYER STOPS HIM (measured, the review of 0514, LOW-5): row security does NOT keep a customer out of his contractor's milestones (`proposed_stages_party` is
    // FOR ALL and admits both parties), and the column grants stop only `ends_on`. For every other column, and for a DELETE, the app role's own write REACHES
    // trg_proposed_stages_offer, which is then the ONLY guard. So the app role is asserted by the message of the layer that stopped it, and the trigger is also asserted
    // as the table's owner carrying the identity (what a definer run by the customer is), where the exemption is also tested.
    const stoppedBy = async (sql) => { try { await asApp(t.customer, sql, [t.q]); return null; } catch (e) { return `${e.code}: ${e.message}`; } };
    assert.match(await stoppedBy('UPDATE proposed_stages SET ends_on = ends_on + 1 WHERE application_id = $1'), /^42501: permission denied/, 'ends_on: the column grant');
    for (const sql of ["UPDATE proposed_stages SET title = 'x' WHERE application_id = $1", 'UPDATE proposed_stages SET duration_days = duration_days + 1 WHERE application_id = $1',
                       'DELETE FROM proposed_stages WHERE application_id = $1']) {
      assert.match(await stoppedBy(sql), /^42501: a quote's milestones are the contractor's offer/, `the TRIGGER is the only guard: ${sql}`);
    }
    const asOwnerAsCustomer = async (steps) => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [t.customer]);
        return await steps();
      } finally { await db.query('ROLLBACK'); }
    };
    const trigger = (sql) => refusal(() => asOwnerAsCustomer(() => db.query(sql, [t.q])));
    // With no accepted row of his own in the transaction the trigger refuses him, whatever the statement.
    for (const sql of ['UPDATE proposed_stages SET ends_on = ends_on + 1 WHERE application_id = $1', "UPDATE proposed_stages SET title = 'x' WHERE application_id = $1",
                       'DELETE FROM proposed_stages WHERE application_id = $1', 'UPDATE proposed_stages SET ends_on = ends_on WHERE application_id = $1']) {
      assert.deepEqual(await trigger(sql), named('42501', null), `the trigger, no accepted row: ${sql}`);
    }
    // In the transaction of the accept, nothing but the adopted values passes: each forgery is refused by the trigger and the whole transaction is rolled back.
    const forge = (sql) => refusal(() => asOwnerAsCustomer(async () => {
      await db.query(SCHED, schedArgs(t.q, 'accepted', {}));
      await db.query('SAVEPOINT f');
      await db.query(sql, [t.q]);
    }));
    assert.deepEqual(await forge("UPDATE proposed_stages SET ends_on = ends_on + 1 WHERE application_id = $1 AND stage_key = 'a'"), named('42501', null), 'another date than the one adopted');
    assert.deepEqual(await forge("UPDATE proposed_stages SET title = 'x' WHERE application_id = $1"), named('42501', null), 'a title');
    assert.deepEqual(await forge("UPDATE proposed_stages SET amount = 1 WHERE application_id = $1"), named('42501', null), 'an amount');
    assert.deepEqual(await forge("UPDATE proposed_stages SET note = 'x' WHERE application_id = $1"), named('42501', null), 'a note');
    assert.deepEqual(await forge("UPDATE proposed_stages SET duration_days = duration_days + 1 WHERE application_id = $1 AND stage_key = 'b'"), named('42501', null), 'a days figure that is not the one computed');
    assert.deepEqual(await forge("DELETE FROM proposed_stages WHERE application_id = $1 AND stage_key = 'a'"), named('42501', null), 'a delete');
    assert.deepEqual(await forge("INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note) VALUES ($1, 9, 'z', 'x', 1, 1, '')"), named('42501', null), 'an insert');
    assert.equal((await rowsOf(t.q)).length, 1, 'nothing of the forgeries remained');
    // The door itself, as the customer (the app role): the dates move.
    assert.equal(await sched(t.customer, t, 'accepted'), 2);
    assert.deepEqual((await stagesOf(t.q)).map((x) => x.ends), [await day(22), await day(32), await day(42)]);
    // The exemption is the accepted row's OWN transaction: afterwards, even a write of the very values it adopted is refused (a row from an earlier transaction is not enough).
    assert.deepEqual(await trigger('UPDATE proposed_stages SET ends_on = ends_on WHERE application_id = $1'), named('42501', null), 'the same values, in a later transaction');
    // The same transaction under another identity: the exemption is the OFFER'S customer's, nobody else's.
    const stranger = await mk('غريب', false);
    const w = await talk({ stages: true });
    await propose(w.contractor, w, await day(12), await day(42), { stages: await stageDates(22, 32, 42) });
    assert.deepEqual(await refusal(async () => {
      await db.query('BEGIN');
      try {
        await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [w.customer]);
        await db.query(SCHED, schedArgs(w.q, 'accepted', {}));
        await db.query("SELECT set_config('app.account_id',$1,true)", [stranger]);
        await db.query('UPDATE proposed_stages SET ends_on = ends_on WHERE application_id = $1', [w.q]);
      } finally { await db.query('ROLLBACK'); }
    }), named('42501', null), 'a stranger, in the accepted row\'s own transaction');
  });

  test('SC-AFTER-START (H4): a proposal accepted after its start has passed moves forward by the delay, the length kept, both directions; a start it did not move is not shifted', async () => {
    const today = await day(0);
    // The contractor accepts a customer's proposal made when its start was 3 days ago (put there as the table's owner: the door refuses a past start).
    const t = await talk({ stages: true });
    await putRow(t.q, { by: 'customer', s: await day(-3), e: await day(27) });
    assert.equal(await sched(t.contractor, t, 'accepted', { stages: await stageDates(7, 17, 27) }), 2);
    let o = await offerOf(t.q);
    assert.deepEqual([o.s, o.e, o.days], [today, await day(30), 31], 'start today, the length kept (31 days)');
    assert.deepEqual((await stagesOf(t.q)).map((x) => [x.ends, x.d]), [[await day(10), 11], [await day(20), 10], [await day(30), 10]], 'every milestone moved by three days; days follow');
    let r = (await rowsOf(t.q))[1];
    assert.deepEqual([r.s, r.e, r.ws, r.we, r.shift_days], [today, await day(30), await day(10), await day(40), 3]);
    assert.deepEqual(r.stage_dates.map((x) => x.endsOn), [await day(10), await day(20), await day(30)], 'the row keeps what was ADOPTED');
    let [m] = await inbox(t.customer);
    assert.equal(m.body, `موافقة من مؤسسة البناء الحديث على الموعد الجديد: من ${label(today)} إلى ${label(await day(30))}، ونُقلت المواعيد لأن الموعد قُبل في ${label(today)}`);
    // The customer accepts a contractor's proposal whose start has passed: the milestones as proposed, moved by the same delay.
    const u = await talk({ stages: true });
    await putRow(u.q, { by: 'contractor', s: await day(-3), e: await day(27), stages: await stageDates(7, 17, 27) });
    assert.equal(await sched(u.customer, u, 'accepted'), 2);
    o = await offerOf(u.q);
    assert.deepEqual([o.s, o.e], [today, await day(30)]);
    assert.deepEqual((await stagesOf(u.q)).map((x) => [x.ends, x.d]), [[await day(10), 11], [await day(20), 10], [await day(30), 10]]);
    // YESTERDAY (review LOW-3): a proposal that started yesterday is shifted by one day, not refused: the boundary is `< today`.
    const yd = await talk();
    await putRow(yd.q, { by: 'customer', s: await day(-1), e: await day(29) });
    assert.equal(await sched(yd.contractor, yd, 'accepted'), 2);
    const ydr = (await rowsOf(yd.q))[1];
    assert.deepEqual([ydr.shift_days, ydr.s, ydr.e, (await offerOf(yd.q)).s], [1, today, await day(30), today], 'shifted by one day');
    // An accepted start that is today, or later, is not moved.
    const v = await talk({ stages: true });
    await putRow(v.q, { by: 'contractor', s: today, e: await day(30), stages: await stageDates(10, 20, 30) });
    await sched(v.customer, v, 'accepted');
    assert.equal((await rowsOf(v.q))[1].shift_days, 0);
    assert.equal((await offerOf(v.q)).s, today);
    // An end-only proposal on an offer whose own start has lapsed (a late visit): allowed, and the accept moves nothing but the end (the hire's shift is that start's).
    const w = await talk();
    await db.query("ALTER TABLE applications DISABLE TRIGGER applications_period_days"); // keep the fixture's own period as written
    await db.query('UPDATE applications SET starts_on = $2::date, ends_on = $3::date WHERE id = $1', [w.q, await day(-2), await day(30)]);
    await db.query("ALTER TABLE applications ENABLE TRIGGER applications_period_days");
    assert.equal(await propose(w.customer, w, await day(-2), await day(45)), 1, 'an end-only proposal is allowed on a lapsed start');
    await sched(w.contractor, w, 'accepted');
    assert.deepEqual([(await offerOf(w.q)).s, (await offerOf(w.q)).e, (await rowsOf(w.q))[1].shift_days], [await day(-2), await day(45), 0], 'no shift of a start the proposal did not move');
    // Today is Riyadh's, not the session's: in a zone whose date is another one, the delay is the same.
    const tz = (await db.query("SELECT CASE WHEN (now() AT TIME ZONE 'Pacific/Kiritimati')::date <> (now() AT TIME ZONE 'Asia/Riyadh')::date THEN 'Pacific/Kiritimati' ELSE 'Pacific/Pago_Pago' END AS z")).rows[0].z;
    assert.notEqual((await db.query('SELECT (now() AT TIME ZONE $1)::date::text AS d', [tz])).rows[0].d, today, 'the zone chosen has another date than Riyadh');
    const x = await talk();
    await putRow(x.q, { by: 'customer', s: await day(-3), e: await day(27) });
    await sched(x.contractor, x, 'accepted', { tz });
    assert.deepEqual([(await rowsOf(x.q))[1].shift_days, (await offerOf(x.q)).s], [3, today], `today is Riyadh's, not ${tz}'s`);
  });

  test('SC-VALIDATE: every date rule at a proposal under its name; a refused proposal and a passed one both leave the offer and its milestones as they were', async () => {
    const t = await talk({ stages: true });
    const before = [await offerOf(t.q), await stagesOf(t.q)];
    const ok = { stages: await stageDates(22, 32, 42) };
    const s = await day(12), e = await day(42);
    const refusedBy = async (what, who, o, c) => assert.deepEqual(await schedRefused(who, t, 'proposed', { note: 'سبب', ...o }), c, what);
    await refusedBy('no end', t.contractor, { start: s, ...ok }, INCOMPLETE);
    await refusedBy('no start', t.customer, { end: e }, INCOMPLETE);
    await refusedBy('the end before the start', t.customer, { start: e, end: s }, BACKWARDS);
    await refusedBy('a period of ten years', t.customer, { start: s, end: await day(4000) }, TOO_LONG);
    await refusedBy('a start in the past (contractor)', t.contractor, { start: await day(-1), end: e, stages: await stageDates(5, 20, 40) }, PAST);
    await refusedBy('a start in the past (customer)', t.customer, { start: await day(-1), end: e }, PAST);
    await refusedBy('a start more than a year ahead (contractor)', t.contractor, { start: await day(400), end: await day(430), stages: await stageDates(410, 420, 430) }, FAR);
    await refusedBy('a start more than a year ahead (customer)', t.customer, { start: await day(400), end: await day(430) }, FAR);
    await refusedBy('milestones undated', t.contractor, { start: s, end: e }, UNDATED);
    await refusedBy('milestones with another key set', t.contractor, { start: s, end: e, stages: [{ stageKey: 'a', endsOn: s }, { stageKey: 'z', endsOn: e }, { stageKey: 'c', endsOn: e }] }, KEYS);
    await refusedBy('a milestone outside the period', t.contractor, { start: s, end: e, stages: await stageDates(22, 32, 43) }, OUTSIDE);
    await refusedBy('two milestones on one day', t.contractor, { start: s, end: e, stages: await stageDates(22, 22, 42) }, SAME_END);
    await refusedBy('a shape that is not a list', t.contractor, { start: s, end: e, stages: { a: 1 } }, SHAPE);
    await refusedBy('a day that is not a day', t.contractor, { start: s, end: e, stages: [{ stageKey: 'a', endsOn: '12/1' }, { stageKey: 'b', endsOn: s }, { stageKey: 'c', endsOn: e }] }, SHAPE);
    await refusedBy('the offer\'s own schedule again (customer)', t.customer, { start: await day(10), end: await day(40) }, UNCHANGED);
    await refusedBy('the offer\'s own schedule again (contractor)', t.contractor, { start: await day(10), end: await day(40), stages: await stageDates(20, 30, 40) }, UNCHANGED);
    assert.deepEqual([await offerOf(t.q), await stagesOf(t.q), (await rowsOf(t.q)).length], [...before, 0], 'refusals wrote nothing and changed nothing');
    // The same period with another milestone date is a schedule to talk about.
    assert.equal(await propose(t.contractor, t, await day(10), await day(40), { stages: await stageDates(21, 30, 40) }), 1);
    // THE UNWIND: a proposal that passes was applied to be checked and put back.
    assert.deepEqual([await offerOf(t.q), await stagesOf(t.q)], before, 'a passed proposal leaves the offer as it was: the trial write is unwound');
    // An end-only proposal passes on a lapsed start, and a contractor's period may begin today.
    const u = await talk({ stages: true });
    assert.equal(await propose(u.contractor, u, await day(0), await day(40), { stages: await stageDates(10, 20, 40) }), 1, 'today is not the past');
  });

  test('SC-LEGACY-SUMS (M5): an offer whose milestones do not add up to its price can still be proposed on and accepted: dates are the talk\'s, sums are not', async () => {
    const t = await talk({ stages: true });
    await inEtl('UPDATE proposed_stages SET amount = amount + 1000 WHERE application_id = $1 AND stage_key = $2', [t.q, 'a']);   // 151,000 against 150,000
    assert.equal(await propose(t.customer, t, await day(12), await day(42)), 1);
    assert.equal(await sched(t.contractor, t, 'accepted', { stages: await stageDates(22, 32, 42) }), 2);
    const u = await talk({ stages: true });
    await inEtl('UPDATE proposed_stages SET amount = 1 WHERE application_id = $1 AND stage_key = $2', [u.q, 'a']);
    assert.equal(await propose(u.contractor, u, await day(12), await day(42), { stages: await stageDates(22, 32, 42) }), 1, 'a contractor\'s proposal is held to the date rules, never the sums');
    assert.equal(await sched(u.customer, u, 'accepted'), 2);
  });

  test('SC-KEYS (M4): the milestones\' keys changed under a waiting contractor\'s proposal: the customer\'s accept is stages_changed, a refusal and a counter still pass', async () => {
    const t = await talk({ stages: true });
    await propose(t.contractor, t, await day(12), await day(42), { stages: await stageDates(22, 32, 42) });
    await inEtl("UPDATE proposed_stages SET stage_key = 'z' WHERE application_id = $1 AND stage_key = 'a'", [t.q]);     // what the deployed site's re-file can do
    assert.deepEqual(await schedRefused(t.customer, t, 'accepted'), KEYS);
    assert.equal((await rowsOf(t.q)).length, 1);
    assert.equal(await sched(t.customer, t, 'refused'), 2, 'a refusal passes');
    const u = await talk({ stages: true });
    await propose(u.contractor, u, await day(12), await day(42), { stages: await stageDates(22, 32, 42) });
    await inEtl("DELETE FROM proposed_stages WHERE application_id = $1", [u.q]);                                            // an offer that lost its milestones
    assert.deepEqual(await schedRefused(u.customer, u, 'accepted'), KEYS, 'a proposal that dated milestones the offer no longer has');
  });

  test('SC-TOO-SHORT (M6): a customer\'s period shorter than the offer\'s milestones is period_too_short; as many days as milestones passes', async () => {
    const t = await talk({ stages: true });
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: await day(12), end: await day(13), note: 'قصير' }), SHORT);
    assert.equal(await propose(t.customer, t, await day(12), await day(14)), 1, 'three days for three milestones');
    assert.equal(await sched(t.contractor, t, 'accepted', { stages: await stageDates(12, 13, 14) }), 2, 'and the contractor can fit them: one a day');
  });

  test('SC-TURN, SC-CAP: no two proposals in a row by one side; ten rows, the tenth only an answer, the eleventh nothing', async () => {
    const t = await talk();
    await propose(t.customer, t, await day(11), await day(41));
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: await day(12), end: await day(42), note: 'x' }), TURN);
    // Alternate proposals until nine rows: the contractor's counter answers the customer's, and so on.
    const sides = [t.contractor, t.customer];
    for (let i = 2; i <= 9; i++) {
      await db.query("DELETE FROM rate_limits WHERE scope = 'schedule' AND key LIKE '%' || $1::text", [t.q]);
      assert.equal(await propose(sides[(i - 1) % 2 === 1 ? 0 : 1], t, await day(10 + i), await day(40 + i)), i);
    }
    assert.equal((await rowsOf(t.q)).length, 9);
    // The tenth cannot be a proposal (the latest is the customer's; the contractor's would be the tenth).
    assert.deepEqual(await schedRefused(t.contractor, t, 'proposed', { start: await day(30), end: await day(60), note: 'x' }), FULL);
    assert.equal(await sched(t.contractor, t, 'refused'), 10, 'the tenth is an answer');
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: await day(30), end: await day(60), note: 'x' }), FULL, 'nothing at the eleventh');
    assert.deepEqual(await schedRefused(t.customer, t, 'refused'), FULL);
    assert.equal((await rowsOf(t.q)).length, 10);
  });

  test('SC-AFTER-AGREED (LOW-2): the agreed schedule is final: any move after an accept is schedule_agreed, a proposal and an answer alike', async () => {
    const t = await talk();
    await propose(t.contractor, t, await day(12), await day(42));
    await sched(t.customer, t, 'accepted');
    for (const [who, kind] of [[t.contractor, 'proposed'], [t.customer, 'proposed'], [t.contractor, 'accepted'], [t.customer, 'refused']]) {
      assert.deepEqual(await schedRefused(who, t, kind, { start: await day(20), end: await day(50), note: 'x' }), AGREED, `${kind} after the agreement`);
    }
  });

  test('SC-STALE (LOW-5): the page that read another number of rows is schedule_moved; a null reads nothing; the right number passes', async () => {
    const t = await talk();
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: await day(12), end: await day(42), note: 'x', seen: 1 }), MOVED);
    assert.equal(await propose(t.customer, t, await day(12), await day(42), { seen: 0 }), 1);
    assert.deepEqual(await schedRefused(t.contractor, t, 'refused', { seen: 0 }), MOVED);
    assert.equal(await sched(t.contractor, t, 'refused', { seen: 1 }), 2);
  });

  test('SC-NOTE: a proposal needs a message; at most 280 code points (marks and emoji counted as code points), on every kind', async () => {
    const t = await talk();
    const s = await day(12), e = await day(42);
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: s, end: e }), NOTE_REQ);
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: s, end: e, note: '  \t ' }), NOTE_REQ);
    const emoji = '😀'.repeat(280), marks = 'بَ'.repeat(140);
    assert.equal(await propose(t.customer, t, s, e, { note: emoji }), 1, '280 astral code points (560 UTF-16 units) pass');
    assert.deepEqual(await schedRefused(t.contractor, t, 'refused', { note: '😀'.repeat(281) }), NOTE_LONG);
    assert.deepEqual(await schedRefused(t.contractor, t, 'refused', { note: 'ب'.repeat(281) }), NOTE_LONG);
    assert.equal(await sched(t.contractor, t, 'refused', { note: marks }), 2, '140 letters with a mark each are 280 code points');
    const u = await talk();
    await propose(u.customer, u, s, e);
    assert.deepEqual(await schedRefused(u.contractor, u, 'accepted', { note: marks + 'ب' }), NOTE_LONG);
    assert.equal(await sched(u.contractor, u, 'accepted', {}), 2, 'an answer\'s note is optional');
  });

  test('SC-PRICELESS (LOW-1): an offer with no price, or no dates, has no schedule talk, for either side and every kind', async () => {
    for (const o of [{ price: 0 }, { dates: false }]) {
      const t = await talk(o);
      for (const [who, kind] of [[t.customer, 'proposed'], [t.contractor, 'proposed'], [t.customer, 'accepted']]) {
        assert.deepEqual(await schedRefused(who, t, kind, { start: await day(12), end: await day(42), note: 'x' }), NEEDS, JSON.stringify(o));
      }
      assert.deepEqual(await schedRefused(t.contractor, t, 'refused'), NOTHING, 'a refusal is not asked for terms: with no proposal waiting it is the answer\'s own refusal');
    }
  });

  test('SC-LEGACY (OD17): offers as the loader writes them — a length of days and no dates, the old cost_* columns, a message of 900 characters — have no schedule talk until «حدد السعر» gives them dates; no row exists for them', async () => {
    const t = await talk({ dates: false });
    await inEtl("UPDATE applications SET duration_days = 30, cost_labour = 60000, cost_materials = 40000, message = $2 WHERE id = $1", [t.q, 'ب'.repeat(900)]);
    assert.deepEqual((await offerOf(t.q)).s, null);
    for (const [who, kind] of [[t.customer, 'proposed'], [t.contractor, 'proposed'], [t.customer, 'accepted']]) {
      assert.deepEqual(await schedRefused(who, t, kind, { start: await day(12), end: await day(42), note: 'x' }), NEEDS, `${kind}: a length with no dates is no period`);
    }
    assert.equal((await rowsOf(t.q)).length, 0, 'the loader writes no schedule row and the door wrote none');
    // «حدد السعر» gives it dates (B4a's door), and the talk exists from then on.
    await asApp(t.contractor, 'SELECT quote_price_set($1, NULL, NULL, NULL, $2::date, $3::date, NULL)', [t.req, await day(10), await day(40)]);
    assert.equal(await propose(t.customer, t, await day(12), await day(42)), 1);
  });

  test('SC-REFUSE-WITHOUT-TERMS (review LOW-1): an offer that lost its price or its dates while a proposal waited can still be REFUSED; an accept and a proposal still need terms', async () => {
    const t = await talk({ stages: true });
    await propose(t.contractor, t, await day(12), await day(42), { stages: await stageDates(22, 32, 42) });
    await inEtl('UPDATE applications SET price = 0, filed_price = 0 WHERE id = $1', [t.q]);                // the deployed D13 re-file can put a price back to zero
    assert.deepEqual(await schedRefused(t.customer, t, 'accepted'), NEEDS);
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: await day(14), end: await day(44), note: 'x' }), NEEDS);
    assert.equal(await sched(t.customer, t, 'refused', { note: 'لا' }), 2, 'the customer can say no');
    const u = await talk();
    await propose(u.customer, u, await day(12), await day(42));
    await inEtl('UPDATE applications SET starts_on = NULL, ends_on = NULL WHERE id = $1', [u.q]);
    assert.deepEqual(await schedRefused(u.contractor, u, 'accepted'), NEEDS);
    assert.equal(await sched(u.contractor, u, 'refused'), 2, 'and the contractor, when the dates are gone');
  });

  test('SC-END-PAST (review LOW-2): a proposal whose END is before today in Riyadh is refused, by either side; today is allowed; Riyadh\'s day, not the session\'s', async () => {
    const lapsed = async () => {                                  // an offer whose own start has lapsed (a late visit): an end-only proposal passes the start rules
      const t = await talk();
      await inEtl('UPDATE applications SET starts_on = $2::date, ends_on = $3::date WHERE id = $1', [t.q, await day(-20), await day(30)]);
      return t;
    };
    const t = await lapsed();
    const s = await day(-20);
    for (const who of [t.customer, t.contractor]) {
      assert.deepEqual(await schedRefused(who, t, 'proposed', { start: s, end: await day(-5), note: 'x' }), END_PAST, 'an agreed schedule that is already over');
      assert.deepEqual(await schedRefused(who, t, 'proposed', { start: s, end: await day(-1), note: 'x' }), END_PAST, 'yesterday');
    }
    assert.equal((await rowsOf(t.q)).length, 0, 'nothing written');
    assert.equal(await propose(t.customer, t, s, await day(0)), 1, 'today is not the past');
    // Riyadh's day: in a zone whose date is behind (or ahead of) Riyadh's, yesterday is still refused and today still passes.
    const riyadh = await day(0);
    let differing = 0;
    for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      const there = (await db.query('SELECT (now() AT TIME ZONE $1)::date::text AS d', [tz])).rows[0].d;
      if (there === riyadh) continue;
      differing++;
      const u = await lapsed();
      const yesterday = await day(-1);
      const refused = await refusal(() => asApp(u.customer, SCHED, schedArgs(u.q, 'proposed', { start: s, end: yesterday, note: 'x' }), tz));
      assert.deepEqual(refused, END_PAST, `yesterday in Riyadh, in ${tz} (its date is ${there})`);
      assert.equal(await sched(u.customer, u, 'proposed', { start: s, end: riyadh, note: 'x', tz }), 1, `today in Riyadh, in ${tz}`);
    }
    assert.ok(differing >= 1, 'a zone with another date than Riyadh\'s was found, so the boundary was exercised');
  });

  test('SC-STAGEKEYS (review NIT-10): twelve milestones with sixty-character emoji keys are stored; keys no client generates (control characters, 6 bytes each in the list) are refused by name', async () => {
    const mkTwelve = async (filler) => {
      const t = await talk();
      const keys = Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}${filler.repeat(58)}`);
      await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
                   SELECT $1, w.n::smallint, w.k, 'مرحلة ' || w.n, 12500, 1, '', ($2::date + w.n::int)
                     FROM jsonb_array_elements_text($3::jsonb) WITH ORDINALITY AS w(k, n)`, [t.q, await day(10), JSON.stringify(keys)]);
      return { t, stages: keys.map((k, i) => ({ stageKey: k, endsOn: null, n: i })) };
    };
    const { t, stages } = await mkTwelve('😀');
    const dated = await Promise.all(stages.map(async (x) => ({ stageKey: x.stageKey, endsOn: await day(13 + x.n) })));
    assert.equal(await propose(t.contractor, t, await day(12), await day(42), { stages: dated }), 1, 'the list is 3,265 bytes and is stored');
    const c = await mkTwelve('\u0001');
    const datedC = await Promise.all(c.stages.map(async (x) => ({ stageKey: x.stageKey, endsOn: await day(13 + x.n) })));
    assert.deepEqual(await schedRefused(c.t.contractor, c.t, 'proposed', { start: await day(12), end: await day(42), stages: datedC, note: 'x' }), SIZE, 'refused by the table\'s own named bound');
  });

  test('SC-STATE: the offer\'s and the project\'s state, each by name; nothing written, nobody told', async () => {
    const mkp = async (o) => { const t = await talk(o); await propose(t.customer, t, await day(12), await day(42)); await db.query("DELETE FROM rate_limits WHERE scope = 'schedule' AND key LIKE '%' || $1::text", [t.q]); return t; };
    const probe = async (t, c, kinds = [['proposed', t.contractor], ['proposed', t.customer], ['accepted', t.contractor], ['refused', t.contractor]]) => {
      const rowsBefore = (await rowsOf(t.q)).length, toldBefore = await told(t);
      for (const [kind, who] of kinds) assert.deepEqual(await schedRefused(who, t, kind, { start: await day(14), end: await day(44), note: 'x' }), c, kind);
      assert.equal((await rowsOf(t.q)).length, rowsBefore); assert.deepEqual(await told(t), toldBefore);
    };
    let t = await mkp({}); await inEtl("UPDATE requests SET status = 'closed' WHERE id = $1", [t.req]); await probe(t, OPEN);
    await inEtl("UPDATE requests SET status = 'open' WHERE id = $1", [t.req]);
    assert.equal(await sched(t.contractor, t, 'refused'), 2, 'reopened: the talk is back as it was');
    t = await mkp({}); await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [t.req]); await probe(t, OPEN);
    t = await mkp({}); await inEtl('UPDATE requests SET owner_visible = false WHERE id = $1', [t.req]); await probe(t, OPEN);
    t = await mkp({}); await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t.customer, t.contractor]); await probe(t, BLOCKED);
    // Each closed offer: one answer.
    for (const status of ['rejected', 'withdrawn', 'approved']) {
      t = await mkp({}); await inEtl("UPDATE applications SET status = $2::application_status, decided_at = now(), withdrawn_at = CASE WHEN $2::text = 'withdrawn' THEN now() END WHERE id = $1", [t.q, status]); await probe(t, ENDED);
    }
    t = await mkp({}); await inEtl("UPDATE applications SET status = 'rejected', decided_at = now(), lost_to_hire_at = now() WHERE id = $1", [t.q]); await probe(t, ENDED);
    // A suspended contractor: the customer's proposal and acceptance wait; his refusal passes; the contractor's own moves pass.
    t = await talk(); await propose(t.contractor, t, await day(12), await day(42));
    await inEtl("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '1 day' WHERE id = $1", [t.contractor]);
    await probe(t, AWAY, [['proposed', t.customer], ['accepted', t.customer]]);
    assert.equal(await sched(t.customer, t, 'refused'), 2, 'a customer can always say no');
    // A stranger, a rival and a missing quote are one answer.
    t = await talk();
    const rival = await mk('مقاول منافس');
    assert.deepEqual(await schedRefused(rival, t, 'proposed', { start: await day(14), end: await day(44), note: 'x' }), YOURS);
    assert.deepEqual(await refusal(() => asApp(t.customer, SCHED, schedArgs('00000000-0000-4000-8000-000000000000', 'refused'))), YOURS);
    assert.deepEqual(await schedRefused(t.customer, t, 'moved', {}), named('22023', 'schedule_required'));
  });

  test('SC-METER (M1): only proposals are metered, four an hour per side and quote; answers always pass; a refused call charges nothing', async () => {
    const t = await talk();
    const s = await day(12), e = await day(42);
    const meter = async (side) => (await db.query("SELECT count(*)::int AS c FROM rate_limits WHERE scope = 'schedule' AND key = $1", [`${side}:${t.q}`])).rows[0].c;
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: s, end: e }), NOTE_REQ);
    assert.equal(await meter('customer'), 0, 'a refused proposal is not charged');
    // Four proposals by one side are four ... the turn rule means it takes the other side's answers to make them, and those are never metered.
    for (let i = 0; i < 4; i++) {
      assert.equal(typeof await propose(t.customer, t, await day(12 + i), await day(42 + i)), 'number', `proposal ${i + 1}`);
      await sched(t.contractor, t, 'refused', { note: 'لا' });
    }
    assert.deepEqual(await schedRefused(t.customer, t, 'proposed', { start: await day(20), end: await day(50), note: 'x' }), LIMIT, 'the fifth in an hour');
    assert.equal(await propose(t.contractor, t, await day(21), await day(51)), 9, 'the other side has its own meter (keyed by side)');
    await sched(t.customer, t, 'refused');
    assert.equal((await db.query("SELECT count(*)::int AS c FROM schedule_rounds WHERE application_id = $1 AND kind = 'proposed'", [t.q])).rows[0].c, 5);
    assert.equal(await meter('contractor'), 1, 'the contractor\'s meter has one take');
    assert.equal(await meter('customer'), 1, 'the customer\'s meter is one row that counted four');
    assert.equal((await db.query("SELECT window_count FROM rate_limits WHERE scope = 'schedule' AND key = $1", [`customer:${t.q}`])).rows[0].window_count, 4);
    // Answers are never metered: a refusal and an accept leave the meter where it was.
    const u = await talk();
    await propose(u.customer, u, s, e);
    const taken = async () => (await db.query("SELECT coalesce(sum(window_count), 0)::int AS c FROM rate_limits WHERE scope = 'schedule' AND key LIKE '%' || $1::text", [u.q])).rows[0].c;
    assert.equal(await taken(), 1);
    await sched(u.contractor, u, 'refused');
    assert.equal(await taken(), 1, 'a refusal is not metered');
    await propose(u.customer, u, await day(13), await day(43));
    await sched(u.contractor, u, 'accepted', {});
    assert.equal(await taken(), 2, 'an accept is not metered either');
  });
});

describe('0514 SC-CLOSED closings are derived', () => {
  test('SC-CLOSED-DERIVED (M3): a closing writes no row and no notice; the talk reads closed by the offer\'s state and comes back with a put-back', async () => {
    const t = await talk();
    await propose(t.customer, t, await day(12), await day(42));
    const n0 = (await rowsOf(t.q)).length, told0 = await told(t);
    await inEtl("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [t.q]);
    assert.deepEqual(await schedRefused(t.contractor, t, 'accepted'), ENDED);
    assert.equal((await rowsOf(t.q)).length, n0, 'no closing row');
    assert.deepEqual(await told(t), told0, 'no notice of its own');
    const u = await talk();
    await propose(u.contractor, u, await day(12), await day(42));
    await inEtl('UPDATE requests SET deleted_at = now() WHERE id = $1', [u.req]);
    assert.deepEqual(await schedRefused(u.customer, u, 'accepted'), OPEN);
    await inEtl('UPDATE requests SET deleted_at = NULL WHERE id = $1', [u.req]);
    assert.equal(await sched(u.customer, u, 'accepted'), 2, 'a taken-down project that is put back brings the waiting proposal back as it was');
  });
});

describe('0514 SC-NT the notices by value', () => {
  test('SC-NT: first name to a contractor (incl. «أم خالد»), «العميل» for an unsafe name, none to the actor, none in ETL mode, none to a deleted account', async () => {
    const t = await talk({ customerName: 'أم خالد الحربي' });
    await propose(t.customer, t, await day(12), await day(42), { note: 'ملاحظة' });
    const [m] = await inbox(t.contractor);
    assert.match(m.body, /^موعد جديد للتنفيذ مقترح من أم خالد/);
    assert.ok(!m.body.includes('الحربي'), 'the family name is not published');
    // A name that begins with a number: nothing of it is published.
    const u = await talk({ customerName: '0501234567 سعد' });
    await propose(u.customer, u, await day(12), await day(42));
    assert.match((await inbox(u.contractor))[0].body, /^موعد جديد للتنفيذ مقترح من العميل/);
    assert.deepEqual(await told(u), [0, 1], 'the actor is told nothing');
    // The customer's own notices name the contractor by his full name.
    await sched(u.contractor, u, 'refused');
    assert.match((await inbox(u.customer))[0].body, /^رفض من مؤسسة البناء الحديث للموعد الجديد/);
    // ETL mode writes the row and tells nobody (the cases above were read after a NON-ETL write, so this «nobody» is not green by absence).
    const v = await talk();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [v.customer]);
      await db.query(SCHED, schedArgs(v.q, 'proposed', { start: await day(12), end: await day(42), note: 'x' }));
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal((await rowsOf(v.q)).length, 1, 'the row is written in ETL mode');
    assert.deepEqual(await told(v), [0, 0], 'a call made in ETL mode tells nobody');
    // A deleted account is written nothing.
    const w = await talk();
    await propose(w.customer, w, await day(12), await day(42));
    assert.equal((await inbox(w.contractor)).length, 1, 'the control: a live contractor is told');
    await sched(w.contractor, w, 'refused');
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [w.customer]);     // the customer leaves (soft: the row stays, nobody reads it)
    await db.query("DELETE FROM notifications WHERE account_id = $1", [w.customer]);
    await sched(w.contractor, w, 'proposed', { start: await day(14), end: await day(44), note: 'مقابل' }).catch(() => null);
    assert.equal((await inbox(w.customer)).length, 0, 'a deleted account is written nothing');
  });
});

describe('0514 SC-LOCK the project, then the quote', () => {
  const settle = (promise, ms = 15000) => Promise.race([
    promise.then((r) => ({ ok: true, v: r?.rows?.[0]?.n ?? r?.rows?.[0]?.v ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
    sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
  const waitBlocked = async (pid) => {
    for (let i = 0; i < 200; i++) {
      if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
      await sleep(50);
    }
    return false;
  };
  const queuedOn = async (pid) => (await db.query(
    `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
  const opened = async (who, owner = false) => {
    const c = new pg.Client({ connectionString: owner ? OWNER_URL : APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };
  const free = async (table, id) => {
    const c = new pg.Client({ connectionString: OWNER_URL }); await c.connect();
    try { await c.query('BEGIN'); await c.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE NOWAIT`, [id]); return true; }
    catch (e) { if (e.code === '55P03') return false; throw e; }
    finally { await c.query('ROLLBACK').catch(() => {}); await c.end(); }
  };
  async function fixture() {
    const t = await talk({ stages: true });
    const rival = await mk('مقاول منافس');
    const qr = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 180000) RETURNING id", [t.req, rival])).rows[0].id;
    return { ...t, qr, rival };
  }
  const door = { name: 'a schedule proposal', who: (t) => t.customer, call: async (c, x) => c.query(SCHED, schedArgs(x.q, 'proposed', { start: await day(12), end: await day(42), note: 'أريد هذا' })) };
  const rivals = [
    { name: 'a hire', who: (t) => t.customer, go: (c, x) => c.query("SELECT application_decide($1, 'approved') AS v", [x.q]), closes: true },
    { name: 'a refusal', who: (t) => t.customer, go: (c, x) => c.query("SELECT application_decide($1, 'rejected') AS v", [x.q]), closes: true },
    { name: 'a rival\'s hire', who: (t) => t.customer, go: (c, x) => c.query("SELECT application_decide($1, 'approved') AS v", [x.qr]), closes: true },
    { name: 'a withdrawal', who: (t) => t.contractor, go: (c, x) => c.query('SELECT application_withdraw($1) AS v', [x.q]), closes: true },
    { name: 'the contractor\'s account deletion', who: (t) => t.contractor, go: (c, x) => c.query('SELECT account_delete($1) AS v', [x.contractor]), closes: true, owner: true },
    { name: 'the customer\'s account deletion', who: (t) => t.customer, go: (c, x) => c.query('SELECT account_delete($1) AS v', [x.customer]), closes: false, owner: true },
    { name: 'a visit proposal', who: (t) => t.customer, go: (c, x) => c.query("SELECT application_visit($1, 'proposed', now() + interval '3 days') AS v", [x.q]), closes: false },
    { name: 'a price counter', who: (t) => t.customer, go: (c, x) => c.query("SELECT application_round($1, 'counter', 140000, 0, 'أقل قليلًا') AS v", [x.q]), closes: false },
    { name: 'the contractor\'s details save', who: (t) => t.contractor, go: (c, x) => c.query("SELECT quote_details_set($1, 'رسالة محدثة للعميل عن العرض') AS v", [x.req]), closes: false },
  ];
  test('SC-LOCK: a proposal queued behind the project holds NOTHING while it waits, and writes nothing until it has the project', async () => {
    const t = await fixture();
    const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
    const d = await opened(t.customer);
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);
      const going = settle(door.call(d.c, t));
      assert.equal(await waitBlocked(d.pid), true, 'the door did not wait for the project');
      assert.deepEqual(await queuedOn(d.pid), ['requests'], 'the door waited somewhere other than the project');
      assert.equal(await free('applications', t.q), true, 'the door holds the QUOTE while it waits for the project: the order is quote, then project');
      assert.equal((await rowsOf(t.q)).length, 0, 'it wrote before it had the project');
      await holder.query('COMMIT');
      assert.equal((await going).ok, true);
      await d.c.query('COMMIT');
    } finally { await holder.end().catch(() => {}); await closeAll(d); }
    assert.equal((await rowsOf(t.q)).length, 1);
  });
  for (const k of rivals) {
    test(`SC-LOCK: the proposal, then ${k.name}: the second waits on the project, nothing deadlocks, and it is answered`, async () => {
      const t = await fixture();
      const first = await opened(t.customer), second = await opened(k.who(t), k.owner);
      let end;
      try {
        assert.equal((await settle(door.call(first.c, t))).ok, true, 'the proposal, done and not committed');
        const going = settle(k.go(second.c, t));
        assert.equal(await waitBlocked(second.pid), true, `${k.name} did not wait for the proposal`);
        await first.c.query('COMMIT');
        end = await going;
        await second.c.query('COMMIT').catch(() => {});
      } finally { await closeAll(first, second); }
      assert.notEqual(end.code, '40P01', `${k.name} after the proposal deadlocked`);
      assert.ok(end.ok === true || typeof end.constraint === 'string', `${k.name} after the proposal: ${JSON.stringify(end)}`);
      assert.equal((await rowsOf(t.q)).length, 1, 'the proposal that came first stands');
    });
    test(`SC-LOCK, the other order: ${k.name}, then the proposal: it waits on the project holding nothing, no 40P01, and is answered or refused by name`, async () => {
      const t = await fixture();
      const first = await opened(k.who(t), k.owner), second = await opened(t.customer);
      let end;
      try {
        const done = await settle(k.go(first.c, t));
        assert.equal(done.ok, true, `${k.name} itself was refused, so there is no overlap to prove: ${JSON.stringify(done)}`);
        const going = settle(door.call(second.c, t));
        assert.equal(await waitBlocked(second.pid), true, `the proposal did not wait for ${k.name}`);
        await first.c.query('COMMIT');
        end = await going;
        await second.c.query('COMMIT').catch(() => {});
      } finally { await closeAll(first, second); }
      assert.notEqual(end.code, '40P01', `the proposal after ${k.name} deadlocked`);
      if (k.closes) assert.ok(end.constraint === 'schedule_ended' || end.constraint === 'project_open' || end.constraint === 'quote_is_yours' || end.code === '42501', `the proposal after ${k.name}: ${JSON.stringify(end)}`);
      else assert.ok(end.ok === true || typeof end.constraint === 'string', `the proposal after ${k.name}: ${JSON.stringify(end)}`);
    });
  }
  test('SC-LOCK (departure 9, review LOW-4): a stranger and a rival are refused at once while the project is held, and hold or wait for NOTHING', async () => {
    const t = await fixture();
    const stranger = await mk('زائر', false);
    const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);
      for (const [name, who] of [['a stranger', stranger], ['a rival contractor', t.rival]]) {
        const d = await opened(who);
        try {
          const end = await settle(d.c.query(SCHED, schedArgs(t.q, 'refused')), 4000);
          assert.deepEqual(end, { code: '23503', constraint: 'quote_is_yours' }, `${name} was not refused at once (a pending answer means it queued for the project's lock)`);
          assert.equal((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [d.pid])).rowCount, 0, `${name} waited for a lock`);
        } finally { await closeAll(d); }
      }
    } finally { await holder.query('ROLLBACK').catch(() => {}); await holder.end().catch(() => {}); }
  });
  test('SC-LOCK: two proposals at once, one per side: the second is answered by the turn or lands as the counter; two answers at once land once', async () => {
    const t = await fixture();
    const a = await opened(t.customer), b = await opened(t.contractor);
    let end;
    try {
      assert.equal((await settle(door.call(a.c, t))).ok, true);
      const going = settle(b.c.query(SCHED, schedArgs(t.q, 'proposed', { start: await day(14), end: await day(44), note: 'مقابل', stages: await stageDates(24, 34, 44) })));
      assert.equal(await waitBlocked(b.pid), true);
      await a.c.query('COMMIT');
      end = await going;
      await b.c.query('COMMIT').catch(() => {});
    } finally { await closeAll(a, b); }
    assert.equal(end.ok, true, JSON.stringify(end));
    assert.deepEqual((await rowsOf(t.q)).map((r) => [r.ordinal, r.by_role]), [[1, 'customer'], [2, 'contractor']]);
    const u = await fixture();
    await propose(u.customer, u, await day(12), await day(42));
    const x = await opened(u.contractor), y = await opened(u.contractor);
    let r2;
    try {
      assert.equal((await settle(x.c.query(SCHED, schedArgs(u.q, 'accepted', { stages: await stageDates(22, 32, 42) })))).ok, true);
      const going = settle(y.c.query(SCHED, schedArgs(u.q, 'refused')));
      assert.equal(await waitBlocked(y.pid), true);
      await x.c.query('COMMIT');
      r2 = await going;
    } finally { await closeAll(x, y); }
    assert.deepEqual(r2, AGREED, 'the second answer finds the schedule agreed');
  });
});

describe('0514 SC-AT, SC-NAFATH, DT-MERGE', () => {
  test('SC-AT: a move that waited behind a lock is dated after the lock was let go', async () => {
    const t = await talk();
    const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
    const c = new pg.Client({ connectionString: APP_URL }); await c.connect();
    let released;
    try {
      await holder.query('BEGIN'); await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);
      await c.query('BEGIN'); await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [t.customer]);
      const pid = (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p;
      const going = c.query(SCHED, schedArgs(t.q, 'proposed', { start: await day(12), end: await day(42), note: 'x' }));
      for (let i = 0; i < 100 && !(await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount; i++) await sleep(50);
      await sleep(300);
      released = (await holder.query('SELECT clock_timestamp() AS t')).rows[0].t;
      await holder.query('COMMIT'); await going; await c.query('COMMIT');
    } finally { await holder.end().catch(() => {}); await c.end().catch(() => {}); }
    const at = (await rowsOf(t.q))[0].at;
    assert.ok(at.getTime() >= released.getTime(), `the row's moment (${at.toISOString()}) precedes the release (${released.toISOString()})`);
  });

  test('SC-NAFATH: with the switch on, an unverified account is refused at the database before anything is read or written; a verified one passes; with it off nobody is asked', async () => {
    const t = await talk();
    const prior = (await db.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0]?.value ?? null;
    const switchTo = async (v) => { await db.query("DELETE FROM app_config WHERE key = 'nafath'"); if (v !== null) await db.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1::jsonb)", [JSON.stringify(v)]); };
    try {
      await switchTo({ requiredForPublishers: true });
      for (const [who, kind] of [[t.customer, 'proposed'], [t.contractor, 'proposed'], [t.customer, 'accepted'], [t.contractor, 'refused']]) {
        assert.deepEqual(await schedRefused(who, t, kind, { start: await day(12), end: await day(42), note: 'x' }), NAFATH, `${kind} by an unverified account`);
      }
      assert.deepEqual(await schedRefused(mkNone, t, 'refused'), NAFATH, 'the gate is asked before the quote is read: a stranger is told nothing about it');
      assert.equal((await rowsOf(t.q)).length, 0); assert.deepEqual(await told(t), [0, 0]);
      await db.query('UPDATE accounts SET nafath_verified_at = now() WHERE id = ANY($1::uuid[])', [[t.customer, t.contractor]]);
      assert.equal(await propose(t.customer, t, await day(12), await day(42)), 1, 'verified: passes');
      await switchTo(null);
      const u = await talk();
      assert.equal(await propose(u.customer, u, await day(12), await day(42)), 1, 'switch off: nobody is asked');
    } finally { await switchTo(prior); }
  });

  test('DT-MERGE-AFTER-SCHED (LOW-4): a schedule row after the details step is an event of the path: the next save is a new step, not a merge; the grants of the restated function hold', async () => {
    const t = await talk();
    const save = (msg) => asApp(t.contractor, 'SELECT quote_details_set($1, $2) AS id', [t.req, msg]);
    await save('رسالة أولى للعميل عن العرض');
    await save('رسالة ثانية للعميل عن العرض');
    assert.equal((await db.query("SELECT count(*)::int AS c FROM offer_changes WHERE application_id = $1", [t.q])).rows[0].c, 1, 'two saves inside the window merge (the control)');
    await propose(t.customer, t, await day(12), await day(42));
    await save('رسالة ثالثة للعميل عن العرض');
    assert.equal((await db.query("SELECT count(*)::int AS c FROM offer_changes WHERE application_id = $1", [t.q])).rows[0].c, 2, 'the save after a schedule row is a new step');
    const acl = (await db.query("SELECT proacl::text AS a FROM pg_proc WHERE proname = 'quote_details_set'")).rows[0].a;
    assert.ok(/mokawlon_app=X/.test(acl) && !/mokawlon_worker|mokawlon_ro|=X\/mokawlon_owner,?$/.test(acl.replace(/mokawlon_(app|owner)=X\/mokawlon_owner/g, '')), `grants of quote_details_set: ${acl}`);
  });
});

describe('0514 FN first names', () => {
  test('FN-UMM: «أم خالد» is one first name; the helper falls back to «العميل»; the migration\'s statement derives stored names again', async () => {
    const f = async (x) => (await db.query('SELECT first_name_of($1) AS n', [x])).rows[0].n;
    assert.equal(await f('أم خالد الحربي'), 'أم خالد');
    assert.equal(await f('ام خالد'), 'ام خالد');
    assert.equal(await f('أم'), 'أم', 'a lone «أم» stays itself');
    assert.equal(await f('أم 12'), '', 'a second word that is no name publishes nothing');
    assert.equal(await f('عبد الله القحطاني'), 'عبد الله');
    assert.equal(await f('محمد القحطاني'), 'محمد');
    const nf = async (x) => (await db.query('SELECT notice_first_name($1) AS n', [x])).rows[0].n;
    assert.equal(await nf('أم خالد'), 'أم خالد'); assert.equal(await nf('محمد القحطاني'), 'محمد', 'a full name given by mistake is cut');
    assert.equal(await nf(''), 'العميل'); assert.equal(await nf(null), 'العميل'); assert.equal(await nf('0501 سعد'), 'العميل'); assert.equal(await nf('  '), 'العميل');
    // The stored value of a customer whose name begins «أم» is the whole first name, and the migration's own statement derives a stale one again: for a project that is
    // not deleted, in the loader's mode, so `updated_at` (which orders the moderators' history tabs and the sitemap) does not move (review NIT-7).
    const c = await mk('أم سعد المطيري', false);
    const mkReq = async () => (await db.query("INSERT INTO requests (customer_id, slug, details) VALUES ($1, $2, 'مشروع للتجربة والفحص') RETURNING id", [c, `${TAG}${++n}`])).rows[0].id;
    const live = await mkReq(), gone = await mkReq();
    await db.query('UPDATE requests SET deleted_at = now() WHERE id = $1', [gone]);
    const read = async (id) => (await db.query("SELECT poster_first_name AS p, updated_at::text AS u FROM requests WHERE id = $1", [id])).rows[0];
    assert.equal((await read(live)).p, 'أم سعد');
    await db.query('ALTER TABLE requests DISABLE TRIGGER requests_set_poster_first_name');
    try { await db.query("UPDATE requests SET poster_first_name = 'أم' WHERE id = ANY($1::uuid[])", [[live, gone]]); }        // what 0318's rule stored before «أم» joined the starters
    finally { await db.query('ALTER TABLE requests ENABLE TRIGGER requests_set_poster_first_name'); }
    await inEtl("UPDATE requests SET updated_at = '2026-10-25 09:00:00+00' WHERE id = ANY($1::uuid[])", [[live, gone]]);
    assert.deepEqual([(await read(live)).p, (await read(gone)).p], ['أم', 'أم']);
    const sql = readFileSync(new URL('../migrations/0514_an_offers_schedule_is_proposed_and_answered_by_both_sides.sql', import.meta.url), 'utf8');
    const stmt = sql.match(/\nSELECT set_config\('app\.role', 'etl', true\);\nUPDATE requests r\n[\s\S]*?;\nSELECT set_config\('app\.role', '', true\);\n/)[0];
    await db.query('BEGIN'); try { await db.query(stmt); await db.query('COMMIT'); } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal((await read(live)).p, 'أم سعد', 'the migration\'s statement derived it again');
    assert.equal((await read(gone)).p, 'أم', 'a deleted project keeps what it had');
    assert.equal((await read(live)).u, '2026-10-25 09:00:00+00', 'a name fix is not an edit: updated_at did not move');
    assert.equal((await read(gone)).u, '2026-10-25 09:00:00+00');
    assert.equal((await db.query("SELECT current_setting('app.role', true) AS r")).rows[0].r, '', 'the loader\'s mode was given back');
  });
});

describe('0514 G the door, its grants and its helpers', () => {
  test('G: application_schedule is the app role\'s alone; notice_first_name is readable by the three roles; first_name_of keeps its grants', async () => {
    const acl = async (name) => (await db.query('SELECT proacl::text AS a FROM pg_proc WHERE proname = $1', [name])).rows[0].a;
    assert.match(await acl('application_schedule'), /mokawlon_app=X/);
    assert.ok(!/mokawlon_worker|mokawlon_ro/.test(await acl('application_schedule')));
    // notice_first_name is granted to NOBODY (review NIT-6): its one caller is a definer, which runs it as its owner; mokawlon_ro could not run it anyway.
    assert.ok(!/mokawlon_app|mokawlon_worker|mokawlon_ro/.test(await acl('notice_first_name')), `grants of notice_first_name: ${await acl('notice_first_name')}`);
    assert.ok(!/(^\{|,)=X/.test(await acl('notice_first_name')), 'not PUBLIC');
    assert.equal((await refusal(() => asApp(mkNone, "SELECT notice_first_name('أم خالد')")))?.code, '42501', 'the app role cannot call it');
    for (const r of ['mokawlon_app', 'mokawlon_worker']) assert.match(await acl('first_name_of'), new RegExp(`${r}=X`));
    assert.ok(!/(^|,)=X/.test((await acl('first_name_of')).replace('{', '')), 'not PUBLIC');
  });
});
