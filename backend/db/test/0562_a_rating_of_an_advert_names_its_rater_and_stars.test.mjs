// منصة مقاولون — 0562 (pathwalk F-sweep F36): a rating of a property or a good tells its owner who rated, how many stars, and which advert.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 30 Nov 2026, first-hand: «Name + stars». Every arm rates the way production does (the app role with a signed-in rater,
// never in ETL mode, where every notice is skipped) and reads the rated owner's inbox.
//
//   R  a property and a good: «<name> قام بتقييمك بـ 4.5 من 5 على «<title>»», type, title and tap as before; the rater is told nothing.
//      WRONG PICK: the old body «وصلك تقييم جديد على «…».» is what an unreplaced door writes.
//   N  the name as a project's rating cuts it: a blank name is «أحد المستخدمين», a long one is cut at 40; a whole number of stars
//      is «5.0», as review_write writes it.
//   P  the same sentence as a project's rating, word for word, up to «من 5».
//   M  the file: each door is its last migration's statement with only the notice changed, the database holds this file's, and
//      the grants are as before.
import { test, before, after, beforeEach, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
// Found by its name, not its number: a migration renumbered to make room keeps its test.
const FILE = FILES.find((f) => f.endsWith('_a_rating_of_an_advert_names_its_rater_and_stars.sql'));

const TAG = `q562-${process.pid}-`;
let db, app, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const asApp = async (who, sql, params = []) => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    const r = await app.query(sql, params);
    await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
    `DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
    `DELETE FROM listing_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
    `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
    `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
    `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
    `DELETE FROM properties WHERE owner_id IN (${mine})`,
    `DELETE FROM listings WHERE owner_id IN (${mine})`,
    `DELETE FROM account_ratings WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL);
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); } });
const unmeter = () => inEtl("DELETE FROM rate_limits WHERE scope IN ('deal_propose', 'deal_propose_pair')");
beforeEach(unmeter);

// ---- fixtures (0461's) -------------------------------------------------------------------------------------------------------------
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id',
  [`${TAG}${++n}`, name])).rows[0].id;
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
async function property(owner, title) {
  const c = await city();
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7000000012', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `${TAG}${++n}`, title, c])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `${TAG}${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q562-' || $2 || '.webp')`, [id, tag]);
    await db.query(`UPDATE listings SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
    return id;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
/** A deal on `board` the owner proposed and `taker` confirmed, through their doors (0460's way). */
async function confirmedDeal(board, owner, taker, title) {
  const ad = board === 'property' ? await property(owner, title) : await listing(owner, title);
  const thread = (await asApp(taker, 'SELECT conversation_open($1, $2, NULL, $3, $4) AS id', [owner, '', board, ad])).rows[0].id;
  assert.equal((await asApp(taker, 'SELECT advert_contact_note($1, $2) AS v', [board, ad])).rows[0].v, true);
  await unmeter();
  const p = (await asApp(owner, `SELECT outcome, deal_id FROM ${board}_deal_propose($1, $2)`, [ad, thread])).rows[0];
  assert.equal(p.outcome, 'proposed', JSON.stringify(p));
  assert.equal((await asApp(taker, `SELECT outcome FROM ${board}_deal_answer($1, $2)`, [p.deal_id, true])).rows[0].outcome, 'confirmed');
  return p.deal_id;
}
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
const inbox = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, opens::text AS opens, target_id, actor_id
     FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;
const rate = async (board, taker, deal, stars) => (await asApp(taker,
  `SELECT outcome, review_id FROM ${board}_review_write($1, $2, 'تعامل جيد')`, [deal, stars])).rows[0];

const BOARDS = [['property', 'propertyRated', 'شقة للبيع في حي الملقا'], ['listing', 'newRating', 'رمل أحمر مغسول']];

// =====================================================================================================================================
describe('R the rated owner reads who rated, the stars, and the advert', () => {
  for (const [board, type, title] of BOARDS) {
    test(`${board}: «<name> قام بتقييمك بـ 4.5 من 5 على «${title}»»; type, title, tap and target as before; the rater is told nothing`, async () => {
      const O = await mk('صاحب الإعلان'), T = await mk('سارة العتيبي');
      const deal = await confirmedDeal(board, O, T, title);
      await clear([O, T]);
      const r = await rate(board, T, deal, 4.5);
      assert.equal(r.outcome, 'written', 'CONTROL: the rating was taken');
      assert.deepEqual(await inbox(O), [{
        type, title: 'وصلك تقييم جديد', body: `سارة العتيبي قام بتقييمك بـ 4.5 من 5 على «${title}»`,
        opens: 'ratings', target_id: r.review_id, actor_id: T }]);
      // WRONG PICK: an unreplaced door writes the old sentence, which has neither the name nor the stars.
      assert.notEqual((await inbox(O))[0].body, `وصلك تقييم جديد على «${title}».`);
      assert.deepEqual(await inbox(T), [], 'the rater is told nothing');
    });
  }
});

