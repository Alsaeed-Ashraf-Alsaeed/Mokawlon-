// منصة مقاولون — 0259: the decision that hires, and everyone it reaches.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552180011', winner: '+966552180012', rival: '+966552180013',
             withdrawn: '+966552180020', rejectedBefore: '+966552180021' };
const NAME = 'سالم العتيبي', FIRST = 'سالم';    // 0521: the customer is named to a contractor by his FIRST name

let db, app, app2, ids = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  app2 = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect(); await app2.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
  for (const [k, phone] of Object.entries(PH)) {
    ids[k] = (await db.query(
      'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, k === 'customer' ? NAME : 'مقاول ' + k])).rows[0].id;
    if (k !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [ids[k]]);
  }
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
  await db?.end(); await app?.end(); await app2?.end();
});

const asApp = async (client, who, sql, params = []) => {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [who]);
    const r = await client.query(sql, params);
    await client.query('COMMIT');
    return r;
  } catch (e) { await client.query('ROLLBACK'); throw e; }
};
const refusalOf = async (who, sql, params) => {
  try { await asApp(app, who, sql, params); return { code: null, constraint: null }; }
  catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
};
let n = 0;
const project = async () => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه', 'open', now(), now()) RETURNING id`,
  [ids.customer, `d16-${++n}-${Date.now()}`])).rows[0].id;
const quote = async (who, req, price = 10000) => (await db.query(
  `INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', $3) RETURNING id`,
  [req, who, price])).rows[0].id;
const decide = (who, appId, status) => asApp(app, who, "SELECT application_decide($1, $2::application_status)", [appId, status]);
/** As the LOADER, on the shared owner client — and the client is put back whatever happens.
 *  `mokawlon-c8`: bare BEGIN … COMMIT here left the owner connection `idle in transaction
 *  (aborted)` when the door raised, `after()`'s cleanup then failed inside it, both app
 *  connections queued behind its locks, and a REGRESSION IN THE ETL GUARD HUNG THE FILE for
 *  four and a half minutes instead of going red — with three false reds beside the true one.
 *  This file exists to catch exactly that regression, so its own hooks cannot be the thing
 *  that hides it. */
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    assert.equal((await db.query('SELECT app_is_etl() AS e')).rows[0].e, true, 'the loader path was not taken');
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};

/** The full fixture the near-miss checks need: one project with four quotes in four states,
 *  and a second project where the winner and the rival also quoted. */
