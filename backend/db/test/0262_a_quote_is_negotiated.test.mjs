// منصة مقاولون — 0262: a quote is haggled over, and a site visit is arranged, through two doors.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552180011', contractor: '+966552180012', rival: '+966552180013' };
// 0515 (the owner, Q12): a notice of the customer's move names him to the CONTRACTOR by his FIRST name; the visit's notice (0263) names him so too since 0521, and every notice that names a person is verb-free for the name (0521).
const NAMES = { customer: 'سالم العتيبي', customerFirst: 'سالم', contractor: 'مقاول الشرق', rival: 'غريب' };
let db, app, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, NAMES[k]])).rows[0].id;
    if (k !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
after(async () => {
  // As the loader: the fixtures hold negotiation rounds, which are append-only, and the cascade
  // from a hard-deleted account is refused by `deny_change` for anyone else (batch 34).
  if (db) { await db.query('BEGIN'); try { await db.query("SELECT set_config('app.role','etl',true)"); await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]); await db.query('COMMIT'); } catch (e) { await db.query('ROLLBACK'); throw e; } }
  await db?.end(); await app?.end();
});

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try { await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r; }
  catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (who, sql, params) => {
  try { await asApp(who, sql, params); return { code: null, constraint: null }; }
  catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
};
let n = 0;
const situation = async (status = 'pending') => {
  const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
    VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين', 'open', now(), now()) RETURNING id`, [ids.customer, `d15-${++n}-${Date.now()}`])).rows[0].id;
  const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 15000) RETURNING id`, [req, ids.contractor])).rows[0].id;
  // `applications_check1`: a withdrawn quote carries `withdrawn_at`; `_check2`: a decided one
  // carries `decided_at`. The first draft stamped both with `decided_at` and the CHECK refused.
  if (status === 'withdrawn') await db.query("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [q]);
  else if (status !== 'pending') await db.query("UPDATE applications SET status = $2::application_status, decided_at = now() WHERE id = $1", [q, status]);
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
  return { req, q };
};
const round = (who, q, kind, price = 0, days = 0, note = '') =>
  asApp(who, 'SELECT application_round($1, $2::round_kind, $3, $4, $5) AS n', [q, kind, price, days, note]);
const visit = (who, q, status, at = null) => asApp(who, 'SELECT application_visit($1, $2::visit_status, $3::timestamptz) AS v', [q, status, at]);
const quote = async (q) => (await db.query('SELECT price, duration_days, negotiation::text AS negotiation, visit_at, visit_status::text AS visit_status, visit_proposed_by FROM applications WHERE id = $1', [q])).rows[0];
const told = async (who) => (await db.query('SELECT title, body, actor_id, target_id FROM notifications WHERE account_id = $1 ORDER BY created_at', [who])).rows;
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
// 0512: the quoted message in a round's notice is isolated (U+2068 … U+2069); by code point, never typed.
const FSI = String.fromCodePoint(0x2068), PDI = String.fromCodePoint(0x2069);

describe('0262 names, oracle, grants', () => {
  test('every refusal in both doors is named and none is a real constraint', async () => {
    const { rows } = await db.query(`SELECT proname, count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
      FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
      WHERE proname IN ('application_round', 'application_visit') GROUP BY 1 ORDER BY 1`);
    assert.equal(rows.length, 2);
    for (const r of rows) { assert.ok(Number(r.raises) >= 4, `${r.proname}: ${r.raises}`); assert.equal(Number(r.named), Number(r.raises), `${r.proname} has an unnamed raise`); }
    for (const name of ['round_required', 'quote_negotiable', 'rounds_full', 'accept_answers_counter', 'accept_carries_no_number', 'visit_move_required', 'visit_quote_live', 'visit_in_future', 'visit_proposed', 'visit_answered_by_other'])
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0, `${name} collides with a real constraint`);
  });
  test('not a party and no such quote are ONE answer, and nothing is written or told', async () => {
    const { q } = await situation();
    for (const door of ["SELECT application_round($1, 'counter', 1, 0, '')", "SELECT application_visit($1, 'proposed', now() + interval '1 day')"]) {
      const exists = await refusalOf(ids.rival, door, [q]), missing = await refusalOf(ids.rival, door, [NOWHERE]);
      assert.deepEqual(exists, missing); assert.deepEqual(exists, { code: '23503', constraint: 'quote_is_yours' });
    }
    assert.equal(Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count), 0);
    assert.equal((await told(ids.customer)).length + (await told(ids.contractor)).length, 0);
  });
  test('the doors are the application\'s; the direct INSERT the app held is gone', async () => {
    // 0512: the round door grew three optional arguments (the amounts, and the rounds the page read): ONE function, the 8-argument one.
    for (const sig of ['application_round(uuid,round_kind,numeric,integer,text,jsonb,jsonb,integer)', 'application_visit(uuid,visit_status,timestamptz)']) {
      const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro`, [sig])).rows[0];
      assert.deepEqual(g, { app: true, worker: false, ro: false }, sig);
    }
    assert.equal((await db.query("SELECT has_any_column_privilege('mokawlon_app','negotiation_rounds','INSERT') AS p")).rows[0].p, false,
      'the app can still INSERT a round directly, leaving the quote\'s negotiation and price stale and the other side untold');
    const { q } = await situation();
    const direct = await refusalOf(ids.contractor, "INSERT INTO negotiation_rounds (application_id, ordinal, by_id, by_role, kind) VALUES ($1, 1, $2, 'contractor', 'counter')", [q, ids.contractor]);
    assert.equal(direct.code, '42501');
  });
});

