// منصة مقاولون — 0318: a project shows its poster's first name, and nothing else of them (the owner,
// 29 September 2026).
//
// The first word of the account name — two when it begins «عبد» or «أبو» — and only when it is made of
// letters; anything else is ''. Stored on the project by trigger, kept when the account is renamed,
// derived again whatever is written into it, and read by every reader of the board's two views. Every
// read is made AS THE ROLE THAT READS IT, connected as that role and asserted to be it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
// Declared in backend/etl/fixtures/known-numbers.txt, and used by no other test.
const PH = { sara: '+966552160300', other: '+966552160301', browser: '+966552160302' };
// A surname nobody else's fixture carries, so the raw rows can be searched for it.
const SURNAME = 'MARKERSURNAME';
let db, app, ro, cityId;
const id = {};
const project = {};
let seq = 0;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  ro = new pg.Client({ connectionString: RO_URL });
  await db.connect(); await app.connect(); await ro.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await ro.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_ro');
  await cleanup();
  const names = { sara: `سارة ${SURNAME}`, other: 'نورة القحطاني', browser: 'متصفح' };
  for (const [who, phone] of Object.entries(PH)) {
    id[who] = (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
      [phone, names[who]])).rows[0].id;
  }
  cityId = (await db.query('SELECT id FROM cities WHERE NOT is_region ORDER BY id LIMIT 1')).rows[0].id;
  project.open = await make(id.sara, 'open');
  project.closed = await make(id.sara, 'closed');
  project.others = await make(id.other, 'open');
});

async function make(customer, status) {
  return etl(async () => (await db.query(
    `INSERT INTO requests (customer_id, slug, details, status, city_id, published_at, reviewed_at)
     VALUES ($1, $2, 'مشروع للاختبار', $3::request_status, $4, now(), now()) RETURNING id`,
    [customer, `poster-${process.pid}-${++seq}`, status, cityId])).rows[0].id);
}

async function etl(work) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const out = await work(); await db.query('COMMIT'); return out;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() { await etl(() => db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)])); }
after(async () => { if (db) await cleanup(); await db?.end(); await app?.end(); await ro?.end(); });

const firstNames = async () => Object.fromEntries((await db.query(
  'SELECT id, poster_first_name AS f FROM requests WHERE id = ANY($1::uuid[])', [Object.values(project)])).rows
  .map((r) => [Object.keys(project).find((k) => project[k] === r.id), r.f]));
/** One statement on the app login, as `who` (an account id) or as nobody. */
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    if (who) await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r.rows;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};

