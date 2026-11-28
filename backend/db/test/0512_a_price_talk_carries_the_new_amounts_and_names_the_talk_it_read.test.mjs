// منصة مقاولون — 0512: a price talk carries its new amounts in one door that locks the project first, names the talk it read, and a first
// send queues behind its project; one terms check (offrw B1, the owner, 23 Nov 2026). Every move through the door as the app role,
// signed in, in a transaction of its own; one ETL control; the race tests MAKE each overlap and PROVE it (the second door seen queued
// on a row lock in pg_locks, not granted, on the table it is meant to wait on) before the first commits.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
//   H2    a decline carries no number: the round stores 0, the quote's price and its period move nothing, whatever it was sent.
//   CAP   a counter is refused at the twentieth ordinal; an answer at the twentieth passes; the twenty-first is refused whatever it is.
//   OV    a project whose customer is not visible takes no round.
//   ACC   an acceptance's message reaches the notice (and a bare one reads as before).
//   CS    a customer's acceptance of a row whose milestones do not add up is not refused; a contractor's is.
//   AMT   the amounts are written by key, in the door, after both locks; only `amount`; a changed key set is named; a customer is a stranger.
//   LEG   a quote with no price-line rows (the old cost_* shape) ignores the lines; a loaded talk (days on its rounds, milestones that
//         do not add up, a twentieth round that is a counter) is driven through every door as the app role.
//   DAYS  the door never writes a round's days or the quote's duration_days, with dates and without.
//   STALE a page that read another talk is told so (`talk_moved`) and nothing is written or told; a page that read the right one passes.
//   REFUSE a refusal moves no number (the contractor's new price stays the price).
//   SUSP  the customer's counter and acceptance wait while the contractor is suspended; a decline passes; the end of the suspension frees them.
//   AT    a round's moment is read after the locks.
//   NT    the notices: the id of the offer, the isolate round the quoted message, the money as the card says it, none for the actor, none in ETL.
//   LOCK  the door takes the project, then the quote: a door queued behind the project holds nothing; both orders against a hire, a refusal
//         and a rival's hire, with no 40P01 and a named outcome.
//   TC    quote_terms_check: ONE function; the two-argument call of 0501 resolves; the lines against the standing price and only when asked;
//         the dates-only mode.
//   SEND  quote_send_lock: the caller's account FOR SHARE, then the project FOR UPDATE; account first, in that order.
//   G     grants, signatures, and the new column.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p512-${process.pid}-`;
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
const refusal = async (fn) => { try { await fn(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const named = (code, constraint) => ({ code, constraint });

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM rate_limits WHERE scope = 'quote_withdraw' AND key IN (SELECT id::text FROM applications WHERE contractor_id IN (${mine}))`,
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
  await cleanup();
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const mk = async (name, contractor = true) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
    [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
// 0515 (the owner, Q12): the round's notices name the customer to the contractor by his FIRST name.
const NAMES = { customer: 'سالم الحربي', customerFirst: 'سالم', contractor: 'مؤسسة البناء الحديث' };
/** A customer, a contractor, an open project, and the contractor's pending offer at `price`. */
async function talk(price = 200000) {
  const customer = await mk(NAMES.customer, false), contractor = await mk(NAMES.contractor);
  const req = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء فيلا دورين مع ملحق', 'open', now(), now()) RETURNING id`, [customer, `${TAG}${++n}`])).rows[0].id;
  const q = (await db.query(
    `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', $3) RETURNING id`,
    [req, contractor, price])).rows[0].id;
  return { customer, contractor, req, q };
}
/** The door, with every argument the 0512 door takes. */
const DOOR = 'SELECT application_round($1, $2::round_kind, $3, $4, $5, $6::jsonb, $7::jsonb, $8::int) AS n';
const args = (q, kind, o = {}) => [q, kind, o.price ?? 0, o.days ?? 0, o.note ?? '',
  o.stages === undefined ? null : JSON.stringify(o.stages), o.lines === undefined ? null : JSON.stringify(o.lines), o.seen ?? null];
const round = (who, q, kind, price = 0, note = '', o = {}) => asApp(who, DOOR, args(q, kind, { ...o, price, note })).then((r) => r.rows[0].n);
const refused = (who, q, kind, price = 0, note = '', o = {}) => refusal(() => round(who, q, kind, price, note, o));
const count = async (q) => Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count);
const offer = async (q) => {
  const r = (await db.query('SELECT price, negotiation::text AS n FROM applications WHERE id = $1', [q])).rows[0];
  return [Number(r.price), r.n];
};
const inbox = async (who) => (await db.query(
  'SELECT title, body, actor_id, target_id, application_id FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;
const told = async (t) => [(await inbox(t.customer)).length, (await inbox(t.contractor)).length];
const stagesOf = async (q) => (await db.query(
  'SELECT stage_key AS k, title, amount::float AS amount, duration_days AS d, note, ends_on::text AS ends FROM proposed_stages WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
const linesOf = async (q) => (await db.query(
  'SELECT ordinal, label, amount::float AS amount FROM quote_price_lines WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
/** Milestones as the loader writes them: a key, a title, an amount, days and a note, and a date when `ends` is given. */
const putStages = (q, rows) => inEtl(
  `INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount, duration_days, note, ends_on)
   SELECT $1, w.n::smallint, w.v->>'k', w.v->>'title', (w.v->>'amount')::numeric, (w.v->>'d')::smallint, w.v->>'note', (w.v->>'ends')::date
     FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS w(v, n)`, [q, JSON.stringify(rows)]);
const putLines = (q, rows) => inEtl(
  `INSERT INTO quote_price_lines (application_id, ordinal, label, amount)
   SELECT $1, w.n::smallint, w.v->>'label', (w.v->>'amount')::numeric FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS w(v, n)`,
  [q, JSON.stringify(rows)]);
const STAGES = [
  { k: 'a', title: 'الأساسات', amount: 80000, d: 20, note: 'حفر وصب', ends: null },
  { k: 'b', title: 'الهيكل', amount: 70000, d: 30, note: '', ends: null },
  { k: 'c', title: 'التشطيب', amount: 50000, d: 40, note: 'دهان', ends: null }];

// The notice's bidi isolates, by code point (never typed: an editor or a tool may turn an escape into the character it names).
const FSI = String.fromCodePoint(0x2068), PDI = String.fromCodePoint(0x2069);
const q_ = (text) => `"${FSI}${text}${PDI}"`;

const FULL = named('23514', 'rounds_full'), MISMATCH = named('23514', 'stages_mismatch');
const CHANGED_STAGES = named('23514', 'stages_changed'), CHANGED_LINES = named('23514', 'lines_changed');
const MOVED = named('23514', 'talk_moved'), AWAY = named('23514', 'contractor_away'), YOURS = named('23503', 'quote_is_yours');

describe('0512 H2 a decline carries no number', () => {
  test('H2: a decline sent a price and days stores 0 and moves nothing — the contractor\'s and the customer\'s, with and without dates', async () => {
    const t = await talk(200000);
    await inEtl("UPDATE applications SET duration_days = 45 WHERE id = $1", [t.q]);
    assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي ١٨٠'), 'countered');
    // The contractor declines, crafted to carry a price and days: the quote's price is the 200000 it was, and its days are 45.
    assert.equal(await round(t.contractor, t.q, 'declined', 1, 'لا أستطيع', { days: 9 }), 'declined');
    assert.deepEqual(await offer(t.q), [200000, 'declined']);
    assert.equal(Number((await db.query('SELECT duration_days FROM applications WHERE id = $1', [t.q])).rows[0].duration_days), 45);
    let r = (await db.query('SELECT price::float AS p, duration_days AS d FROM negotiation_rounds WHERE application_id = $1 AND ordinal = 2', [t.q])).rows[0];
    assert.deepEqual(r, { p: 0, d: 0 }, 'the decline stored the number it was sent');
    // The customer's decline of the contractor's own new price: the price is the contractor's counter, and a decline moves none.
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'أقل سعر'), 'countered');
    assert.equal(await round(t.customer, t.q, 'declined', 7, '', { days: 3 }), 'declined');
    assert.deepEqual(await offer(t.q), [190000, 'declined'], 'REFUSE: the price the customer refused stays the price (a refusal moves no number)');
    r = (await db.query('SELECT price::float AS p, duration_days AS d FROM negotiation_rounds WHERE application_id = $1 AND ordinal = 4', [t.q])).rows[0];
    assert.deepEqual(r, { p: 0, d: 0 });
  });
});

describe('0512 CAP the twentieth round is an answer', () => {
  /** A talk of `k` alternating counters, the customer first, with a price each (so none repeats). */
  async function upTo(k, o = {}) {
    const t = await talk(200000);
    for (let i = 0; i < k; i++)
      assert.equal(await round(i % 2 ? t.contractor : t.customer, t.q, 'counter', 150000 + 1000 * i, `جولة ${i + 1}`), 'countered', `round ${i + 1}`);
    return t;
  }
  test('CAP: nineteen counters are taken; at the twentieth ordinal a counter is rounds_full and an answer passes; the twenty-first is refused whatever it is', async () => {
    const t = await upTo(19);                 // the 19th is the customer's (ordinals 1, 3, … are the customer's)
    assert.equal(await count(t.q), 19);
    // The contractor may not COUNTER at the twentieth; the answers pass in the other talks below.
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 100000, 'جولة أخيرة'), FULL);
    assert.equal(await count(t.q), 19, 'a refused counter was recorded');
    assert.equal(await round(t.contractor, t.q, 'accepted'), 'agreed', 'the twentieth round can be an acceptance');
    assert.equal(await count(t.q), 20);
    const d = await upTo(19);
    assert.equal(await round(d.contractor, d.q, 'declined'), 'declined', 'or a decline');
    assert.equal(await count(d.q), 20);
    // The twenty-first, of any kind and from either side, is refused: after the twentieth's decline nothing follows.
    for (const [who, kind, price] of [[d.customer, 'counter', 123000], [d.contractor, 'counter', 124000], [d.customer, 'accepted', 0], [d.customer, 'declined', 0]])
      assert.deepEqual(await refused(who, d.q, kind, price, 'جولة'), FULL, `${kind} at the twenty-first`);
    assert.equal(await count(d.q), 20);
    // A decline at the nineteenth leaves nothing possible: no counter at the twentieth, and no answer, for there is no counter to answer.
    const e = await upTo(18);
    assert.equal(await round(e.customer, e.q, 'declined'), 'declined', 'the nineteenth, a decline');
    assert.deepEqual(await refused(e.contractor, e.q, 'counter', 99000, 'أخيرًا'), FULL);
    assert.deepEqual(await refused(e.contractor, e.q, 'accepted'), named('23514', 'accept_answers_counter'));
    assert.equal(await count(e.q), 19);
  });

  test('CAP: the customer\'s counter is refused at the twentieth too (the talk of twenty ends in an answer from either side)', async () => {
    const t = await upTo(18);                 // the 18th is the contractor's; the customer's counter would be the 19th
    assert.equal(await round(t.customer, t.q, 'counter', 140000, 'التاسعة عشرة'), 'countered');
    // the 19th is the customer's: the contractor's counter at 20 is refused, and the customer, who cannot answer his own, has nothing.
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 139000, 'مرة أخرى'), named('23514', 'rounds_full'));
  });
});

