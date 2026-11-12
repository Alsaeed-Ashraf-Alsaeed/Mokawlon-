// منصة مقاولون — 0439: a chat filed under an advert names it (phone's look at e3f33549 on the shared test server, 12 Nov 2026:
// two threads 0436 filed under a property said «بخصوص عقار», about A property, and named none, because their label was blank).
//
//   N1  every insert of a thread about an advert with no label takes the advert's: through the door (a blank summary, each of
//       the four kinds; a project's details cut at 200, as the hiring decisions cut them) and as the owner writes one in the
//       ETL's role, the demo seed's way. The card reads it. A label written is kept; a general thread is not named; an id with no row behind
//       it leaves the label blank and refuses nothing.
//   N2  the backfill, from the migration's own text, on a temporary copy of `conversations`: a thread about an advert with no
//       label (or one of spaces) is named, each kind from its own table; one with a label, a general one, and one whose advert
//       has no row are not.
//   N3  the two functions are executable by no login role, and the trigger is BEFORE INSERT, for each row, with its WHEN.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
// Found by its name, not its number: a migration that is renumbered to make room keeps its test.
const FILE = readdirSync(MIGRATIONS).find((f) => /^\d{4}_a_chat_filed_under_an_advert_names_it\.sql$/.test(f));

// Built at run time: no real number is written down here, and none needs declaring in known-numbers.txt.
const PREFIX = '+9665739';
let seq = 0;
const phone = () => `${PREFIX}${String(++seq).padStart(5, '0')}`;
const NOWHERE = '00000000-0000-7000-8000-000000000000';

const PROPERTY_TITLE = 'فيلا للبيع في حي النرجس';
const LISTING_TITLE = 'حديد تسليح مقاس ١٢';
const SPONSORED_TITLE = 'عرض خاص على الدهانات';
// Longer than a label holds (200): the hiring decisions give a project's thread `left(details, 200)`, and so does this.
const DETAILS = `ترميم شقة من ثلاث غرف في حي الياسمين، ${'تشمل الأعمال الكهرباء والسباكة والدهان والأرضيات. '.repeat(5)}`;

let db, app, city;
let n = 0;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  assert.ok(DETAILS.length > 200, 'CONTROL: the project\'s details are longer than a label, so the cut is tested');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  city = (await db.query('SELECT id, region_id FROM cities ORDER BY id LIMIT 1')).rows[0];
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });

async function inEtl(sql, params = []) {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  const mine = '(SELECT id FROM accounts WHERE phone LIKE $1)';
  const like = [`${PREFIX}%`];
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    await db.query(`DELETE FROM advert_contacts WHERE owner_id IN ${mine} OR other_id IN ${mine}`, like);
    await db.query(`DELETE FROM conversations WHERE party_low IN ${mine} OR party_high IN ${mine}`, like);
    await db.query(`DELETE FROM properties WHERE owner_id IN ${mine}`, like);
    await db.query(`DELETE FROM listings WHERE owner_id IN ${mine}`, like);
    await db.query(`DELETE FROM sponsored_ads WHERE publisher_id IN ${mine}`, like);
    await db.query(`DELETE FROM requests WHERE customer_id IN ${mine}`, like);
    await db.query('DELETE FROM accounts WHERE phone LIKE $1', like);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who ?? '']);
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mk = async (name) => (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone(), name])).rows[0].id;
const tag = () => `c439-${process.pid}-${++n}`;

