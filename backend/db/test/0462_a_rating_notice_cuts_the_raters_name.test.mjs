// منصة مقاولون — 0462, the rating end-to-end walk's notice finding (the owner, 16 Nov 2026, first-hand: «do a full rating logic
// sensrio and everything the ui to check the the whole rating system end to end is perfect»). Each arm reaches review_write the way
// production does (the app role, a signed-in caller, never ETL mode) and reads the rated person's inbox.
//
//   C  «تقييم جديد» cuts a long rater's name at 40, as «رد على تقييمك» cuts the replier's (0461); a short name and a nameless rater
//      («أحد المستخدمين») read as before (the CONTROL arms).
//   M  the file: review_write is 0461's statement with that one line, the database holds it, and the grants are as before.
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
const FILE = FILES.find((f) => f.endsWith('_a_rating_notice_cuts_the_raters_name.sql'));

// No phone at all: the accounts are found by a tag in `legacy_phone`.
const TAG = `q462-${process.pid}-`;
let db, app, n = 0;

const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
/** One transaction of `who` as the app role (`session` for a moderator's elevated session). */
const asApp = async (who, sql, params = [], session = '') => {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true), set_config('app.session_id',$2,true)", [who ?? '', session]);
    const r = await app.query(sql, params);
    await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
/** The account leaves through its own door (0210: it marks the account, and ends its live rows). */
const leave = async (who) => {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','user',true), set_config('app.account_id',$1,true)", [who]);
    await db.query('SELECT account_delete($1)', [who]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  assert.equal((await db.query('SELECT deleted_at IS NOT NULL AS gone FROM accounts WHERE id = $1', [who])).rows[0].gone, true, 'CONTROL: it left');
};

const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    for (const sql of [
      `DELETE FROM outbox WHERE aggregate_id LIKE '${TAG}%'`,
      `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
      `DELETE FROM notifications WHERE account_id IN (${mine})`,
      `DELETE FROM reports WHERE reporter_id IN (${mine}) OR reported_id IN (${mine})`,
      `DELETE FROM rating_reminders WHERE account_id IN (${mine})`,
      `DELETE FROM property_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM listing_reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM review_criteria_scores WHERE review_id IN (SELECT id FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine}))`,
      `DELETE FROM reviews WHERE subject_id IN (${mine}) OR rater_id IN (${mine})`,
      `DELETE FROM property_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM listing_deals WHERE owner_id IN (${mine}) OR taker_id IN (${mine})`,
      `DELETE FROM advert_contacts WHERE owner_id IN (${mine}) OR other_id IN (${mine})`,
      `DELETE FROM conversations WHERE party_low IN (${mine}) OR party_high IN (${mine})`,
      `DELETE FROM project_plans WHERE request_id IN (SELECT id FROM requests WHERE customer_id IN (${mine}))`,
      `DELETE FROM contractor_jobs_done WHERE account_id IN (${mine})`,
      `DELETE FROM engagements WHERE customer_id IN (${mine}) OR contractor_id IN (${mine})`,
      `DELETE FROM applications WHERE contractor_id IN (${mine})`,
      `DELETE FROM requests WHERE customer_id IN (${mine})`,
      `DELETE FROM properties WHERE owner_id IN (${mine})`,
      `DELETE FROM listings WHERE owner_id IN (${mine})`,
      `DELETE FROM account_ratings WHERE account_id IN (${mine})`,
      `DELETE FROM moderator_elevations WHERE account_id IN (${mine})`,
      `DELETE FROM moderators WHERE account_id IN (${mine})`,
      `DELETE FROM sessions WHERE account_id IN (${mine})`,
      `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
    ]) await db.query(sql);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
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

