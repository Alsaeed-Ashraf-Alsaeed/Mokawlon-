// منصة مقاولون — 0533 (offrw, MOD-CANCEL, MC-S1): the READ side of a moderator's cancel of a project: its two marks, their CHECKs, the stays-closed trigger, `my_content_taken_down` and `request_replace` made to know them, and the one helper `request_replace_refusal`.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// MC-S1 WRITES NOTHING: no door sets a mark yet (MC-S2's cancel definer is the only writer). So every marked row below is PLANTED by the owner role, in ETL mode (the loader's mode: no trigger tells anybody), in a state the doors of MC-S2 will leave;
// what is under test is what the schema and its readers do WITH such a row. The calls under test are made as the APP ROLE with a session (the way production makes them): the helper, `my_content_taken_down`, `request_replace`.
// The migration is found by its NAME SUFFIX, never by its number: the number is decided at landing.
//
//   A   the columns: both tables, timestamptz, nullable, no default; the comments say what they are.
//   B   the CHECKs, by name: a marked project is closed, cancelled AND hidden (NIT-3); a marked offer is rejected or approved and neither turned out by a hire nor ended by a block; each refusal and its control.
//   C   the stays-closed trigger: a marked offer's status never moves (`moderator_cancelled`), a no-op update and a non-status update are not refused, and the loader (ETL mode) is the control.
//   D   the grants (NIT-2): the app role reads both marks and writes neither (column privileges AND a real UPDATE); `mokawlon_ro` reads the project's by name and the offer's by its table grant.
//   E   `my_content_taken_down`: a moderator's cancel of the caller's own project stands as a takedown; every other row, kind, time and caller does not; the report alternative is untouched.
//   F   `request_replace_refusal`: one fixture per refusal state, in `request_replace`'s own order, and the replaceable ones answering NULL (MC-34, MC-16, MC-17: the carve-out and its inverse, and «an engagement ever existed»).
//   R   `request_replace` AGREES with the helper by value on every fixture, holds no copy of the order, returns the successor's id on a double tap, and does not tell a CANCELLED project's invitees again (MC-29).
//   P   `pg_proc` facts of every function this migration creates or restates, and the migration's own text: it writes neither mark.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
const TAG = `p533-${process.pid}-`;
let db, app, cityId, regionId, tradeId, n = 0;
const id = {}, session = {};

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
/** The loader's mode: nothing tells anybody, no guard but the CHECKs. For planting a state, never for the thing under test. */
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** `sql` on the app role as `who`, with their session, in a transaction of its own (what the API's withActor gives a request). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [id[who] ?? who, session[who] ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** The same with NO session: the role is a guest and no account is named. */
const asGuest = async (sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','guest',true)");
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM reports WHERE content_summary LIKE '${TAG}%'`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const who of ['cu', 'cx', 'q1', 'q2', 'q3']) {
    id[who] = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + who, `طرف ${who}`])).rows[0].id;
    session[who] = (await db.query(`INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
      VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [id[who]])).rows[0].id;
  }
  for (const who of ['q1', 'q2', 'q3']) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  ({ id: cityId, region_id: regionId } = (await db.query('SELECT id, region_id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0]);
  tradeId = (await db.query('SELECT id FROM trades ORDER BY id LIMIT 1')).rows[0].id;
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

// ---- fixtures: every state PLANTED, as the loader writes a row ------------------------------------------------------------------------------
/** Descriptions UNLIKE one another: `request_replace`'s duplicate check reads a day of one customer's projects. */
const POOL = [
  'ترميم واجهة فيلا مع دهان خارجي للأسوار وتركيب مظلة للمدخل في حي النرجس',
  'تمديد شبكة سباكة جديدة لحمامين ومطبخ مع تركيب سخانات مركزية في الدور الأول',
  'تركيب نظام تكييف مركزي لمبنى تجاري من ثلاثة طوابق مع صيانة دورية سنوية',
  'أعمال كهرباء كاملة لمعرض سيارات تشمل لوحات التوزيع والإنارة الخارجية',
  'بناء سور خرساني حول أرض سكنية بمساحة ستمائة متر مع بوابة حديدية كبيرة',
  'تركيب أرضيات رخام وبورسلين لصالة وغرفة معيشة وممرات في شقة جديدة',
  'عزل مائي وحراري لسطح عمارة سكنية قديمة وإصلاح التشققات الظاهرة',
  'تصميم وتنفيذ حديقة منزلية مع نظام ري آلي وإضاءة جمالية ومقاعد خارجية',
  'تركيب مصعد كهربائي لمبنى من أربعة أدوار مع أعمال الحفر والكهرباء اللازمة',
  'دهان داخلي كامل لفيلا من دورين مع معالجة الرطوبة في الجدران السفلية',
  'صيانة شبكة صرف صحي متهالكة في مجمع سكني صغير وتغيير المواسير التالفة',
  'تنفيذ أسقف جبس بورد بتصاميم حديثة وإضاءة مخفية في ثلاث غرف نوم',
  'تركيب ألواح طاقة شمسية على سطح مستودع صغير مع نظام تخزين وعدادات',
  'تجديد مطبخ كامل بخزائن خشبية جديدة وأسطح رخامية وتمديدات سباكة'];
let pooled = 0;
const nextDetails = () => POOL[pooled++ % POOL.length];
/** A project of `customer`, planted in the state `o` describes. `o.state` is the status; the rest are the columns that make each state what it is. */
async function plant(customer, o = {}) {
  const state = o.state ?? 'open';
  // a flag is `true` (this transaction's now()) or an SQL expression (a clock set off the others, for the one-clock CHECK)
  const at = (flag) => (o[flag] ? (typeof o[flag] === 'string' ? o[flag] : 'now()') : 'NULL');
  const shown = ['open', 'closed', 'inProgress', 'completed'].includes(state);
  const row = (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at, completed_at, cancelled_at, cancelled_by_moderator_at, deleted_at, review_note)
     VALUES ($1, $2, $3, $4::request_status, ${shown ? 'now()' : 'NULL'}, CASE WHEN $4 IN ('pending') THEN NULL ELSE now() END,
             ${state === 'completed' ? 'now()' : 'NULL'}, ${at('cancelled')}, ${at('marked')}, ${at('deleted')}, $5) RETURNING id`,
    [id[customer], `${TAG}${++n}`, o.details ?? nextDetails(), state, o.note ?? ''])).rows[0].id;
  return row;
}
/** The hide of a takedown `report` made: `took_down_at` is the row's own `deleted_at` (report_restore's test). */
async function reported(customer, request) {
  await inEtl(`INSERT INTO reports (reporter_id, reported_id, kind, reason, content_id, content_summary, status, resolved_at, took_down, took_down_at)
               SELECT $1, $2, 'askedService', 'scam', r.id, $4, 'resolved', now(), true, r.deleted_at FROM requests r WHERE r.id = $3`,
  [id.cx, id[customer], request, `${TAG}takedown`]);
}
/** An offer of `contractor` on `request`, planted: any state, with the marks asked for. */
async function offer(request, contractor, o = {}) {
  const status = o.status ?? 'pending';
  return (await inEtl(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, status, decided_at, withdrawn_at, cancelled_by_moderator_at, lost_to_hire_at, closed_by_block_at)
     VALUES ($1, $2, 'عرض', 250000, 250000, $3::application_status, CASE WHEN $3 IN ('approved', 'rejected') THEN now() END,
             CASE WHEN $3 = 'withdrawn' THEN now() END, ${o.marked ? 'now()' : 'NULL'}, ${o.lost ? 'now()' : 'NULL'}, ${o.block ? 'now()' : 'NULL'}) RETURNING id`,
    [request, id[contractor], status])).rows[0].id;
}
/** A hire, planted: an engagement (live, or cancelled at `o.cancelledAt`, an SQL expression). */
const hire = (request, customer, contractor, cancelledAt = null) => inEtl(
  `INSERT INTO engagements (request_id, customer_id, contractor_id, hired_at, cancelled_at, agreed_price)
   VALUES ($1, $2, $3, now() - interval '3 days', ${cancelledAt ?? 'NULL'}, 52000)`, [request, id[customer], id[contractor]]);
const successor = (old, customer) => inEtl(
  `INSERT INTO requests (customer_id, slug, details, status, replaces) VALUES ($1, $2, $3, 'pending', $4) RETURNING id`, [id[customer], `${TAG}${++n}`, nextDetails(), old]);
const helper = async (who, request) => (await asApp(who, 'SELECT request_replace_refusal($1) AS r', [request]))[0].r;

/** THE STATES, one fixture each: name, how it is planted, and the answer the helper gives (the plan's 2.6, in `request_replace`'s order). */
const STATES = [
  ['unknown: the project is somebody else\'s', async () => plant('cx'), 'unknown'],
  ['unknown: deleted by its owner, no takedown standing', async () => plant('cu', { deleted: true }), 'unknown'],
  ['already_replaced: a successor exists', async () => { const p = await plant('cu', { state: 'rejected', note: 'اذكر المدينة' }); await successor(p, 'cu'); return p; }, 'already_replaced'],
  ['already_replaced comes before edit_hired: a completed project with a successor', async () => { const p = await plant('cu', { state: 'completed' }); await successor(p, 'cu'); return p; }, 'already_replaced'],
  // THE ORDER BETWEEN «deleted by its owner» AND edit_hired (review LOW-4): a customer may delete a completed project, or one she cancelled after a hire (request_withdraw refuses only in progress); with no takedown standing it is NOT THERE, so `unknown` comes first.
  ['unknown: a COMPLETED project its customer then deleted (the order: unknown before edit_hired)', async () => plant('cu', { state: 'completed', deleted: true }), 'unknown'],
  ['unknown: a project its customer CANCELLED, then deleted (the order: unknown before edit_hired)', async () => plant('cu', { state: 'closed', cancelled: true, deleted: true }), 'unknown'],
  ['edit_hired: in progress', async () => plant('cu', { state: 'inProgress' }), 'edit_hired'],
  ['edit_hired: completed', async () => plant('cu', { state: 'completed' }), 'edit_hired'],
  ['edit_hired: cancelled by its customer', async () => plant('cu', { state: 'closed', cancelled: true }), 'edit_hired'],
  ['edit_hired: a customer-cancelled project a report then hid (no mark)', async () => { const p = await plant('cu', { state: 'closed', cancelled: true, deleted: true }); await reported('cu', p); return p; }, 'edit_hired'],
  ['edit_hired: cancelled by a moderator WITH its hire (an approved offer carries the mark)', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    await offer(p, 'q1', { status: 'approved', marked: true }); await hire(p, 'cu', 'q1', 'now()'); return p;
  }, 'edit_hired'],
  ['edit_locked: open', async () => plant('cu', { state: 'open' }), 'edit_locked'],
  ['edit_locked: waiting for its first review', async () => plant('cu', { state: 'pending' }), 'edit_locked'],
  ['edit_locked: closed by hand', async () => plant('cu', { state: 'closed' }), 'edit_locked'],
  ['NULL: refused by a moderator and live', async () => plant('cu', { state: 'rejected', note: 'اذكر المدينة والمساحة' }), null],
  ['NULL: hidden by a report\'s takedown that stands', async () => { const p = await plant('cu', { state: 'open', deleted: true }); await reported('cu', p); return p; }, null],
  ['NULL: cancelled by a moderator, nobody hired', async () => plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true }), null],
  ['NULL: cancelled by a moderator, a waiting offer closed with it (rejected + the mark)', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true }); await offer(p, 'q1', { status: 'rejected', marked: true }); return p;
  }, null],
  ['NULL: cancelled by a moderator after an UN-HIRE: a cancelled engagement ever existed, no approved offer carries the mark (MC-17: not «an engagement ever existed»)', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    await offer(p, 'q1', { status: 'rejected', marked: true }); await hire(p, 'cu', 'q1', "now() - interval '2 days'"); return p;
  }, null],
];

