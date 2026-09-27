// منصة مقاولون — 0305: a project's description is for contractors (H5-0a, the owner's answer AM).
// `request_board` gives the description, its search words and the free-text answers to the project's
// own customer and to contractors; everybody else — a guest, a signed-in customer browsing, the
// reporting login — reads NULL for the first two and only the declared, non-text answers.
//
// Every read here is made AS THE ROLE THAT READS IT IN PRODUCTION (the app login, the reporting
// login), connected as that role and asserted to be it, because a view that decides by the caller
// decides nothing when the test connects as the owner.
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

describe('0305 a project\'s description is for contractors', () => {
  test('A GUEST reads no description, no search words, and only the declared non-text answers', async () => {
    const a = await answers();
    const p = await project(a.specs);
    const r = await board(null, p);
    assert.equal(r.details, null);
    assert.equal(r.has_search, false);
    assert.deepEqual(r.specs, { [a.int]: 3, [a.choice]: a.specs[a.choice] },
      'the text answer or the undeclared key reached a guest');
  });

  test('A SIGNED-IN CUSTOMER browsing somebody else\'s project reads what a guest reads', async () => {
    const a = await answers();
    const p = await project(a.specs);
    const r = await board(id.browser, p);
    assert.equal(r.details, null);
    assert.equal(r.has_search, false);
    assert.deepEqual(Object.keys(r.specs).sort(), [a.int, a.choice].sort());
  });

  test('A CONTRACTOR and THE PROJECT\'S OWN CUSTOMER read all of it, the answers whole', async () => {
    const a = await answers();
    const p = await project(a.specs);
    for (const who of ['contractor', 'owner']) {
      const r = await board(id[who], p);
      assert.equal(r.details, DETAILS, who);
      assert.equal(r.has_search, true, who);
      assert.deepEqual(r.specs, a.specs, who);
    }
  });

  test('the gate is the CALLER, not the row: the same row, read by each in turn, changes with who asks', async () => {
    // The control that the reads above measured the gate and not the fixture: one row, three callers,
    // in both orders — a caching or a row-level mistake would give one answer to all three.
    const p = await project();
    const seen = [];
    for (const who of [null, 'contractor', null, 'owner', 'browser']) seen.push((await board(who && id[who], p)).details);
    assert.deepEqual(seen, [null, DETAILS, null, DETAILS, null]);
  });

  test('a contractor ACCOUNT, not a contractor-shaped name: the row is what counts, and removing it takes the description away', async () => {
    const p = await project();
    await db.query('DELETE FROM contractor_profiles WHERE account_id = $1', [id.contractor]);
    try {
      assert.equal((await board(id.contractor, p)).details, null);
    } finally {
      await db.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id.contractor]);
    }
    assert.equal((await board(id.contractor, p)).details, DETAILS);
  });

  test('the question is answered TRUE or FALSE, never NULL — so a caller who writes `NOT request_details_visible(…)` is not handed a third answer', async () => {
    // The first clause (`app_account_id() IS NOT NULL`) is what makes nobody's answer `false`:
    // without it, `customer = NULL` is NULL and the whole answer is NULL — which a CASE treats as
    // "no", and a `WHERE NOT …` treats as "no" too, silently inverting a filter that meant "yes".
    const ask = async (who) => (await asApp(who, 'SELECT request_details_visible($1) AS v', [id.owner]))[0].v;
    assert.equal(await ask(null), false);
    assert.equal(await ask(id.browser), false);
    assert.equal(await ask(id.contractor), true);
    assert.equal(await ask(id.owner), true);
  });

  test('THE REPORTING LOGIN can read the view (the functions are its to call) and reads it as a guest — its own read of `requests` is untouched', async () => {
    const a = await answers();
    const p = await project(a.specs);
    const r = (await ro.query('SELECT details, search IS NOT NULL AS has_search, specs FROM request_board WHERE id = $1', [p])).rows[0];
    assert.ok(r, 'the reporting login could not see the open project through the view at all');
    assert.equal(r.details, null);
    assert.equal(r.has_search, false);
    assert.deepEqual(Object.keys(r.specs).sort(), [a.int, a.choice].sort());
    assert.equal((await ro.query('SELECT details FROM requests WHERE id = $1', [p])).rows[0]?.details, DETAILS,
      'the header says the reporting login is not narrowed by this');
  });

  test('THE WHOLE CATALOGUE: every declared non-text key survives the narrowing, and no text key and no undeclared key does', async () => {
    // Over the SET, not the three keys above: all 93 project keys at once, through the function the
    // view calls (the column's own CHECK caps a stored object at 50 keys, the function has no cap).
    // The six text keys are NAMED, so a catalogue that gains or loses a free-text question fails
    // here and is looked at, rather than being absorbed by a count read from the same catalogue.
    const TEXT = ['accessNotes', 'buildingType', 'fromCity', 'hardDeadline', 'poolSize', 'toCity'];
    const keys = (await db.query(
      "SELECT DISTINCT key FROM spec_fields WHERE catalogue = 'project' ORDER BY key")).rows.map((r) => r.key);
    assert.equal(keys.length, 93,
      'the project catalogue changed size. For each new key ask whether its values are BOUNDED: its kind '
      + 'must be one request_specs_without_text keeps (0306: integer, decimal, boolean, choice, multiChoice) '
      + 'or it is withheld — a new free-text key joins the six named below, and a new KIND is withheld until '
      + 'somebody decides it is bounded and adds it there');
    const kinds = (await db.query(
      "SELECT DISTINCT kind FROM spec_fields WHERE catalogue = 'project' ORDER BY kind")).rows.map((r) => r.kind);
    assert.deepEqual(kinds, ['boolean', 'choice', 'decimal', 'integer', 'multiChoice', 'text'],
      'the project catalogue has a kind nobody has judged: it is withheld (0306) until it is named in the narrowing');
    const textKeys = (await db.query(
      "SELECT DISTINCT key FROM spec_fields WHERE catalogue = 'project' AND kind = 'text' ORDER BY key")).rows.map((r) => r.key);
    assert.deepEqual(textKeys, TEXT);
    const all = Object.fromEntries([...keys, 'notInTheCatalogue'].map((k) => [k, `v-${k}`]));
    const got = (await asApp(null, 'SELECT request_specs_without_text($1::jsonb) AS s', [JSON.stringify(all)]))[0].s;
    assert.deepEqual(Object.keys(got).sort(), keys.filter((k) => !TEXT.includes(k)).sort());
    assert.equal(Object.keys(got).length, 87);
    // The values pass through as they were: the narrowing drops keys, it never rewrites an answer.
    for (const [k, v] of Object.entries(got)) assert.equal(v, all[k]);
    // Anything but an object is an empty answer, never an error.
    for (const odd of ['[1,2]', '"x"', 'null', '3']) {
      assert.deepEqual((await asApp(null, 'SELECT request_specs_without_text($1::jsonb) AS s', [odd]))[0].s, {}, odd);
    }
  });

  test('the catalogue: the view still runs as its caller, and the two functions are invoker, STABLE, path-pinned and nobody\'s but the three logins\'', async () => {
    const v = (await db.query("SELECT reloptions FROM pg_class WHERE relname = 'request_board'")).rows[0];
    assert.deepEqual(v.reloptions, ['security_invoker=true']);
    const fns = (await db.query(
      `SELECT p.proname, p.prosecdef, p.provolatile, p.proconfig,
              has_function_privilege('public', p.oid, 'EXECUTE') AS pub,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro,
              has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname IN ('request_details_visible', 'request_specs_without_text')
        ORDER BY p.proname`)).rows;
    assert.deepEqual(fns, ['request_details_visible', 'request_specs_without_text'].map((proname) => ({
      proname, prosecdef: false, provolatile: 's', proconfig: ['search_path=public'],
      pub: false, app: true, ro: true, worker: true,
    })));
  });
});