describe('0512 OV a project nobody may see takes no round', () => {
  test('OV: a customer who is suspended hides the project (owner_visible false): every kind is project_open, nothing written or told', async () => {
    const t = await talk(200000);
    assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي ١٨٠'), 'countered');
    // The loader's door for the flag: the visible bit follows the account (a suspension), as production writes it.
    await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [t.customer]);
    const vis = (await db.query('SELECT owner_visible AS v FROM requests WHERE id = $1', [t.req])).rows[0].v;
    if (vis !== false) await db.query('UPDATE requests SET owner_visible = false WHERE id = $1', [t.req]);
    assert.equal((await db.query('SELECT owner_visible AS v FROM requests WHERE id = $1', [t.req])).rows[0].v, false, 'the fixture: the project is hidden');
    const before_ = await told(t);
    for (const [who, kind, price] of [[t.contractor, 'counter', 190000], [t.contractor, 'accepted', 0], [t.contractor, 'declined', 0]])
      assert.deepEqual(await refused(who, t.q, kind, price, 'رسالة'), named('23514', 'project_open'), `${kind}`);
    assert.equal(await count(t.q), 1);
    assert.deepEqual(await told(t), before_);
    // The control: the same project visible again takes the round.
    await db.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [t.customer]);
    await db.query('UPDATE requests SET owner_visible = true WHERE id = $1', [t.req]);
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'رسالة'), 'countered');
  });
});

describe('0512 ACC the acceptance\'s message reaches the notice', () => {
  test('ACC: a message on an acceptance is in the notice, quoted in the isolate; a bare acceptance reads as before', async () => {
    const t = await talk(200000);
    assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي ١٨٠'), 'countered');
    assert.equal(await round(t.contractor, t.q, 'accepted', 0, 'تم، نبدأ الأسبوع القادم'), 'agreed');
    const got = await inbox(t.customer);
    assert.deepEqual(got.at(-1).body, `موافقة من ${NAMES.contractor} على سعرك: 180,000 ريال — ${q_('تم، نبدأ الأسبوع القادم')}`);
    assert.equal((await db.query('SELECT note FROM negotiation_rounds WHERE application_id = $1 AND kind = \'accepted\'', [t.q])).rows[0].note, 'تم، نبدأ الأسبوع القادم');
    const u = await talk(200000);
    assert.equal(await round(u.customer, u.q, 'counter', 180000, 'ميزانيتي ١٨٠'), 'countered');
    assert.equal(await round(u.contractor, u.q, 'accepted'), 'agreed');
    assert.equal((await inbox(u.customer)).at(-1).body, `موافقة من ${NAMES.contractor} على سعرك: 180,000 ريال`);
  });
});

describe('0512 CS the customer cannot mend the sums, so is not refused for them', () => {
  test('CS: a customer\'s acceptance of a row whose milestones do not add up passes; the contractor\'s is MISMATCH', async () => {
    const t = await talk(200000);
    await putStages(t.q, STAGES);                                    // 80000 + 70000 + 50000 = 200000
    assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي ١٨٠'), 'countered');
    // The contractor's counter without a re-split is refused (his to mend) ...
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'خصم خاص'), MISMATCH);
    // ... and, with the milestones re-split in the same call, it is taken; the customer's acceptance then meets milestones that add up.
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم خاص', { stages: [{ stageKey: 'a', amount: 80000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 50000 }] }), 'countered');
    // Milestones moved off the price after the counter (a legacy row, or a loader's): the customer's acceptance is NOT refused.
    await inEtl("UPDATE proposed_stages SET amount = 100000 WHERE application_id = $1 AND stage_key = 'a'", [t.q]);
    assert.equal(await round(t.customer, t.q, 'accepted'), 'agreed', 'the customer was refused for a sum only the contractor can fix');
    assert.deepEqual(await offer(t.q), [190000, 'agreed']);
    // The contractor's own acceptance of a customer's price is still asked.
    const u = await talk(200000);
    await putStages(u.q, STAGES);
    assert.equal(await round(u.customer, u.q, 'counter', 180000, 'ميزانيتي ١٨٠'), 'countered');
    assert.deepEqual(await refused(u.contractor, u.q, 'accepted'), MISMATCH);
    assert.equal(await round(u.contractor, u.q, 'accepted', 0, '', { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 50000 }] }), 'agreed');
    assert.deepEqual(await offer(u.q), [180000, 'agreed']);
  });
});

