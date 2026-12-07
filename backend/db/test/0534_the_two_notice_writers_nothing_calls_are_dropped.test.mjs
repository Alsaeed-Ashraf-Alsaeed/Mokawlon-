// منصة مقاولون — 0534 (offrw, MOD-CANCEL, MC-D): the two notice writers nothing calls, `quote_refiled_tells_customer(uuid, numeric)` and `quote_reoffered_tells_customer(uuid)`, are DROPPED.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The migration is found by its NAME SUFFIX, never by its number: the number is decided at landing.
//
//   A   both are gone: no function of either name in any schema (every overload), `to_regprocedure` answers NULL for each signature either ever had, and the control (a function that stays) is found by the same query.
//   B   a call of either, as the app role with a session (the way core's calls are made), answers «does not exist» (42883), not «permission denied»; the door that stays answers by its name.
//   C   nothing in the catalogue names either: no function body, view, trigger, policy, column default, constraint, index or comment; each kind searched is shown to have rows, so an empty answer is not an empty search.
//   D   the surviving writers keep their grants: the app role alone may execute each; the filing door still tells the customer, once for ever, read in the customer's inbox.
//   M   the migration's own text: two `DROP FUNCTION` statements with the exact signatures, no CASCADE, no IF EXISTS, nothing else.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const TAG = `p535-${process.pid}-`;
const GONE = ['quote_refiled_tells_customer', 'quote_reoffered_tells_customer'];
// Every signature either ever had: 0376's one-argument refile (dropped by 0501), 0501's two-argument one, 0489's re-offer.
const GONE_SIGS = ['quote_refiled_tells_customer(uuid)', 'quote_refiled_tells_customer(uuid,numeric)', 'quote_reoffered_tells_customer(uuid)'];
const NAMED = '(refiled|reoffered)_tells_customer';
let db, app;
const id = {};

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** `sql` as the app role signed in as `who`, in a transaction of its own (what the API's withActor gives a request). */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const refusal = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null, message: e.message }; } };
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM requests WHERE customer_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const who of ['customer', 'contractor']) {
    id[who] = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [TAG + who, who === 'contractor' ? 'مؤسسة البناء' : 'عميل'])).rows[0].id;
  }
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

describe('0534 A — both are gone', () => {
  test('no function of either name in any schema, and no signature either ever had resolves', async () => {
    const { rows } = await db.query('SELECT p.oid::regprocedure::text AS sig FROM pg_proc p WHERE p.proname = ANY($1) ORDER BY 1', [GONE]);
    assert.deepEqual(rows, [], 'a function of one of the two names is still there');
    for (const sig of GONE_SIGS) {
      assert.equal((await db.query('SELECT to_regprocedure($1)::text AS r', [sig])).rows[0].r, null, `${sig} still resolves`);
    }
  });

  test('control: the same two queries do find the door that stays', async () => {
    const { rows } = await db.query("SELECT p.oid::regprocedure::text AS sig FROM pg_proc p WHERE p.proname = ANY($1) ORDER BY 1", [['quote_filed_tells_customer']]);
    assert.deepEqual(rows.map((r) => r.sig), ['quote_filed_tells_customer(uuid)']);
    assert.equal((await db.query("SELECT to_regprocedure('quote_filed_tells_customer(uuid)')::text AS r")).rows[0].r, 'quote_filed_tells_customer(uuid)');
  });
});

describe('0534 B — a call fails because the function is not there', () => {
  test('either, as the app role signed in: 42883, with every argument list a build could still send', async () => {
    const q = '01890a5d-ac96-774b-bcce-b30209a00999';
    for (const sql of ['SELECT quote_reoffered_tells_customer($1)', 'SELECT quote_refiled_tells_customer($1)', 'SELECT quote_refiled_tells_customer($1, NULL)', 'SELECT quote_refiled_tells_customer($1, 150000)']) {
      const r = await refusal(() => asApp(id.contractor, sql, [q]));
      assert.equal(r?.code, '42883', `${sql}: ${r?.message ?? 'it was answered'}`);
    }
  });

  test('control: the door that stays is reached by the same call, and refuses a quote nobody has by its name', async () => {
    const r = await refusal(() => asApp(id.contractor, 'SELECT quote_filed_tells_customer($1)', ['01890a5d-ac96-774b-bcce-b30209a00999']));
    assert.deepEqual([r?.code, r?.constraint], ['23503', 'quote_is_yours']);
  });
});

