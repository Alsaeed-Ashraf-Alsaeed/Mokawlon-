// منصة مقاولون — 0356: a counter is filed in its maker's turn (PARITY-TURN; rev22's O-3 on the app, API-ONLY-b).
//
// The round door took a counter from either side at any moment, so a customer could counter twice in a row while
// both clients' threads said «بانتظار رد الطرف الآخر». The door now refuses a counter by the side whose counter is the
// latest round, by name (`round_turn`), and records and tells nothing. An acceptance or a decline ends the exchange and
// owes nobody; with no round, nobody owes one. Two counters from one side at one moment meet the quote's row lock, and
// the second is refused once the first has landed — proved inside the window, not assumed.
//
// A decline answers the other side's latest counter, as an acceptance does (rev11's FR17 T-b): a side that declined
// its own counter handed the turn back to itself, and "counter, decline it, counter" took a counter after its own,
// up to the cap, the other side told at every round. Refused by name (`decline_answers_counter`).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const PH = { customer: '+96650000' + String(7400 + 1), contractor: '+96650000' + String(7400 + 2) };
const TAG = 'tb356-';
let db, app, racer, ids = {}, n = 0;

async function etl(work) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const out = await work(); await db.query('COMMIT'); return out; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
// As the loader: the fixtures hold negotiation rounds, which are append-only, and the cascade from a hard-deleted
// account is refused by `deny_change` for anyone else (batch 34).
const cleanup = () => etl(async () => {
  await db.query('DELETE FROM applications WHERE request_id IN (SELECT id FROM requests WHERE slug LIKE $1)', [`${TAG}%`]);
  await db.query('DELETE FROM requests WHERE slug LIKE $1', [`${TAG}%`]);
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
});

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  racer = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect(); await racer.connect();
  for (const c of [app, racer]) assert.equal((await c.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id",
      [phone, k === 'customer' ? 'عميل الدور' : 'مقاول الدور'])).rows[0].id;
    if (k === 'contractor') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await racer?.end(); });