describe('0512 AMT the amounts, by key, inside the door', () => {
  test('AMT: only `amount` is written, by key, in any order: the title, the days, the note and the date are left as they were', async () => {
    const t = await talk(200000);
    await inEtl('UPDATE applications SET starts_on = $2, ends_on = $3 WHERE id = $1', [t.q, '2027-03-01', '2027-06-30']);
    await putStages(t.q, [
      { k: 'a', title: 'الأساسات', amount: 80000, d: 20, note: 'حفر وصب', ends: '2027-03-31' },
      { k: 'b', title: 'الهيكل', amount: 70000, d: 30, note: '', ends: '2027-05-05' },
      { k: 'c', title: 'التشطيب', amount: 50000, d: 56, note: 'دهان', ends: '2027-06-30' }]);
    const before_ = await stagesOf(t.q);
    // The keys in another order than stored: the write is by KEY, not by position.
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم', { stages: [
      { stageKey: 'c', amount: 55000 }, { stageKey: 'a', amount: 75000 }, { stageKey: 'b', amount: 60000 }] }), 'countered');
    const after_ = await stagesOf(t.q);
    assert.deepEqual(after_.map((s) => [s.k, s.amount]), [['a', 75000], ['b', 60000], ['c', 55000]], 'by key, whatever the order sent');
    assert.deepEqual(after_.map(({ amount, ...rest }) => rest), before_.map(({ amount, ...rest }) => rest),
      'a title, a day count, a note or an end date was overwritten by a re-split');
    assert.deepEqual(await offer(t.q), [190000, 'countered']);
    // quote_terms_check the way core asks it after the round: the dates are in order, the sums agree.
    await asApp(t.contractor, 'SELECT quote_terms_check($1, false, true)', [t.q]);
  });

  test('AMT: a changed key set is stages_changed / lines_changed, nothing written and nobody told; a customer sending lists is a stranger; a decline ignores them', async () => {
    const t = await talk(200000);
    await putStages(t.q, STAGES);
    await putLines(t.q, [{ label: 'مصنعية', amount: 120000 }, { label: 'مواد', amount: 80000 }]);
    const all = async () => JSON.stringify([await stagesOf(t.q), await linesOf(t.q), await offer(t.q), await count(t.q), await told(t)]);
    const base = await all();
    const ok = [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 60000 }];
    for (const stages of [
      [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }],                                 // one missing
      [...ok, { stageKey: 'd', amount: 1 }],                                                                // one more
      [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'x', amount: 60000 }], // another key
      [{ stageKey: 'a', amount: 70000 }, { stageKey: 'a', amount: 60000 }, { stageKey: 'b', amount: 60000 }], // a key twice
      [],                                                                                                    // emptied
    ]) {
      assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'خصم', { stages }), CHANGED_STAGES, JSON.stringify(stages));
      assert.equal(await all(), base, `a refused round left a trace: ${JSON.stringify(stages)}`);
    }
    const okLines = [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 80000 }];
    for (const lines of [[{ ordinal: 1, amount: 110000 }], [...okLines, { ordinal: 3, amount: 1 }], [{ ordinal: 1, amount: 110000 }, { ordinal: 3, amount: 80000 }], []]) {
      assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'خصم', { stages: ok.map((s) => ({ ...s, amount: s.amount })), lines }), CHANGED_LINES, JSON.stringify(lines));
      assert.equal(await all(), base, `a refused round left a trace: ${JSON.stringify(lines)}`);
    }
    // A bad line amount is the line door's own name, not a constraint's.
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'خصم', { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 60000 }], lines: [{ ordinal: 1, amount: 0 }, { ordinal: 2, amount: 80000 }] }),
      named('22023', 'line_amount'));
    assert.equal(await all(), base);
    // A shape the route never lets through is refused by name at the door.
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'خصم', { stages: [{ stageKey: 'a' }] }), named('22023', 'round_lists_shape'));
    // A customer sending lists is told «no such quote», as a stranger is; nothing written.
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 180000, 'ميزانيتي', { stages: ok }), YOURS);
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 180000, 'ميزانيتي', { lines: okLines }), YOURS);
    assert.equal(await all(), base);
    // A decline ignores the lists, whoever sends them (a customer's decline of the contractor's counter, with lists, passes).
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم', { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 60000 }], lines: okLines }), 'countered');
    assert.deepEqual((await linesOf(t.q)).map((l) => l.amount), [110000, 80000]);
    const stagesBefore = JSON.stringify(await stagesOf(t.q));
    assert.equal(await round(t.customer, t.q, 'declined', 0, '', { stages: [{ stageKey: 'a', amount: 1 }], lines: [{ ordinal: 9, amount: 1 }] }), 'declined');
    assert.equal(JSON.stringify(await stagesOf(t.q)), stagesBefore, 'a decline wrote amounts');
    // The control: a stranger to the quote.
    const stranger = await mk('مقاول آخر');
    assert.deepEqual(await refused(stranger, t.q, 'counter', 170000, 'x', { stages: ok }), YOURS);
  });

  test('AMT: the amounts and the round are one write — a refused counter takes the amounts back with it, an accepted one keeps them', async () => {
    const t = await talk(200000);
    await putStages(t.q, STAGES);
    // The milestones do not add up to the price the contractor proposes: refused AFTER the amounts were written; they come back.
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'خصم', { stages: [{ stageKey: 'a', amount: 1000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 50000 }] }), MISMATCH);
    assert.deepEqual((await stagesOf(t.q)).map((s) => s.amount), [80000, 70000, 50000]);
    assert.equal(await count(t.q), 0);
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم', { stages: [{ stageKey: 'a', amount: 80000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 50000 }] }), 'countered');
    assert.deepEqual((await stagesOf(t.q)).map((s) => s.amount), [80000, 60000, 50000]);
  });

  test('AMT, LEG: a quote with no price-line rows (the old cost_* shape) ignores the lines it is sent, and is not refused for them', async () => {
    const t = await talk(200000);
    await inEtl('UPDATE applications SET cost_labour = 120000, cost_materials = 80000 WHERE id = $1', [t.q]);
    assert.deepEqual(await linesOf(t.q), [], 'the fixture: no line rows');
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم', { lines: [{ ordinal: 1, amount: 110000 }, { ordinal: 2, amount: 80000 }] }), 'countered', 'lines_changed for ever on a read-only shape');
    assert.deepEqual(await linesOf(t.q), []);
    assert.deepEqual(await offer(t.q), [190000, 'countered']);
  });
});

describe('0512 DAYS the door writes no days', () => {
  test('DAYS: a counter carrying durationDays leaves duration_days as it was, with dates and without; the row stores 0', async () => {
    const withDates = await talk(200000), without = await talk(200000);
    await inEtl('UPDATE applications SET starts_on = $2, ends_on = $3 WHERE id = $1', [withDates.q, '2027-03-01', '2027-03-31']);
    await inEtl('UPDATE applications SET duration_days = 45 WHERE id = $1', [without.q]);
    const days = async (q) => Number((await db.query('SELECT duration_days FROM applications WHERE id = $1', [q])).rows[0].duration_days);
    assert.equal(await days(withDates.q), 31, 'the fixture: the period trigger set the days');
    for (const [t, was] of [[withDates, 31], [without, 45]]) {
      assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم', { days: 40 }), 'countered');
      assert.equal(await days(t.q), was, 'the door moved the quote\'s days');
      assert.equal(Number((await db.query('SELECT duration_days FROM negotiation_rounds WHERE application_id = $1', [t.q])).rows[0].duration_days), 0, 'the round stored days');
      // The acceptance writes none either, and still refuses days that are not the counter's.
      assert.equal(await round(t.customer, t.q, 'accepted'), 'agreed');
      assert.equal(await days(t.q), was);
      assert.equal(Number((await db.query("SELECT duration_days FROM negotiation_rounds WHERE application_id = $1 AND kind = 'accepted'", [t.q])).rows[0].duration_days), 0);
    }
    // A LOADED counter that carried days (the door never writes any, so only the loader's rows do), the review's LOW-2. An acceptance naming
    // other days is still refused as before; naming its own, or none, passes. And the acceptance ADOPTS those days on an offer with NO
    // period (nothing else owns its length, the thread still shows «60 days» on the accepted counter, and the hire's days follow the offer);
    // on an offer WITH dates the period trigger owns the length and the counter's days are not applied.
    const loaded = async (period) => {
      const u = await talk(200000);
      if (period) await inEtl('UPDATE applications SET starts_on = $2, ends_on = $3 WHERE id = $1', [u.q, '2027-03-01', '2027-03-31']);
      await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note) VALUES ($1, 1, $2, 'customer', 'counter', 180000, 60, 'من الأرشيف')", [u.q, u.customer]);
      await inEtl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [u.q]);
      return u;
    };
    const noDates = await loaded(false);
    assert.deepEqual(await refused(noDates.contractor, noDates.q, 'accepted', 0, '', { days: 61 }), named('22023', 'accept_carries_no_number'));
    assert.equal(await days(noDates.q), 0, 'a refused acceptance moved the days');
    assert.equal(await round(noDates.contractor, noDates.q, 'accepted', 0, '', { days: 60 }), 'agreed');
    assert.equal(await days(noDates.q), 60, 'the accepted legacy counter\'s days were not adopted by an offer with no period');
    assert.equal(Number((await db.query("SELECT duration_days FROM negotiation_rounds WHERE application_id = $1 AND kind = 'accepted'", [noDates.q])).rows[0].duration_days), 0, 'the round itself still stores none');
    const dated = await loaded(true);
    assert.equal(await days(dated.q), 31, 'the fixture: the period trigger set the days from the dates');
    assert.equal(await round(dated.contractor, dated.q, 'accepted'), 'agreed');
    assert.equal(await days(dated.q), 31, 'the accepted counter\'s days overrode the period\'s own length');
    // A counter filed through the door carries none, so an acceptance of it adopts none, with or without a period.
    const fresh = await talk(200000);
    await inEtl('UPDATE applications SET duration_days = 45 WHERE id = $1', [fresh.q]);
    assert.equal(await round(fresh.customer, fresh.q, 'counter', 180000, 'ميزانيتي', { days: 90 }), 'countered');
    assert.equal(await round(fresh.contractor, fresh.q, 'accepted'), 'agreed');
    assert.equal(await days(fresh.q), 45);
  });
});

