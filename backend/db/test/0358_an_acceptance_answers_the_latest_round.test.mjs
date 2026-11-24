// منصة مقاولون — 0358: an acceptance answers the latest round (TURN-c; phone's reading of 0356).
//
// 0356 read a counter's turn and a decline's answer from the latest ROUND; the acceptance still took the other side's
// latest COUNTER wherever it stood. So the door took (a) an acceptance after one's own acceptance, a round and a notice
// each time, up to the cap, and (b) an acceptance of the other side's OLDER counter after one's own counter, out of turn.
// And (c), the same older counter taken after the other side accepted one's own. All three are now refused under 0263's name (`accept_answers_counter`, the API's 409 `nothing_to_accept`), recording and
// telling nothing; the acceptance of the other side's latest counter, by either side, is taken as before.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Built, never typed, in the invented `+96650000…` range the ETL's fixtures use (known-numbers.txt).
const PH = { customer: '+96650000' + String(7440 + 1), contractor: '+96650000' + String(7440 + 2) };
const TAG = 'tc358-';
let db, app, ids = {}, n = 0;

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
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id",
      [phone, k === 'customer' ? 'عميل القبول' : 'مقاول القبول'])).rows[0].id;
    if (k === 'contractor') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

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
/** One round as `who`, committed: 'filed:<negotiation>', or the refusal's code and name. 0489: a counter carries a message. */
const round = async (who, q, kind, price = 0) => {
  await app.query('BEGIN');
  try { await as(app, who); const r = await app.query(ROUND, [q, kind, price, kind === 'counter' ? 'سعر جديد' : '']); await app.query('COMMIT'); return `filed:${r.rows[0].n}`; }
  catch (e) { await app.query('ROLLBACK'); return `${e.code}:${e.constraint ?? e.message}`; }
};
const rounds = async (q) => (await db.query(`SELECT by_role::text AS by, kind::text AS kind FROM negotiation_rounds
  WHERE application_id = $1 ORDER BY ordinal`, [q])).rows.map((r) => `${r.by}:${r.kind}`);
const told = async (who) => Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = $1', [who])).rows[0].count);
const OUT_OF_TURN = '23514:round_turn';
const NOTHING_TO_DECLINE = '23514:decline_answers_counter';

const NOTHING_TO_ACCEPT = '23514:accept_answers_counter';
// 0489: after an acceptance the talk has ended, and that answers first, before the acceptance's own rule.
const AGREED = '23514:round_agreed';
const quote = async (q) => (await db.query('SELECT price::int AS price, negotiation::text AS neg FROM applications WHERE id = $1', [q])).rows[0];

