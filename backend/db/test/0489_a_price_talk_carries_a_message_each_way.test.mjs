// منصة مقاولون — 0489: a price talk carries a message each way, runs to twenty rounds, ends at an agreement, and a staged
// offer's milestones are re-split to the price agreed (the owner, 18 Nov 2026, first-hand: «when the user suggest another price
// they have to attach a message with it … and so on till one agrees», and «modify the milestones prices so they edit then
// accept»). Every move through the door as the app role, signed in; one ETL control.
//
//   M  a counter's message: blank by either client's trim is refused (both sides); 280 code points pass, 281 are refused; a
//      decline's reason is optional and, given, reaches the notice.
//   P  a counter's price: above zero, and not the price on the table (the offer's, else the latest counter's, either side's).
//   T  turns and the agreement: the acceptance takes the counter's price, then every move by either side is `round_agreed`.
//   C  twenty rounds, the twenty-first refused.
//   S  a staged offer: a contractor's counter and any acceptance need the milestones to add up to the price; a customer's
//      counter and an offer whose milestones carry no amounts are not asked.
//   O  a project that takes no offers, and a block, end the talk.
//   N  every notice says the price and the message, read by value in the receiver's inbox; the actor is told nothing; ETL
//      mode tells nobody.
//   R  the re-offer door (B9) tells a quote back to pending as a new offer, every time, by its contractor alone. Since 0510 a
//      withdrawn quote is never filed again, so the way back here is the customer's reconsidering, and production's order
//      (filed, withdrawn, filed again) now ends at the refused re-file, with no re-offer told.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p489-${process.pid}-`;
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

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM (${mine}) m)`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM (${mine}) m)`,
    // The withdrawal meter (0307) is keyed by the QUOTE.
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
const round = (who, q, kind, price = 0, note = '') =>
  asApp(who, 'SELECT application_round($1, $2::round_kind, $3, 0, $4) AS n', [q, kind, price, note]).then((r) => r.rows[0].n);
