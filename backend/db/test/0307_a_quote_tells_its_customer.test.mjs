// منصة مقاولون — 0307: a quote tells its customer — when it is filed, and when it is taken back
// (H5-1b-1). Who is told and who is not; the body with a price, without one, and for a nameless
// contractor; the once-for-ever of a filing notice and the index it reads; every withdrawal told,
// within a budget whose refusal changes nothing; the ETL's silence; the refusals; the withdrawal's
// body as 0257's plus exactly two blocks; and the doors' grants.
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
    // And a quote withdrawn and filed again is not new: the customer hears of the withdrawal, not of its return.
    await withdraw('first', a); await requote('first', a);
    assert.equal(await tellFiled('first', a), 0, 'a quote back after a withdrawal was announced as new');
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

  test('the "told already" check is one probe of notifications_quote_told — on an inbox and an actor with hundreds of rivals', async () => {
    // A PLAN OVER A HANDFUL OF ROWS PROVES NOTHING (the first draft of this test read one, and the
    // full suite's statistics picked notifications_actor). So each index that could compete is
    // given rows to lose on: the customer's inbox 3,000 other notices (notifications_inbox), the
    // contractor 300 filing notices to somebody else (notifications_actor), and 300 of the
    // contractor's filing notices to THIS customer about other projects (anything short of all
    // three columns). Then the plan is read, as the definer — the owner — runs the check.
    const p = await project();
    const rivals = async () => (await db.query(
      `SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND actor_id = $2 AND type = 'serviceRequested' AND NOT by_system`,
      [id.customer, id.first])).rows[0].n;
    const earlier = await rivals();
    await db.query(`INSERT INTO notifications (account_id, type, title, body, created_at)
      SELECT $1, 'newMessage', 'رسالة', 'نص', now() - (g || ' minutes')::interval FROM generate_series(1, 3000) g`, [id.customer]);
    await db.query(`INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id)
      SELECT $1, 'serviceRequested', $2, 'نص', 'request', gen_random_uuid(), $3 FROM generate_series(1, 300)`, [id.stranger, FILED, id.first]);
    await db.query(`INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id)
      SELECT $1, 'serviceRequested', $2, 'نص', 'request', gen_random_uuid(), $3 FROM generate_series(1, 300)`, [id.customer, FILED, id.first]);
    try {
      await db.query('ANALYZE notifications');
      // POSITIVE CONTROL: the rivals are there before the plan is read — 300 more than this file's
      // earlier tests left.
      assert.equal(await rivals(), earlier + 300);
      // THE INDEX'S SHAPE, not its name.
      const { rows: [{ indexdef }] } = await db.query("SELECT indexdef FROM pg_indexes WHERE indexname = 'notifications_quote_told'");
      assert.match(indexdef, /\(account_id, target_id, actor_id\) WHERE \(\(type = 'serviceRequested'::notification_type\) AND \(NOT by_system\)\)/,
        `notifications_quote_told is not the shape the check reads: ${indexdef}`);
      const plan = (await db.query(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
         SELECT 1 FROM notifications n
          WHERE n.account_id = $1 AND n.target_id = $2 AND n.actor_id = $3
            AND n.type = 'serviceRequested' AND NOT n.by_system`, [id.customer, p, id.first])).rows[0]['QUERY PLAN'][0].Plan;
      const nodes = []; (function walk(x) { nodes.push(x); (x.Plans ?? []).forEach(walk); })(plan);
      const probe = nodes.find((x) => x['Index Name'] !== undefined);
      assert.equal(probe?.['Index Name'], 'notifications_quote_told', `the check read notifications by ${JSON.stringify(nodes.map((x) => [x['Node Type'], x['Index Name']]))}`);
      for (const x of nodes) assert.equal(x['Rows Removed by Filter'] ?? 0, 0, 'the check examined notices the index should have kept it from');
      assert.equal(nodes.find((x) => x['Relation Name'] === 'notifications')?.['Actual Rows'], 0);
      // And on that inbox the door still tells: other projects' notices are not "already".
      assert.equal((await file('first', p, 800)).told, 1);
    } finally {
      await db.query("DELETE FROM notifications WHERE account_id = ANY($1) AND (type = 'newMessage' OR body = 'نص')", [[id.customer, id.stranger]]);
    }
  });
});

describe('a withdrawal tells the customer, every time, within a budget (application_withdraw)', () => {
  test('withdraw, re-file, withdraw: two notices, each naming the contractor', async () => {
    const p = await project();
    const { a } = await file('first', p, 2000);
    await withdraw('first', a);
    assert.deepEqual(await titled('customer', p, TAKEN), [{
      type: 'applicationUpdate', title: TAKEN, body: 'سحب مقاول أول عرضه على طلبك',
      target_type: 'request', target_id: p, actor_id: id.first, by_system: false,
    }]);
    await requote('first', a); await withdraw('first', a);
    assert.equal((await titled('customer', p, TAKEN)).length, 2, 'the second withdrawal was coalesced away');
    for (const who of ['first', 'stranger']) assert.deepEqual(await titled(who, p, TAKEN), [], `${who} was told`);
  });

  test('the budget: four an hour per quote — the fifth is refused by name, changes nothing and tells nobody', async () => {
    const p = await project();
    const { a } = await file('first', p, 750);
    for (let i = 1; i <= 4; i++) {
      await withdraw('first', a);
      await requote('first', a);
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
    assert.equal(installed.replace(BUDGET, '').replace(NOTICE, ''), body);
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
