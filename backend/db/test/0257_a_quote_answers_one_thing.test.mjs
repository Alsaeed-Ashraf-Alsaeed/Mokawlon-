// منصة مقاولون — 0257: the quote doors answer one thing, and every refusal has a name.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const CUSTOMER = '+966552180011';
const CONTRACTOR = '+966552180012';
const STRANGER = '+966552180013';

let db, app, customer, contractor, stranger;
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CUSTOMER, CONTRACTOR, STRANGER]]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`,
    [phone, name])).rows[0].id;
  customer = await mk(CUSTOMER, 'عميل');
  contractor = await mk(CONTRACTOR, 'مقاول');
  stranger = await mk(STRANGER, 'غريب');
  for (const who of [contractor, stranger]) {
    await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [who]);
  }
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [[customer, contractor, stranger]]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [[CUSTOMER, CONTRACTOR, STRANGER]]);
  await db?.end(); await app?.end();
});

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusalOf = async (who, sql, params = []) => {
  try { await asApp(who, sql, params); return { code: null, constraint: null }; }
  catch (e) { return { code: e.code, constraint: e.constraint ?? null }; }
};
let n = 0;
const project = async (status = 'open') => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
   VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه', $3::request_status, now(), now())
   RETURNING id`, [customer, `مشروع-q-${++n}-${Date.now()}`, status])).rows[0].id;
const quote = async (who, requestId) => (await asApp(who,
  `INSERT INTO applications (request_id, contractor_id, message, price)
   VALUES ($1, app_account_id(), 'عرض سعر', 15000) RETURNING id`, [requestId])).rows[0].id;
const statusOf = async (id) => (await db.query(
  'SELECT status::text AS s FROM applications WHERE id = $1', [id])).rows[0].s;