async function fixture() {
  const req = await project(), other = await project();
  const q = {
    winner: await quote(ids.winner, req, 42000),
    rival: await quote(ids.rival, req),
    withdrawn: await quote(ids.withdrawn, req),
    rejectedBefore: await quote(ids.rejectedBefore, req),
    winnerElsewhere: await quote(ids.winner, other),
    rivalElsewhere: await quote(ids.rival, other),
  };
  await db.query("UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = $1", [q.withdrawn]);
  await db.query("UPDATE applications SET status = 'rejected', decided_at = now() - interval '3 days' WHERE id = $1", [q.rejectedBefore]);
  await db.query('DELETE FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)]);
  await db.query('DELETE FROM conversations WHERE party_low = ANY($1) OR party_high = ANY($1)', [Object.values(ids)]);
  return { req, other, q };
}
const statusOf = async (id) => (await db.query(
  'SELECT status::text AS s, decided_at FROM applications WHERE id = $1', [id])).rows[0];
const notices = async (who) => (await db.query(
  'SELECT title, body, target_type::text AS target_type, target_id, actor_id FROM notifications WHERE account_id = $1 ORDER BY created_at', [who])).rows;

describe('0259 the names, the oracle, the grant', () => {
  test('every refusal in the door AND its trigger is named, none is a real constraint', async () => {
    const { rows } = await db.query(
      `SELECT proname,
              count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises,
              count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE proname IN ('application_decide', 'trg_application_approval') GROUP BY 1 ORDER BY 1`);
    assert.equal(rows.length, 2);
    // A floor per function, so the query is shown to read the bodies. The trigger had two raises until 0544 took
    // `plan_started` with the payment plan (pathwalk D5b): `engagement_finished` is the one left.
    const FLOOR = { application_decide: 2, trg_application_approval: 1 };
    for (const r of rows) {
      assert.ok(Number(r.raises) >= FLOOR[r.proname], `${r.proname}: ${r.raises} raises; the query is wrong`);
      assert.equal(Number(r.named), Number(r.raises), `${r.proname} has an unnamed raise`);
    }
    for (const name of ['decision_required', 'quote_is_yours', 'quote_move', 'request_already_hired',
                        'project_open', 'hire_blocked', 'engagement_finished', 'plan_started']) {
      assert.equal(Number((await db.query('SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0,
        `a real constraint named ${name} would collide with the raise`);
    }
  });

  test('exists-but-not-mine and does-not-exist are ONE answer, and nothing moves', async () => {
    const { q } = await fixture();
    assert.equal((await statusOf(q.winner)).s, 'pending');
    const exists = await refusalOf(ids.rival, "SELECT application_decide($1, 'approved')", [q.winner]);
    const missing = await refusalOf(ids.rival, "SELECT application_decide($1, 'approved')", ['01890a5d-ac96-774b-bcce-b30209a00999']);
    assert.deepEqual(exists, missing, 'a stranger can tell which quote ids are real');
    assert.deepEqual(exists, { code: '23503', constraint: 'quote_is_yours' });
    assert.equal((await statusOf(q.winner)).s, 'pending');
    assert.equal((await notices(ids.winner)).length, 0, 'a refused decision told somebody');
  });

  test('the door is the application\'s alone', async () => {
    const { rows: [g] } = await db.query(
      `SELECT has_function_privilege('mokawlon_app', oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', oid, 'EXECUTE') AS ro
         FROM pg_proc WHERE proname = 'application_decide'`);
    assert.deepEqual(g, { app: true, worker: false, ro: false });
  });
});

describe('0259 THE DECISION: who is rejected, who is told, what survives', () => {
  test('the three sets agree, read from three places; the near-misses survive', async () => {
    const { req, q } = await fixture();
    await decide(ids.customer, q.winner, 'approved');

    // SET 1 — rejected BY THIS DECISION, from `applications`: exactly the pending rival.
    const rejectedNow = (await db.query(
      `SELECT contractor_id FROM applications WHERE request_id = $1 AND status = 'rejected'
          AND decided_at > now() - interval '1 minute' ORDER BY contractor_id`, [req])).rows.map((r) => r.contractor_id);
    assert.deepEqual(rejectedNow, [ids.rival]);
    // SET 2 — TOLD they were rejected, from `notifications`.
    const toldRejected = (await db.query(
      `SELECT account_id FROM notifications WHERE title = 'لم يتم اختيار عرضك' AND target_id = $1 ORDER BY account_id`, [req])).rows.map((r) => r.account_id);
    assert.deepEqual(toldRejected, rejectedNow, 'the told set and the rejected set differ');
    // SET 3 — the winner: told ONCE, a DIFFERENT notice, with the customer's name, opening the
    // chat the hire opened (0479; Firebase's words until then).
    const w = await notices(ids.winner);
    assert.equal(w.length, 1, 'the winner was told more than once, or not at all');
    const thread = (await db.query(
      'SELECT id FROM conversations WHERE party_low = least($1::uuid,$2::uuid) AND party_high = greatest($1::uuid,$2::uuid) AND request_id = $3',
      [ids.customer, ids.winner, req])).rows[0]?.id;
    assert.deepEqual([w[0].title, w[0].body, w[0].target_type, w[0].target_id, w[0].actor_id],
      ['تم قبول عرضك', `تم قبول عرضك على مشروع "بناء ملحق خارجي من غرفتين ودورة مياه" من قبل ${FIRST}، ابدأ المراسلة الآن`, 'chat', thread, ids.customer]);
    const r0 = await notices(ids.rival);
    assert.equal(r0[0].body, `تم اختيار عرض آخر لمشروع "بناء ملحق خارجي من غرفتين ودورة مياه" من قبل ${FIRST}، شكرًا لك على عرضك`);
    // NOBODY ELSE is told anything.
    for (const who of ['withdrawn', 'rejectedBefore', 'customer']) {
      assert.equal((await notices(ids[who])).length, 0, `${who} was told something`);
    }

    // THE NEAR-MISSES (`mokawlon-a0`): a door whose WHERE is too wide passes every SET
    // assertion above. These are the members that must SURVIVE.
    assert.equal((await statusOf(q.withdrawn)).s, 'withdrawn', 'a withdrawn quote became rejected');
    const rb = await statusOf(q.rejectedBefore);
    assert.equal(rb.s, 'rejected');
    assert.ok(new Date(rb.decided_at) < new Date(Date.now() - 2 * 24 * 3600 * 1000),
      'an already-rejected quote was RE-STAMPED — membership unchanged, decided_at moved');
    assert.equal((await statusOf(q.winnerElsewhere)).s, 'pending', 'the winner\'s quote on ANOTHER project moved');
    assert.equal((await statusOf(q.rivalElsewhere)).s, 'pending', 'the rival\'s quote on ANOTHER project moved');

    // And the hire itself.
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'inProgress');
    const eng = (await db.query(
      'SELECT id, agreed_price, cancelled_at FROM engagements WHERE request_id = $1 AND contractor_id = $2', [req, ids.winner])).rows;
    assert.equal(eng.length, 1); assert.equal(Number(eng[0].agreed_price), 42000); assert.equal(eng[0].cancelled_at, null);
    assert.equal(Number((await db.query('SELECT count(*) FROM engagement_parties WHERE engagement_id = $1', [eng[0].id])).rows[0].count), 2);
    // The thread the winner was told they can use.
    const conv = (await db.query(
      'SELECT request_id FROM conversations WHERE party_low = least($1::uuid,$2::uuid) AND party_high = greatest($1::uuid,$2::uuid)',
      [ids.customer, ids.winner])).rows;
    assert.equal(conv.length, 1, 'no thread was opened for the winner');
    assert.equal(conv[0].request_id, req);
  });

  test('turning one quote down tells that contractor, and hires nobody', async () => {
    const { req, q } = await fixture();
    await decide(ids.customer, q.rival, 'rejected');
    const r = await notices(ids.rival);
    assert.equal(r.length, 1);
    assert.equal(r[0].title, 'لم يتم قبول عرضك');
    assert.equal(Number((await db.query('SELECT count(*) FROM engagements WHERE request_id = $1', [req])).rows[0].count), 0);
    assert.equal((await notices(ids.winner)).length, 0);
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'open');
  });

  test('THE INVARIANT: told-rejected ⟺ row says rejected; told-hired ⟺ a live engagement', async () => {
    const { req } = await fixture();
    const q = (await db.query('SELECT id FROM applications WHERE request_id = $1 AND contractor_id = $2', [req, ids.winner])).rows[0].id;
    await decide(ids.customer, q, 'approved');
    for (const [who, id] of Object.entries(ids)) {
      const told = (await notices(id)).map((x) => x.title);
      const rejected = Number((await db.query(
        "SELECT count(*) FROM applications WHERE contractor_id = $1 AND request_id = $2 AND status = 'rejected' AND decided_at > now() - interval '1 minute'", [id, req])).rows[0].count) > 0;
      const hired = Number((await db.query(
        'SELECT count(*) FROM engagements WHERE contractor_id = $1 AND request_id = $2 AND cancelled_at IS NULL', [id, req])).rows[0].count) > 0;
      assert.equal(told.includes('لم يتم اختيار عرضك'), rejected, `${who}: told-rejected ≠ rejected`);
      assert.equal(told.includes('تم قبول عرضك'), hired, `${who}: told-hired ≠ hired`);
    }
  });

  test('the customer with no name is «العميل» (0521: notice_first_name; Firebase\'s «أحد المستخدمين» was the full name\'s fallback)', async () => {
    await db.query("UPDATE accounts SET name = '' WHERE id = $1", [ids.customer]);
    try {
      const { q } = await fixture();
      await decide(ids.customer, q.winner, 'approved');
      assert.equal((await notices(ids.winner))[0].body, 'تم قبول عرضك على مشروع "بناء ملحق خارجي من غرفتين ودورة مياه" من قبل العميل، ابدأ المراسلة الآن');
    } finally { await db.query('UPDATE accounts SET name = $2 WHERE id = $1', [ids.customer, NAME]); }
  });

  test('a blocked pair is NOT hired — in either direction — and nobody is told', async () => {
    // 0259 hired and withheld the thread; the winner was still told «يمكنك الآن التواصل معه
    // مباشرة» (`mokawlon-c8`). Elsaid chose refusal (0260). Both directions, because the
    // block a real contractor sets is the one the first test here did not use.
    // 0525: a block made through the app now ENDS the offers of the pair (the customer's rejects the blocked contractor's, the contractor's withdraws his own), so the pair this test hires is one the LOADER
    // blocked (a zombie, history keeps its state, 0261): the offers stay pending and `hire_blocked` is the door's own answer. The block through the app is tested in 0525's own file.
    for (const [blocker, blocked] of [[ids.customer, ids.winner], [ids.winner, ids.customer]]) {
      const { req, q } = await fixture();
      await asEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [blocker, blocked]);
      try {
        const r = await refusalOf(ids.customer, "SELECT application_decide($1, 'approved')", [q.winner]);
        assert.deepEqual(r, { code: '23514', constraint: 'hire_blocked' }, `blocker=${blocker === ids.customer ? 'customer' : 'contractor'}`);
        assert.equal((await statusOf(q.winner)).s, 'pending');
        assert.equal((await statusOf(q.rival)).s, 'pending', 'a refused hire still rejected the rivals');
        assert.equal(Number((await db.query('SELECT count(*) FROM engagements WHERE request_id = $1', [req])).rows[0].count), 0);
        assert.equal(Number((await db.query('SELECT count(*) FROM notifications WHERE target_id = $1', [req])).rows[0].count), 0, 'a refused hire told somebody');
        // REJECTING stays possible: a rejection creates nothing and opens nothing.
        await decide(ids.customer, q.winner, 'rejected');
        assert.equal((await statusOf(q.winner)).s, 'rejected');
      } finally { await asEtl('DELETE FROM blocks WHERE blocker_id = $1', [blocker]); }
    }
  });
});

describe('0259 the ETL path tells nobody — and that is TESTED, not asserted', () => {
  test('a decision loaded as the ETL writes no notice and opens no thread; the same decision as the customer does both', async () => {
    // `mokawlon-c8`'s finding, TWICE: first that `IF app_is_etl() THEN RETURN p_status; END
    // IF;` was stated three times in 0259's header and held by nothing — delete the line and
    // 1795 tests stay green while the same ETL approval writes two notices — and then that
    // the test written for it never shipped: my next edit replaced a range between two
    // anchors and cut it out, the suite count stayed at 1478, and the commit message claimed
    // a red that did not exist. A fix commit that adds a test must RAISE the count; that is
    // the cheap check I did not make.
    //
    // It hid because today's export holds thirteen applications, all `pending`: the guarded
    // branch is unreachable FROM THE DATA, and a fixture built by the loader inherits that.
    // THE CONTROL IS THE SAME DECISION AS THE CUSTOMER, in the same test, so this cannot
    // become an assertion that passes because nothing ran.
    const { req, q } = await fixture();
    await asEtl("SELECT application_decide($1, 'approved')", [q.winner]);
    assert.equal((await statusOf(q.winner)).s, 'approved', 'the ETL decision did not land — the mechanism did not run');
    // A loaded hire leaves its rivals as the source left them (0324; rev, LB-3b): each quote loads with
    // its own status, in whatever order the files run. It rejected them at the load's clock before.
    assert.equal((await statusOf(q.rival)).s, 'pending', 'a loaded hire rewrote a rival the source left pending');
    assert.equal(Number((await db.query('SELECT count(*) FROM engagements WHERE request_id = $1', [req])).rows[0].count), 1);
    assert.equal(Number((await db.query('SELECT count(*) FROM notifications WHERE target_id = $1', [req])).rows[0].count), 0,
      'a decision loaded by the ETL told somebody — Firebase told them at the time');
    assert.equal(Number((await db.query('SELECT count(*) FROM conversations WHERE request_id = $1', [req])).rows[0].count), 0);

    // CONTROL: the customer's own decision, same door, fans out — and still rejects the rivals.
    const ctl = await fixture();
    await decide(ids.customer, ctl.q.winner, 'approved');
    assert.equal((await statusOf(ctl.q.rival)).s, 'rejected', 'the customer\'s hire no longer rejects the rivals');
    // Two notices: the rival's opens the project, the winner's the chat (0479).
    assert.equal(Number((await db.query('SELECT count(*) FROM notifications WHERE account_id = ANY($1)', [Object.values(ids)])).rows[0].count), 2);
    assert.equal(Number((await db.query('SELECT count(*) FROM conversations WHERE request_id = $1', [ctl.req])).rows[0].count), 1);
  });

  test('on the ETL path a block does NOT refuse the load (0261, decided), while a second live hire still does', async () => {
    // `mokawlon-c8`: the four guards before the early return are not one class. Two are data
    // invariants and refuse corrupt data on any path; `hire_blocked` is 2026 policy, and on a
    // load it is applied retroactively to a hire that already happened — and aborts the whole
    // load at the first such pair. Elsaid chose "load it anyway". Both halves pinned here, as
    // the DECIDED behaviour, not as whatever the door happened to do.
    const { req, q } = await fixture();
    await asEtl('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)', [ids.winner, ids.customer]);     // the loader's block (0525: a block through the app would have withdrawn the winner's offer)
    try {
      // CONTROL: the same pair, as the customer, IS refused — so the exemption below is the
      // ETL path's and not the block having failed to land.
      assert.deepEqual(await refusalOf(ids.customer, "SELECT application_decide($1, 'approved')", [q.winner]), { code: '23514', constraint: 'hire_blocked' });
      await asEtl("SELECT application_decide($1, 'approved')", [q.winner]);
      assert.equal((await statusOf(q.winner)).s, 'approved', 'a loaded hire was refused for a block set since');
      assert.equal(Number((await db.query('SELECT count(*) FROM engagements WHERE request_id = $1 AND cancelled_at IS NULL', [req])).rows[0].count), 1);
      // The invariant still holds on the load path: a second live hire on the same project.
      await db.query("UPDATE applications SET status = 'pending', decided_at = NULL WHERE id = $1", [q.rival]);
      let constraint = null;
      try { await asEtl("SELECT application_decide($1, 'approved')", [q.rival]); } catch (e) { constraint = e.constraint; }
      assert.equal(constraint, 'request_already_hired', 'the load path let a second live hire through');
    } finally { await asEtl('DELETE FROM blocks WHERE blocker_id = $1', [ids.winner]); }
  });
});

describe('0259 atomicity has a CAUSE, and concurrency has one winner', () => {
  test('a failure BETWEEN the writes leaves none of the six effects behind', async () => {
    // `mokawlon-a0`: "all present or all absent" cannot fire on a happy path. The cause: a
    // second connection holds the RIVAL's row, so the door's own UPDATE lands, the trigger's
    // rejection of the rival BLOCKS on that lock, and a statement_timeout aborts the lot.
    const { req, q } = await fixture();
    await app2.query('BEGIN');
    await app2.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.rival]);
    await app2.query('SELECT id FROM applications WHERE id = $1 FOR UPDATE', [q.rival]);
    let code = null;
    await app.query('BEGIN');
    try {
      await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.customer]);
      await app.query("SET LOCAL statement_timeout = '700ms'");
      await app.query("SELECT application_decide($1, 'approved')", [q.winner]);
    } catch (e) { code = e.code; }
    await app.query('ROLLBACK');
    await app2.query('ROLLBACK');
    assert.equal(code, '57014', 'the injected failure did not fire, so the absent arm below is vacuous');
    // ALL SIX ABSENT.
    assert.equal((await statusOf(q.winner)).s, 'pending');
    assert.equal((await statusOf(q.rival)).s, 'pending');
    assert.equal((await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [req])).rows[0].s, 'open');
    assert.equal(Number((await db.query('SELECT count(*) FROM engagements WHERE request_id = $1', [req])).rows[0].count), 0);
    assert.equal((await notices(ids.winner)).length + (await notices(ids.rival)).length, 0, 'a notice survived the rollback');
    assert.equal(Number((await db.query('SELECT count(*) FROM conversations WHERE request_id = $1', [req])).rows[0].count), 0);
    // CONTROL: with the lock gone the same decision succeeds, so the fixture COULD succeed.
    await decide(ids.customer, q.winner, 'approved');
    assert.equal((await statusOf(q.winner)).s, 'approved');
  });

  test('two approvals on one project, overlapping: exactly one wins and the loser leaves nothing', async () => {
    // THE WINDOW IS WIDENED, NOT LEFT TO CHANCE. Fired together, two decisions never collided
    // in three runs — one finishes before the other's first statement reaches the server. So
    // a THIRD connection holds the request row until both have issued their first statement,
    // then lets go. Under 0040's order (quote locked first) each then holds its own quote and
    // waits for the request, and the winner's trigger needs the loser's quote: 40P01. Under
    // 0259's order neither holds a quote while it waits, so the second simply reads a quote
    // the first has already rejected. The gate is what makes this a test of the ORDER rather
    // than of the scheduler.
    const { req, q } = await fixture();
    await db.query('BEGIN');
    await db.query('SELECT id FROM requests WHERE id = $1 FOR UPDATE', [req]);
    const race = async (client, appId) => {
      await client.query('BEGIN');
      try {
        await client.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [ids.customer]);
        await client.query("SELECT application_decide($1, 'approved')", [appId]);
        await client.query('COMMIT'); return 'approved';
      } catch (e) { await client.query('ROLLBACK'); return `${e.code} ${e.constraint ?? ''}`.trim(); }
    };
    const both = Promise.all([race(app, q.winner), race(app2, q.rival)]);
    // Both are now queued on the request row (or, under the old order, holding their quotes
    // and queued). Prove they are actually WAITING before the gate opens — from `pg_locks`,
    // which every role may read; `pg_stat_activity` hides other users' wait state from a
    // non-superuser, and the first version of this loop read zeroes from it and timed out.
    let waiting = 0;
    for (let i = 0; i < 60 && waiting < 2; i++) {
      await new Promise((r) => setTimeout(r, 50));
      waiting = Number((await db.query(
        'SELECT count(DISTINCT pid) FROM pg_locks WHERE NOT granted AND pid <> pg_backend_pid()')).rows[0].count);
    }
    // The gate opens whatever happened, so a failed lining-up cannot leave two transactions
    // hanging past the test.
    await db.query('COMMIT');
    const [a, b] = await both;
    assert.equal(waiting, 2, 'the two decisions were not both queued when the gate opened, so this run measured the scheduler, not the lock order');
    assert.deepEqual([a, b].sort(), ['23505 request_already_hired', 'approved'].sort(),
      `expected one winner and one NAMED refusal, got ${JSON.stringify([a, b])} — 40P01 is the deadlock 0040's lock order produces`);
    assert.equal(Number((await db.query('SELECT count(*) FROM engagements WHERE request_id = $1 AND cancelled_at IS NULL', [req])).rows[0].count), 1);
    assert.equal((await db.query(
      "SELECT count(*)::int AS n FROM notifications WHERE account_id = ANY($1) AND title = 'تم قبول عرضك'", [[ids.winner, ids.rival]])).rows[0].n, 1,
      'more than one contractor holds «تم قبول عرضك» for the same job');
  });

  test('THE PIN: every effect of a decision is inside its transaction', async () => {
    // Green today for a reason, red on the well-meant change that would break every atomicity
    // claim above: a direct push, an HTTP call, dblink, or an autonomous transaction.
    const { rows: [ext] } = await db.query(
      "SELECT coalesce(string_agg(extname, ', '), '') AS x FROM pg_extension WHERE extname IN ('dblink','http','pg_net','pg_background','pg_cron')");
    assert.equal(ext.x, '', `an extension that does work outside the transaction is installed: ${ext.x}`);
    const { rows: leaks } = await db.query(
      `SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g')
              ~* '\\m(dblink|http_(get|post)|net\\.http|pg_background)'`);
    assert.deepEqual(leaks.map((r) => r.proname), [], 'a function reaches outside the transaction');
    // EVERY EMITTER, by name: the inbox trigger (0160) and the message door (0273), whose
    // push and stream notify are a row and a commit-time `pg_notify` — structural, and this
    // pin is what keeps it so (mokawlon-c8, batch 40). A new emitter joins this list.
    // The read-mark (0274) notifies the stream and pushes nobody: notify without outbox. Since 0364 the message's
    // emit is in `message_post`, the one writer both message doors call; the doors themselves emit nothing.
    const EMITTERS = { trg_notifications_emit: { outbox: true, notify: true }, message_post: { outbox: true, notify: true },
                       message_send: { outbox: false, notify: false }, message_send_photo: { outbox: false, notify: false },
                       conversation_mark_read: { outbox: false, notify: true },
                       // 0481: a step of a project's ask writes its card in the chat and pings the stream as a message does; the
                       // push is its notice's (trg_notifications_emit), so no outbox of its own.
                       project_ask_tell: { outbox: false, notify: true },
                       // 0503: the hire writes the card of the offer's milestones into the chat it opens and pings the stream as
                       // a message does; the push is the winner's notice's (trg_notifications_emit), so no outbox of its own.
                       application_decide: { outbox: false, notify: true },
                       // 0520: a deal that moves (or is rated) tells the chat it is shown in on the stream; no row and no push of its own
                       // (the notice's push is trg_notifications_emit's), so no outbox. The four triggers on the deal and rating tables call it.
                       deal_chat_wake: { outbox: false, notify: true } };
    const { rows: emit } = await db.query(
      `SELECT proname, prosrc ~ 'outbox_emit' AS outbox, prosrc ~ 'pg_notify' AS notify
         FROM pg_proc WHERE proname = ANY($1) ORDER BY proname`, [Object.keys(EMITTERS)]);
    assert.deepEqual(emit, Object.keys(EMITTERS).sort().map((proname) => ({ proname, ...EMITTERS[proname] })),
      'an emit path changed shape or is missing; re-derive this pin');
    // And no OTHER function notifies the stream: a fourth emitter joins the list or is a finding.
    const { rows: others } = await db.query(
      `SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND prosrc ~ 'pg_notify\\(''realtime''' AND NOT proname = ANY($1)`, [Object.keys(EMITTERS)]);
    assert.deepEqual(others.map((r) => r.proname), [], 'a function notifies the stream and is not in the emitter list');
  });
});