describe('0262 rounds: the summary follows the round, and the other side is told', () => {
  test('a customer\'s counter moves nothing on the quote; the contractor\'s acceptance moves the number', async () => {
    const { req, q } = await situation();
    assert.equal((await round(ids.customer, q, 'counter', 25000, 0, 'ممكن؟')).rows[0].n, 'countered');
    let s = await quote(q);
    assert.equal(Number(s.price), 15000, 'a customer\'s counter rewrote the contractor\'s price'); assert.equal(s.negotiation, 'countered');
    let t = await told(ids.contractor);
    // 0512 (case 5.6): the quoted message is wrapped in the first-strong isolate (U+2068 … U+2069), written here as code points.
    assert.deepEqual([t[0].title, t[0].body, t[0].actor_id, t[0].target_id], ['عرض مقابل جديد', `سعر جديد من ${NAMES.customerFirst}: 25,000 ريال — "${FSI}ممكن؟${PDI}"`, ids.customer, req]);
    // 0489: the notice says the price, grouped, and the message in quotes (the owner, 18 Nov 2026).
    assert.equal((await told(ids.customer)).length, 0, 'the maker of a round was told about it');

    // The acceptance carries NO number (0263): the quote takes the counter's 25000, and the
    // fixture's numbers are all distinct so "the counter's number" and "the accepter's number"
    // are different runs (c8, batch 35).
    assert.equal((await round(ids.contractor, q, 'accepted')).rows[0].n, 'agreed');
    s = await quote(q);
    assert.equal(Number(s.price), 25000); assert.equal(Number(s.duration_days), 0, 'a counter with no duration moved the duration'); assert.equal(s.negotiation, 'agreed');
    t = await told(ids.customer);
    // 0489: the acceptance names the price agreed.
    assert.deepEqual([t[0].title, t[0].body], ['تم قبول العرض المقابل', `موافقة من ${NAMES.contractor} على سعرك: 25,000 ريال`]);
    const rows = (await db.query('SELECT ordinal, by_role::text AS r, kind::text AS k, note FROM negotiation_rounds WHERE application_id = $1 ORDER BY ordinal', [q])).rows;
    assert.deepEqual(rows.map((x) => [Number(x.ordinal), x.r, x.k]), [[1, 'customer', 'counter'], [2, 'contractor', 'accepted']]);
    assert.equal(rows[0].note, 'ممكن؟');
  });
  test('0263: an acceptance records the number it accepts, not the accepter\'s — and the hire inherits it', async () => {
    const { q } = await situation();
    await db.query('UPDATE applications SET price = 50000, duration_days = 30 WHERE id = $1', [q]);
    await round(ids.customer, q, 'counter', 30000, 0, 'أقل شوي');
    assert.equal(Number((await quote(q)).price), 50000, 'a customer\'s counter moved the price');
    // Arm B (c8): the contractor "accepts" carrying a number of their own — refused by name,
    // nothing written, nobody told.
    assert.deepEqual(await refusalOf(ids.contractor, "SELECT application_round($1, 'accepted', 47000, 0, '')", [q]), { code: '22023', constraint: 'accept_carries_no_number' });
    assert.deepEqual(await refusalOf(ids.contractor, "SELECT application_round($1, 'accepted', 0, 25, '')", [q]), { code: '22023', constraint: 'accept_carries_no_number' }, 'a duration the counter never carried');
    let s = await quote(q);
    assert.equal(Number(s.price), 50000); assert.equal(s.negotiation, 'countered');
    assert.equal(Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count), 1);
    assert.equal((await told(ids.customer)).length, 0);
    // THE ONE ACCEPTANCE THAT SEPARATES THE TWO RULES carries nothing: the old rule left
    // 50000, the new one records 30000. An echo (below) passes under both — c8 mutated the
    // price rule back and all four 0263 tests stayed green, the round's own lesson one level in.
    assert.equal((await round(ids.contractor, q, 'accepted')).rows[0].n, 'agreed');
    s = await quote(q);
    assert.equal(Number(s.price), 30000, 'the accepted counter\'s number was not recorded'); assert.equal(Number(s.duration_days), 30, 'a counter without a duration moved the duration');
    // Echoing the counter's number is fine too — the client may repeat what it accepts. Since 0358 an acceptance
    // answers the LATEST round, so the echo answers a fresh counter of the customer's, not the one already accepted
    // (this case once accepted twice in a row, which the door now refuses). 0489: an acceptance ends the talk
    // (round_agreed), so the fresh counter and its echoed acceptance are on a quote of their own.
    const echo = (await situation()).q;
    await db.query("UPDATE applications SET price = 50000, duration_days = 30 WHERE id = $1", [echo]);
    await round(ids.customer, echo, 'counter', 30000, 0, 'أقل شوي');
    assert.equal((await round(ids.contractor, echo, 'accepted', 30000)).rows[0].n, 'agreed');
    assert.equal(Number((await quote(echo)).price), 30000);
    const acc = (await db.query("SELECT price, duration_days FROM negotiation_rounds WHERE application_id = $1 AND kind = 'accepted' ORDER BY ordinal DESC", [echo])).rows[0];
    assert.equal(Number(acc.price), 30000, 'the acceptance row records what was accepted'); assert.equal(Number(acc.duration_days), 0);
    assert.equal((await told(ids.customer))[0].body, `موافقة من ${NAMES.contractor} على سعرك: 30,000 ريال`);
    // And the engagement — what a plan, a commission and a dispute read — carries 30000: the hire on the quote whose
    // acceptance carried no number.
    await asApp(ids.customer, "SELECT application_decide($1, 'approved')", [q]);
    const e = (await db.query('SELECT agreed_price FROM engagements WHERE application_id = $1', [q])).rows[0];
    assert.equal(Number(e.agreed_price), 30000, 'the hire inherited a number nobody accepted');
  });
  test('0263: the customer accepts the contractor\'s LATEST counter, whatever the customer countered since', async () => {
    const { q } = await situation();
    // 0489: every counter carries a message.
    await round(ids.contractor, q, 'counter', 18000, 12, 'سعر المواد ارتفع');
    await round(ids.customer, q, 'counter', 16000, 0, 'هذا أقصى ما أستطيع');
    await round(ids.contractor, q, 'counter', 17000, 10, 'نلتقي في المنتصف');
    assert.equal((await round(ids.customer, q, 'accepted')).rows[0].n, 'agreed');
    const s = await quote(q);
    // 0512 (case 2.6): the days a client sends with a round are not the round's and not the quote's (the period trigger owns them).
    assert.equal(Number(s.price), 17000); assert.equal(Number(s.duration_days), 0, 'a round moved the quote\'s days');
  });
  test('0265: a decline closes the round — an acceptance after it answers nothing until a fresh counter (Elsaid, 23 Sep)', async () => {
    const { q } = await situation();
    // 0489: every counter carries a message.
    await round(ids.customer, q, 'counter', 30000, 0, 'ممكن أقل؟');        // 1
    await round(ids.contractor, q, 'counter', 40000, 12, 'هذا سعر السوق');  // 2
    await round(ids.customer, q, 'declined');              // 3 — the customer walks away
    // c8's build on 0263: this was `agreed` at 30000, a number its maker had withdrawn.
    assert.deepEqual(await refusalOf(ids.contractor, "SELECT application_round($1, 'accepted', 0, 0, '')", [q]), { code: '23514', constraint: 'accept_answers_counter' });
    assert.deepEqual(await refusalOf(ids.customer, "SELECT application_round($1, 'accepted', 0, 0, '')", [q]), { code: '23514', constraint: 'accept_answers_counter' }, 'the contractor\'s 40000 was declined too');
    let s = await quote(q);
    assert.equal(s.negotiation, 'declined'); assert.equal(Number(s.price), 40000, 'the contractor\'s counter had moved the quote; a refused acceptance must not move it back');
    // A fresh counter reopens the round, and THAT is what an acceptance answers.
    await round(ids.customer, q, 'counter', 32000, 0, 'عرض أخير');        // 4
    assert.equal((await round(ids.contractor, q, 'accepted')).rows[0].n, 'agreed');
    s = await quote(q);
    assert.equal(Number(s.price), 32000); assert.equal(Number(s.duration_days), 0, '0512: no round writes the quote\'s days, whatever it was sent');
  });
  test('0263: an acceptance with no counter by the other side to answer is refused by name', async () => {
    const { q } = await situation();
    for (const who of ['contractor', 'customer'])
      assert.deepEqual(await refusalOf(ids[who], "SELECT application_round($1, 'accepted', 0, 0, '')", [q]), { code: '23514', constraint: 'accept_answers_counter' }, who);
    // A counter by MY side, and a decline by theirs, are not counters of theirs.
    await round(ids.customer, q, 'counter', 12000, 0, 'ميزانيتي محدودة'); // 0489: a counter carries a message
    await round(ids.contractor, q, 'declined');
    assert.deepEqual(await refusalOf(ids.customer, "SELECT application_round($1, 'accepted', 0, 0, '')", [q]), { code: '23514', constraint: 'accept_answers_counter' });
    assert.equal((await quote(q)).negotiation, 'declined');
    assert.equal(Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count), 2);
  });
  test('0489: a counter with no number is refused, and a decline names the price it turns down', async () => {
    // 0489 (the owner, 18 Nov 2026): a counter is a new price, so one with no number is refused (round_needs_price)
    // where Firebase's «ردّ على العرض» took it; recorded nothing, told nobody, moved nothing.
    const { q } = await situation();
    assert.deepEqual(await refusalOf(ids.contractor, "SELECT application_round($1, 'counter', 0, 0, 'السعر ثابت')", [q]), { code: '22023', constraint: 'round_needs_price' });
    assert.equal(Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count), 0);
    assert.equal((await told(ids.customer)).length, 0);
    assert.equal(Number((await quote(q)).price), 15000, 'a contractor\'s round with no number moved the price');
    await round(ids.contractor, q, 'counter', 18000, 0, 'السعر ثابت');
    assert.equal((await told(ids.customer))[0].body, `سعر جديد من ${NAMES.contractor}: 18,000 ريال — "${FSI}السعر ثابت${PDI}"`);
    await round(ids.customer, q, 'declined');
    const t = await told(ids.contractor);
    // 0489: the decline names the price it turned down; with no reason given, nothing follows it.
    assert.deepEqual([t[0].title, t[0].body], ['تم رفض العرض المقابل', `رفض من ${NAMES.customerFirst} للسعر المقترح: 18,000 ريال`]);
    assert.equal((await quote(q)).negotiation, 'declined');
  });
  test('twenty rounds is the most, named — not the CHECK\'s real name', async () => {
    // 0489: twenty rounds, not eight (the owner, 18 Nov 2026: «and so on till one agrees»); each counter with a message.
    const { q } = await situation();
    // 0512: nineteen counters, and the twentieth round is an ANSWER: a counter there is rounds_full, an acceptance passes (0512's own test).
    for (let i = 0; i < 19; i++) await round(i % 2 ? ids.contractor : ids.customer, q, 'counter', 100 + i, 0, `جولة ${i + 1}`);
    const next = await refusalOf(ids.contractor, "SELECT application_round($1, 'counter', 1, 0, 'جولة أخرى')", [q]);
    assert.deepEqual(next, { code: '23514', constraint: 'rounds_full' });
    assert.equal(Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count), 19);
    assert.equal((await round(ids.contractor, q, 'accepted')).rows[0].n, 'agreed', 'the twentieth round, an answer');
    assert.deepEqual(await refusalOf(ids.customer, "SELECT application_round($1, 'counter', 1, 0, 'جولة أخرى')", [q]), { code: '23514', constraint: 'rounds_full' }, 'the twenty-first');
    assert.equal(Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count), 20);
  });
  test('a decided or withdrawn quote is not negotiated; a long note is refused, the days are ignored (0512)', async () => {
    for (const st of ['approved', 'withdrawn', 'rejected']) {
      const { q } = await situation(st);
      assert.deepEqual(await refusalOf(ids.customer, "SELECT application_round($1, 'counter', 1, 0, '')", [q]), { code: '23514', constraint: 'quote_negotiable' }, st);
    }
    const { q } = await situation();
    // 0489: a message over 280 characters is refused (round_note_long), not cut silently as before; nothing recorded.
    assert.deepEqual(await refusalOf(ids.contractor, "SELECT application_round($1, 'counter', 1, 99999, $2)", [q, 'x'.repeat(400)]), { code: '22023', constraint: 'round_note_long' });
    assert.equal(Number((await db.query('SELECT count(*) FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0].count), 0);
    await round(ids.contractor, q, 'counter', 1, 99999, 'x'.repeat(280));
    const r = (await db.query('SELECT length(note) AS l, duration_days FROM negotiation_rounds WHERE application_id = $1', [q])).rows[0];
    // 0512 (case 2.6): the door ignores the days a client sends (it clamped them to 3650 before): the round stores none.
    assert.equal(Number(r.l), 280); assert.equal(Number(r.duration_days), 0);
  });
  test('THE INVARIANT: each side is told exactly once per round the OTHER side filed', async () => {
    const { q } = await situation();
    // Each round in its maker's turn (0356 refuses a second counter in a row), and the two sides' counts unequal.
    // 0489: each counter a new price with a message; an answer carries neither.
    const plan = [['customer', 'counter', 5000], ['contractor', 'counter', 6000], ['customer', 'declined'], ['contractor', 'counter', 5500], ['customer', 'accepted']];
    for (const [who, kind, price] of plan) await round(ids[who], q, kind, price ?? 0, 0, kind === 'counter' ? 'سعر جديد' : '');
    assert.equal((await told(ids.contractor)).length, plan.filter(([w]) => w === 'customer').length);
    assert.equal((await told(ids.customer)).length, plan.filter(([w]) => w === 'contractor').length);
  });
});

describe('0262 visits: a proposal is owned, and answered by the other side', () => {
  // A FIXED moment, far enough ahead that it is still «a moment to come» whenever the suite runs: it was 1 Dec 2026 and went red on that morning (`visit_in_future`).
  // 1 Dec 2030 is a Sunday, 3 Dec a Tuesday; Riyadh keeps no summer time, so the offset and the label never move.
  const AT = '2030-12-01T09:30:00+03:00';
  test('propose in the future, the label is the app\'s, the other side answers', async () => {
    const { req, q } = await situation();
    assert.deepEqual(await refusalOf(ids.contractor, "SELECT application_visit($1, 'proposed', '2020-01-01T10:00:00Z')", [q]), { code: '23514', constraint: 'visit_in_future' });
    assert.equal((await quote(q)).visit_status, 'none'); assert.equal((await told(ids.customer)).length, 0);
    assert.equal((await visit(ids.contractor, q, 'proposed', AT)).rows[0].v, 'proposed');
    let s = await quote(q);
    assert.equal(s.visit_status, 'proposed'); assert.equal(s.visit_proposed_by, ids.contractor); assert.equal(new Date(s.visit_at).toISOString(), '2030-12-01T06:30:00.000Z');
    const label = (await db.query('SELECT visit_moment_label($1::timestamptz) AS l', [AT])).rows[0].l;
    assert.equal(label, 'الأحد 1 ديسمبر، 9:30 ص');
    let t = await told(ids.customer);
    assert.deepEqual([t[0].title, t[0].body, t[0].target_id], ['طلب معاينة للموقع', `موعد المعاينة المقترح من ${NAMES.contractor}: ${label}`, req]);
    // The proposer cannot answer their own proposal.
    assert.deepEqual(await refusalOf(ids.contractor, "SELECT application_visit($1, 'confirmed', NULL)", [q]), { code: '23514', constraint: 'visit_answered_by_other' });
    assert.equal((await visit(ids.customer, q, 'confirmed')).rows[0].v, 'confirmed');
    s = await quote(q);
    assert.equal(s.visit_status, 'confirmed'); assert.equal(s.visit_proposed_by, ids.contractor, 'confirming swapped the owner');
    t = await told(ids.contractor);
    assert.deepEqual([t[0].title, t[0].body], ['تم تأكيد موعد المعاينة', `تأكيد من ${NAMES.customerFirst} لموعد المعاينة: ${label}`]);
  });
  test('declined, in Firebase\'s words, and a new proposal may follow', async () => {
    const { q } = await situation();
    await visit(ids.customer, q, 'proposed', AT);
    assert.equal((await visit(ids.contractor, q, 'declined')).rows[0].v, 'declined');
    const t = await told(ids.customer);
    assert.deepEqual([t[0].title, t[0].body], ['تعذر موعد المعاينة', `اعتذار من ${NAMES.contractor} عن موعد المعاينة المقترح، يمكنكما الاتفاق على موعد آخر`]);
    assert.equal((await visit(ids.contractor, q, 'proposed', '2030-12-03T16:00:00+03:00')).rows[0].v, 'proposed');
    assert.equal((await quote(q)).visit_proposed_by, ids.contractor);
  });
  test('0263: a proposal with no owner on record — the loader\'s row — is answerable by NOBODY, and a fresh one is', async () => {
    const { q } = await situation();
    // What `load/requests.mjs` writes when Firebase had no `visitProposedBy`, or its account
    // did not resolve: proposed, dated, unowned.
    await db.query("UPDATE applications SET visit_status = 'proposed', visit_at = now() + interval '3 days', visit_proposed_by = NULL WHERE id = $1", [q]);
    for (const who of ['contractor', 'customer']) {
      assert.deepEqual(await refusalOf(ids[who], "SELECT application_visit($1, 'confirmed', NULL)", [q]), { code: '23514', constraint: 'visit_answered_by_other' }, `${who} confirmed a proposal nobody owns`);
      assert.deepEqual(await refusalOf(ids[who], "SELECT application_visit($1, 'declined', NULL)", [q]), { code: '23514', constraint: 'visit_answered_by_other' }, who);
    }
    assert.equal((await quote(q)).visit_status, 'proposed');
    assert.equal((await told(ids.customer)).length + (await told(ids.contractor)).length, 0, 'somebody was told a visit was answered');
    // Propose afresh: now it is owned, and the other side can answer.
    assert.equal((await visit(ids.contractor, q, 'proposed', AT)).rows[0].v, 'proposed');
    assert.equal((await quote(q)).visit_proposed_by, ids.contractor);
    assert.equal((await visit(ids.customer, q, 'confirmed')).rows[0].v, 'confirmed');
  });
  test('nothing to answer, a dead quote, and «none» are each refused by name', async () => {
    const { q } = await situation();
    assert.deepEqual(await refusalOf(ids.customer, "SELECT application_visit($1, 'confirmed', NULL)", [q]), { code: '23514', constraint: 'visit_proposed' });
    assert.deepEqual(await refusalOf(ids.customer, "SELECT application_visit($1, 'none', NULL)", [q]), { code: '22023', constraint: 'visit_move_required' });
    const dead = await situation('rejected');
    assert.deepEqual(await refusalOf(ids.customer, "SELECT application_visit($1, 'proposed', now() + interval '1 day')", [dead.q]), { code: '23514', constraint: 'visit_quote_live' });
    const live = await situation('approved');
    assert.equal((await visit(ids.customer, live.q, 'proposed', AT)).rows[0].v, 'proposed', 'a hired quote could not arrange a visit');
  });
  test('visit_moment_label is formatVisitMoment, on four moments', async () => {
    for (const [at, want] of [['2026-05-25T13:30:00+03:00', 'الاثنين 25 مايو، 1:30 م'], ['2026-05-24T00:05:00+03:00', 'الأحد 24 مايو، 12:05 ص'],
                              ['2026-12-31T12:30:00+03:00', 'الخميس 31 ديسمبر، 12:30 م'], ['2026-09-22T20:59:00+00:00', 'الثلاثاء 22 سبتمبر، 11:59 م']]) {
      assert.equal((await db.query('SELECT visit_moment_label($1::timestamptz) AS l', [at])).rows[0].l, want, at);
    }
  });
});