describe('N the name and the stars as a project\'s rating writes them', () => {
  for (const [board, , title] of BOARDS) {
    test(`${board}: a blank name is «أحد المستخدمين»; a whole number of stars is «5.0»`, async () => {
      const O = await mk('صاحب الإعلان'), T = await mk('   ');
      const deal = await confirmedDeal(board, O, T, title);
      await clear([O]);
      assert.equal((await rate(board, T, deal, 5)).outcome, 'written');
      assert.equal((await inbox(O))[0].body, `أحد المستخدمين قام بتقييمك بـ 5.0 من 5 على «${title}»`);
    });

    test(`${board}: a long name is cut at forty, as notice_cut cuts it, and a long title too`, async () => {
      const long = 'عبدالرحمن ' + 'ابن '.repeat(15) + 'الأخير';
      const longTitle = 'عقار ' + '0123456789'.repeat(6);
      const O = await mk('صاحب الإعلان'), T = await mk(long);
      const deal = await confirmedDeal(board, O, T, longTitle);
      await clear([O]);
      assert.equal((await rate(board, T, deal, 3)).outcome, 'written');
      const cut = async (s) => (await db.query('SELECT notice_cut($1, 40) AS c', [s])).rows[0].c;
      const name = await cut(long), ad = await cut(longTitle);
      assert.ok(name.length < long.length && ad.length < longTitle.length, 'CONTROL: both are long enough to be cut');
      assert.equal((await inbox(O))[0].body, `${name} قام بتقييمك بـ 3.0 من 5 على «${ad}»`);
    });
  }
});

describe('P the same sentence as a project\'s rating', () => {
  test('review_write\'s body is this one\'s up to «من 5»: the three kinds read alike', async () => {
    const src = async (name) => (await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name])).rows[0].prosrc;
    const project = await src('review_write');
    const said = "my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5";
    assert.ok(project.includes(`${said}',`), 'CONTROL: the project rating says it so');
    for (const name of ['property_review_write', 'listing_review_write']) {
      assert.ok((await src(name)).includes(`${said} على «' || notice_cut(`), `${name} does not say the project's sentence, then the advert`);
    }
  });
});

// =====================================================================================================================================
describe('M the file: two doors, each its last statement with the notice changed; the database holds this file\'s; grants as before', () => {
  const bodies = (file, name) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const out = [];
    for (const m of sql.matchAll(new RegExp(`CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'g'))) {
      const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
      const start = m.index + open.index + open[0].length;
      out.push(sql.slice(start, sql.indexOf(open[1], start)));
    }
    return out;
  };
  const lastDefinition = (name, files) => {
    for (const f of [...files].reverse()) { const found = bodies(f, name); if (found.length) return { file: f, body: found.at(-1) }; }
    return null;
  };
  const ADDS = ["my_name || ' قام بتقييمك بـ ' || to_char(p_rate, 'FM9.0') || ' من 5 على «'",
    "SELECT notice_cut(coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين'), 40) INTO my_name FROM accounts WHERE id = me;", 'my_name text;'];
  for (const name of ['property_review_write', 'listing_review_write']) {
    test(`${name}: this file's body is the last one's with the notice changed, and the database holds the last migration's`, async () => {
      const earlier = lastDefinition(name, FILES.filter((f) => f < FILE));
      const here = bodies(FILE, name);
      assert.ok(earlier, `no earlier definition of ${name}`);
      assert.equal(here.length, 1);
      for (const a of ADDS) {
        assert.ok(here[0].includes(a), `${name}: ${a} is not in ${FILE}`);
        assert.ok(!earlier.body.includes(a), `${name}: ${a} was already in ${earlier.file}`);
      }
      // Only the DECLARE line, the notice's comment and its body line are gone from the earlier statement.
      const dropped = earlier.body.split('\n').filter((l) => !here[0].split('\n').includes(l));
      assert.ok(dropped.length <= 4, `${name}: ${dropped.length} lines of ${earlier.file} are gone: ${JSON.stringify(dropped)}`);
      assert.ok(dropped.some((l) => l.includes("'وصلك تقييم جديد على «'")), `${name}: the old sentence is still in the body`);
      const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = $1 AND pronamespace = 'public'::regnamespace`, [name]);
      assert.equal(rows.length, 1, `exactly one ${name} is installed`);
      assert.equal(rows[0].prosrc, lastDefinition(name, FILES).body, 'the installed text is not the last migration\'s');
    });
  }

  test('the file replaces the two doors and restates their grants, and writes nothing else', () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]),
      ['property_review_write', 'listing_review_write']);
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT', 'CREATE OR REPLACE FUNCTION', 'COMMENT', 'REVOKE', 'GRANT']);
  });

  test('grants and settings as installed: each the app\'s door alone, a definer of the owner on search_path = public', async () => {
    for (const sig of ['property_review_write(uuid,numeric,text)', 'listing_review_write(uuid,numeric,text)']) {
      assert.deepEqual((await db.query(
        `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
                has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
                has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [sig])).rows[0],
      { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false }, sig);
    }
  });
});