describe('0533 A: the columns', () => {
  test('A: both tables carry cancelled_by_moderator_at, timestamptz, nullable, no default, and a comment that says what it is', async () => {
    for (const [table, word] of [['requests', 'CANCELLED this project'], ['applications', 'ended this offer']]) {
      const c = (await db.query(
        `SELECT data_type, is_nullable, column_default, col_description(format('public.%I', table_name)::regclass, ordinal_position) AS note
           FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'cancelled_by_moderator_at'`, [table])).rows[0];
      assert.deepEqual([table, c?.data_type, c?.is_nullable, c?.column_default], [table, 'timestamp with time zone', 'YES', null]);
      assert.ok(c.note.includes(word) && /^\d{4}: /.test(c.note), `${table}: ${c.note}`);   // the number is whatever the migration lands as: never asserted
    }
  });
});

describe('0533 B: the CHECKs', () => {
  const plantMarked = (o) => plant('cu', o);
  test('B (project): a mark stands only on a project that is closed, cancelled AND hidden: each missing piece is refused by the CHECK\'s own name', async () => {
    const bad = [
      ['open', { state: 'open', cancelled: true, marked: true, deleted: true }],
      ['pending', { state: 'pending', cancelled: true, marked: true, deleted: true }],
      ['completed', { state: 'completed', cancelled: true, marked: true, deleted: true }],
      ['closed without cancelled_at', { state: 'closed', marked: true, deleted: true }],
      ['closed and cancelled but NOT hidden (the clause the plan kept, NIT-3)', { state: 'closed', cancelled: true, marked: true }],
      // ONE CLOCK (review LOW-3): the mark, cancelled_at and deleted_at are equal, and each is refused one microsecond off, either way.
      ['the mark ONE MICROSECOND after deleted_at and cancelled_at', { state: 'closed', cancelled: true, marked: "now() + interval '1 microsecond'", deleted: true }],
      ['the mark ONE MICROSECOND before them', { state: 'closed', cancelled: true, marked: "now() - interval '1 microsecond'", deleted: true }],
      ['cancelled_at one microsecond off the mark', { state: 'closed', cancelled: "now() + interval '1 microsecond'", marked: true, deleted: true }],
      ['deleted_at one microsecond off the mark', { state: 'closed', cancelled: true, marked: true, deleted: "now() - interval '1 microsecond'" }],
      ['deleted_at a day after the mark', { state: 'closed', cancelled: true, marked: true, deleted: "now() + interval '1 day'" }],
    ];
    for (const [name, o] of bad) {
      const r = await refusal(() => plantMarked(o));
      assert.deepEqual([name, r?.code, r?.constraint], [name, '23514', 'requests_cancelled_by_moderator']);
    }
    // CONTROL: the one shape that stands (one clock), and its two neighbours without the mark (a customer's cancel, a hide, which keep their own clocks: no CHECK compares them).
    await plantMarked({ state: 'closed', cancelled: true, marked: true, deleted: true });
    await plantMarked({ state: 'closed', cancelled: "now() - interval '1 hour'", deleted: "now() + interval '1 microsecond'" });
    await plantMarked({ state: 'closed', cancelled: true });
    await plantMarked({ state: 'closed', cancelled: true, deleted: true });
  });

  test('B (project): a hidden marked project cannot be shown again: setting deleted_at back to NULL is the CHECK\'s refusal (the backstop; the restore door refuses first, MC-S2)', async () => {
    const p = await plantMarked({ state: 'closed', cancelled: true, marked: true, deleted: true });
    const r = await refusal(() => inEtl('UPDATE requests SET deleted_at = NULL WHERE id = $1', [p]));
    assert.deepEqual([r?.code, r?.constraint], ['23514', 'requests_cancelled_by_moderator']);
    // CONTROL: the same UPDATE on an unmarked hidden project is fine.
    const q = await plantMarked({ state: 'closed', cancelled: true, deleted: true });
    await inEtl('UPDATE requests SET deleted_at = NULL WHERE id = $1', [q]);
  });

  test('B (offer): a mark stands only on a rejected or an approved offer, and only when no hire turned it out and no block ended it', async () => {
    const p = await plantMarked({ state: 'closed', cancelled: true, marked: true, deleted: true });
    const bad = [
      ['pending', { status: 'pending', marked: true }],
      ['withdrawn', { status: 'withdrawn', marked: true }],
      ['rejected and turned out by a hire', { status: 'rejected', marked: true, lost: true }],
      ['rejected and ended by a block', { status: 'rejected', marked: true, block: true }],
    ];
    const who = ['q1', 'q2', 'q3', 'q1'];
    for (const [i, [name, o]] of bad.entries()) {
      const target = i === 3 ? await plantMarked({ state: 'closed', cancelled: true, marked: true, deleted: true }) : p;
      const r = await refusal(() => offer(target, who[i], o));
      assert.deepEqual([name, r?.code, r?.constraint], [name, '23514', 'applications_cancelled_by_moderator']);
    }
    // CONTROL: the two shapes that stand, and an offer a block ended (its own mark, its own CHECK) untouched by this one.
    await offer(p, 'q1', { status: 'rejected', marked: true });
    await offer(p, 'q2', { status: 'approved', marked: true });
    await offer(p, 'q3', { status: 'rejected', block: true });
  });
});

