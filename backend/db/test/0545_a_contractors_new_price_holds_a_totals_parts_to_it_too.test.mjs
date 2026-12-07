// منصة مقاولون — 0545: a contractor's new price and his acceptance hold the offer's parts to the price however the offer was priced, and the one re-split mends a total's parts too
// (offrw walkfix W4b; the owner, 7 Dec 2026: «they should update the parts and the milesstones to match the overall new price either the price was set as part or overall from the begining»).
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Every move goes through its door as the app role, signed in, in a transaction of its own; the loader's control runs in ETL mode.
//
//   TC   a contractor's COUNTER on a «سعر إجمالي» with parts: refused `lines_mismatch` without lines and with lines that miss the new price; filed with lines that add up, and told.
//   TA   a contractor's ACCEPTANCE of the customer's price on a total with parts, incl. the owner's own case (100,000 in three parts, accepted at 95,000).
//   TN   NOT asked: the customer (his counter, his acceptance, his decline), the contractor's decline, a total with no line rows, the old cost_* shape, the loader.
//   RS   the agreed total's ONE re-split: offered for its parts (it was `nothing_to_resplit`), refused while they miss the price, filed with a step and a notice when they add up;
//        both lists at once; a total whose parts add up and has no milestones owes nothing.
//   G    the two functions keep their grants.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p545-${process.pid}-`;
let db, app, n = 0;

const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id','',true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const named = (code, constraint) => ({ code, constraint });
const MISMATCH = named('23514', 'lines_mismatch'), NO_NEED = named('23514', 'nothing_to_resplit'), STAGES = named('23514', 'stages_mismatch');

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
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
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const day = async (d) => (await db.query("SELECT ((now() AT TIME ZONE 'Asia/Riyadh')::date + $1::int)::text AS d", [d])).rows[0].d;

/** A customer, a contractor, an open project and the contractor's pending offer at o.price (150,000), priced o.mode ('total'), with o.lines as its parts (none if empty). */
async function talk(o = {}) {
  const customer = await mk('سالم الحربي', false), contractor = await mk('مؤسسة البناء الحديث');
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
  const price = o.price ?? 150000;
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price, filed_price, starts_on, ends_on, price_mode)
     VALUES ($1, $2, 'عرض بسعر مناسب وتنفيذ متقن', $3, $3, $4, $5, $6) RETURNING id`,
    [req, contractor, price, await day(10), await day(40), o.mode ?? 'total'])).rows[0].id;
  for (const [i, amount] of (o.lines ?? [100000, 50000]).entries()) {
    await inEtl('INSERT INTO quote_price_lines (application_id, ordinal, label, amount) VALUES ($1, $2, $3, $4)', [q, i + 1, `بند ${i + 1}`, amount]);
  }
  if (o.stages) {
    await inEtl(`INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
                 SELECT $1, w.n::smallint, w.v->>'k', w.v->>'k', (w.v->>'amount')::numeric, 10, '', NULL
                   FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS w(v, n)`,
      [q, JSON.stringify(o.stages.map((amount, i) => ({ k: String.fromCharCode(97 + i), amount })))]);
  }
  return { customer, contractor, req, q };
}
const ROUND = 'SELECT application_round($1, $2::round_kind, $3, $4, $5, $6::jsonb, $7::jsonb, $8::int) AS n';
const roundArgs = (q, kind, o = {}) => [q, kind, o.price ?? 0, 0, o.note ?? '', o.stages === undefined ? null : JSON.stringify(o.stages), o.lines === undefined ? null : JSON.stringify(o.lines), null];
const round = (who, t, kind, o = {}) => asApp(who, ROUND, roundArgs(t.q, kind, o)).then((r) => r.rows[0].n);
const roundRefused = (who, t, kind, o = {}) => refusal(() => asApp(who, ROUND, roundArgs(t.q, kind, o)));
const lines = (...amounts) => amounts.map((amount, i) => ({ ordinal: i + 1, amount }));
const RESPLIT = 'SELECT quote_amounts_resplit($1, $2::jsonb, $3::jsonb) AS id';
const resplitArgs = (t, o = {}) => [t.req, o.stages === undefined ? null : JSON.stringify(o.stages), o.lines === undefined ? null : JSON.stringify(o.lines)];
const resplit = (t, o = {}) => asApp(t.contractor, RESPLIT, resplitArgs(t, o)).then((r) => r.rows[0].id);
const resplitRefused = (t, o = {}) => refusal(() => asApp(t.contractor, RESPLIT, resplitArgs(t, o)));

const linesOf = async (q) => (await db.query('SELECT amount::float AS a FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows.map((r) => r.a);
const roundsOf = async (q) => (await db.query('SELECT by_role::text || \':\' || kind::text || \':\' || price::float AS r FROM negotiation_rounds WHERE application_id = $1 ORDER BY ordinal', [q])).rows.map((r) => r.r);
const priceOf = async (q) => Number((await db.query('SELECT price::float AS p FROM applications WHERE id = $1', [q])).rows[0].p);
const inbox = async (who) => (await db.query('SELECT title, body FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;
const changesOf = async (q) => (await db.query("SELECT kind, changed FROM offer_changes WHERE application_id = $1 AND NOT void ORDER BY ordinal", [q])).rows;
/** The agreed shape the loader writes: the customer's counter at `at`, the contractor's acceptance of it. */
async function agree(t, at) {
  await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
               VALUES ($1, 1, $2, 'customer', 'counter', $4, 0, 'ميزانيتي'), ($1, 2, $3, 'contractor', 'accepted', $4, 0, '')`, [t.q, t.customer, t.contractor, at]);
  await inEtl("UPDATE applications SET negotiation = 'agreed', price = $2 WHERE id = $1", [t.q, at]);
}