describe('0512 STALE the talk the page read', () => {
  test('STALE: seen_rounds that is not the talk\'s is talk_moved, nothing written, nobody told; the right number, and none, pass', async () => {
    const t = await talk(200000);
    // The customer's sheet was opened on a talk of 0 rounds; the contractor counters meanwhile.
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم', { seen: 0 }), 'countered', 'the contractor read zero rounds and there were zero');
    const before_ = await told(t);
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 150000, 'ميزانيتي', { seen: 0 }), MOVED, 'a page that read zero rounds of a talk that has one');
    assert.deepEqual(await refused(t.customer, t.q, 'accepted', 0, '', { seen: 0 }), MOVED, 'an answer is held to what it read too');
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 150000, 'ميزانيتي', { seen: 5 }), MOVED, 'a page that read MORE than there are');
    assert.equal(await count(t.q), 1);
    assert.deepEqual(await told(t), before_);
    // CROSS: the page re-reads (seen 1) and the same counter now goes.
    assert.equal(await round(t.customer, t.q, 'counter', 150000, 'ميزانيتي', { seen: 1 }), 'countered');
    // An old build sends none: it is not asked.
    assert.equal(await round(t.contractor, t.q, 'counter', 170000, 'أقل ما عندي'), 'countered');
    assert.equal(await count(t.q), 3);
  });

  test('STALE (the review\'s LOW-1): a page that read 19 rounds of a talk that has 20 is told the talk moved, not that the rounds are full', async () => {
    const t = await talk(200000);
    for (let i = 0; i < 19; i++)
      assert.equal(await round(i % 2 ? t.contractor : t.customer, t.q, 'counter', 150000 + 1000 * i, `جولة ${i + 1}`), 'countered', `round ${i + 1}`);
    assert.equal(await round(t.contractor, t.q, 'accepted'), 'agreed', 'the twentieth round: the talk is full');
    assert.equal(await count(t.q), 20);
    const before_ = await told(t);
    // The page still showed 19 rounds: it is stale, and the staleness is what it needs to hear (it will read again and find the talk over).
    for (const [who, kind, price] of [[t.customer, 'counter', 140000], [t.contractor, 'counter', 141000], [t.customer, 'declined', 0]])
      assert.deepEqual(await refused(who, t.q, kind, price, 'جولة', { seen: 19 }), MOVED, `${kind} on a page that read 19`);
    // The control: the page that read all twenty is told the plain truth.
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 140000, 'جولة', { seen: 20 }), FULL);
    assert.deepEqual(await told(t), before_);
  });
});

describe('0512 REFUSE a refusal moves no number', () => {
  test('REFUSE: the contractor\'s new price stays the price after the customer refuses it; the customer\'s refused price moves nothing', async () => {
    const t = await talk(200000);
    assert.equal(await round(t.contractor, t.q, 'counter', 230000, 'ارتفعت الأسعار'), 'countered');
    assert.deepEqual(await offer(t.q), [230000, 'countered']);
    assert.equal(await round(t.customer, t.q, 'declined', 0, 'غالٍ'), 'declined');
    assert.deepEqual(await offer(t.q), [230000, 'declined'], 'the price the customer refused is the standing price');
    assert.equal(await round(t.customer, t.q, 'counter', 150000, 'ميزانيتي ١٥٠'), 'countered');
    assert.equal(await round(t.contractor, t.q, 'declined', 0, 'لا'), 'declined');
    assert.deepEqual(await offer(t.q), [230000, 'declined'], 'the contractor\'s refusal of the customer\'s counter moved the price');
  });
});

describe('0512 SUSP the contractor is away', () => {
  test('SUSP: while the contractor is suspended the customer\'s counter and acceptance are contractor_away, a decline passes; the end of it frees them', async () => {
    const t = await talk(200000);
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'خصم', { seen: 0 }), 'countered');
    await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [t.contractor]);
    const before_ = await told(t);
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 170000, 'ميزانيتي'), AWAY);
    assert.deepEqual(await refused(t.customer, t.q, 'accepted'), AWAY);
    assert.equal(await count(t.q), 1);
    assert.deepEqual(await told(t), before_);
    // The refusal's ORDER (the review's LOW-1): the contractor's absence is asked before the talk's own rules, so a customer's counter at
    // the price already on the table, and one with no message, are answered «away», not `same_price` or `round_needs_note`: the page that
    // draws «غير متاح» for the offer must not be told something it cannot act on.
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 190000, 'نفس السعر'), AWAY, 'the price already on the table');
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 170000, ''), AWAY, 'no message');
    assert.deepEqual(await told(t), before_);
    // The refusal's order: a closed project is told first (the customer cannot be told «away» of a quote that no longer stands).
    // A decline is saying no: it passes, and tells the contractor.
    assert.equal(await round(t.customer, t.q, 'declined', 0, ''), 'declined');
    // The suspension ends (its until is past): the same moves are taken again.
    await db.query("UPDATE accounts SET suspended_until = now() - interval '1 minute' WHERE id = $1", [t.contractor]);
    assert.equal(await round(t.customer, t.q, 'counter', 170000, 'ميزانيتي'), 'countered');
    // A suspended CUSTOMER is the visibility rule's (OV), not this; the contractor's own counter is not asked by it.
    const u = await talk(200000);
    await db.query('UPDATE accounts SET suspended_at = now() WHERE id = $1', [u.contractor]);
    assert.deepEqual(await refused(u.customer, u.q, 'counter', 170000, 'ميزانيتي'), AWAY);
    await db.query('UPDATE accounts SET suspended_at = NULL WHERE id = $1', [u.contractor]);
    assert.equal(await round(u.customer, u.q, 'counter', 170000, 'ميزانيتي'), 'countered');
  });
});

describe('0512 BLOCK a block ends the talk, and the two ways out stay open', () => {
  test('BLOCK-EXITS (the cases review\'s 1.5): with a block between the pair, either way round, the customer may refuse the offer and the contractor may withdraw it; a counter, an answer and the hire are refused by name', async () => {
    for (const blocker of ['customer', 'contractor']) {
      const other = blocker === 'customer' ? 'contractor' : 'customer';
      // 0525: a block made through the app now ENDS the offer (the customer's rejects it, the contractor's withdraws it), so the zombie this test keeps alive, with its two ways out, is a pair the LOADER
      // blocked (history keeps its state, 0261). What a block through the app does is tested in 0525's own file.
      const block = (t) => inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t[blocker], t[other]]);
      // The doors that go on with the talk are refused, from both sides, whatever the kind, and nothing is written or told.
      const t = await talk(200000);
      assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي'), 'countered');
      await block(t);
      const before_ = await told(t);
      for (const [who, kind, price] of [[t.contractor, 'counter', 190000], [t.contractor, 'accepted', 0], [t.contractor, 'declined', 0], [t.customer, 'counter', 170000]])
        assert.deepEqual(await refused(who, t.q, kind, price, 'رسالة'), named('23514', 'round_blocked'), `${blocker} blocked: ${who === t.customer ? 'the customer' : 'the contractor'}'s ${kind}`);
      assert.deepEqual(await refusal(() => asApp(t.customer, "SELECT application_decide($1, 'approved')", [t.q])), named('23514', 'hire_blocked'), `${blocker} blocked: the hire`);
      assert.equal(await count(t.q), 1);
      assert.deepEqual(await told(t), before_);
      // The ways out: the customer's refusal of the offer.
      assert.equal((await asApp(t.customer, "SELECT application_decide($1, 'rejected') AS v", [t.q])).rows[0].v, 'rejected', `${blocker} blocked: the refusal`);
      // And the contractor's withdrawal, on an offer of its own.
      const u = await talk(200000);
      await block(u);
      await asApp(u.contractor, 'SELECT application_withdraw($1)', [u.q]);
      assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [u.q])).rows[0].s, 'withdrawn', `${blocker} blocked: the withdrawal`);
    }
  });
});