describe('0358 an acceptance answers the latest round', () => {
  test('(a) THE DEFECT: an acceptance after one\'s own acceptance is refused — nothing recorded, nobody told', async () => {
    for (const [counterer, accepter] of [['contractor', 'customer'], ['customer', 'contractor']]) {
      const q = await situation();
      assert.equal(await round(ids[counterer], q, 'counter', 14000), 'filed:countered', counterer);
      assert.equal(await round(ids[accepter], q, 'accepted'), 'filed:agreed', `${accepter} could not accept`);
      const toldBefore = await told(ids[counterer]);
      for (let i = 0; i < 3; i++) assert.equal(await round(ids[accepter], q, 'accepted'), AGREED, `${accepter} accepted again`);
      assert.deepEqual(await rounds(q), [`${counterer}:counter`, `${accepter}:accepted`], accepter);
      assert.equal(await told(ids[counterer]), toldBefore, `${counterer} was told of a refused acceptance`);
      // Nor may the counterer accept the acceptance: nothing is on the table for either side.
      assert.equal(await round(ids[counterer], q, 'accepted'), AGREED, `${counterer} after the acceptance`);
    }
  });

  test('(b) THE DEFECT: an acceptance of the other side\'s older counter, after one\'s own counter, is refused', async () => {
    for (const [first, second] of [['contractor', 'customer'], ['customer', 'contractor']]) {
      const q = await situation();
      assert.equal(await round(ids[first], q, 'counter', 14000), 'filed:countered', first);
      assert.equal(await round(ids[second], q, 'counter', 12000), 'filed:countered', second);
      const before = await quote(q);
      const toldBefore = await told(ids[first]);
      assert.equal(await round(ids[second], q, 'accepted'), NOTHING_TO_ACCEPT, `${second} accepted ${first}'s older counter`);
      assert.deepEqual(await rounds(q), [`${first}:counter`, `${second}:counter`], second);
      assert.deepEqual(await quote(q), before, 'the refused acceptance moved the quote');
      assert.equal(await told(ids[first]), toldBefore, `${first} was told of a refused acceptance`);
      // CONTROL: the side whose answer is owed accepts the latest counter, and the quote takes ITS number.
      assert.equal(await round(ids[first], q, 'accepted'), 'filed:agreed', `${first} could not accept the latest counter`);
      assert.deepEqual(await quote(q), { price: 12000, neg: 'agreed' });
    }
  });

  test('(c) an acceptance of the other side\'s older counter after they ACCEPTED one\'s own is refused: the latest round must be a counter', async () => {
    // The one sequence where the latest round is the other side's but not a counter, and 0263's test alone would take
    // it: the other side's latest counter stands, with no decline after it. (A mutant that dropped the kind survived
    // every other case here.)
    for (const [first, second] of [['contractor', 'customer'], ['customer', 'contractor']]) {
      const q = await situation();
      assert.equal(await round(ids[first], q, 'counter', 14000), 'filed:countered', first);
      assert.equal(await round(ids[second], q, 'counter', 12000), 'filed:countered', second);
      assert.equal(await round(ids[first], q, 'accepted'), 'filed:agreed', `${first} could not accept ${second}'s counter`);
      const before = await quote(q);
      const toldBefore = await told(ids[first]);
      assert.equal(await round(ids[second], q, 'accepted'), AGREED, `${second} took ${first}'s older counter after the agreement`);
      assert.deepEqual(await rounds(q), [`${first}:counter`, `${second}:counter`, `${first}:accepted`], second);
      assert.deepEqual(await quote(q), before, 'the refused acceptance moved the agreed number');
      assert.deepEqual(before, { price: 12000, neg: 'agreed' });
      assert.equal(await told(ids[first]), toldBefore, `${first} was told of a refused acceptance`);
    }
  });

  test('CONTROLS: the answers 0263, 0265 and 0356 already gave stand', async () => {
    const fresh = await situation();
    for (const who of ['customer', 'contractor']) assert.equal(await round(ids[who], fresh, 'accepted'), NOTHING_TO_ACCEPT, `${who} before any round`);
    const own = await situation();
    await round(ids.customer, own, 'counter', 14000);
    assert.equal(await round(ids.customer, own, 'accepted'), NOTHING_TO_ACCEPT, 'one\'s own counter');
    const declined = await situation();
    await round(ids.customer, declined, 'counter', 14000);
    assert.equal(await round(ids.contractor, declined, 'declined'), 'filed:declined');
    for (const who of ['customer', 'contractor']) assert.equal(await round(ids[who], declined, 'accepted'), NOTHING_TO_ACCEPT, `${who} after a decline`);
    // 0489: a fresh counter after an acceptance no longer reopens the round — the agreement ends the talk (the owner,
    // 18 Nov 2026: «till one agrees»); the agreed number stands.
    const again = await situation();
    await round(ids.customer, again, 'counter', 14000);
    assert.equal(await round(ids.contractor, again, 'accepted'), 'filed:agreed');
    assert.equal(await round(ids.contractor, again, 'counter', 14500), AGREED);
    assert.equal(await round(ids.customer, again, 'accepted'), AGREED);
    assert.deepEqual(await quote(again), { price: 14000, neg: 'agreed' });
    assert.deepEqual(await rounds(again), ['customer:counter', 'contractor:accepted']);
  });

  test('the function is executable by the app alone, as 0356 granted it (0512: the 8-argument one, the only one)', async () => {
    const { rows } = await db.query(`SELECT r AS role, has_function_privilege(r, 'application_round(uuid, round_kind, numeric, integer, text, jsonb, jsonb, integer)', 'EXECUTE') AS can
      FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r ORDER BY r`);
    assert.deepEqual(rows.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:true', 'mokawlon_ro:false', 'mokawlon_worker:false']);
    const { rows: [f] } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'application_round'");
    // 0489 restated the body without 0358's banner comment; what is pinned is 0358's rule itself, still in the body.
    assert.match(f.prosrc, /p_kind = 'accepted' AND NOT coalesce\(latest\.kind = 'counter' AND latest\.by_role <> role_, false\)/);
  });
});