describe('0545 TC the contractor\'s own new price on a «سعر إجمالي» holds its parts to it', () => {
  test('TC: refused lines_mismatch without lines and with lines that miss the new price, writing and telling nothing; filed with lines that add up, and the customer told', async () => {
    const t = await talk();                                    // total 150,000 in parts 100,000 + 50,000
    assert.deepEqual(await roundRefused(t.contractor, t, 'counter', { price: 140000, note: 'أقل' }), MISMATCH, 'the stored parts say 150,000');
    assert.deepEqual(await roundRefused(t.contractor, t, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 40000) }), MISMATCH, '130,000 is not 140,000');
    assert.deepEqual(await roundRefused(t.contractor, t, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 50001) }), MISMATCH, 'a riyal over: exact');
    assert.deepEqual([await roundsOf(t.q), await linesOf(t.q), await priceOf(t.q), (await inbox(t.customer)).length], [[], [100000, 50000], 150000, 0], 'a refusal wrote and told nothing');
    assert.equal(await round(t.contractor, t, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 50000) }), 'countered');
    assert.deepEqual([await roundsOf(t.q), await linesOf(t.q), await priceOf(t.q)], [['contractor:counter:140000'], [90000, 50000], 140000]);
    assert.equal((await inbox(t.customer)).length, 1, 'the customer is told of the new price');
  });
  test('TC: the CONTROL — the same counter on a total whose parts already add up to the new price passes with no lines sent', async () => {
    const t = await talk({ lines: [90000, 50000] });           // 140,000 of 150,000: a first offer's parts may differ («from the beginning»)
    assert.equal(await round(t.contractor, t, 'counter', { price: 140000, note: 'أقل' }), 'countered');
  });
});

describe('0545 TA the contractor\'s acceptance on a «سعر إجمالي» holds its parts to the accepted price', () => {
  test('TA: the owner\'s own case — 100,000 in three parts, the customer\'s 95,000 accepted: refused until the parts say 95,000, then agreed at it', async () => {
    const t = await talk({ price: 100000, lines: [50000, 30000, 20000] });
    assert.equal(await round(t.customer, t, 'counter', { price: 95000, note: 'ميزانيتي' }), 'countered');
    assert.deepEqual(await roundRefused(t.contractor, t, 'accepted'), MISMATCH, 'the parts still say 100,000');
    assert.deepEqual(await roundRefused(t.contractor, t, 'accepted', { lines: lines(50000, 30000, 20000) }), MISMATCH, 'sent as they stand');
    assert.deepEqual(await roundsOf(t.q), ['customer:counter:95000']);
    assert.equal(await round(t.contractor, t, 'accepted', { lines: lines(50000, 30000, 15000) }), 'agreed');
    assert.deepEqual([await linesOf(t.q), await priceOf(t.q)], [[50000, 30000, 15000], 95000]);
    assert.equal((await inbox(t.customer)).length, 1, 'the customer is told of the acceptance');
  });
  test('TA: over milestones AND parts, both are asked: the milestones mended alone is lines_mismatch, the parts alone stages_mismatch, both agree', async () => {
    const t = await talk({ lines: [100000, 50000], stages: [90000, 60000] });
    assert.equal(await round(t.customer, t, 'counter', { price: 120000, note: 'ميزانيتي' }), 'countered');
    const st = [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 50000 }];
    assert.deepEqual(await roundRefused(t.contractor, t, 'accepted', { stages: st }), MISMATCH);
    assert.deepEqual(await roundRefused(t.contractor, t, 'accepted', { lines: lines(70000, 50000) }), STAGES);
    assert.equal(await round(t.contractor, t, 'accepted', { stages: st, lines: lines(70000, 50000) }), 'agreed');
  });
});