const refused = (who, q, kind, price = 0, note = '') => refusal(() => round(who, q, kind, price, note));
const named = (code, constraint) => ({ code, constraint });
const count = async (q) => Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count);
const offer = async (q) => {
  const r = (await db.query('SELECT price, negotiation::text AS n FROM applications WHERE id = $1', [q])).rows[0];
  return [Number(r.price), r.n];
};
const inbox = async (who) => (await db.query(
  'SELECT title, body, actor_id, target_id FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;
const bodies = async (who) => (await inbox(who)).map((x) => x.body);
const setStages = (who, req, amounts) => asApp(who, 'SELECT outcome FROM quote_stages_set($1, $2::jsonb)',
  [req, JSON.stringify(amounts.map((amount, i) => ({ stageKey: `s${i + 1}`, title: `المرحلة ${i + 1}`, amount })))]).then((r) => r.rows[0].outcome);
const ownerStages = async (q, amounts) => {
  for (const [i, amount] of amounts.entries())
    await inEtl('INSERT INTO proposed_stages (application_id, ordinal, stage_key, title, amount) VALUES ($1, $2, $3, $4, $5)',
      [q, i + 1, `s${i + 1}`, `المرحلة ${i + 1}`, amount]);
};

// 0512: the quoted message in a round's notice is isolated (U+2068 … U+2069); by code point, never typed.
const FSI = String.fromCodePoint(0x2068), PDI = String.fromCodePoint(0x2069);
const NEEDS_NOTE = named('22023', 'round_needs_note'), LONG = named('22023', 'round_note_long');
const NEEDS_PRICE = named('22023', 'round_needs_price'), SAME = named('23514', 'same_price');
const AGREED = named('23514', 'round_agreed'), FULL = named('23514', 'rounds_full'), MISMATCH = named('23514', 'stages_mismatch');

describe('0489 a price talk carries a message each way', () => {
  test('M message: blank by either trim is refused on both sides; 280 code points pass and 281 do not; a decline\'s reason is optional', async () => {
    const t = await talk();
    // No-break space and the ideographic space: blank to app_trim (0339), not to the space-only btrim.
    for (const blank of ['', '   ', '  ', '　 　']) {
      assert.deepEqual(await refused(t.customer, t.q, 'counter', 180000, blank), NEEDS_NOTE, `customer ${JSON.stringify(blank)}`);
      assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, blank), NEEDS_NOTE, `contractor ${JSON.stringify(blank)}`);
    }
    assert.equal(await count(t.q), 0);
    assert.deepEqual(await inbox(t.customer), []); assert.deepEqual(await inbox(t.contractor), []);
    // Three code points a unit — a letter, its combining fatha, an emoji (two UTF-16 units) — so a count in UTF-16 units
    // (373) or in bytes would refuse what the code-point count (280) takes.
    const unit = 'مَ😀';
    const at280 = unit.repeat(93) + 'ا', at281 = at280 + 'ا';
    assert.deepEqual([[...at280].length, [...at281].length, at280.length], [280, 281, 373], 'the fixture\'s own counts');
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 180000, at281), LONG);
    assert.equal(await count(t.q), 0, 'a refused message was recorded');
    assert.equal(await round(t.customer, t.q, 'counter', 180000, at280), 'countered');
    assert.equal((await db.query('SELECT note FROM negotiation_rounds WHERE application_id = $1', [t.q])).rows[0].note, at280, 'the message was cut');
    // A decline with no reason is taken, and its notice ends at the price.
    assert.equal(await round(t.contractor, t.q, 'declined'), 'declined');
    assert.equal((await bodies(t.customer)).at(-1), `رفض من ${NAMES.contractor} للسعر المقترح: 180,000 ريال`);
    // A decline with a reason carries it to the notice.
    assert.equal(await round(t.customer, t.q, 'counter', 185000, 'آخر سعر عندي'), 'countered');
    assert.equal(await round(t.contractor, t.q, 'declined', 0, 'المواد غالية هذه الأيام'), 'declined');
    assert.equal((await bodies(t.customer)).at(-1), `رفض من ${NAMES.contractor} للسعر المقترح: 185,000 ريال — "${FSI}المواد غالية هذه الأيام${PDI}"`);
    // And a reason over 280 is refused there too.
    assert.equal(await round(t.customer, t.q, 'counter', 186000, 'عرض أخير'), 'countered');
    assert.deepEqual(await refused(t.contractor, t.q, 'declined', 0, at281), LONG);
  });

  test('P price: zero is refused; the offer\'s price before any round, and the latest counter\'s of either side, are the price on the table', async () => {
    const t = await talk(200000);
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 0, 'كم آخر سعر؟'), NEEDS_PRICE);
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 0, 'السعر ثابت'), NEEDS_PRICE);
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 200000, 'نفس السعر'), SAME, 'the offer\'s own price');
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 200000, 'نفس السعر'), SAME, 'the offer\'s own price, by its maker');
    assert.equal(await count(t.q), 0);
    assert.equal(await round(t.customer, t.q, 'counter', 170000, 'ميزانيتي محدودة'), 'countered');
    // The other side's latest counter is on the table.
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 170000, 'موافق تقريبًا'), SAME);
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'أقل سعر'), 'countered');
    // So is one's own once the other side has answered it with theirs: the latest counter, whichever side made it.
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 190000, 'حسنًا'), SAME);
    // A declined counter's price is still the one on the table: proposing it again is no news.
    assert.equal(await round(t.customer, t.q, 'declined'), 'declined');
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 190000, 'أعيد النظر'), SAME);
    // An older price of one's own is a new one now.
    assert.equal(await round(t.customer, t.q, 'counter', 170000, 'أعود لسعري'), 'countered');
    assert.equal(await count(t.q), 4);
  });

  test('T turns and agreement: the acceptance takes the customer\'s last price, then every move by either side is round_agreed', async () => {
    const t = await talk(200000);
    assert.equal(await round(t.customer, t.q, 'counter', 160000, 'ميزانيتي ١٦٠'), 'countered');
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, 'لا أقدر بأقل'), 'countered');
    assert.equal(await round(t.customer, t.q, 'counter', 175000, 'نلتقي في المنتصف'), 'countered');
    assert.equal(await round(t.contractor, t.q, 'accepted'), 'agreed');
    assert.deepEqual(await offer(t.q), [175000, 'agreed']);
    const told = [(await inbox(t.customer)).length, (await inbox(t.contractor)).length];
    for (const who of [t.customer, t.contractor]) {
      assert.deepEqual(await refused(who, t.q, 'counter', 150000, 'سعر جديد'), AGREED);
      assert.deepEqual(await refused(who, t.q, 'declined'), AGREED);
      assert.deepEqual(await refused(who, t.q, 'accepted'), AGREED);
    }
    assert.equal(await count(t.q), 4, 'a move after the agreement was recorded');
    assert.deepEqual(await offer(t.q), [175000, 'agreed'], 'a move after the agreement moved the price');
    assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length], told, 'a refused move told somebody');
  });

  test('C cap: nineteen counters alternating are taken, the twentieth round is an answer, the twenty-first is rounds_full', async () => {
    // 0512: a counter is refused at the twentieth ordinal (the twentieth round is only ever an answer: 0512's own CAP test holds the rest).
    const t = await talk(200000);
    for (let i = 0; i < 19; i++)
      assert.equal(await round(i % 2 ? t.contractor : t.customer, t.q, 'counter', 150000 + 1000 * i, `جولة ${i + 1}`), 'countered', `round ${i + 1}`);
    assert.equal(await count(t.q), 19);
    assert.deepEqual(await refused(t.contractor, t.q, 'counter', 100000, 'جولة أخرى'), FULL, 'a counter at the twentieth');
    assert.equal(await round(t.contractor, t.q, 'accepted'), 'agreed', 'the twentieth round, an answer');
    assert.equal(await count(t.q), 20);
    assert.deepEqual(await refused(t.customer, t.q, 'counter', 100000, 'جولة أخرى'), FULL);
    assert.deepEqual(await refused(t.customer, t.q, 'accepted'), FULL, 'the cap answers an acceptance too');
    assert.equal(await count(t.q), 20);
  });

  test('S stages: a contractor\'s counter and any acceptance need the milestones to add up; a customer\'s counter and amount-less milestones are not asked', async () => {
    // Accepting the customer's price: refused until the contractor re-splits the milestones to it.
    const a = await talk(200000);
    await ownerStages(a.q, [80000, 70000, 50000]);
    assert.equal(await round(a.customer, a.q, 'counter', 180000, 'ميزانيتي ١٨٠ ألف'), 'countered', 'a customer\'s counter was asked about the milestones');
    assert.deepEqual(await refused(a.contractor, a.q, 'accepted'), MISMATCH);
    assert.deepEqual(await offer(a.q), [200000, 'countered']);
    assert.equal(await setStages(a.contractor, a.req, [70000, 60000, 50000]), 'set');
    assert.equal(await round(a.contractor, a.q, 'accepted'), 'agreed');
    assert.deepEqual(await offer(a.q), [180000, 'agreed']);

    // The contractor's own counter: its milestones must add up to the price it proposes; then the customer accepts it.
    const b = await talk(200000);
    await ownerStages(b.q, [80000, 70000, 50000]);
    assert.deepEqual(await refused(b.contractor, b.q, 'counter', 190000, 'خصم خاص'), MISMATCH);
    assert.equal(await count(b.q), 0);
    assert.equal(await setStages(b.contractor, b.req, [80000, 60000, 50000]), 'set');
    assert.equal(await round(b.contractor, b.q, 'counter', 190000, 'خصم خاص'), 'countered');
    assert.equal(await round(b.customer, b.q, 'accepted'), 'agreed');
    assert.deepEqual(await offer(b.q), [190000, 'agreed']);

    // A customer's acceptance is NOT asked (0512): milestones moved off the contractor's price after it do not refuse it.
    const c = await talk(200000);
    await ownerStages(c.q, [100000, 100000]);
    assert.equal(await round(c.customer, c.q, 'counter', 180000, 'ميزانيتي ١٨٠ ألف'), 'countered');
    assert.equal(await setStages(c.contractor, c.req, [95000, 95000]), 'set');
    assert.equal(await round(c.contractor, c.q, 'counter', 190000, 'نلتقي في المنتصف'), 'countered');
    await inEtl('UPDATE proposed_stages SET amount = 100000 WHERE application_id = $1 AND ordinal = 1', [c.q]);
    // 0512 (the cases review's 1.1): the CUSTOMER's acceptance is not asked: the milestones are the contractor's to mend, and the customer
    // cannot. (0489 refused it here.) The contractor's own are asked as before (above).
    assert.equal(await round(c.customer, c.q, 'accepted'), 'agreed');
    assert.deepEqual(await offer(c.q), [190000, 'agreed']);

    // Milestones with no amounts are a schedule, not a split of the price: not asked.
    const d = await talk(200000);
    await ownerStages(d.q, [0, 0, 0]);
    assert.equal(await round(d.contractor, d.q, 'counter', 190000, 'خصم خاص'), 'countered');
    assert.equal(await round(d.customer, d.q, 'counter', 170000, 'أقل قليلًا'), 'countered');
    assert.equal(await round(d.contractor, d.q, 'accepted'), 'agreed');
    assert.deepEqual(await offer(d.q), [170000, 'agreed']);
  });

  test('O open and block: a closed project is project_open, a block either way is round_blocked; nothing recorded or told', async () => {
    const closed = await talk();
    await db.query("UPDATE requests SET status = 'closed' WHERE id = $1", [closed.req]);
    for (const [who, price] of [[closed.customer, 180000], [closed.contractor, 190000]])
      assert.deepEqual(await refused(who, closed.q, 'counter', price, 'سعر جديد'), named('23514', 'project_open'));
    assert.equal(await count(closed.q), 0);
    // 0525: a block made through the app now ENDS the offer (the customer's: rejected; the contractor's: withdrawn), so the door answers the closed offer (`quote_negotiable`), and `round_blocked` is what a
    // pair the LOADER blocked answers (a zombie: history keeps its state, 0261). Both are asked here, the loader's block for the old answer.
    for (const [blocker, blocked] of [['customer', 'contractor'], ['contractor', 'customer']]) {
      const t = await talk();
      assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي ١٨٠ ألف'), 'countered');
      await inEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t[blocker], t[blocked]]);
      const told = [(await inbox(t.customer)).length, (await inbox(t.contractor)).length];
      assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'سعر جديد'), named('23514', 'round_blocked'), `${blocker} blocked`);
      assert.deepEqual(await refused(t.contractor, t.q, 'accepted'), named('23514', 'round_blocked'), `${blocker} blocked`);
      assert.deepEqual(await refused(t.contractor, t.q, 'declined'), named('23514', 'round_blocked'), `${blocker} blocked`);
      assert.equal(await count(t.q), 1);
      assert.deepEqual([(await inbox(t.customer)).length, (await inbox(t.contractor)).length], told);
    }
    for (const [blocker, blocked] of [['customer', 'contractor'], ['contractor', 'customer']]) {
      const t = await talk();
      assert.equal(await round(t.customer, t.q, 'counter', 180000, 'ميزانيتي ١٨٠ ألف'), 'countered');
      await asApp(t[blocker], 'INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [t[blocker], t[blocked]]);
      assert.deepEqual(await refused(t.contractor, t.q, 'counter', 190000, 'سعر جديد'), named('23514', 'quote_negotiable'), `${blocker} blocked through the door: the offer is closed`);
      assert.equal(await count(t.q), 1);
    }
  });

  test('N notices: the price and the message, by value in the receiver\'s inbox; nothing to the actor', async () => {
    const t = await talk(200000);
    assert.equal(await round(t.contractor, t.q, 'counter', 190000, '  سعر نهائي للمشروع  '), 'countered');
    let got = await inbox(t.customer);
    assert.deepEqual(got.map((x) => [x.title, x.body, x.actor_id, x.target_id]),
      [['عرض مقابل جديد', `سعر جديد من ${NAMES.contractor}: 190,000 ريال — "${FSI}سعر نهائي للمشروع${PDI}"`, t.contractor, t.req]]);
    assert.deepEqual(await inbox(t.contractor), [], 'the actor was told of their own counter');
    // A long message is cut at a word, with «…», at 60.
    const long = 'السعر المقترح مناسب لنا إذا تم تقليل مدة التنفيذ إلى شهرين بدلًا من ثلاثة أشهر كاملة';
    assert.equal(await round(t.customer, t.q, 'counter', 1750000.4, long), 'countered');
    got = await inbox(t.contractor);
    assert.deepEqual(got.map((x) => [x.title, x.body, x.actor_id]),
      [['عرض مقابل جديد', `سعر جديد من ${NAMES.customerFirst}: 1,750,000.40 ريال — "${FSI}السعر المقترح مناسب لنا إذا تم تقليل مدة التنفيذ إلى شهرين…${PDI}"`, t.customer]]);
    // The acceptance names the price agreed; the actor is told nothing.
    assert.equal(await round(t.contractor, t.q, 'accepted'), 'agreed');
    got = await inbox(t.customer);
    assert.deepEqual(got.at(-1).title, 'تم قبول العرض المقابل');
    // 0512 (case 5.7): the halalas read as the card reads them (0489 rounded 1,750,000.40 to 1,750,000 in the push).
    assert.deepEqual(got.at(-1).body, `موافقة من ${NAMES.contractor} على سعرك: 1,750,000.40 ريال`);
    assert.equal((await inbox(t.contractor)).length, 1, 'the accepter was told of their own acceptance');
    // A decline names the price it turned down: the latest counter's, not the offer's.
    const d = await talk(200000);
    assert.equal(await round(d.contractor, d.q, 'counter', 210000, 'ارتفعت الأسعار'), 'countered');
    assert.equal(await round(d.customer, d.q, 'declined'), 'declined');
    assert.deepEqual((await inbox(d.contractor)).map((x) => [x.title, x.body]),
      [['تم رفض العرض المقابل', `رفض من ${NAMES.customerFirst} للسعر المقترح: 210,000 ريال`]]);
    assert.equal((await inbox(d.customer)).length, 1, 'the decliner was told of their own decline');
  });

  test('N control: a round in ETL mode is recorded and tells nobody', async () => {
    const t = await talk(200000);
    await db.query('BEGIN');
    try {
      await db.query("SELECT set_config('app.role','etl',true), set_config('app.account_id',$1,true)", [t.customer]);
      assert.equal((await db.query("SELECT application_round($1, 'counter', 180000, 0, 'من الأرشيف') AS n", [t.q])).rows[0].n, 'countered');
      await db.query('COMMIT');
    } catch (e) { await db.query('ROLLBACK'); throw e; }
    assert.equal(await count(t.q), 1, 'the control: the ETL round was not recorded, so its silence proves nothing');
    assert.deepEqual(await inbox(t.contractor), []);
    assert.deepEqual(await inbox(t.customer), []);
  });

  test('R the re-offer (B9): «عرض جديد على طلبك» with the price, every time, by its contractor alone; never of a withdrawn quote', async () => {
    const t = await talk(200000);
    const stranger = await mk('مقاول آخر');
    const tell = (who) => asApp(who, 'SELECT quote_reoffered_tells_customer($1) AS told', [t.q]).then((r) => r.rows[0].told);
    const news = async () => (await inbox(t.customer)).filter((x) => x.title === 'عرض جديد على طلبك').map((x) => [x.body, x.actor_id, x.target_id]);
    // Back to pending the one way 0510 leaves: the customer refuses it and reconsiders. The new price is written once it is
    // pending again, because a refused quote's terms do not change (0510's applications_closed_terms).
    await asApp(t.customer, "SELECT application_decide($1, 'rejected')", [t.q]);
    await asApp(t.customer, "SELECT application_decide($1, 'pending')", [t.q]);
    await db.query('UPDATE applications SET price = 185000 WHERE id = $1', [t.q]);
    assert.equal(await tell(t.contractor), 1);
    assert.deepEqual(await news(), [[`${NAMES.contractor} قدّم عرضًا بـ 185,000 ريال على طلبك`, t.contractor, t.req]]);
    // No quarter-hour dedupe (it swallowed the re-offer after a first filing, «R as production makes it»): every re-offer
    // follows a withdrawal, which its own meter bounds (0307).
    assert.equal(await tell(t.contractor), 1, 'a second re-offer was not told');
    assert.equal((await news()).length, 2);
    assert.deepEqual(await refusal(() => tell(stranger)), named('23503', 'quote_is_yours'));
    assert.deepEqual(await refusal(() => tell(t.customer)), named('23503', 'quote_is_yours'));
    // A withdrawn quote is not filed again (0510), and the door does not announce it either.
    await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    assert.deepEqual(await refusal(() => tell(t.contractor)), named('23514', 'quote_undecided'));
    assert.equal((await news()).length, 2, 'a withdrawn quote was announced as a new offer');
    const { rows } = await db.query(`SELECT r AS role, has_function_privilege(r, 'quote_reoffered_tells_customer(uuid)', 'EXECUTE') AS can
      FROM unnest(ARRAY['mokawlon_app','mokawlon_worker','mokawlon_ro']) r ORDER BY r`);
    assert.deepEqual(rows.map((x) => `${x.role}:${x.can}`), ['mokawlon_app:true', 'mokawlon_ro:false', 'mokawlon_worker:false']);
    assert.equal((await db.query("SELECT has_function_privilege('public', 'quote_reoffered_tells_customer(uuid)', 'EXECUTE') AS p")).rows[0].p, false);
  });

  test('R as production makes it since 0510: filed and told, withdrawn and told, no re-offer is told', async () => {
    // The order core's fileQuote ran before 0510: the first filing tells the customer (quote_filed_tells_customer), the
    // withdrawal tells them the offer went (application_withdraw), and a re-offer told them it was back. Since 0510 the
    // withdrawn quote stays closed (the owner, 23 Nov 2026), so the customer's inbox ends at the withdrawal.
    const t = await talk(200000);
    assert.equal((await asApp(t.contractor, 'SELECT quote_filed_tells_customer($1) AS told', [t.q])).rows[0].told, 1);
    await asApp(t.contractor, 'SELECT application_withdraw($1)', [t.q]);
    assert.deepEqual((await inbox(t.customer)).map((x) => x.title), ['عرض جديد على طلبك', 'تم سحب أحد العروض'],
      'the customer was not told of the filing and the withdrawal, or was told of something after them');
  });
});