describe('0533 C: a marked offer\'s status never moves', () => {
  test('C: rejected or approved with the mark, a status change is refused `moderator_cancelled` outside the loader; a no-op status write and another column are not', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    const waiting = await offer(p, 'q1', { status: 'rejected', marked: true });
    const hired = await offer(p, 'q2', { status: 'approved', marked: true });
    for (const [name, q, to] of [['a waiting offer closed by the cancel, set pending', waiting, 'pending'], ['the same, set approved', waiting, 'approved'],
      ['the hire, set pending (an un-hire)', hired, 'pending'], ['the hire, set rejected', hired, 'rejected'], ['the hire, withdrawn', hired, 'withdrawn']]) {
      const r = await refusal(() => db.query('UPDATE applications SET status = $2::application_status WHERE id = $1', [q, to]));
      assert.deepEqual([name, r?.code, r?.constraint], [name, '23514', 'moderator_cancelled']);
    }
    // The same through the door that moves an offer's status, as the project's customer (she cannot reach a hidden project; the trigger is the floor under every door).
    await db.query('UPDATE applications SET status = status WHERE id = ANY($1)', [[waiting, hired]]);
    await db.query("UPDATE applications SET message = 'عرض معدل' WHERE id = ANY($1)", [[waiting, hired]]).catch((e) => { assert.notEqual(e.constraint, 'moderator_cancelled'); });
    assert.deepEqual((await db.query('SELECT status::text AS s FROM applications WHERE id = ANY($1) ORDER BY s', [[waiting, hired]])).rows.map((r) => r.s), ['approved', 'rejected']);
  });

  test('C (the loader is the control): in ETL mode the same status change is not refused, and an unmarked offer is never refused', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    const q = await offer(p, 'q1', { status: 'rejected', marked: true });
    await inEtl("UPDATE applications SET status = 'approved' WHERE id = $1", [q]);
    assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [q])).rows[0].s, 'approved', 'the loader moved it');
    const open = await plant('cu', { state: 'open' });
    const free = await offer(open, 'q3', { status: 'pending' });
    await db.query("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [free]);
  });
});