describe('0512 AT a round\'s moment is read after the locks', () => {
  const settle = (promise, ms = 15000) => Promise.race([
    promise.then((r) => ({ ok: true, v: r?.rows?.[0]?.n ?? null }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
    sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
  const waitBlocked = async (pid) => {
    for (let i = 0; i < 200; i++) {
      if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
      await sleep(50);
    }
    return false;
  };
  const opened = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };

  test('AT: a round that waited for the project is written after it: its `at` is not earlier than the moment the project was let go', async () => {
    const t = await talk(200000);
    const door = await opened(t.contractor);                       // its transaction BEGINS now: now() is this moment
    const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
    let at, released;
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);   // the project, held by another door
      const going = settle(door.c.query(DOOR, args(t.q, 'counter', { price: 190000, note: 'خصم' })));
      assert.equal(await waitBlocked(door.pid), true, 'the door did not wait for the project');
      await sleep(600);
      released = (await holder.query('SELECT clock_timestamp() AS t')).rows[0].t;
      await holder.query('COMMIT');
      const end = await going;
      assert.equal(end.ok, true, JSON.stringify(end));
      await door.c.query('COMMIT');
      at = (await db.query('SELECT at FROM negotiation_rounds WHERE application_id = $1', [t.q])).rows[0].at;
    } finally { await holder.end().catch(() => {}); await closeAll(door); }
    assert.ok(at.getTime() >= released.getTime(), `the round's moment (${at.toISOString()}) is before the project was let go (${released.toISOString()}): it was read when its transaction began`);
  });
});

describe('0512 NT the notices', () => {
  test('NT: the offer\'s id, the isolate around the message, the money as the card says it; nothing to the actor', async () => {
    const t = await talk(200000);
    // A message that starts with Latin text and a number: the isolate keeps its direction inside the Arabic sentence.
    assert.equal(await round(t.contractor, t.q, 'counter', 1000.5, 'WhatsApp 0555 سعر نهائي'), 'countered');
    let got = await inbox(t.customer);
    assert.deepEqual(got.map((x) => [x.title, x.body, x.actor_id, x.target_id, x.application_id]),
      [['عرض مقابل جديد', `سعر جديد من ${NAMES.contractor}: 1,000.50 ريال — ${q_('WhatsApp 0555 سعر نهائي')}`, t.contractor, t.req, t.q]]);
    assert.deepEqual(await inbox(t.contractor), [], 'the actor was told of their own counter');
    // Whole riyals read without decimals; a halala reads with two.
    assert.equal(await round(t.customer, t.q, 'counter', 900, 'ميزانيتي'), 'countered');
    assert.equal((await inbox(t.contractor)).at(-1).body, `سعر جديد من ${NAMES.customerFirst}: 900 ريال — ${q_('ميزانيتي')}`);
    assert.equal(await round(t.contractor, t.q, 'counter', 950.05, 'قريب'), 'countered');
    assert.equal((await inbox(t.customer)).at(-1).body, `سعر جديد من ${NAMES.contractor}: 950.05 ريال — ${q_('قريب')}`);
    // The acceptance and the decline carry the id and say the price the same way.
    assert.equal(await round(t.customer, t.q, 'accepted', 0, 'موافق'), 'agreed');
    const acc = (await inbox(t.contractor)).at(-1);
    assert.deepEqual([acc.title, acc.body, acc.application_id], ['تم قبول العرض المقابل', `موافقة من ${NAMES.customerFirst} على سعرك: 950.05 ريال — ${q_('موافق')}`, t.q]);
    const d = await talk(200000);
    assert.equal(await round(d.contractor, d.q, 'counter', 210000.5, 'ارتفعت الأسعار'), 'countered');
    assert.equal(await round(d.customer, d.q, 'declined', 0, 'لا'), 'declined');
    const dec = (await inbox(d.contractor)).at(-1);
    assert.deepEqual([dec.title, dec.body, dec.application_id], ['تم رفض العرض المقابل', `رفض من ${NAMES.customerFirst} للسعر المقترح: 210,000.50 ريال — ${q_('لا')}`, d.q]);
    // Every other notice of the person is about no offer: the column is NULL there (a reader of the inbox sees null).
    const other = await mk('شخص آخر', false);
    await inEtl("INSERT INTO notifications (account_id, type, title, body) VALUES ($1, 'system', 'مرحبًا', 'أهلًا')", [other]);
    assert.equal((await inbox(other))[0].application_id, null);
  });

  test('NT control: a round in ETL mode is recorded, tells nobody and carries no id; a refused round tells nobody', async () => {
    const t = await talk(200000);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [t.customer]);
      assert.equal((await db.query("SELECT application_round($1, 'counter', 180000, 0, 'من الأرشيف') AS n", [t.q])).rows[0].n, 'countered');
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await count(t.q), 1, 'the control: the ETL round was not recorded, so its silence proves nothing');
    assert.deepEqual(await told(t), [0, 0]);
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 180000, 'نفس السعر'), named('23514', 'same_price'));
    assert.deepEqual(await told(t), [0, 0]);
  });

  test('NT: a deleted account is written nothing (0464): the round is taken, the other side\'s notice is not written', async () => {
    const t = await talk(200000);
    // The contractor's account is deleted while the quote still stands (a loaded row: in production a deletion withdraws its quotes, 0428).
    await inEtl('UPDATE accounts SET deleted_at = now() WHERE id = $1', [t.contractor]);
    assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي'), 'countered');
    assert.equal(await count(t.q), 1, 'the control: the round was taken, so the empty inbox proves the trigger and not a refusal');
    assert.deepEqual(await inbox(t.contractor), [], 'a notice was written to a deleted account');
  });
});

describe('0512 LOCK the project, then the quote', () => {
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
  /** Which table's row `pid` is queued for: a waiter takes the row's tuple lock, then waits on the holder's transaction. */
  const queuedOn = async (pid) => (await db.query(
    `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
  const opened = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };
  /** A lock probe that cannot wait: true when the row is free right now. */
  const free = async (table, id) => {
    const c = new pg.Client({ connectionString: OWNER_URL }); await c.connect();
    try { await c.query('BEGIN'); await c.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE NOWAIT`, [id]); return true; }
    catch (e) { if (e.code === '55P03') return false; throw e; }
    finally { await c.query('ROLLBACK').catch(() => {}); await c.end(); }
  };

  const reSplit = { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 60000 }] };
  const counter = (x) => (c) => c.query(DOOR, args(x.q, 'counter', { price: 190000, note: 'خصم', ...reSplit }));
  const decide = (target, status) => (c, x) => c.query('SELECT application_decide($1, $2::application_status) AS v', [x[target], status]);
  /** The three doors a re-split round meets (project, then quote): a hire, a refusal, and a rival's hire. */
  const rivals = [
    { name: 'a hire', who: 'customer', go: decide('q', 'approved') },
    { name: 'a refusal', who: 'customer', go: decide('q', 'rejected') },
    { name: 'a rival\'s hire', who: 'customer', go: decide('qr', 'approved') },
  ];
  async function fixture() {
    const t = await talk(200000);
    const rival = await mk('مقاول منافس');
    const qr = (await db.query("INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 180000) RETURNING id", [t.req, rival])).rows[0].id;
    await putStages(t.q, STAGES);
    return { ...t, qr, rival };
  }

  test('LOCK: a round queued behind the project holds NOTHING while it waits, and writes nothing until it has the project', async () => {
    const t = await fixture();
    const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
    const door = await opened(t.contractor);
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);
      const going = settle(counter(t)(door.c));
      assert.equal(await waitBlocked(door.pid), true, 'the door did not wait for the project');
      assert.deepEqual(await queuedOn(door.pid), ['requests'], 'the door waited somewhere other than the project');
      assert.equal(await free('applications', t.q), true, 'the door holds the QUOTE while it waits for the project: the order is quote, then project');
      assert.deepEqual((await stagesOf(t.q)).map((s) => s.amount), [80000, 70000, 50000], 'amounts were written before the project was held');
      await holder.query('COMMIT');
      assert.equal((await going).ok, true);
      await door.c.query('COMMIT');
    } finally { await holder.end().catch(() => {}); await closeAll(door); }
    assert.deepEqual((await stagesOf(t.q)).map((s) => s.amount), [70000, 60000, 60000]);
  });

  for (const k of rivals) {
    test(`LOCK: the round, then ${k.name}: the second waits on the project, nothing deadlocks, and it answers by name`, async () => {
      const t = await fixture();
      const first = await opened(t.contractor), second = await opened(t.customer);
      let end;
      try {
        assert.equal((await counter(t)(first.c)).rows[0].n, 'countered', 'the round, done and not committed: it holds the project and the quote');
        const going = settle(k.go(second.c, t));
        assert.equal(await waitBlocked(second.pid), true, `${k.name} did not wait for the round`);
        assert.deepEqual(await queuedOn(second.pid), ['requests'], `${k.name} waited somewhere other than the project`);
        await first.c.query('COMMIT');
        end = await going;
        await second.c.query('COMMIT');
      } finally { await closeAll(first, second); }
      // 0515: a HIRE of a quote whose contractor's counter now waits for the customer is `answer_first` (named, and the quote stays pending); the rest answer as before.
      if (k.name === 'a hire') assert.deepEqual(end, named('23514', 'answer_first'), `${k.name} after the round: ${JSON.stringify(end)}`);
      else assert.equal(end.ok, true, `${k.name} after the round: ${JSON.stringify(end)}`);
      assert.deepEqual((await stagesOf(t.q)).map((s) => s.amount), [70000, 60000, 60000], 'the round that came first stands');
    });

    test(`LOCK, the other order: ${k.name}, then the round: the round waits on the project holding nothing, no 40P01, a named outcome`, async () => {
      const t = await fixture();
      const first = await opened(t.customer), second = await opened(t.contractor);
      let end;
      try {
        await k.go(first.c, t);                                           // done, not committed: it holds the project and the quote(s)
        const going = settle(counter(t)(second.c));
        assert.equal(await waitBlocked(second.pid), true, `the round did not wait for ${k.name}`);
        assert.deepEqual(await queuedOn(second.pid), ['requests'], 'the round waited somewhere other than the project');
        await first.c.query('COMMIT');
        end = await going;
      } finally { await closeAll(first, second); }
      // After a hire of this quote, or a refusal, the round is the closed quote's `quote_negotiable`; after a rival's hire this quote was
      // turned out (rejected), so the same. Never a deadlock (40P01) and never pending.
      assert.deepEqual(end, named('23514', 'quote_negotiable'), `the round after ${k.name}: ${JSON.stringify(end)}`);
      assert.deepEqual((await stagesOf(t.q)).map((s) => s.amount), [80000, 70000, 50000], 'a refused round left its amounts');
    });
  }
});