describe('0318 a project shows its poster\'s first name', () => {
  test('THE RULE: the first word, two when it begins «عبد» or «أبو», no family name joined by a hyphen, and only letters — a phone, an address, a digit or a symbol publishes nothing', async () => {
    const CASES = [
      ['محمد بن سعد', 'محمد'], ['  أحمد  العتيبي ', 'أحمد'], [`سارة ${SURNAME}`, 'سارة'],
      ['عبد الله الشهري', 'عبد الله'], ['أبو محمد', 'أبو محمد'], ['عبدالرحمن', 'عبدالرحمن'],
      ['José María', 'José'], ["O'Brien Sean", "O'Brien"], ['Al-Sayed Omar', 'Al-Sayed'],
      ['مُحَمَّد', 'مُحَمَّد'], ['گلناز', 'گلناز'], ['نورة\tالقحطاني', 'نورة'],
      ['مـحـمـد العتيبي', 'مـحـمـد'],
      // A family name joined by a hyphen stays out (rev, OC-4): an Arabic-script name splits on it, a
      // Latin one is cut at a hyphen or an apostrophe before Al or El; a hyphenated given name is kept.
      ['Ahmed-AlQahtani Saud', 'Ahmed'], ['محمد-القحطاني', 'محمد'], ['عبد-الله-الشهري', 'عبد الله'],
      ['Jean-Luc Picard', 'Jean-Luc'], ['Ahmed-el-Sayed', 'Ahmed'], ["Ahmed'Al-Ghamdi", 'Ahmed'],
      ['Abdel-Rahman Ali', 'Abdel-Rahman'], ['نور-الهدى', 'نور'],
      // A name with an Arabic letter in it splits on the hyphen wherever the letter stands; a Latin
      // family name joined otherwise cannot be told from a hyphenated given name, and shows (recorded).
      ['Ali-القحطاني', 'Ali'], ['Ahmed-Hassan', 'Ahmed-Hassan'],
      // Direction marks and a no-break space are not part of a name, and iOS's typographic apostrophe
      // is an apostrophe; Latin Extended-A is letters, and a name is read composed (NFC): a decomposed
      // accent is the Latin-1 letter, and Arabic marks come in canonical order, which draws the same.
      ['\u200Fمحمد القحطاني', 'محمد'], ['محمد\u00A0القحطاني', 'محمد'], ['\u200E\u061CNoura', 'Noura'],
      ['Ağa Yılmaz', 'Ağa'], ['Jose\u0301 María', 'Jos\u00E9'], ['O\u2019Brien Sean', "O'Brien"],
      ['م\u0651\u064Eحمد', 'م\u064E\u0651حمد'],
      // At most three Arabic marks after a letter — a vowel, a shadda and a dagger alif — so a stack
      // cannot print a tall glyph across a card; no Latin combining mark is a letter (rev, OC-4 fix).
      ['عبد الل\u0651\u0670ه', 'عبد الل\u0651\u0670ه'], ['م\u064E\u0651\u0670حمد', 'م\u064E\u0651\u0670حمد'],
      ['م\u064E\u0651\u0670\u0670حمد', ''], ['م\u064E\u0651\u064E\u0651\u064E\u0651\u064E\u0651', ''],
      ['A\u0301\u0302\u0303\u0304\u0305\u0306\u0307\u0308\u0309\u030A\u030B\u030C', ''], ['q\u0301', ''],
      // A joiner that is not a space, an apostrophe or a hyphen joins nothing, and the name shows nothing.
      ['Ahmed\u2010AlQahtani', ''], ['محمد\u200Cالقحطاني', ''],
      // Nothing, rather than a guess:
      ['0552160303 فهد', ''], ['٠٥٥٥ محمد', ''], ['ali@example.com', ''], ['+966', ''], ['محمد٣', ''],
      ['Ahmed123', ''], ['A.B', ''], ['ـــ', ''], ['ً', ''], ['\u0301abc', ''], ['عبد ٣', ''], ['-', ''], ['', ''], ['   ', ''],
      [null, ''], ['ا'.repeat(41), ''],
    ];
    const got = [];
    for (const [name] of CASES) got.push([name, (await db.query('SELECT first_name_of($1) AS f', [name])).rows[0].f]);
    assert.deepEqual(got, CASES);
  });

  test('THE COLUMN FOLLOWS THE ACCOUNT: set on insert, kept when the customer is renamed — every project of theirs and nobody else\'s — and derived again whatever is written into it', async () => {
    assert.deepEqual(await firstNames(), { open: 'سارة', closed: 'سارة', others: 'نورة' }, 'on insert');
    await etl(() => db.query("UPDATE accounts SET name = 'عبد الله القحطاني' WHERE id = $1", [id.sara]));
    assert.deepEqual(await firstNames(), { open: 'عبد الله', closed: 'عبد الله', others: 'نورة' }, 'after the rename');
    await etl(() => db.query("UPDATE accounts SET name = '0552160303 فهد' WHERE id = $1", [id.sara]));
    assert.deepEqual(await firstNames(), { open: '', closed: '', others: 'نورة' }, 'a name led by a phone publishes nothing');
    await etl(() => db.query(`UPDATE accounts SET name = $2 WHERE id = $1`, [id.sara, `سارة ${SURNAME}`]));
    await etl(() => db.query("UPDATE requests SET poster_first_name = 'INJECTED' WHERE id = $1", [project.open]));
    assert.deepEqual(await firstNames(), { open: 'سارة', closed: 'سارة', others: 'نورة' }, 'a direct write survived');
    // Re-pointed at another customer — no route can, a repair script could — it takes theirs.
    await etl(() => db.query('UPDATE requests SET customer_id = $2 WHERE id = $1', [project.others, id.browser]));
    assert.equal((await firstNames()).others, 'متصفح', 're-pointed, it kept the old customer\'s name');
    await etl(() => db.query('UPDATE requests SET customer_id = $2 WHERE id = $1', [project.others, id.other]));
  });

  test('NOBODY BUT THE TRIGGERS WRITES IT: no login holds INSERT or UPDATE on the column', async () => {
    const { rows } = await db.query(`
      SELECT r AS role, has_column_privilege(r, 'requests', 'poster_first_name', 'INSERT') AS ins,
             has_column_privilege(r, 'requests', 'poster_first_name', 'UPDATE') AS upd
        FROM unnest(ARRAY['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker']) r ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.role, r.ins, r.upd]),
      [['mokawlon_app', false, false], ['mokawlon_ro', false, false], ['mokawlon_worker', false, false]]);
    // The CONTROL: the instrument sees a column the app does write.
    assert.equal((await db.query("SELECT has_column_privilege('mokawlon_app', 'requests', 'details', 'UPDATE') AS u")).rows[0].u, true);
  });

  test('EVERY READER OF BOTH VIEWS READS IT — a guest, a signed-in stranger, the reporting login — and the surname nowhere in the row', async () => {
    const read = async (rows) => rows.map((r) => [r.f, r.j.includes(SURNAME)]);
    const sql = (view) => `SELECT b.poster_first_name AS f, row_to_json(b)::text AS j FROM ${view} b WHERE b.id = $1`;
    for (const [view, which] of [['request_board', 'open'], ['request_shown', 'closed']]) {
      assert.deepEqual(await read(await asApp(null, sql(view), [project[which]])), [['سارة', false]], `${view}: a guest`);
      assert.deepEqual(await read(await asApp(id.browser, sql(view), [project[which]])), [['سارة', false]], `${view}: a stranger`);
      assert.deepEqual(await read((await ro.query(sql(view), [project[which]])).rows), [['سارة', false]], `${view}: the reporting login`);
    }
    // The CONTROL: the surname IS on the account, so the search above could have found it.
    assert.match((await db.query('SELECT name FROM accounts WHERE id = $1', [id.sara])).rows[0].name, new RegExp(SURNAME));
  });

  test('BOTH VIEWS STILL RUN AS THEIR CALLER after the replace, and end in the new column', async () => {
    const { rows } = await db.query(`
      SELECT c.relname, c.reloptions::text AS opts,
             (SELECT attname FROM pg_attribute WHERE attrelid = c.oid AND attnum > 0 AND NOT attisdropped
               ORDER BY attnum DESC LIMIT 1) AS last
        FROM pg_class c WHERE c.relname IN ('request_board', 'request_shown') AND c.relnamespace = 'public'::regnamespace
       ORDER BY 1`);
    assert.deepEqual(rows.map((r) => [r.relname, /security_invoker=true/.test(r.opts ?? ''), r.last]),
      [['request_board', true, 'poster_first_name'], ['request_shown', true, 'poster_first_name']]);
  });
});