const situation = async () => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'تشطيب شقة كاملة دهان وأرضيات', 'open', now(), now()) RETURNING id`, [ids.customer, `${TAG}${++n}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 15000) RETURNING id`,
    [req, ids.contractor])).rows[0].id;
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
  return q;
};
const as = (c, who) => c.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
const ROUND = 'SELECT application_round($1, $2::round_kind, $3, 0, $4) AS n';
// 0489: a counter carries a message; a decline and an acceptance need none.
const noteFor = (kind) => (kind === 'counter' ? 'سعر جديد' : '');
/** One round as `who`, committed: 'filed:<negotiation>', or the refusal's code and name. */
const round = async (who, q, kind, price = 0) => {
  await app.query('BEGIN');
  try { await as(app, who); const r = await app.query(ROUND, [q, kind, price, noteFor(kind)]); await app.query('COMMIT'); return `filed:${r.rows[0].n}`; }
  catch (e) { await app.query('ROLLBACK'); return `${e.code}:${e.constraint ?? e.message}`; }
};
const rounds = async (q) => (await db.query(`SELECT by_role::text AS by, kind::text AS kind FROM negotiation_rounds
  WHERE application_id = $1 ORDER BY ordinal`, [q])).rows.map((r) => `${r.by}:${r.kind}`);
const told = async (who) => Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = $1', [who])).rows[0].count);
const OUT_OF_TURN = '23514:round_turn';
const NOTHING_TO_DECLINE = '23514:decline_answers_counter';

describe('0356 a counter waits its turn', () => {
  test('the refusals are named, and the names are no real constraint\'s', async () => {
    const { rows: [f] } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'application_round'");
    for (const name of ['round_turn', 'decline_answers_counter']) {
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, name);
      assert.match(f.prosrc, new RegExp(`CONSTRAINT = '${name}'`), name);
    }
  });

  test('THE DEFECT: a second counter in a row, by either side, is refused — nothing recorded, nobody told', async () => {
    for (const [first, second] of [['customer', 'contractor'], ['contractor', 'customer']]) {
      const q = await situation();
      assert.equal(await round(ids[first], q, 'counter', 14000), 'filed:countered', first);
      const toldBefore = await told(ids[second]);
      assert.equal(await round(ids[first], q, 'counter', 13000), OUT_OF_TURN, `${first} countered twice in a row`);
      assert.deepEqual(await rounds(q), [`${first}:counter`], first);
      assert.equal(await told(ids[second]), toldBefore, `${second} was told of a refused round`);
      // CONTROL: the other side's counter, in its turn, goes through; and then the first side's again.
      assert.equal(await round(ids[second], q, 'counter', 14500), 'filed:countered', second);
      assert.equal(await round(ids[first], q, 'counter', 14200), 'filed:countered', first);
      assert.deepEqual(await rounds(q), [`${first}:counter`, `${second}:counter`, `${first}:counter`]);
    }
  });

  test('nobody owes a reply before any round, or after an acceptance or a decline — either side may counter', async () => {
    for (const opener of ['customer', 'contractor']) {
      const q = await situation();
      assert.equal(await round(ids[opener], q, 'counter', 14000), 'filed:countered', `${opener} could not open`);
    }
    // After an acceptance: the side that accepted, and the side whose counter was accepted. 0489: an agreement ends
    // the talk (the owner, 18 Nov 2026: «till one agrees»), so neither may counter: refused, recorded nothing.
    for (const next of ['contractor', 'customer']) {
      const q = await situation();
      await round(ids.customer, q, 'counter', 14000);
      assert.equal(await round(ids.contractor, q, 'accepted'), 'filed:agreed');
      assert.equal(await round(ids[next], q, 'counter', 14800), '23514:round_agreed', `${next} after an acceptance`);
      assert.deepEqual(await rounds(q), ['customer:counter', 'contractor:accepted'], next);
    }
    // After the other side's decline of a counter: either side may counter.
    for (const next of ['customer', 'contractor']) {
      const q = await situation();
      await round(ids.customer, q, 'counter', 14000);
      assert.equal(await round(ids.contractor, q, 'declined'), 'filed:declined');
      assert.equal(await round(ids[next], q, 'counter', 14100), 'filed:countered', `${next} after the contractor's decline`);
    }
  });

  test('FR17 T-b: a decline answers the other side\'s latest counter — never one\'s own, and nothing before a counter or after an answer', async () => {
    for (const [first, second] of [['customer', 'contractor'], ['contractor', 'customer']]) {
      const q = await situation();
      assert.equal(await round(ids[first], q, 'counter', 14000), 'filed:countered', first);
      const toldBefore = await told(ids[second]);
      // THE DEFECT: "counter, decline it, counter" — the decline of one's own counter is refused, recording and
      // telling nothing, so the turn stays with the other side and a second counter is still out of turn.
      assert.equal(await round(ids[first], q, 'declined'), NOTHING_TO_DECLINE, `${first} declined their own counter`);
      assert.equal(await round(ids[first], q, 'counter', 13000), OUT_OF_TURN, `${first} countered again`);
      assert.deepEqual(await rounds(q), [`${first}:counter`], first);
      assert.equal(await told(ids[second]), toldBefore, `${second} was told of a refused round`);
      // CONTROL: the other side's decline of that counter is taken, and closes the round.
      assert.equal(await round(ids[second], q, 'declined'), 'filed:declined', second);
      // Nothing to decline after a decline, by either side.
      for (const who of [first, second]) assert.equal(await round(ids[who], q, 'declined'), NOTHING_TO_DECLINE, `${who} after a decline`);
      assert.deepEqual(await rounds(q), [`${first}:counter`, `${second}:declined`], first);
    }
    // Nothing to decline before any round.
    const fresh = await situation();
    for (const who of ['customer', 'contractor']) assert.equal(await round(ids[who], fresh, 'declined'), NOTHING_TO_DECLINE, `${who} before any round`);
    // Nothing to decline after an acceptance, by either side.
    const agreed = await situation();
    await round(ids.customer, agreed, 'counter', 14000);
    assert.equal(await round(ids.contractor, agreed, 'accepted'), 'filed:agreed');
    // 0489: after an acceptance the talk has ended, refused under that name before the decline's own rule.
    for (const who of ['customer', 'contractor']) assert.equal(await round(ids[who], agreed, 'declined'), '23514:round_agreed', `${who} after an acceptance`);
    assert.deepEqual(await rounds(agreed), ['customer:counter', 'contractor:accepted']);
    assert.deepEqual(await rounds(fresh), []);
  });

  test('an acceptance and a decline each answer the other side\'s counter, under their own names', async () => {
    const q = await situation();
    await round(ids.customer, q, 'counter', 14000);
    // The customer can neither accept (0263) nor decline (FR17 T-b) their own counter.
    assert.equal(await round(ids.customer, q, 'accepted'), '23514:accept_answers_counter');
    assert.equal(await round(ids.customer, q, 'declined'), NOTHING_TO_DECLINE);
    // CONTROL: the contractor, whose answer is owed, may do either; a decline is taken.
    assert.equal(await round(ids.contractor, q, 'declined'), 'filed:declined');
  });

  test('the cap and the quote\'s state are refused first, under their own names', async () => {
    const q = await situation();
    // 0489: twenty rounds, not eight; 0512: nineteen counters, the twentieth round is an answer.
    for (let i = 0; i < 19; i++) assert.equal(await round(i % 2 ? ids.contractor : ids.customer, q, 'counter', 100 + i), 'filed:countered');
    // The nineteenth was the customer's, so the contractor's counter at the twentieth is in turn and past the cap: the cap answers; and the
    // customer's own, out of turn AND past the cap, is answered by the cap too (asked before the turn).
    assert.equal(await round(ids.contractor, q, 'counter', 1), '23514:rounds_full');
    assert.equal(await round(ids.customer, q, 'counter', 2), '23514:rounds_full');
    const closed = await situation();
    await round(ids.customer, closed, 'counter', 14000);
    await db.query("UPDATE applications SET status = 'approved', decided_at = now() WHERE id = $1", [closed]);
    assert.equal(await round(ids.customer, closed, 'counter', 1), '23514:quote_negotiable');
  });

  test('two counters from one side at one moment: the second waits on the quote\'s lock, then meets the first', async () => {
    const q = await situation();
    await app.query('BEGIN'); await as(app, ids.customer);
    assert.equal((await app.query(ROUND, [q, 'counter', 14000, noteFor('counter')])).rows[0].n, 'countered');
    const pid = Number((await racer.query('SELECT pg_backend_pid() AS p')).rows[0].p);
    await racer.query('BEGIN'); await as(racer, ids.customer);
    const second = racer.query(ROUND, [q, 'counter', 13000, noteFor('counter')]).then(() => 'filed', (e) => `${e.code}:${e.constraint ?? e.message}`);
    // INSIDE THE WINDOW: the second holds a lock request not granted while the first is uncommitted. (pg_locks, which
    // every role reads whole; pg_stat_activity hides another role's wait from the owner.)
    let waiting = 0;
    for (let i = 0; i < 100 && waiting === 0; i++) {
      waiting = Number((await db.query('SELECT count(*) FROM pg_locks WHERE pid = $1 AND NOT granted', [pid])).rows[0].count);
      if (waiting === 0) await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(waiting, 1, 'the second counter never waited on the first: the race was not run');
    await app.query('COMMIT');
    assert.equal(await second, OUT_OF_TURN, 'the second of two simultaneous counters was taken');
    await racer.query('ROLLBACK');
    assert.deepEqual(await rounds(q), ['customer:counter']);
  });
});