describe('0533 D: the grants (the plan\'s NIT-2)', () => {
  test('D: the app role SELECTs both marks and holds neither UPDATE nor INSERT on either; the analytics role reads both and writes neither', async () => {
    const priv = async (role, table, kind) => (await db.query('SELECT has_column_privilege($1, $2, \'cancelled_by_moderator_at\', $3) AS ok', [role, table, kind])).rows[0].ok;
    for (const table of ['requests', 'applications']) {
      assert.deepEqual([table, await priv('mokawlon_app', table, 'SELECT'), await priv('mokawlon_app', table, 'UPDATE'), await priv('mokawlon_app', table, 'INSERT')], [table, true, false, false]);
      assert.deepEqual([table, await priv('mokawlon_ro', table, 'SELECT'), await priv('mokawlon_ro', table, 'UPDATE'), await priv('mokawlon_ro', table, 'INSERT')], [table, true, false, false]);
      assert.equal(await priv('mokawlon_worker', table, 'SELECT'), false, `${table}: the worker reads no table`);
    }
  });

  test('D: and for real: the app role\'s UPDATE of a mark is permission denied (42501), on the customer\'s own project and on the contractor\'s own offer', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, deleted: true });
    const q = await offer(p, 'q1', { status: 'rejected' });
    const a = await refusal(() => asApp('cu', 'UPDATE requests SET cancelled_by_moderator_at = now() WHERE id = $1', [p]));
    const b = await refusal(() => asApp('q1', 'UPDATE applications SET cancelled_by_moderator_at = now() WHERE id = $1', [q]));
    assert.deepEqual([a?.code, b?.code], ['42501', '42501']);
    // CONTROL: the app reads both marks (null here), so the refusal above was about the write.
    assert.equal((await asApp('cu', 'SELECT cancelled_by_moderator_at AS m FROM requests WHERE id = $1', [p]))[0].m, null);
    assert.equal((await asApp('q1', 'SELECT cancelled_by_moderator_at AS m FROM applications WHERE id = $1', [q]))[0].m, null);
  });

  test('D: the analytics role reads the project\'s mark by the column grant and the offer\'s by its table grant', async () => {
    const ro = await connect(RO_URL);
    try {
      assert.equal((await ro.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_ro');
      await ro.query('SELECT cancelled_by_moderator_at FROM requests LIMIT 1');
      await ro.query('SELECT cancelled_by_moderator_at FROM applications LIMIT 1');
      const denied = await refusal(() => ro.query('UPDATE requests SET cancelled_by_moderator_at = now()'));
      assert.equal(denied?.code, '42501');
    } finally { await ro.end(); }
  });
});