describe('0512 TC one terms check', () => {
  const sig = async () => (await db.query(
    `SELECT p.oid::regprocedure::text AS f, p.prosecdef AS definer FROM pg_proc p WHERE p.proname = 'quote_terms_check' AND p.pronamespace = 'public'::regnamespace`)).rows;
  test('TC-ONE-OVERLOAD: exactly one quote_terms_check; the call with 0501\'s two arguments resolves to it; app alone may call it', async () => {
    assert.deepEqual(await sig(), [{ f: 'quote_terms_check(uuid,boolean,boolean,boolean)', definer: false }]);
    const t = await talk(200000);
    await asApp(t.contractor, 'SELECT quote_terms_check($1, $2)', [t.q, false]);        // 0501's call
    await asApp(t.contractor, 'SELECT quote_terms_check($1)', [t.q]);                    // and the shortest
    assert.deepEqual(await refusal(() => asApp(t.contractor, 'SELECT quote_terms_check($1, true, true, true, true)', [t.q])), { code: '42883', constraint: null });
    const { rows } = await db.query(`SELECT r AS role, has_function_privilege(r, 'quote_terms_check(uuid,boolean,boolean,boolean)', 'EXECUTE') AS can
      FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r ORDER BY r`);
    assert.deepEqual(rows.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:true', 'mokawlon_ro:false', 'mokawlon_worker:false']);
    assert.equal((await db.query("SELECT has_function_privilege('public', 'quote_terms_check(uuid,boolean,boolean,boolean)', 'EXECUTE') AS p")).rows[0].p, false);
  });

  const check = (who, q, ...rest) => refusal(() => asApp(who, `SELECT quote_terms_check($1${rest.map((_, i) => `, $${i + 2}`).join('')})`, [q, ...rest]));
  test('TC: a parts price\'s lines are held to the STANDING price, and only when the call changed an amount (a text-only write on a legacy row is not refused)', async () => {
    const t = await talk(200000);
    await putLines(t.q, [{ label: 'مصنعية', amount: 120000 }, { label: 'مواد', amount: 80000 }]);
    await inEtl("UPDATE applications SET price_mode = 'parts', filed_price = 200000 WHERE id = $1", [t.q]);
    assert.equal(await check(t.contractor, t.q, false, true), null, 'the lines add up to the price');
    // A round moved the price to 190000 and re-split the lines; filed_price (the price as SENT) stays 200000.
    await inEtl('UPDATE applications SET price = 190000 WHERE id = $1', [t.q]);
    await inEtl('UPDATE quote_price_lines SET amount = 110000 WHERE application_id = $1 AND ordinal = 1', [t.q]);
    assert.equal(await check(t.contractor, t.q, false, true), null, 'lines that add up to the standing price are refused for the price they were SENT at');
    // The lines drift from the standing price: refused when asked, not when the call changed no amount.
    await inEtl('UPDATE quote_price_lines SET amount = 100000 WHERE application_id = $1 AND ordinal = 1', [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, false, true), named('23514', 'lines_mismatch'));
    assert.equal(await check(t.contractor, t.q, false, false), null, 'a text-only write on a legacy row was refused for lines that never added up');
    assert.equal(await check(t.contractor, t.q), null);
    // lines_required is asked as 0501 asked it: a parts price with no line.
    await inEtl('DELETE FROM quote_price_lines WHERE application_id = $1', [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, false, false), named('23514', 'lines_required'));
  });

  test('TC-DATES-ONLY: the date rules and never the sums — a row whose milestones, lines and amounts do not add up passes; a date rule still refuses', async () => {
    const t = await talk(200000);
    await inEtl('UPDATE applications SET starts_on = $2, ends_on = $3 WHERE id = $1', [t.q, '2027-03-01', '2027-03-31']);
    await putStages(t.q, [
      { k: 'a', title: 'أ', amount: 0, d: 10, note: '', ends: '2027-03-10' },       // no amount (stage_unpriced)
      { k: 'b', title: 'ب', amount: 90000, d: 10, note: '', ends: '2027-03-20' },    // the sum is not the price (stages_mismatch)
      { k: 'c', title: 'ج', amount: 50000, d: 11, note: '', ends: '2027-03-31' }]);
    await putLines(t.q, [{ label: 'x', amount: 1 }]);
    await inEtl("UPDATE applications SET price_mode = 'parts' WHERE id = $1", [t.q]);
    // The full check refuses it for its sums; the dates-only check does not.
    assert.deepEqual(await check(t.contractor, t.q, false, true, false), named('23514', 'lines_mismatch'));
    assert.equal(await check(t.contractor, t.q, false, true, true), null, 'the dates-only check asked a sum');
    await inEtl("UPDATE applications SET price_mode = 'total' WHERE id = $1", [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, false, false, false), named('23514', 'stage_unpriced'));
    await inEtl('UPDATE proposed_stages SET amount = 20000 WHERE application_id = $1 AND stage_key = $2', [t.q, 'a']);
    assert.deepEqual(await check(t.contractor, t.q, false, false, false), named('23514', 'stages_mismatch'));
    assert.equal(await check(t.contractor, t.q, false, false, true), null);
    // The date rules still hold in it: outside the period, the same end day, undated, a start in the past.
    await inEtl("UPDATE proposed_stages SET ends_on = '2027-04-02' WHERE application_id = $1 AND stage_key = 'c'", [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, false, false, true), named('23514', 'stage_outside_period'));
    await inEtl("UPDATE proposed_stages SET ends_on = '2027-03-20' WHERE application_id = $1 AND stage_key = 'c'", [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, false, false, true), named('23514', 'stage_same_end'));
    await inEtl("UPDATE proposed_stages SET ends_on = '2027-03-31' WHERE application_id = $1 AND stage_key = 'c'", [t.q]);
    await inEtl("UPDATE proposed_stages SET ends_on = NULL WHERE application_id = $1 AND stage_key = 'b'", [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, false, false, true), named('23514', 'stages_undated'));
    await inEtl("UPDATE proposed_stages SET ends_on = '2027-03-20' WHERE application_id = $1 AND stage_key = 'b'", [t.q]);
    await inEtl("UPDATE applications SET starts_on = '2020-01-01', ends_on = '2027-03-31' WHERE id = $1", [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, true, false, true), named('23514', 'start_in_past'));
    assert.equal(await check(t.contractor, t.q, false, false, true), null, 'the start rules are asked only of a call that moved the start');
    // Dated milestones with no price: the sums' half of period_required is not a date rule; no period still is. (Lines that explain a
    // total need a total, total_required: the lines go first so the question is the milestones'.)
    await inEtl('DELETE FROM quote_price_lines WHERE application_id = $1', [t.q]);
    await inEtl('UPDATE applications SET price = 0 WHERE id = $1', [t.q]);
    assert.equal(await check(t.contractor, t.q, false, false, true), null, 'dates-only asked for a price');
    assert.deepEqual(await check(t.contractor, t.q, false, false, false), named('23514', 'period_required'));
    await inEtl('UPDATE applications SET starts_on = NULL, ends_on = NULL WHERE id = $1', [t.q]);
    assert.deepEqual(await check(t.contractor, t.q, false, false, true), named('23514', 'period_required'));
  });
});

describe('0512 TC-DATES-ONLY-LINES the schedule\'s accept is not refused for a sum its customer cannot mend', () => {
  test('TC-DATES-ONLY (the review\'s LOW-1): lines_required and total_required are lines rules too: a parts price with no line, and lines that explain a total with no total, pass a dates-only check and are asked by the full one', async () => {
    const check = (who, q, ...rest) => refusal(() => asApp(who, `SELECT quote_terms_check($1${rest.map((_, i) => `, $${i + 2}`).join('')})`, [q, ...rest]));
    const t = await talk(200000);
    await inEtl("UPDATE applications SET price_mode = 'parts' WHERE id = $1", [t.q]);
    assert.deepEqual(await linesOf(t.q), [], 'the fixture: a parts price with no line');
    assert.deepEqual(await check(t.contractor, t.q, false, false, false), named('23514', 'lines_required'), 'the control: the full check asks');
    assert.equal(await check(t.contractor, t.q, false, false, true), null, 'a dates-only check asked for the lines');
    const u = await talk(0);
    await putLines(u.q, [{ label: 'مواد', amount: 400 }]);
    assert.deepEqual(await check(u.contractor, u.q, false, false, false), named('23514', 'total_required'), 'the control: the full check asks');
    assert.equal(await check(u.contractor, u.q, false, false, true), null, 'a dates-only check asked for the total');
  });
});

describe('0512 SEND the first send\'s lock', () => {
  const waitBlocked = async (pid) => {
    for (let i = 0; i < 200; i++) {
      if ((await db.query('SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rowCount > 0) return true;
      await sleep(50);
    }
    return false;
  };
  const queuedOn = async (pid) => (await db.query(
    `SELECT relation::regclass::text AS t FROM pg_locks WHERE pid = $1 AND locktype = 'tuple' AND granted ORDER BY 1`, [pid])).rows.map((r) => r.t);
  const settle = (promise, ms = 15000) => Promise.race([
    promise.then(() => ({ ok: true }), (e) => ({ code: e.code, constraint: e.constraint ?? null })),
    sleep(ms, undefined, { ref: false }).then(() => ({ pending: true }))]);
  const opened = async (who) => {
    const c = new pg.Client({ connectionString: APP_URL });
    await c.connect();
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    return { c, pid: (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p };
  };
  const closeAll = async (...xs) => { for (const x of xs) { await x.c.query('ROLLBACK').catch(() => {}); await x.c.end().catch(() => {}); } };
  const free = async (table, id, mode = 'FOR UPDATE') => {
    const c = new pg.Client({ connectionString: OWNER_URL }); await c.connect();
    try { await c.query('BEGIN'); await c.query(`SELECT 1 FROM ${table} WHERE id = $1 ${mode} NOWAIT`, [id]); return true; }
    catch (e) { if (e.code === '55P03') return false; throw e; }
    finally { await c.query('ROLLBACK').catch(() => {}); await c.end(); }
  };
  const LOCK = 'SELECT quote_send_lock($1)';

  test('SEND: the lock takes the caller\'s account FOR SHARE, then the project FOR UPDATE; a second caller queues on the project, a first one with the project taken holds its account while it waits', async () => {
    const t = await talk(200000);
    const other = await mk('مقاول ثانٍ');
    const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
    const a = await opened(t.contractor), b = await opened(other);
    try {
      // Accounts first: while the project is held elsewhere, the sender already holds its OWN account (FOR SHARE: an edit of the account waits).
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM requests WHERE id = $1 FOR UPDATE', [t.req]);
      const going = settle(a.c.query(LOCK, [t.req]));
      assert.equal(await waitBlocked(a.pid), true, 'the lock did not wait for the project');
      assert.deepEqual(await queuedOn(a.pid), ['requests']);
      assert.equal(await free('accounts', t.contractor, 'FOR NO KEY UPDATE'), false, 'the sender does not hold its account while it waits for the project: the project came first');
      await holder.query('COMMIT');
      assert.equal((await going).ok, true);
      // The first holds the project now (uncommitted): the second queues behind it, on the project, holding its own account only.
      const second = settle(b.c.query(LOCK, [t.req]));
      assert.equal(await waitBlocked(b.pid), true, 'the second send did not queue behind the first');
      assert.deepEqual(await queuedOn(b.pid), ['requests']);
      await a.c.query('COMMIT');
      assert.equal((await second).ok, true);
      await b.c.query('COMMIT');
    } finally { await holder.end().catch(() => {}); await closeAll(a, b); }
  });

  test('SEND: the account comes FIRST — an account held for an edit is waited for before the project is touched', async () => {
    const t = await talk(200000);
    const holder = new pg.Client({ connectionString: OWNER_URL }); await holder.connect();
    const a = await opened(t.contractor);
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT 1 FROM accounts WHERE id = $1 FOR NO KEY UPDATE', [t.contractor]);    // a suspension, an edit, a deletion
      const going = settle(a.c.query(LOCK, [t.req]));
      assert.equal(await waitBlocked(a.pid), true, 'the lock did not wait for the account');
      assert.deepEqual(await queuedOn(a.pid), ['accounts']);
      assert.equal(await free('requests', t.req), true, 'the sender holds the PROJECT while it waits for its account: the order is project, then account');
      await holder.query('COMMIT');
      assert.equal((await going).ok, true);
      await a.c.query('COMMIT');
    } finally { await holder.end().catch(() => {}); await closeAll(a); }
  });

  test('SEND: its lock conflicts with every lock a first send and the round door meet: the gate\'s FOR SHARE, the count trigger\'s UPDATE (FOR NO KEY UPDATE), the round door\'s FOR UPDATE and another send\'s own; and not with a foreign key\'s FOR KEY SHARE (the review\'s LOW-4)', async () => {
    const t = await talk(200000);
    const a = await opened(t.contractor);
    try {
      await a.c.query(LOCK, [t.req]);                                   // the sender holds the project; not committed
      const probe = async (mode, wait) => {
        const c = new pg.Client({ connectionString: OWNER_URL }); await c.connect();
        try {
          await c.query('BEGIN');
          const pid = (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p;
          const going = settle(c.query(`SELECT 1 FROM requests WHERE id = $1 ${mode}`, [t.req]));
          if (!wait) { assert.equal((await going).ok, true, `${mode} was held up by the lock`); return false; }
          const queued = await waitBlocked(pid);
          // Let go of the waiter (the sender still holds the row): cancel its statement, which `settle` has already taken as answered.
          await db.query('SELECT pg_cancel_backend($1)', [pid]); await going;
          return queued;
        } finally { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}); }
      };
      assert.equal(await probe('FOR SHARE', true), true, 'the gate\'s FOR SHARE (0444) did not queue behind the sender');
      assert.equal(await probe('FOR NO KEY UPDATE', true), true, 'the count trigger\'s UPDATE (0324) did not queue behind the sender');
      assert.equal(await probe('FOR UPDATE', true), true, 'the round door\'s and the hire\'s FOR UPDATE did not queue behind the sender');
      assert.equal(await probe('FOR KEY SHARE', false), false, 'a foreign key\'s check was held up (FOR UPDATE would have held it up)');
    } finally { await closeAll(a); }
  });

  test('SEND: it locks any project that is not deleted and not the caller\'s own, WHATEVER ITS STATUS (the review\'s LOW-4); it writes nothing, answers nothing; an unsigned caller is refused', async () => {
    const t = await talk(200000);
    const lockable = async (who, req) => {
      const x = await opened(who);
      try { await x.c.query(LOCK, [req]); return !(await free('requests', req)); } finally { await closeAll(x); }
    };
    assert.equal(await lockable(t.contractor, t.req), true, 'the control: an open project of another is locked');
    assert.equal(await lockable(t.customer, t.req), false, 'the caller\'s own project was locked');
    // A project closed at this instant may be reopened by its customer before core reads it: it is held already, or the send would go on
    // unlocked and two of them are back to the lock upgrade that deadlocks. Any status; a deleted one has nothing to queue for.
    for (const status of ['closed', 'pending', 'rejected', 'inProgress'])
      {
        await db.query('UPDATE requests SET status = $2 WHERE id = $1', [t.req, status]);
        assert.equal(await lockable(t.contractor, t.req), true, `a ${status} project was not locked`);
      }
    await db.query("UPDATE requests SET status = 'open', deleted_at = now() WHERE id = $1", [t.req]);
    assert.equal(await lockable(t.contractor, t.req), false, 'a deleted project was locked');
    assert.equal((await asApp(t.contractor, LOCK, ['00000000-0000-4000-8000-000000000000'])).rowCount, 1, 'an unknown project is not an error');
    assert.equal((await asApp(t.contractor, LOCK, [null])).rowCount, 1);
    await app.query('BEGIN');
    try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id','',true)"); await assert.rejects(app.query(LOCK, [t.req]), (e) => e.code === '42501'); }
    finally { await app.query('ROLLBACK'); }
    const { rows } = await db.query(`SELECT r AS role, has_function_privilege(r, 'quote_send_lock(uuid)', 'EXECUTE') AS can
      FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r ORDER BY r`);
    assert.deepEqual(rows.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:true', 'mokawlon_ro:false', 'mokawlon_worker:false']);
    assert.equal((await db.query("SELECT has_function_privilege('public', 'quote_send_lock(uuid)', 'EXECUTE') AS p")).rows[0].p, false);
  });
});

describe('0512 LEG a loaded talk is driven through every door as the app role', () => {
  test('LEG, DB-LEGACY-ETL part 1: rounds that carry days, milestones that do not add up, a twentieth round that is a counter — as the loader writes them', async () => {
    // Days on the rounds, milestones that do not add up to the price, no dates, a loaded talk of twenty whose last is a counter.
    const t = await talk(200000);
    await putStages(t.q, STAGES);                                   // 200000, then the price moved off them by the loaded talk:
    await inEtl("UPDATE applications SET price = 210000, negotiation = 'countered' WHERE id = $1", [t.q]);
    for (let i = 1; i <= 20; i++)
      await inEtl(`INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note)
                   VALUES ($1, $2, $3, $4::party_role, 'counter', $5, $6, $7)`,
        [t.q, i, i % 2 ? t.customer : t.contractor, i % 2 ? 'customer' : 'contractor', 150000 + 1000 * i, 30 + i, `جولة ${i}`]);
    assert.equal(await count(t.q), 20, 'the fixture: twenty rounds, the twentieth a counter (the contractor\'s)');
    // Every round door, as the app role: nothing can be filed at the twenty-first; each answer is the named rounds_full, never a 500.
    for (const [who, kind, price] of [[t.customer, 'accepted', 0], [t.customer, 'declined', 0], [t.customer, 'counter', 100000], [t.contractor, 'counter', 100000]])
      assert.deepEqual(await refused(who, t.q, kind, price, 'جولة'), FULL, `${kind}`);
    // The offer is still the customer's to hire or refuse: the unanswerable counter does not trap it (the milestones that do not add up
    // are not asked of a hire).
    assert.equal((await asApp(t.customer, "SELECT application_decide($1, 'approved') AS v", [t.q])).rows[0].v, 'approved');
    // A loaded talk of fewer rounds that carry days and an agreed price: the door's next round is its own, with days 0.
    const u = await talk(200000);
    await inEtl("INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind, price, duration_days, note) VALUES ($1, 1, $2, 'customer', 'counter', 180000, 90, 'من الأرشيف')", [u.q, u.customer]);
    await inEtl("UPDATE applications SET negotiation = 'countered' WHERE id = $1", [u.q]);
    await putStages(u.q, STAGES);                                   // 200000 against an accepted 180000: the contractor must re-split
    assert.deepEqual(await refused(u.contractor, u.q, 'accepted'), MISMATCH);
    assert.equal(await round(u.contractor, u.q, 'accepted', 0, '', { stages: [{ stageKey: 'a', amount: 70000 }, { stageKey: 'b', amount: 60000 }, { stageKey: 'c', amount: 50000 }] }), 'agreed');
    assert.deepEqual(await offer(u.q), [180000, 'agreed']);
  });
});

describe('0512 G signatures, grants, the column', () => {
  test('G: one application_round, the app\'s alone; the five-argument call resolves; the helpers are immutable and unprivileged beyond EXECUTE', async () => {
    const { rows } = await db.query(`SELECT p.oid::regprocedure::text AS f, p.prosecdef AS definer, p.proconfig AS config
      FROM pg_proc p WHERE p.proname = 'application_round' AND p.pronamespace = 'public'::regnamespace`);
    assert.deepEqual(rows, [{ f: 'application_round(uuid,round_kind,numeric,integer,text,jsonb,jsonb,integer)', definer: true, config: ['search_path=public'] }]);
    const g = (await db.query(`SELECT r AS role, has_function_privilege(r, 'application_round(uuid,round_kind,numeric,integer,text,jsonb,jsonb,integer)', 'EXECUTE') AS can
      FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r ORDER BY r`)).rows;
    assert.deepEqual(g.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:true', 'mokawlon_ro:false', 'mokawlon_worker:false']);
    assert.equal((await db.query("SELECT has_function_privilege('public', 'application_round(uuid,round_kind,numeric,integer,text,jsonb,jsonb,integer)', 'EXECUTE') AS p")).rows[0].p, false);
    // The previous API's call, five arguments, still resolves (OLDCALL): a round as the 0489 door took it.
    const t = await talk(200000);
    assert.equal((await asApp(t.customer, "SELECT application_round($1, 'counter', 180000, 0, 'ميزانيتي') AS n", [t.q])).rows[0].n, 'countered');
    assert.equal((await asApp(t.contractor, "SELECT application_round($1, 'accepted'::round_kind, 0::numeric, 0, '') AS n", [t.q])).rows[0].n, 'agreed');
    assert.deepEqual(await offer(t.q), [180000, 'agreed']);
    for (const f of ['notice_money(numeric)', 'notice_quote(text)']) {
      const r = (await db.query('SELECT provolatile AS v, prosecdef AS d FROM pg_proc WHERE oid = $1::regprocedure', [f])).rows[0];
      assert.deepEqual(r, { v: 'i', d: false }, f);
    }
  });

  test('G: notice_money and notice_quote, by value', async () => {
    const money = async (x) => (await db.query('SELECT notice_money($1::numeric) AS m', [x])).rows[0].m;
    assert.deepEqual([await money(1000), await money(1000.5), await money(1000.504), await money(1000.505), await money(0), await money(0.5), await money(150000.1), await money(99999999.99), await money(null)],
      ['1,000 ريال', '1,000.50 ريال', '1,000.50 ريال', '1,000.51 ريال', '0 ريال', '0.50 ريال', '150,000.10 ريال', '99,999,999.99 ريال', null]);
    const quote = async (x) => (await db.query('SELECT notice_quote($1) AS m', [x])).rows[0].m;
    assert.equal(await quote('abc'), `${FSI}abc${PDI}`);
    assert.equal([...await quote('abc')].map((c) => c.codePointAt(0).toString(16)).join(' '), '2068 61 62 63 2069');
    assert.equal(await quote(null), null);
  });

  test('G: notifications.application_id — the app reads it by name, writes it never; it has no key and no index', async () => {
    assert.equal((await db.query("SELECT has_column_privilege('mokawlon_app', 'notifications', 'application_id', 'SELECT') AS p")).rows[0].p, true);
    for (const priv of ['INSERT', 'UPDATE'])
      assert.equal((await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS p', ['mokawlon_app', 'notifications', 'application_id', priv])).rows[0].p, false, priv);
    for (const role of ['mokawlon_worker', 'mokawlon_ro'])
      assert.equal((await db.query("SELECT has_column_privilege($1, 'notifications', 'application_id', 'SELECT') AS p", [role])).rows[0].p, false, role);
    assert.equal(Number((await db.query(`SELECT count(*) FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
      WHERE i.indrelid = 'notifications'::regclass AND a.attname = 'application_id'`)).rows[0].count), 0, 'an index nobody queries is write amplification');
    assert.equal(Number((await db.query(`SELECT count(*) FROM pg_constraint WHERE conrelid = 'notifications'::regclass AND contype = 'f'
      AND conkey @> ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'notifications'::regclass AND attname = 'application_id')]`)).rows[0].count), 0);
  });
});
