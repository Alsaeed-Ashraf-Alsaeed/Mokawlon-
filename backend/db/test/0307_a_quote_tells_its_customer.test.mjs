// منصة مقاولون — 0307: a quote tells its customer — when it is filed, and when it is taken back
// (H5-1b-1). Who is told and who is not; the body with a price, without one, and for a nameless
// contractor; the once-for-ever of a filing notice (kept on the quote since 0308, whose own file
// holds how); every withdrawal told, within a budget whose refusal changes nothing; the ETL's
// silence; the refusals; the withdrawal's body as 0257's plus exactly two blocks; and the doors'
// grants.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = {
  customer: '+966552160039', stranger: '+966552160040', first: '+966552160041',
  second: '+966552160042', nameless: '+966552160043',
};
const NAMES = { customer: 'سالم العتيبي', stranger: 'مقاول غريب', first: 'مقاول أول', second: 'مقاول ثان', nameless: '' };
const NOWHERE = '01890a5d-ac96-774b-bcce-b30209a00999';
// The phone's copy, written out — not read from the door under test.
const FILED = 'عرض جديد على طلبك';
const TAKEN = 'تم سحب أحد العروض';
let db, app, cityId;
const id = {};
const quotes = [];
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, NAMES[who]])).rows[0].id;
    if (who !== 'customer') await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query("DELETE FROM rate_limits WHERE scope = 'quote_withdraw' AND key = ANY($1)", [quotes]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

/** Runs `fn` on the APP ROLE's connection, acting for `who`, in one transaction. */
const asApp = async (who, fn) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await fn(app); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const call = (who, sql, params) => asApp(who, (c) => c.query(sql, params));
const asEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const r = await db.query(sql, params); await db.query('COMMIT'); return r;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
};
const refusalOf = async (run) => {
  try { await run(); return { code: null, constraint: null }; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
};

/** An open project of the customer's. */
const project = async () => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'open', $3, now()) RETURNING id`,
  [id.customer, `quote-tell-${process.pid}-${++seq}`, cityId])).rows[0].id;

/** A quote filed as core files one — the app role's INSERT, then the door, in ONE transaction. */
const file = (who, p, price) => asApp(id[who], async (c) => {
  const a = (await c.query(
    'INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, app_account_id(), $2) RETURNING id',
    [p, price])).rows[0].id;
  quotes.push(String(a));
  const told = (await c.query('SELECT quote_filed_tells_customer($1) AS told', [a])).rows[0].told;
  return { a, told };
});
const tellFiled = async (who, a) => (await call(id[who], 'SELECT quote_filed_tells_customer($1) AS told', [a])).rows[0].told;
const withdraw = (who, a) => call(id[who], 'SELECT application_withdraw($1)', [a]);
const requote = (who, a) => call(id[who], 'SELECT application_requote($1)', [a]);
const decide = (who, a, status) => call(id[who], 'SELECT application_decide($1, $2::application_status)', [a, status]);
const statusOf = async (a) => (await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [a])).rows[0].s;
/** 0510: a withdrawn quote is never filed again by any door, so where a test needs it pending again to withdraw it again,
 *  the loader puts it back. The withdrawal under test is still the app role's own call. */
const putBack = (a) => asEtl("UPDATE applications SET status = 'pending', withdrawn_at = NULL WHERE id = $1", [a]);

/** Every notice in an inbox about project `p`, oldest first — read as the owner. */
const inbox = async (who, p) => (await db.query(
  `SELECT type::text, title, body, target_type::text AS target_type, target_id, actor_id, by_system
     FROM notifications WHERE account_id = $1 AND target_id = $2 ORDER BY created_at, id`, [id[who], p])).rows;
const titled = async (who, p, title) => (await inbox(who, p)).filter((n) => n.title === title);

describe('a new quote tells the customer (quote_filed_tells_customer)', () => {
  test('with the price, rounded and grouped as the phone printed it — to the customer alone, once per contractor per project, for ever', async () => {
    const p = await project();
    const { a, told } = await file('first', p, 420000.4);
    assert.equal(told, 1, 'the door says it told nobody');
    assert.deepEqual(await inbox('customer', p), [{
      type: 'serviceRequested', title: FILED, body: 'مقاول أول قدّم عرضًا بـ 420,000 ريال على طلبك',
      target_type: 'request', target_id: p, actor_id: id.first, by_system: false,
    }]);
    // For ever: the same quote announced again — a retry, a re-file reaching the door — tells nobody.
    assert.equal(await tellFiled('first', a), 0, 'a second «عرض جديد» for the same quote');
    // And a quote back to pending is not new: the customer who refused it and took it back themselves (0510: the one move
    // back to pending there is) is not told of it as a new quote.
    await decide('customer', a, 'rejected'); await decide('customer', a, 'pending');
    assert.equal(await tellFiled('first', a), 0, 'a quote back after its customer reconsidered was announced as new');
    // A withdrawn one does not come back at all (0510): the re-file is refused by name, and the door then refuses it as taken back.
    await withdraw('first', a);
    assert.deepEqual(await refusalOf(() => requote('first', a)), { code: '23514', constraint: 'quote_withdrawn' });
    assert.equal(await statusOf(a), 'withdrawn');
    assert.deepEqual(await refusalOf(() => tellFiled('first', a)), { code: '23514', constraint: 'quote_undecided' });
    assert.equal((await titled('customer', p, FILED)).length, 1);
    // To the customer alone.
    for (const who of ['first', 'second', 'stranger']) assert.deepEqual(await titled(who, p, FILED), [], `${who} was told`);
  });

  test('without a price, the invitation to look; a second contractor on the same project is told of on their own', async () => {
    const p = await project();
    await file('first', p, 1000);
    const { told } = await file('second', p, 0);
    assert.equal(told, 1);
    assert.deepEqual((await titled('customer', p, FILED)).map((n) => [n.actor_id, n.body]), [
      [id.first, 'مقاول أول قدّم عرضًا بـ 1,000 ريال على طلبك'],
      [id.second, 'مقاول ثان قدّم عرضًا على طلبك، اطّلع عليه الآن'],
    ]);
  });

  test('a contractor with no name is «أحد المستخدمين», and half a riyal rounds up', async () => {
    const p = await project();
    await file('nameless', p, 1500.5);
    assert.deepEqual((await titled('customer', p, FILED)).map((n) => n.body), ['أحد المستخدمين قدّم عرضًا بـ 1,501 ريال على طلبك']);
  });

  test('refused by name — no quote, somebody else\'s, none at all, one taken back — and none of them tells anybody', async () => {
    const p = await project();
    const { a } = await file('first', p, 500);
    const before = (await inbox('customer', p)).length;
    assert.deepEqual(await refusalOf(() => tellFiled('first', null)), { code: '22023', constraint: 'quote_id_required' });
    // "Not yours" and "not there" are ONE answer, so the door cannot be asked which quote ids are real.
    assert.deepEqual(await refusalOf(() => tellFiled('stranger', a)), { code: '23503', constraint: 'quote_is_yours' });
    assert.deepEqual(await refusalOf(() => tellFiled('first', NOWHERE)), { code: '23503', constraint: 'quote_is_yours' });
    await withdraw('first', a);
    const withdrawn = (await inbox('customer', p)).length;
    assert.equal(withdrawn, before + 1, 'the withdrawal was not told — the control for the count below');
    assert.deepEqual(await refusalOf(() => tellFiled('first', a)), { code: '23514', constraint: 'quote_undecided' });
    assert.equal((await inbox('customer', p)).length, withdrawn, 'a refusal wrote a notice');
  });

  test('the ETL tells nobody', async () => {
    const p = await project();
    const a = (await asEtl('INSERT INTO applications (request_id, contractor_id, price) VALUES ($1, $2, 300) RETURNING id',
      [p, id.first])).rows[0].id;
    quotes.push(String(a));
    assert.equal((await asEtl('SELECT quote_filed_tells_customer($1) AS n', [a])).rows[0].n, 0);
    assert.deepEqual(await inbox('customer', p), []);
  });
});

describe('a withdrawal tells the customer, every time, within a budget (application_withdraw)', () => {
  test('two withdrawals on one project: two notices, each naming its contractor; the re-file of one is refused (0510) and tells nobody', async () => {
    const p = await project();
    const { a } = await file('first', p, 2000);
    const { a: b } = await file('second', p, 2500);
    await withdraw('first', a);
    assert.deepEqual(await titled('customer', p, TAKEN), [{
      type: 'applicationUpdate', title: TAKEN, body: 'تم سحب عرض مقاول أول على طلبك',   // 0521: «عرض X», no verb for a name
      target_type: 'request', target_id: p, actor_id: id.first, by_system: false,
    }]);
    assert.deepEqual(await refusalOf(() => requote('first', a)), { code: '23514', constraint: 'quote_withdrawn' });
    await withdraw('second', b);
    assert.deepEqual((await titled('customer', p, TAKEN)).map((n) => [n.actor_id, n.body]), [
      [id.first, 'تم سحب عرض مقاول أول على طلبك'],
      [id.second, 'تم سحب عرض مقاول ثان على طلبك'],
    ], 'the second withdrawal was coalesced away, or the refused re-file told the customer');
    for (const who of ['first', 'second', 'stranger']) assert.deepEqual(await titled(who, p, TAKEN), [], `${who} was told`);
  });

  test('the budget: four an hour per quote — the fifth is refused by name, changes nothing and tells nobody', async () => {
    const p = await project();
    const { a } = await file('first', p, 750);
    for (let i = 1; i <= 4; i++) {
      await withdraw('first', a);
      await putBack(a);
    }
    assert.equal((await titled('customer', p, TAKEN)).length, 4, 'a withdrawal inside the budget was not told');
    assert.deepEqual(await refusalOf(() => withdraw('first', a)), { code: '54000', constraint: 'withdraw_limit' });
    assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [a])).rows[0].s, 'pending',
      'a refused withdrawal took the quote back anyway');
    assert.equal((await titled('customer', p, TAKEN)).length, 4, 'a refused withdrawal told the customer');
    // The meter is the QUOTE's own — not the project's: another contractor's quote on the same
    // project withdraws freely; and not the contractor's: the same contractor's quote on another
    // project does too, so one spent budget does not throttle the rest of a contractor's work.
    const { a: other } = await file('second', p, 900);
    await withdraw('second', other);
    assert.equal((await titled('customer', p, TAKEN)).length, 5);
    const p2 = await project();
    const { a: elsewhere } = await file('first', p2, 900);
    await withdraw('first', elsewhere);
    assert.equal((await titled('customer', p2, TAKEN)).length, 1, 'one quote\'s spent budget throttled the contractor\'s other quote');
  });

  test('a stranger is refused as ever and tells nobody; the ETL withdraws unmetered and silent', async () => {
    const p = await project();
    const { a } = await file('first', p, 100);
    assert.deepEqual(await refusalOf(() => withdraw('stranger', a)), { code: '23503', constraint: 'quote_is_yours' });
    assert.deepEqual(await titled('customer', p, TAKEN), []);
    const e = (await asEtl('INSERT INTO applications (request_id, contractor_id) VALUES ($1, $2) RETURNING id', [p, id.second])).rows[0].id;
    quotes.push(String(e));
    await asEtl('SELECT application_withdraw($1)', [e]);
    assert.equal((await db.query('SELECT status::text AS s FROM applications WHERE id = $1', [e])).rows[0].s, 'withdrawn');
    assert.deepEqual(await titled('customer', p, TAKEN), [], 'the ETL told the customer');
    assert.equal(Number((await db.query("SELECT count(*) FROM rate_limits WHERE scope = 'quote_withdraw' AND key = $1", [String(e)])).rows[0].count), 0,
      'the ETL was metered');
  });
});

describe('the doors', () => {
  test('the withdrawal\'s body is 0257\'s, with exactly the two blocks 0307 inserted', async () => {
    const installed = String((await db.query("SELECT prosrc FROM pg_proc WHERE oid = 'application_withdraw(uuid)'::regprocedure")).rows[0].prosrc);
    const BUDGET = /  -- THE WITHDRAWAL BUDGET \(0307\)[\s\S]*?CONSTRAINT = 'withdraw_limit';\n  END IF;\n/g;
    const NOTICE = /  -- `NotificationEvents\.offerWithdrawn`[\s\S]*?r\.customer_id <> a\.contractor_id;\n/g;
    assert.equal((installed.match(BUDGET) ?? []).length, 1, 'the budget block is not in the installed body, so the comparison below strips nothing');
    assert.equal((installed.match(NOTICE) ?? []).length, 1, 'the notice block is not in the installed body, so the comparison below strips nothing');
    const file0257 = readFileSync(new URL('../migrations/0257_a_quote_answers_one_thing.sql', import.meta.url), 'utf8');
    const start = file0257.indexOf('FUNCTION application_withdraw(p_application uuid)');
    assert.ok(start > 0, '0257 no longer defines the door');
    const body = file0257.slice(file0257.indexOf('$$', start) + 2, file0257.indexOf('$$;', start));
    // 0521 restates the door: it takes a live visit with it (one declaration, and the statement that withdraws also sets `visit_status`), which is put back here, and the notice block (stripped
    // whole above) says it in other words. Nothing else of 0257's body moved.
    const VISIT0521 = /  -- 0521 \(case 5\.3\): A WITHDRAWAL ENDS A LIVE VISIT[\s\S]*?   WHERE id = p_application;\n/g;
    assert.equal((installed.match(VISIT0521) ?? []).length, 1, 'the 0521 visit block is not in the installed body');
    const undone = installed.replace(VISIT0521, "  UPDATE applications SET status = 'withdrawn', withdrawn_at = now() WHERE id = p_application;\n")
      .replace('DECLARE a applications%ROWTYPE; visit_live_ boolean;', 'DECLARE a applications%ROWTYPE;');
    assert.equal(undone.replace(BUDGET, '').replace(NOTICE, ''), body);
  });

  test('every raise in the filing door is named — the set core switches on is closed', async () => {
    const { rows: [r] } = await db.query(
      `SELECT count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises,
              count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE oid = 'quote_filed_tells_customer(uuid)'::regprocedure`);
    assert.equal(Number(r.raises), 3, 'the query counts something else');
    assert.equal(Number(r.named), 3);
  });

  test('both answer the application, and nobody else', async () => {
    const { rows } = await db.query(
      `SELECT p.oid::regprocedure::text AS sig,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              coalesce(array_to_string(p.proacl, ' '), '') LIKE '%=X/%' AS has_acl, p.prosecdef
         FROM pg_proc p WHERE p.oid IN ('quote_filed_tells_customer(uuid)'::regprocedure, 'application_withdraw(uuid)'::regprocedure)
        ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.sig, r.app, r.worker, r.ro, r.has_acl, r.prosecdef]), [
      ['application_withdraw(uuid)', true, false, false, true, true],
      ['quote_filed_tells_customer(uuid)', true, false, false, true, true],
    ]);
  });
});