describe('0533 E: my_content_taken_down knows a moderator\'s cancel', () => {
  // TIMES TRAVEL AS TEXT: a JavaScript Date keeps milliseconds and the database keeps microseconds, so a time read into a Date and sent back is not the row's own.
  const ask = (who, kind, request, hiddenAt, shift = '0') => asApp(who, 'SELECT my_content_taken_down($1::report_kind, $2, $3::timestamptz + $4::interval) AS v', [kind, request, hiddenAt, shift]).then((r) => r[0].v);
  const hiddenAt = async (p) => (await db.query('SELECT deleted_at::text AS d FROM requests WHERE id = $1', [p])).rows[0].d;
  const markOf = async (p) => (await db.query('SELECT cancelled_by_moderator_at::text AS m FROM requests WHERE id = $1', [p])).rows[0].m;

  test('E: the caller\'s own project, cancelled by a moderator, is a takedown that stands: true at its own time, false at any other', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    const at = await markOf(p);
    assert.equal(await hiddenAt(p), at, 'CONTROL: the planted row says one clock for the mark and the hide');
    assert.equal(await ask('cu', 'askedService', p, at), true);
    assert.equal(await ask('cu', 'askedService', p, at, '1 microsecond'), false, 'one microsecond later is not this hiding');
    assert.equal(await ask('cu', 'askedService', p, at, '-1 millisecond'), false);
    assert.equal((await asApp('cu', 'SELECT my_content_taken_down($1::report_kind, $2, NULL) AS v', ['askedService', p]))[0].v, false, 'no time, no takedown');
  });

  test('E: nobody else\'s project, no other kind, no session: false; and a hide with no mark and no report is not a takedown', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    const at = await markOf(p);
    assert.equal(await ask('cx', 'askedService', p, at), false, 'the stranger');
    assert.equal(await ask('q1', 'askedService', p, at), false, 'a contractor');
    for (const kind of ['property', 'good', 'sponsoredAd']) assert.equal(await ask('cu', kind, p, at), false, `the id of a project asked as a ${kind}`);
    assert.equal((await asGuest('SELECT my_content_taken_down($1::report_kind, $2, $3::timestamptz) AS v', ['askedService', p, at]))[0].v, false, 'no session');
    const hiddenByOwner = await plant('cu', { state: 'closed', cancelled: true, deleted: true });
    assert.equal(await ask('cu', 'askedService', hiddenByOwner, await hiddenAt(hiddenByOwner)), false, 'a project the customer deleted is not a takedown');
  });

  test('E: the report alternative still stands (the control): a project a report took down is a takedown to its owner, at its time, and to nobody else', async () => {
    const p = await plant('cu', { state: 'open', deleted: true });
    await reported('cu', p);
    const at = await hiddenAt(p);
    assert.equal(await ask('cu', 'askedService', p, at), true);
    assert.equal(await ask('cx', 'askedService', p, at), false);
    assert.equal(await ask('cu', 'askedService', p, at, '1 microsecond'), false);
  });
});