describe('0545 TN who and what is NOT asked', () => {
  test('TN: the CUSTOMER — his counter and his acceptance of a total whose parts miss the price pass (not his to mend), and his decline', async () => {
    const t = await talk();
    assert.equal(await round(t.contractor, t, 'counter', { price: 140000, note: 'أقل', lines: lines(90000, 50000) }), 'countered');
    await inEtl('UPDATE quote_price_lines SET amount = amount + 5 WHERE application_id = $1 AND ordinal = 1', [t.q]);
    assert.equal(await round(t.customer, t, 'accepted'), 'agreed');
    const u = await talk();
    assert.equal(await round(u.customer, u, 'counter', { price: 120000, note: 'ميزانيتي' }), 'countered', 'his own price over parts of 150,000');
    const v = await talk({ lines: [100000, 30000] });
    assert.equal(await round(v.contractor, v, 'counter', { price: 130000, note: 'أقل' }), 'countered', 'control: 130,000 is what the parts say');
    await inEtl('UPDATE quote_price_lines SET amount = amount + 5 WHERE application_id = $1 AND ordinal = 1', [v.q]);
    assert.equal(await round(v.customer, v, 'declined'), 'declined');
  });
  test('TN: the contractor\'s DECLINE carries no number and is not asked; nor a total with no line rows; nor the old cost_* shape', async () => {
    const t = await talk();
    assert.equal(await round(t.customer, t, 'counter', { price: 120000, note: 'ميزانيتي' }), 'countered');
    assert.equal(await round(t.contractor, t, 'declined'), 'declined');
    const u = await talk({ lines: [] });
    assert.equal(await round(u.contractor, u, 'counter', { price: 140000, note: 'أقل' }), 'countered', 'no parts: nothing to add up');
    const w = await talk({ lines: [] });
    await db.query('UPDATE applications SET cost_labour = 90000, cost_materials = 60000 WHERE id = $1', [w.q]);
    assert.equal(await round(w.contractor, w, 'counter', { price: 140000, note: 'أقل' }), 'countered', 'the old cost_* shape has no rows');
  });
  test('TN: the LOADER is not asked: a loaded contractor counter on a total whose parts miss it is recorded', async () => {
    const t = await talk();
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [t.contractor]);
      assert.equal((await db.query("SELECT application_round($1, 'counter', 140000, 0, 'أقل') AS n", [t.q])).rows[0].n, 'countered');
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.deepEqual(await roundsOf(t.q), ['contractor:counter:140000'], 'the control: the round was recorded');
  });
});

describe('0545 RS the agreed total\'s one re-split mends its parts', () => {
  test('RS: an agreed total whose parts miss the agreed price is offered the re-split; refused while they still miss it; filed once, with a step and a notice', async () => {
    const t = await talk({ price: 100000, lines: [50000, 30000, 20000] });
    await agree(t, 95000);                                     // the shape the owner's offer was left in
    assert.deepEqual(await resplitRefused(t, { lines: lines(50000, 30000, 20000) }), MISMATCH, 'not mended');
    assert.deepEqual(await resplitRefused(t, { lines: lines(50000, 30000, 14000) }), MISMATCH, 'under');
    assert.deepEqual([await linesOf(t.q), await changesOf(t.q), (await inbox(t.customer)).length], [[50000, 30000, 20000], [], 0], 'a refusal kept and told nothing');
    assert.equal(await resplit(t, { lines: lines(50000, 30000, 15000) }), t.q);
    assert.deepEqual([await linesOf(t.q), await changesOf(t.q)], [[50000, 30000, 15000], [{ kind: 'resplit', changed: ['lines'] }]]);
    assert.deepEqual((await inbox(t.customer)).map((x) => x.title), ['تم تحديث مبالغ العرض']);
    assert.deepEqual(await resplitRefused(t, { lines: lines(50000, 30000, 15000) }), named('23514', 'already_resplit'), 'once');
  });
  test('RS: both lists off on a total: both must be mended in the one call', async () => {
    const t = await talk({ lines: [100000, 50000], stages: [90000, 60000] });
    await agree(t, 120000);
    const st = [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 50000 }];
    assert.deepEqual(await resplitRefused(t, { stages: st }), MISMATCH, 'the parts were not mended');
    assert.deepEqual(await resplitRefused(t, { lines: lines(70000, 50000) }), STAGES, 'the milestones were not mended');
    assert.equal(await resplit(t, { stages: st, lines: lines(70000, 50000) }), t.q);
    assert.deepEqual((await changesOf(t.q))[0].changed, ['stages', 'lines']);
  });
  test('RS: the CONTROL — an agreed total whose parts add up and has no milestones owes nothing', async () => {
    const t = await talk({ lines: [70000, 50000] });
    await agree(t, 120000);
    assert.deepEqual(await resplitRefused(t, { lines: lines(60000, 60000) }), NO_NEED);
  });
});

describe('0545 G the grants', () => {
  test('G: EXECUTE on both doors to mokawlon_app only', async () => {
    for (const sig of ['application_round(uuid, round_kind, numeric, integer, text, jsonb, jsonb, integer)', 'quote_amounts_resplit(uuid, jsonb, jsonb)']) {
      const { rows: [r] } = await db.query(
        `SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro,
                has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker`, [sig]);
      assert.deepEqual(r, { app: true, ro: false, worker: false }, sig);
    }
  });
});