describe('0257 the oracle, on both doors this batch uses', () => {
  test('exists-but-not-mine and does-not-exist are ONE answer', async () => {
    const p = await project();
    const theirs = await quote(contractor, p);
    // CONTROL: the quote really exists and belongs to somebody else — without it, "both
    // answered the same" is also what two missing rows produce.
    assert.equal(await statusOf(theirs), 'pending');

    for (const door of ['application_withdraw', 'application_requote']) {
      const exists = await refusalOf(stranger, `SELECT ${door}($1)`, [theirs]);
      const missing = await refusalOf(stranger, `SELECT ${door}($1)`,
        ['01890a5d-ac96-774b-bcce-b30209a00999']);
      assert.deepEqual(exists, missing, `${door} tells a stranger which quote ids are real`);
      assert.equal(exists.code, '23503', door);
      assert.equal(exists.constraint, 'quote_is_yours', door);
    }
    assert.equal(await statusOf(theirs), 'pending', 'a stranger changed somebody else\'s quote');
  });

  test('every refusal carries a NAME, and none is a real constraint', async () => {
    const p = await project();
    const mine = await quote(contractor, p);
    // withdraw: only an undecided quote
    await asApp(contractor, 'SELECT application_withdraw($1)', [mine]);
    const twice = await refusalOf(contractor, 'SELECT application_withdraw($1)', [mine]);
    assert.deepEqual([twice.code, twice.constraint], ['23514', 'quote_undecided']);
    // requote: a pending quote is not refilable
    const p2 = await project();
    const fresh = await quote(contractor, p2);
    const notRefilable = await refusalOf(contractor, 'SELECT application_requote($1)', [fresh]);
    assert.deepEqual([notRefilable.code, notRefilable.constraint], ['23514', 'quote_refilable']);
    // requote (0510): a withdrawn quote stays closed, and a refused one too. Each is answered by its own name, about the
    // quote, even on a closed project (0510 no longer reads the project), and nothing moves.
    await db.query(`UPDATE requests SET status = 'closed' WHERE id = $1`, [p]);
    const withdrawn = await refusalOf(contractor, 'SELECT application_requote($1)', [mine]);
    assert.deepEqual([withdrawn.code, withdrawn.constraint], ['23514', 'quote_withdrawn']);
    assert.equal(await statusOf(mine), 'withdrawn');
    await asApp(customer, `SELECT application_decide($1, 'rejected')`, [fresh]);
    await db.query(`UPDATE requests SET status = 'closed' WHERE id = $1`, [p2]);
    const refused = await refusalOf(contractor, 'SELECT application_requote($1)', [fresh]);
    assert.deepEqual([refused.code, refused.constraint], ['23514', 'quote_refused']);
    assert.equal(await statusOf(fresh), 'rejected');
    // and a NULL id
    const nul = await refusalOf(contractor, 'SELECT application_withdraw(NULL)');
    assert.deepEqual([nul.code, nul.constraint], ['22023', 'quote_id_required']);

    for (const name of ['quote_is_yours', 'quote_id_required', 'quote_undecided',
                        'quote_refilable', 'project_open', 'quote_withdrawn', 'quote_refused']) {
      assert.equal(Number((await db.query(
        'SELECT count(*) FROM pg_constraint WHERE conname = $1', [name])).rows[0].count), 0,
        `a real constraint called ${name} now exists and would collide with the raise`);
    }
  });

  test('EVERY raise in both doors is named — the set core switches on is closed', async () => {
    const { rows } = await db.query(
      `SELECT proname,
              count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises,
              count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(
                regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE proname IN ('application_withdraw', 'application_requote')
        GROUP BY proname ORDER BY proname`);
    assert.equal(rows.length, 2, 'a door is missing, so this passes over nothing');
    for (const r of rows) {
      assert.ok(Number(r.raises) >= 4, `${r.proname} raises ${r.raises}; the query is wrong`);
      assert.equal(Number(r.raises), Number(r.named),
        `${r.proname} has ${Number(r.raises) - Number(r.named)} unnamed raise(s), which reach `
        + 'core\'s `default: throw` and become a 500');
    }
  });

  test('these two doors answer the application, and nobody else', async () => {
    // WHAT THIS CAUGHT: 0257's first draft restated the grant as
    // `TO mokawlon_app, mokawlon_worker`, copying a spelling from a worker-facing migration.
    // It changed no privilege — the worker could already execute them — but it said the
    // worker is an intended caller of a door that answers a contractor about their own
    // quote, and `app_account_id()` says the opposite in its own comment.
    const { rows } = await db.query(
      `SELECT proname,
              has_function_privilege('mokawlon_app', oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_worker', oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', oid, 'EXECUTE') AS ro,
              coalesce(array_to_string(proacl, ' '), '') LIKE '%=X/%' AS has_acl
         FROM pg_proc WHERE proname IN ('application_withdraw', 'application_requote')
        ORDER BY proname`);
    assert.equal(rows.length, 2, 'a door is missing, so this passes over nothing');
    for (const r of rows) {
      assert.ok(r.app, `${r.proname}: the API cannot execute it, so nothing can`);
      assert.ok(!r.worker, `${r.proname} is executable by the worker. It derives its caller `
        + 'from app_account_id(), which is NULL for the worker by design — so this grant '
        + 'promises a caller the body will always refuse.');
      assert.ok(!r.ro, `${r.proname} is executable by the analytics role`);
    }

    // THE CONTROL, and the reason this test is narrow: the assertion above is not the
    // general rule, because the general rule does not hold yet. `ALTER DEFAULT PRIVILEGES`
    // grants EXECUTE on every new function to the app AND the worker, and the event trigger
    // that takes the blanket grant back on a definer names PUBLIC, mokawlon_ro and
    // mokawlon_app — never the worker. So most definers ARE worker-executable, and a test
    // written as "no definer is" would be red on arrival. The number is asserted as a RANGE
    // so it records the state without failing every time a migration adds a door: if it
    // ever reaches zero the population is fixed and this comment is the thing to delete.
    const { rows: [pop] } = await db.query(
      `SELECT count(*) FILTER (WHERE has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE'))
                AS worker_can, count(*) AS total
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prosecdef
          AND p.prorettype <> 'trigger'::regtype`);
    assert.ok(Number(pop.worker_can) > 0 && Number(pop.worker_can) < Number(pop.total),
      `the worker executes ${pop.worker_can} of ${pop.total} definers. Neither 0 nor all of `
      + 'them is what this test was written against — re-measure before trusting the two '
      + 'assertions above, which assume the wide default is still there.');
  });

  test('application_decide is named too, since 0259 built D16', async () => {
    // 0257 left this door alone on purpose and asserted it was still UNNAMED, so the decision
    // was visible and the batch that built D16 would find it red. That batch is 0259; this
    // is the assertion flipped, with the same query, so the flip is a one-line diff.
    const { rows: [d] } = await db.query(
      `SELECT count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises,
              count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(
                regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE proname = 'application_decide'`);
    assert.ok(Number(d.raises) >= 5, 'application_decide raises fewer than 5; the query is stale');
    assert.equal(Number(d.named), Number(d.raises),
      `application_decide has ${Number(d.raises) - Number(d.named)} unnamed raise(s) — each reaches `
      + 'core\'s `default: throw` and becomes a 500');
  });
});