describe('0533 F: request_replace_refusal, one fixture per state', () => {
  for (const [name, make, want] of STATES) {
    test(`F: ${name}`, async () => {
      const p = await make();
      assert.equal(await helper('cu', p), want);
    });
  }

  test('F: a project that is not there and one that is not the caller\'s are the one answer `unknown`; with NO SESSION the helper RAISES 42501 (as request_replace\'s first line does), whoever\'s the project is', async () => {
    assert.equal(await helper('cu', '00000000-0000-7000-8000-000000000000'), 'unknown');
    const p = await plant('cu', { state: 'rejected', note: 'x' });
    assert.equal(await helper('cx', p), 'unknown', 'and by another customer');
    assert.equal(await helper('cu', p), null, 'CONTROL: the owner, signed in, may replace it');
    const guest = await refusal(() => asGuest('SELECT request_replace_refusal($1) AS r', [p]));
    assert.deepEqual(guest, { code: '42501', constraint: null }, 'a project of a customer, asked with no session, is refused before it is read');
    const nobody = await refusal(() => asGuest('SELECT request_replace_refusal($1) AS r', ['00000000-0000-7000-8000-000000000000']));
    assert.equal(nobody?.code, '42501', 'and a project that is not there is refused the same way: the sign-in is asked first');
  });

  test('F (the carve-out and its inverse, MC-16): the mark alone is not the carve-out: a cancelled project with NO mark is hired; the mark with no marked approved offer is replaceable', async () => {
    const plain = await plant('cu', { state: 'closed', cancelled: true });
    const marked = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    assert.equal(await helper('cu', plain), 'edit_hired', 'a customer\'s cancel stays edit_hired');
    assert.equal(await helper('cu', marked), null, 'a moderator\'s cancel with no hire is replaceable');
    // A marked REJECTED offer is not a hire; a marked APPROVED one is; an UNMARKED approved offer on the marked project does not make the carve-out either way.
    await offer(marked, 'q1', { status: 'rejected', marked: true });
    assert.equal(await helper('cu', marked), null);
    await offer(marked, 'q2', { status: 'approved', marked: true });
    assert.equal(await helper('cu', marked), 'edit_hired', 'the approved offer carrying the mark IS the hire the cancel ended');
  });
});