// ---- fixtures ---------------------------------------------------------------------------------------------------------------------
const mk = async (name, { contractor = false } = {}) => {
  const id = (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
  if (contractor) await inEtl('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  return id;
};
const city = async () => (await db.query('SELECT id FROM cities ORDER BY id LIMIT 1')).rows[0].id;
async function property(owner, title) {
  let id;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    id = (await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, city_id, price, specs, ad_license_number, ad_license_expiry)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', $4, 900000, '{}'::jsonb, '7200012345', ((now() AT TIME ZONE 'Asia/Riyadh')::date + 400))
       RETURNING id`, [owner, `q462-${process.pid}-${++n}`, title, await city()])).rows[0].id;
    await db.query(`INSERT INTO property_images (property_id, ordinal, url) VALUES ($1,1,'https://x/1.webp'), ($1,2,'https://x/2.webp'), ($1,3,'https://x/3.webp')`, [id]);
    await db.query(`UPDATE properties SET status = 'approved', reviewed_at = now(), expires_at = now() + interval '30 days' WHERE id = $1`, [id]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  return id;
}
async function listing(owner, title) {
  const tag = `${process.pid}-${++n}`;
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role','etl',true)");
    const id = (await db.query(
      `INSERT INTO listings (owner_id, slug, title, category_key, offer_type, offer_group, price, is_active)
       VALUES ($1, $2, $3, 'cement', 'sale', 'sale', 22, true) RETURNING id`, [owner, `q462-${tag}`, title])).rows[0].id;
    await db.query(`INSERT INTO listing_images (listing_id, ordinal, url) VALUES ($1, 1, 'https://files.mokawlon.com/public/images/q462-' || $2 || '.webp')`, [id, tag]);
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
/** A project of `customer` hired to `contractor`, then ended (0453's way). */
async function endedHire(customer, contractor) {
  const req = (await inEtl(
    `INSERT INTO requests (customer_id, slug, details, status, published_at, reviewed_at)
     VALUES ($1, $2, 'بناء ملحق خارجي', 'open', now(), now()) RETURNING id`, [customer, `q462-${process.pid}-${++n}`])).rows[0].id;
  const q = (await inEtl(`INSERT INTO applications (request_id, contractor_id, message, price) VALUES ($1, $2, 'عرض', 300000) RETURNING id`,
    [req, contractor])).rows[0].id;
  await asApp(customer, "SELECT application_decide($1, 'approved')", [q]);
  await inEtl('UPDATE engagements SET completed_at = now() WHERE request_id = $1 AND contractor_id = $2', [req, contractor]);
  return req;
}
/** A moderator with an elevated session (0403's way): their id and the session to act in. */
async function moderator() {
  const M = await mk('مشرف');
  await inEtl('INSERT INTO moderators (account_id) VALUES ($1)', [M]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at) VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day')
     RETURNING id, family_id`, [M])).rows[0];
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, family_id, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')`, [M, s.id, s.family_id]);
  assert.equal((await asApp(M, 'SELECT app_is_moderator() AS m', [], s.id)).rows[0].m, true, 'CONTROL: a moderator');
  return { M, session: s.id };
}
const clear = (who) => inEtl('DELETE FROM notifications WHERE account_id = ANY($1)', [who]);
const inbox = async (who) => (await db.query(
  `SELECT type::text AS type, title, body, opens::text AS opens, target_type::text AS target_type, target_id
     FROM notifications WHERE account_id = $1 ORDER BY id`, [who])).rows;

describe('C «تقييم جديد» cuts a long rater\'s name at 40', () => {
  test('a 120-character name is cut as notice_cut cuts it at 40; CONTROL: the cut is shorter than the name', async () => {
    const long = 'مؤسسة ' + 'المقاولات العامة والصيانة '.repeat(4);
    const C = await mk(long), K = await mk('مقاول', { contractor: true });
    const req = await endedHire(C, K);
    await clear([C, K]);
    await asApp(C, "SELECT review_write($1, $2, 4.5, 'ممتاز', NULL) AS id", [K, req]);
    const want = (await db.query('SELECT notice_cut($1, 40) AS v', [long])).rows[0].v;
    assert.ok(want.length < long.length, 'CONTROL: the name is longer than the cut');
    assert.deepEqual((await inbox(K)).map((r) => [r.title, r.body]), [['تقييم جديد', `${want} قام بتقييمك بـ 4.5 من 5`]]);
    assert.deepEqual(await inbox(C), [], 'the rater is told nothing');
  });
  test('CONTROL: a short name is whole, and a nameless rater is «أحد المستخدمين»', async () => {
    for (const [name, shown] of [['أبو خالد', 'أبو خالد'], ['', 'أحد المستخدمين']]) {
      const C = await mk(name), K = await mk('مقاول', { contractor: true });
      const req = await endedHire(C, K);
      await clear([C, K]);
      await asApp(C, "SELECT review_write($1, $2, 3, 'جيد', NULL) AS id", [K, req]);
      assert.deepEqual((await inbox(K)).map((r) => r.body), [`${shown} قام بتقييمك بـ 3.0 من 5`]);
    }
  });
});

describe('M the file: review_write is 0461\'s statement with one line, and the database holds it', () => {
  const bodies = (file, name) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const out = [];
    for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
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
  test('one line replaced and one comment added, nothing else; the installed text is the last migration\'s', async () => {
    const earlier = lastDefinition('review_write', FILES.filter((f) => f < FILE));
    const here = bodies(FILE, 'review_write');
    assert.equal(here.length, 1);
    const was = earlier.body.split('\n'), now = here[0].split('\n');
    const gone = was.filter((l) => !now.includes(l)), added = now.filter((l) => !was.includes(l));
    assert.deepEqual(gone, ["  SELECT coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين') INTO my_name FROM accounts WHERE id = me;"]);
    assert.equal(added.length, 2, JSON.stringify(added));
    assert.ok(added[1].includes("SELECT notice_cut(coalesce(nullif(app_trim(name), ''), 'أحد المستخدمين'), 40) INTO my_name"), added[1]);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'review_write' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].prosrc, lastDefinition('review_write', FILES).body, 'the installed text is not the last migration\'s');
  });
  test('the file is one function, its REVOKE and its GRANT; installed: a definer of the owner, the app\'s alone', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT']);
    const r = (await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'review_write(uuid,uuid,numeric,text,jsonb)'::regprocedure`)).rows[0];
    assert.deepEqual(r, { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: true, worker: false, ro: false, public: false });
  });
});
