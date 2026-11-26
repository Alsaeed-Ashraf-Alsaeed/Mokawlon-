// منصة مقاولون — 0301: a project's flips have a budget (H4j). Four an hour and twelve a day per
// project; every flip that happens is still told; the same state again is free; the ETL is exempt;
// and the door's body is 0264's with exactly one block inserted.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { customer: '+966552160013', pending: '+966552160014', hired: '+966552160015', stranger: '+966552160016' };
let db, app, cityId;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, who === 'customer' ? 'سالم العتيبي' : `مقاول ${who}`])).rows[0].id;
    if (['pending', 'hired'].includes(who)) await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id[who]]);
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query("DELETE FROM rate_limits WHERE scope = 'request_flip' AND key IN (SELECT id::text FROM requests WHERE customer_id IN (SELECT id FROM accounts WHERE phone = ANY($1)))", [Object.values(PH)]);
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); });

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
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
const flip = async (p, open) => (await asApp(id.customer, 'SELECT request_set_open($1, $2) AS s', [p, open])).rows[0].s;

/** An open project of the customer's with a pending quote and the hire on it. */
const project = async () => {
  const p = (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at)
     VALUES ($1, $2, 'بناء ملحق خارجي من غرفتين ودورة مياه في حي النرجس', 'open', $3, now()) RETURNING id`,
    [id.customer, `flip-${process.pid}-${++seq}`, cityId])).rows[0].id;
  for (const [who, st] of [['pending', 'pending'], ['hired', 'approved']]) {
    await asEtl(
      `INSERT INTO applications (request_id, contractor_id, message, price, status, decided_at)
       VALUES ($1, $2, 'عرض', 1000, $3::application_status, CASE WHEN $3 = 'approved' THEN now() END)`,
      [p, id[who], st]);
  }
  return p;
};
const told = async (p) => Number((await db.query(
  "SELECT count(*) AS n FROM notifications WHERE target_id = $1 AND type = 'requestUpdate' AND title IN ('تم إغلاق الطلب', 'تم إعادة فتح الطلب')",
  [p])).rows[0].n);
const status = async (p) => (await db.query('SELECT status::text AS s FROM requests WHERE id = $1', [p])).rows[0].s;

describe('0301 a project\'s flips have a budget', () => {
  test('four flips in the hour, each told to both applicants; the fifth is refused by name, changes nothing and tells nobody', async () => {
    const p = await project();
    for (const open of [false, true, false, true]) assert.equal(await flip(p, open), open ? 'open' : 'closed');
    assert.equal(await told(p), 8, 'every flip that happens is told — two applicants, four flips');
    assert.deepEqual(await refusalOf(() => flip(p, false)), { code: '54000', constraint: 'toggle_limit' });
    assert.equal(await status(p), 'open', 'a refused flip changed the project');
    assert.equal(await told(p), 8, 'a refused flip told somebody');
  });

  test('the same state again is free: it spends nothing, so the budget is for flips that happen', async () => {
    const p = await project();
    for (let i = 0; i < 6; i++) assert.equal(await flip(p, true), 'open', 'an open project asked to open');
    assert.equal(await told(p), 0);
    for (const open of [false, true, false, true]) await flip(p, open);
    assert.equal(await told(p), 8, 'the no-ops spent the budget the real flips needed');
  });

  test('the hour resets; the day does not — twelve a day, whatever the windows', async () => {
    const p = await project();
    for (const open of [false, true, false, true]) await flip(p, open);
    const back = (mins) => db.query(
      "UPDATE rate_limits SET window_start = now() - make_interval(mins => $2) WHERE scope = 'request_flip' AND key = $1", [String(p), mins]);
    await back(61);
    assert.equal(await flip(p, false), 'closed', 'a new hour did not open a new window');
    // Eleven spent today with the window open again: the twelfth passes, the thirteenth is the day's.
    await db.query("UPDATE rate_limits SET window_count = 0, day_count = 11 WHERE scope = 'request_flip' AND key = $1", [String(p)]);
    assert.equal(await flip(p, true), 'open');
    await back(61);
    assert.deepEqual(await refusalOf(() => flip(p, false)), { code: '54000', constraint: 'toggle_limit' }, 'the day\'s twelve were exceeded');
  });

  test('the ETL\'s load is not a customer flipping: it spends nothing and tells nobody', async () => {
    const p = await project();
    for (let i = 0; i < 8; i++) {
      await asEtl('SELECT request_set_open($1, $2)', [p, i % 2 === 0 ? false : true]);
    }
    assert.equal(await told(p), 0);
    assert.equal(Number((await db.query("SELECT count(*) AS n FROM rate_limits WHERE scope = 'request_flip' AND key = $1", [String(p)])).rows[0].n), 0);
  });
});

describe('0301 the door itself', () => {
  test('THE BODY IS 0264\'S, TRANSFORMED: strip the one block 0301 inserts and what is left is 0264\'s text', async () => {
    const between = (sql) => {
      const m = sql.match(/CREATE OR REPLACE FUNCTION request_set_open\(p_id uuid, p_open boolean\)\nRETURNS request_status LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS \$\$([\s\S]*?)\$\$;/);
      assert.ok(m, 'the door was not found in a migration file');
      return m[1];
    };
    const original = between(readFileSync(join(MIGRATIONS, '0264_a_project_is_reviewed_and_announced.sql'), 'utf8'));
    const mine = between(readFileSync(join(MIGRATIONS, '0301_a_projects_flips_have_a_budget.sql'), 'utf8'));
    const installedNow = (await db.query("SELECT prosrc FROM pg_proc WHERE oid = 'request_set_open(uuid,boolean)'::regprocedure")).rows[0].prosrc;
    // 0521 (offrw B7) restates the door three ways: the customer is named by his first name through notice_first_name, a closing ends a live visit (one declaration, one statement, a clause in the
    // notice), and the four notice bodies have no verb for a name. Each is put back here to the text 0469 left, so what remains is compared with 0301's, 0390's and 0469's as before.
    const ONE_0521 = /  -- 0521 \(Q12, the owner: first name on every project and offer notice\)[\s\S]*?ELSE '' END END,\n/g;
    assert.equal((installedNow.match(ONE_0521) ?? []).length, 1, 'the 0521 name and visit block is not in the installed door');
    const now = installedNow
      .replace("my_name text; ended_ uuid[] := '{}';", 'my_name text;')
      .replace(ONE_0521, `  SELECT coalesce(nullif(btrim(name), ''), 'أحد العملاء') INTO my_name FROM accounts WHERE id = me;
  INSERT INTO notifications (account_id, type, title, body, target_type, target_id, actor_id, by_system)
  SELECT o.contractor_id, 'requestUpdate',
         CASE WHEN p_open THEN 'تم إعادة فتح الطلب' ELSE 'تم إغلاق الطلب' END,
         CASE WHEN p_open THEN 'أعاد ' || my_name || ' فتح الطلب الذي قدّمت عليه'
                          ELSE 'أغلق ' || my_name || ' الطلب الذي قدّمت عليه' END,
`)
      .replace(`         CASE WHEN p_open THEN 'تمت إعادة فتح الطلب الذي دُعيت إليه من قبل ' || my_name
                          ELSE 'تم إغلاق الطلب الذي دُعيت إليه من قبل ' || my_name END,`, `         CASE WHEN p_open THEN 'أعاد ' || my_name || ' فتح الطلب الذي دُعيت إليه'
                          ELSE 'أغلق ' || my_name || ' الطلب الذي دُعيت إليه' END,`);
    // 0469 (the owner, 16 Nov 2026: «tell everyone about everything») inserts one block after the holders' notice: each contractor
    // invited to quote who never did is told of the flip too. Taken out, what is left is 0390's door, so 0469 changed nothing else.
    const at469 = now.indexOf('-- And every contractor invited to quote who never did (0469)');
    const b469 = now.slice(at469, now.indexOf('RETURN next_;', at469));
    assert.ok(at469 > 0 && b469.includes('FROM request_invitations i') && b469.length < 900, '0469\'s block was not isolated');
    const installed = now.replace(b469, '');
    // 0390 (item 14) inserts one block more, before the budget: a cancelled project is not reopened. Taken out, what is
    // left is 0301's door, so 0390 changed nothing else.
    const b390 = installed.slice(installed.indexOf('  -- A CANCELLED PROJECT STAYS CLOSED'), installed.indexOf('  next_ := CASE'));
    assert.ok(b390.startsWith('  -- A CANCELLED') && b390.includes("CONSTRAINT = 'request_cancelled'") && b390.length < 700,
      '0390\'s block was not isolated');
    assert.equal(installed.replace(b390, ''), mine, 'the installed door is not 0301\'s with 0390\'s block');
    const block = mine.slice(mine.indexOf('  -- THE FLIP BUDGET'), mine.indexOf('  UPDATE requests SET status = next_'));
    assert.ok(block.includes("CONSTRAINT = 'toggle_limit'") && block.length < 900, 'the inserted block was not isolated');
    assert.equal(mine.replace(block, ''), original, 'removing the budget does not give back 0264 — the restatement changed something else');
  });

  test('every refusal is named, toggle_limit collides with no real constraint, and the door is still the app\'s alone', async () => {
    const { rows: [r] } = await db.query(
      `SELECT count(*) FILTER (WHERE line LIKE '%RAISE EXCEPTION%') AS raises, count(*) FILTER (WHERE line LIKE '%CONSTRAINT = %') AS named
         FROM pg_proc, regexp_split_to_table(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), chr(10)) AS line
        WHERE oid = 'request_set_open(uuid,boolean)'::regprocedure`);
    assert.equal(Number(r.named), Number(r.raises));
    assert.equal(Number((await db.query("SELECT count(*) FROM pg_constraint WHERE conname = 'toggle_limit'")).rows[0].count), 0);
    const g = (await db.query(`SELECT has_function_privilege('mokawlon_app', 'request_set_open(uuid,boolean)', 'EXECUTE') AS app,
      has_function_privilege('mokawlon_worker', 'request_set_open(uuid,boolean)', 'EXECUTE') AS worker,
      has_function_privilege('mokawlon_ro', 'request_set_open(uuid,boolean)', 'EXECUTE') AS ro`)).rows[0];
    assert.deepEqual(g, { app: true, worker: false, ro: false }, 'the replace lost or widened the grants');
  });
});