describe('0533 R: request_replace goes through the helper', () => {
  const draftOf = (details) => ({
    details, cityId, regionId, districtId: null, lat: null, lng: null, locationUrl: '', projectTypeKey: null, contractScope: null,
    budgetMin: 0, budgetMax: 0, isUrgent: false, specs: {},
  });
  const REPLACE = 'SELECT outcome, new_id FROM request_replace($1, $2, $3::jsonb, $4::smallint[], $5::jsonb, $6::jsonb)';
  const replace = async (who, old) => {
    const was = (await db.query('SELECT details FROM requests WHERE id = $1', [old])).rows[0]?.details ?? POOL[0];
    await db.query("DELETE FROM rate_limits WHERE scope = 'request_replace'");
    return (await asApp(who, REPLACE, [old, `${TAG}new-${++n}`, JSON.stringify(draftOf(`${was} وتم تعديل بعض البنود`)), [tradeId], '[]', '[]']))[0];
  };

  test('R (MC-34): on every fixture request_replace and the helper AGREE by value: the refusal\'s name where there is one, `replaced` where the helper says NULL', async () => {
    for (const [name, make, want] of STATES) {
      const p = await make();
      const asked = await helper('cu', p);
      assert.equal(asked, want, `${name}: the fixture is the state the table says`);
      const r = await replace('cu', p);
      assert.equal(r.outcome, want ?? 'replaced', name);
      assert.equal(r.new_id !== null, want === null || want === 'already_replaced', `${name}: the new id`);
    }
  });

  test('R: a double tap meets the first call\'s row: the second answer is already_replaced WITH that call\'s id, and the helper says so too', async () => {
    const p = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    const first = await replace('cu', p);
    assert.equal(first.outcome, 'replaced');
    assert.equal(await helper('cu', p), 'already_replaced');
    const second = await replace('cu', p);
    assert.deepEqual([second.outcome, second.new_id], ['already_replaced', first.new_id]);
  });

  test('R (MC-29): a CANCELLED project\'s invitee is not told it was deleted (the cancel told him); a project a report took down still tells its invitee', async () => {
    const cancelled = await plant('cu', { state: 'closed', cancelled: true, marked: true, deleted: true });
    const reportedOne = await plant('cu', { state: 'open', deleted: true }); await reported('cu', reportedOne);
    await inEtl('INSERT INTO request_invitations (request_id, contractor_id) VALUES ($1, $3), ($2, $4)', [cancelled, reportedOne, id.q2, id.q3]);
    await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [[id.q2, id.q3]]);
    assert.equal((await replace('cu', cancelled)).outcome, 'replaced');
    assert.equal((await replace('cu', reportedOne)).outcome, 'replaced');
    const told = async (who) => (await db.query('SELECT title, body FROM notifications WHERE account_id = $1 ORDER BY id', [id[who]])).rows;
    assert.deepEqual(await told('q2'), [], 'the invitee of the cancelled project: nobody wrote to him');
    const t3 = await told('q3');
    assert.equal(t3.length, 1, 'CONTROL: the invitee of the project a report took down is told, once');
    assert.equal(t3[0].title, 'تم حذف الطلب');
    assert.ok(t3[0].body.endsWith('الذي دُعيت إليه'), t3[0].body);
  });

  test('R: it holds no copy of the order: its live body asks the helper under the lock and names no refusal of the helper\'s', async () => {
    const def = (await db.query("SELECT pg_get_functiondef('request_replace(uuid,text,jsonb,smallint[],jsonb,jsonb)'::regprocedure) AS d")).rows[0].d;
    assert.match(def, /v_refusal := request_replace_refusal\(p_old\);/);
    for (const word of ["'edit_hired'", "'edit_locked'", 'my_content_taken_down']) assert.ok(!def.includes(word), `the body still holds ${word}`);
    assert.ok(def.indexOf('FOR UPDATE') < def.indexOf('request_replace_refusal(p_old)'), 'the project is locked BEFORE the helper is asked');
    assert.ok(def.includes('AND o.cancelled_by_moderator_at IS NULL'), 'the invitees\' notice is skipped for a cancelled project');
  });
});