/** One property ad of `owner`, approved and live, written the way the loader writes it (0436's fixture). */
async function property(owner, title = PROPERTY_TITLE) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, tag(), title, city.id])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await inEtl(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
  return id;
}
/** One goods listing of `owner`, approved and live (0436's fixture). */
async function listing(owner) {
  const t = tag();
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, status, reviewed_at, is_active, expires_at)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, 'approved', now(), true, now() + interval '30 days') RETURNING id`,
      [owner, t, LISTING_TITLE])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/' || $2 || '.webp')`, [id, t]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** One sponsored ad of `owner` (0436's fixture). */
const sponsored = async (owner) => (await db.query(
  `INSERT INTO sponsored_ads (publisher_id, slug, title, city_id, region_id) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
  [owner, tag(), SPONSORED_TITLE, city.id, city.region_id])).rows[0].id;
/** One project of `customer` (0436's fixture), with details longer than a label. */
const request = async (customer) => (await inEtl(
  'INSERT INTO requests (customer_id, slug, details) VALUES ($1, $2, $3) RETURNING id', [customer, tag(), DETAILS])).rows[0].id;

/** conversation_open as `who`, with `other` and whatever of (summary, request, kind, advert) is given. */
const open = async (who, other, ...rest) => (await asApp(who,
  `SELECT conversation_open(${['$1', ...rest.map((_, i) => `$${i + 2}`)].join(', ')}) AS id`, [other, ...rest])).rows[0].id;
const label = async (id) => (await db.query('SELECT project_summary AS s FROM conversations WHERE id = $1', [id])).rows[0].s;
/** A thread written the demo seed's way: by the owner, in the ETL's role, straight into the table. */
const seeded = async (a, b, kind, advert, summary) => (await inEtl(
  `INSERT INTO conversations (party_low, party_high, advert_kind, advert_id${summary === undefined ? '' : ', project_summary'})
   VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3, $4${summary === undefined ? '' : ', $5'}) RETURNING id`,
  summary === undefined ? [a, b, kind, advert] : [a, b, kind, advert, summary])).rows[0].id;

describe('N1 a thread about an advert, inserted with no label, takes the advert\'s', () => {
  test('through the door, each of the four kinds; the card reads it; a label written is kept; a general thread is not named', async () => {
    const o = await mk('مالك'), v = await mk('زائر');
    const P = await property(o), P2 = await property(o, 'أرض تجارية على طريق الملك'), L = await listing(o), S = await sponsored(o), R = await request(o);
    const TP = await open(v, o, '', null, 'property', P);
    const TL = await open(v, o, '', null, 'listing', L);
    const TS = await open(v, o, '', null, 'sponsoredAd', S);
    const TR = await open(o, v, '', R);                    // the hiring decisions' three-argument call, as the project's customer
    const TK = await open(v, o, 'سؤال عن السعر', null, 'property', P2);
    const G = await open(v, o, '');
    assert.equal(await label(TP), PROPERTY_TITLE, 'a property\'s thread');
    assert.equal(await label(TL), LISTING_TITLE, 'a listing\'s thread');
    assert.equal(await label(TS), SPONSORED_TITLE, 'a sponsored ad\'s thread');
    assert.equal(await label(TR), DETAILS.slice(0, 200), 'a project\'s thread: its details, cut where a label ends');
    assert.equal(await label(TK), 'سؤال عن السعر', 'a label written was replaced');
    assert.equal(await label(G), '', 'a general thread was named after something');
    // What the card reads (core's THREAD_COLUMNS: the view's project_summary), as either of the two people.
    for (const who of [v, o]) {
      assert.deepEqual((await asApp(who, 'SELECT project_summary FROM chat_threads_open WHERE id = $1', [TP])).rows, [{ project_summary: PROPERTY_TITLE }]);
    }
  });

  test('as the owner writes it in the ETL\'s role, the demo seed\'s way; an id with no row behind it leaves the label blank and refuses nothing', async () => {
    const o = await mk('مالك'), v = await mk('زائر'), w = await mk('زائر ثان'), x = await mk('زائر ثالث'), y = await mk('زائر رابع');
    const P = await property(o);
    assert.equal(await label(await seeded(o, v, 'property', P)), PROPERTY_TITLE, 'a thread written in the ETL\'s role with no label');
    assert.equal(await label(await seeded(o, w, 'property', P, '   ')), PROPERTY_TITLE, 'a label of spaces is no label');
    assert.equal(await label(await seeded(o, x, 'property', P, 'كما كتبه')), 'كما كتبه', 'a label written was replaced');
    assert.equal(await label(await seeded(o, y, 'property', NOWHERE)), '', 'an advert with no row');
    assert.equal(await label(await seeded(v, w, null, null)), '', 'a general thread');
  });
});

describe('N2 the backfill, from the migration\'s own text', () => {
  test('a thread about an advert with no label is named, each kind from its own table; a labelled one, a general one and one whose advert has no row are not', async () => {
    const text = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    const start = text.indexOf('-- Filed and unnamed: named now.'), end = text.indexOf('-- And from now on, at the insert.');
    assert.ok(start > 0 && end > start, 'the backfill is not where this test reads it');
    const backfill = text.slice(start, end);
    assert.equal((backfill.match(/^UPDATE conversations/gm) ?? []).length, 1, 'CONTROL: the one statement, and nothing else, is read');
    const o = await mk('مالك');
    const P = await property(o), L = await listing(o), S = await sponsored(o), R = await request(o);
    const id = () => randomUUID();
    await db.query('BEGIN');
    try {
      // A temporary copy, first on the path: the backfill's unqualified `conversations` reaches it and nothing else (the adverts it
      // names are read from the real tables, by the label function's own path). Written as 0436 left the threads: no label.
      await db.query('CREATE TEMP TABLE conversations (LIKE public.conversations INCLUDING DEFAULTS) ON COMMIT DROP');
      await db.query('SET LOCAL search_path = pg_temp, public');
      const thread = async (kind, advert, summary = '') => (await db.query(
        'INSERT INTO conversations (party_low, party_high, advert_kind, advert_id, project_summary) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [id(), id(), kind, advert, summary])).rows[0].id;
      const tP = await thread('property', P), tL = await thread('listing', L), tS = await thread('sponsoredAd', S), tR = await thread('request', R);
      const spaces = await thread('property', P, '  ');
      const kept = await thread('property', P, 'كما فُتحت');
      const general = await thread(null, null);
      const nowhere = await thread('listing', NOWHERE);
      await db.query(backfill);
      const got = async (t) => (await db.query('SELECT project_summary AS s FROM conversations WHERE id = $1', [t])).rows[0].s;
      assert.deepEqual(
        [await got(tP), await got(tL), await got(tS), await got(tR), await got(spaces), await got(kept), await got(general), await got(nowhere)],
        [PROPERTY_TITLE, LISTING_TITLE, SPONSORED_TITLE, DETAILS.slice(0, 200), PROPERTY_TITLE, 'كما فُتحت', '', '']);
      assert.equal((await db.query("SELECT relpersistence AS p FROM pg_class WHERE oid = 'conversations'::regclass")).rows[0].p, 't', 'CONTROL: the copy was the one written');
    } finally { await db.query('ROLLBACK'); }
  });
});

describe('N3 who may run it, and when it runs', () => {
  test('the two functions are executable by no login role; the trigger is BEFORE INSERT, for each row, when an advert comes with no label', async () => {
    for (const fn of ['conversation_advert_label(text,uuid)', 'trg_conversation_names_its_advert()']) {
      for (const role of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
        assert.equal((await db.query('SELECT has_function_privilege($1, $2, \'EXECUTE\') AS v', [role, fn])).rows[0].v, false, `${role} may run ${fn}`);
      }
    }
    const t = (await db.query(
      `SELECT pg_get_triggerdef(t.oid) AS def, t.tgenabled AS on FROM pg_trigger t
        WHERE t.tgrelid = 'public.conversations'::regclass AND t.tgname = 'trg_conversations_name_the_advert'`)).rows;
    assert.equal(t.length, 1, 'the trigger is not on conversations');
    assert.equal(t[0].on, 'O', 'the trigger is not enabled');
    assert.match(t[0].def, /BEFORE INSERT ON public\.conversations FOR EACH ROW WHEN \(\(\(new\.advert_kind IS NOT NULL\) AND \(btrim\(new\.project_summary\) = ''::text\)\)\) EXECUTE FUNCTION trg_conversation_names_its_advert\(\)/);
  });
});