describe('0534 C — nothing in the catalogue names either', () => {
  // One entry per kind of object that can name a function. `all` counts what the kind has (the control: an empty answer is
  // only an answer if the search had rows to read); `hits` is the text that names either function.
  const KINDS = {
    'function bodies': `SELECT p.oid::regprocedure::text AS what, p.prosrc AS t FROM pg_proc p WHERE p.pronamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)`,
    'views and materialised views': `SELECT c.oid::regclass::text AS what, pg_get_viewdef(c.oid) AS t FROM pg_class c WHERE c.relkind IN ('v', 'm') AND c.relnamespace NOT IN ('pg_catalog'::regnamespace, 'information_schema'::regnamespace)`,
    'triggers': `SELECT t.tgname AS what, pg_get_triggerdef(t.oid) AS t FROM pg_trigger t WHERE NOT t.tgisinternal`,
    'policies': `SELECT policyname AS what, coalesce(qual, '') || ' ' || coalesce(with_check, '') AS t FROM pg_policies`,
    'column defaults': `SELECT a.adrelid::regclass::text || '.' || a.adnum AS what, pg_get_expr(a.adbin, a.adrelid) AS t FROM pg_attrdef a`,
    'constraints': `SELECT c.conname AS what, pg_get_constraintdef(c.oid) AS t FROM pg_constraint c WHERE c.contype IN ('c', 'x')`,
    'indexes': `SELECT indexname AS what, indexdef AS t FROM pg_indexes WHERE schemaname = 'public'`,
    // No `pg_rules` kind: this schema has no rule (the probe read 0 rows), and a view's rule is its `pg_get_viewdef` above.
    'comments': `SELECT d.objoid || '/' || d.classoid || '/' || d.objsubid AS what, d.description AS t FROM pg_description d`,
  };
  for (const [kind, sql] of Object.entries(KINDS)) {
    test(`${kind}: none names either function, and the search read some`, async () => {
      const { rows } = await db.query(`SELECT what, t FROM (${sql}) s`);
      assert.ok(rows.length > 0, `the search over ${kind} read no row`);
      const hits = rows.filter((r) => new RegExp(NAMED).test(r.t ?? '')).map((r) => r.what);
      assert.deepEqual(hits, [], `${kind} that still name one of the two dropped functions`);
    });
  }

  test('nothing depends on either: pg_depend names no object of either name (there is none left to name)', async () => {
    const { rows } = await db.query(
      `SELECT d.classid::regclass::text AS cls, d.objid, d.refobjid FROM pg_depend d
        WHERE d.refclassid = 'pg_proc'::regclass AND d.refobjid IN (SELECT oid FROM pg_proc WHERE proname = ANY($1))`, [GONE]);
    assert.deepEqual(rows, []);
  });
});

describe('0534 D — the surviving writers stand as they were', () => {
  // Each: the app role alone may execute it (the same shape the dropped two had), by the signature the audit lists.
  const SURVIVORS = ['quote_filed_tells_customer(uuid)', 'application_withdraw(uuid)', 'request_withdraw_tells_applicants(uuid)', 'request_complete_tells_contractor(uuid)',
    'quote_price_lines_set(uuid,jsonb)', 'quote_stages_set(uuid,jsonb)', 'quote_terms_check(uuid,boolean,boolean,boolean)'];
  // `plan_close(uuid)` was an eighth, until 0544 dropped it with the payment plan (pathwalk D5b).
  test('the app role may execute each; the worker, the read-only role and everybody else may not', async () => {
    const { rows } = await db.query(
      `SELECT f, has_function_privilege('mokawlon_app', f, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', f, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', f, 'EXECUTE') AS ro, has_function_privilege('public', f, 'EXECUTE') AS anyone
         FROM unnest($1::text[]) AS f ORDER BY f`, [SURVIVORS]);
    assert.equal(rows.length, SURVIVORS.length, 'a survivor does not resolve');
    assert.deepEqual(rows.filter((r) => !(r.app && !r.worker && !r.ro && !r.anyone)).map((r) => r.f), []);
  });

  test('the first filing still tells the customer, once for ever, as production makes the call', async () => {
    const req = (await db.query(`INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
      VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [id.customer, `b-${process.pid}-535`])).rows[0].id;
    const q = (await db.query(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`, [req, id.contractor])).rows[0].id;
    const told = async () => (await db.query(`SELECT type::text, title, body, actor_id FROM notifications WHERE account_id = $1 AND target_id = $2 ORDER BY id`, [id.customer, req])).rows;
    assert.equal((await asApp(id.contractor, 'SELECT quote_filed_tells_customer($1) AS told', [q])).rows[0].told, 1);
    assert.deepEqual((await told()).map((r) => [r.type, r.title, r.actor_id]), [['serviceRequested', 'عرض جديد على طلبك', id.contractor]]);
    assert.equal((await asApp(id.contractor, 'SELECT quote_filed_tells_customer($1) AS told', [q])).rows[0].told, 0, 'a second filing was told again');
    assert.equal((await told()).length, 1);
  });
});

describe('0534 M — the migration drops exactly the two and nothing else', () => {
  test('two DROP FUNCTION statements, exact signatures, no CASCADE, no IF EXISTS, no other statement', () => {
    const dir = new URL('../migrations/', import.meta.url);
    const files = readdirSync(dir).filter((f) => f.endsWith('_the_two_notice_writers_nothing_calls_are_dropped.sql'));
    assert.equal(files.length, 1, `the migration is found by its name suffix: ${files.join(', ')}`);
    const sql = readFileSync(new URL(files[0], dir), 'utf8');
    const statements = sql.split('\n').filter((l) => !/^\s*--/.test(l) && l.trim() !== '').join('\n').split(';').map((s) => s.trim()).filter(Boolean);
    assert.deepEqual(statements.sort(), ['DROP FUNCTION quote_refiled_tells_customer(uuid, numeric)', 'DROP FUNCTION quote_reoffered_tells_customer(uuid)']);
    assert.doesNotMatch(statements.join(';'), /CASCADE|IF EXISTS/i);
  });
});