describe('0533 P: what the migration made, as the database holds it', () => {
  const facts = async (sig) => (await db.query(
    `SELECT pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.provolatile, p.proconfig, p.proacl::text AS acl, p.prorettype::regtype::text AS ret, l.lanname,
            p.pronargs AS args, (SELECT count(*)::int FROM pg_proc q WHERE q.proname = p.proname AND q.pronamespace = p.pronamespace) AS overloads
       FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang WHERE p.oid = $1::regprocedure`, [sig])).rows[0];
  const OWNER_APP = '{mokawlon_owner=X/mokawlon_owner,mokawlon_app=X/mokawlon_owner}';

  test('P: the three functions the app executes: owner, SECURITY DEFINER, search_path public, EXECUTE for the owner and the app and nobody else, one overload each', async () => {
    const want = {
      'my_content_taken_down(report_kind,uuid,timestamptz)': { ret: 'boolean', lanname: 'sql', provolatile: 's', args: 3 },
      'request_replace_refusal(uuid)': { ret: 'text', lanname: 'plpgsql', provolatile: 's', args: 1 },
      'request_replace(uuid,text,jsonb,smallint[],jsonb,jsonb)': { ret: 'record', lanname: 'plpgsql', provolatile: 'v', args: 6 },
    };
    for (const [sig, w] of Object.entries(want)) {
      const f = await facts(sig);
      assert.deepEqual([sig, f.owner, f.prosecdef, f.proconfig, f.acl, f.overloads],
        [sig, 'mokawlon_owner', true, ['search_path=public'], OWNER_APP, 1]);
      assert.deepEqual([sig, f.ret, f.lanname, f.provolatile, f.args], [sig, w.ret, w.lanname, w.provolatile, w.args]);
      for (const role of ['mokawlon_worker', 'mokawlon_ro', 'public']) {
        assert.equal((await db.query('SELECT has_function_privilege($1, $2::regprocedure, \'EXECUTE\') AS c', [role, sig])).rows[0].c, false, `${sig}: ${role} cannot execute it`);
      }
    }
  });

  test('P: the trigger function is the owner\'s alone, bound once, BEFORE UPDATE OF status on applications with its WHEN, and its comment says what it keeps', async () => {
    const f = await facts('trg_applications_moderator_cancelled_stays()');
    assert.deepEqual([f.owner, f.prosecdef, f.proconfig, f.acl, f.ret], ['mokawlon_owner', true, ['search_path=public'], '{mokawlon_owner=X/mokawlon_owner}', 'trigger']);
    const trg = (await db.query(`SELECT tgname, tgrelid::regclass::text AS tbl, pg_get_triggerdef(oid) AS def FROM pg_trigger WHERE tgfoid = 'trg_applications_moderator_cancelled_stays'::regproc AND NOT tgisinternal`)).rows;
    assert.deepEqual(trg.map((x) => [x.tgname, x.tbl]), [['applications_moderator_cancelled_stays', 'applications']]);
    assert.match(trg[0].def, /BEFORE UPDATE OF status ON (public\.)?applications FOR EACH ROW WHEN \(\(\(old\.cancelled_by_moderator_at IS NOT NULL\) AND \(new\.status IS DISTINCT FROM old\.status\)\)\) EXECUTE FUNCTION trg_applications_moderator_cancelled_stays\(\)/);
  });

  test('P: my_content_taken_down\'s body is 0384\'s with ONE alternative added, and its comment no longer says a takedown is only a report\'s', async () => {
    const def = (await db.query("SELECT pg_get_functiondef('my_content_taken_down(report_kind,uuid,timestamptz)'::regprocedure) AS d")).rows[0].d;
    assert.match(def, /SELECT 1 FROM reports r\s+WHERE r\.kind = p_kind AND r\.content_id = p_content\s+AND r\.took_down AND r\.took_down_at = p_hidden_at\s+AND r\.reported_id = app_account_id\(\)\)/, 'the report arm is the old one, unmoved');
    assert.match(def, /OR \(p_kind = 'askedService' AND EXISTS \(\s*SELECT 1 FROM requests q\s+WHERE q\.id = p_content AND q\.customer_id = app_account_id\(\) AND q\.cancelled_by_moderator_at = p_hidden_at\)\)/);
    const note = (await db.query("SELECT obj_description('my_content_taken_down(report_kind,uuid,timestamptz)'::regprocedure) AS c")).rows[0].c;
    assert.ok(note.includes('a moderator\'s cancel') && !note.includes('whether the caller\'s own row was hidden by a report\'s takedown that still stands'), note);
  });

  test('P: the migration WRITES neither mark: no statement of it sets cancelled_by_moderator_at (MC-S2\'s cancel definer is the only writer), and it is found by its name, never its number', async () => {
    const dir = new URL('../migrations/', import.meta.url);
    const file = readdirSync(dir).find((f) => f.endsWith('_a_moderators_cancel_has_its_marks_and_one_helper_says_who_may_replace.sql'));
    assert.ok(file, 'the migration file is there');
    const sql = readFileSync(new URL(file, dir), 'utf8');
    const code = sql.split('\n').filter((l) => !l.trimStart().startsWith('--')).join('\n');
    assert.ok(!/SET\s+cancelled_by_moderator_at/i.test(code) && !/cancelled_by_moderator_at\s*=\s*(now|v_|p_now|clock)/i.test(code), 'a statement sets a mark');
    assert.ok(!/INSERT INTO (requests|applications)[^;]*cancelled_by_moderator_at/i.test(code), 'it inserts no project or offer carrying a mark (request_replace\'s own INSERT of the NEW project names none)');
    assert.ok(!/GRANT\s+(UPDATE|INSERT|ALL)[^;]*cancelled_by_moderator_at/i.test(code), 'a grant of write on a mark');
    assert.match(code, /GRANT SELECT \(cancelled_by_moderator_at\) ON requests TO mokawlon_ro;/);
    assert.ok(!/GRANT SELECT \(cancelled_by_moderator_at\) ON applications/.test(code), 'a column grant on applications is a no-op and is not written');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM pgmigrations WHERE name = $1", [file.replace(/\.sql$/, '')])).rows[0].n, 1, 'and it is recorded as applied');
  });
});
