// منصة مقاولون — 0316: a project's description is public (the owner, 29 September 2026, reversing
// AM, which 0305 built). `request_board` gives the description, its search words and every answer to
// every reader: a guest, a signed-in customer browsing, a contractor, the project's own customer, and
// the reporting login. 0305's two gate functions are gone.
//
// Every read here is made AS THE ROLE THAT READS IT IN PRODUCTION (the app login, the reporting
// login), connected as that role and asserted to be it: the view runs as its caller, and a test that
// connected as the owner would see everything whatever the view did.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { owner: '+966552160025', browser: '+966552160026', contractor: '+966552160027' };
const DETAILS = 'ترميم مطبخ كامل مع تغيير البلاط والخزائن — للتواصل واتساب';
let db, app, ro, cityId, projectType;
const id = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await ro.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await ro.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_ro');
  await cleanup();
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, `حساب ${who}`])).rows[0].id;
  }
  await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
  projectType = (await db.query('SELECT key FROM project_types ORDER BY key LIMIT 1')).rows[0].key;
});
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await ro?.end(); });

/** One statement on the app login, as `who` (an account id) or as nobody. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    if (who) await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

/** An open project of the owner's, with these answers. */
const project = async (specs = {}) => (await db.query(
  `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, project_type_key, specs)
   VALUES ($1, $2, $3, 'open', $4, now(), $5, $6::jsonb) RETURNING id`,
  [id.owner, `brief-${process.pid}-${++seq}`, DETAILS, cityId, projectType, JSON.stringify(specs)])).rows[0].id;

const board = (who, p) => asApp(who,
  'SELECT details, search IS NOT NULL AS has_search, specs FROM request_board WHERE id = $1', [p]).then((r) => r[0]);

// A text answer, a number, a choice and a key the catalogue does not declare — read from the
// catalogue by KIND so the fixture follows it, and each asserted to exist so a catalogue that lost
// a kind fails here instead of passing with nothing to test.
async function answers() {
  const one = async (kind) => {
    const r = (await db.query(
      `SELECT key, options FROM spec_fields WHERE catalogue = 'project' AND kind = $1
          AND key NOT IN (SELECT key FROM spec_fields WHERE catalogue = 'project' AND kind <> $1)
        ORDER BY key LIMIT 1`, [kind])).rows[0];
    assert.ok(r, `the project catalogue has no ${kind} question to test with`);
    return r;
  };
  const text = await one('text'); const int = await one('integer'); const choice = await one('choice');
  return {
    text: text.key, int: int.key, choice: choice.key,
    specs: { [text.key]: 'اتصل على الرقم قبل الوصول', [int.key]: 3, [choice.key]: choice.options[0], undeclaredKey: 'حر' },
  };
}

describe('0316 a project\'s description is public', () => {
  test('EVERY READER reads the description, its search words and every answer, whole — a guest, a customer browsing, a contractor and the project\'s own customer', async () => {
    const a = await answers();
    const p = await project(a.specs);
    for (const who of [null, 'browser', 'contractor', 'owner']) {
      const r = await board(who && id[who], p);
      assert.equal(r.details, DETAILS, `${who ?? 'a guest'}: the description`);
      assert.equal(r.has_search, true, `${who ?? 'a guest'}: the search words`);
      // The view hands the answers on as stored; core's catalogue filter (`filterRequestSpecs`)
      // is what drops a key the catalogue does not declare, for every reader alike.
      assert.deepEqual(r.specs, a.specs, `${who ?? 'a guest'}: the answers`);
    }
  });

  test('the answer is the same whoever asks: one row, read by each in turn, gives one description', async () => {
    // 0305's control, inverted: it showed the gate changing with the caller; this shows nothing does.
    const p = await project();
    const seen = [];
    for (const who of [null, 'contractor', null, 'owner', 'browser']) seen.push((await board(who && id[who], p)).details);
    assert.deepEqual(seen, [DETAILS, DETAILS, DETAILS, DETAILS, DETAILS]);
  });

  test('a contractor who loses the profile still reads it — the description no longer asks who is reading', async () => {
    const p = await project();
    await db.query('DELETE FROM contractor_profiles WHERE account_id = $1', [id.contractor]);
    try {
      assert.equal((await board(id.contractor, p)).details, DETAILS);
    } finally {
      await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
    }
  });

  test('THE REPORTING LOGIN reads the view as everyone does', async () => {
    const a = await answers();
    const p = await project(a.specs);
    const r = (await ro.query('SELECT details, search IS NOT NULL AS has_search, specs FROM request_board WHERE id = $1', [p])).rows[0];
    assert.ok(r, 'the reporting login could not see the open project through the view at all');
    assert.equal(r.details, DETAILS);
    assert.equal(r.has_search, true);
    assert.deepEqual(r.specs, a.specs);
  });

  test('THE GATE IS GONE: its two functions do not exist, and the view still runs as its caller', async () => {
    const { rows: gone } = await db.query(
      `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname IN ('request_details_visible', 'request_specs_without_text')`);
    assert.deepEqual(gone, []);
    // The control that the query can find a function by name at all.
    assert.equal((await db.query(
      "SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'can_review'")).rows[0].n, 1);
    const v = (await db.query("SELECT reloptions FROM pg_class WHERE relname = 'request_board'")).rows[0];
    assert.deepEqual(v.reloptions, ['security_invoker=true'], 'the replace dropped security_invoker: the view now runs as its owner');
  });
});
