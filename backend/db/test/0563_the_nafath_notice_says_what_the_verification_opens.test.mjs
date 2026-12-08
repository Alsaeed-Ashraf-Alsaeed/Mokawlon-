// منصة مقاولون — 0563 (pathwalk F-sweep F10): the Nafath notice says what the verification opens: publishing and contact on the platform.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The binding is driven the way production drives it (0483's: the person's own MFA attempt closed «ok» on the app role, then the
// worker's nafath_bind, as bindIdentities issues it) and the notice is read in the person's inbox.
//
//   V  verified: the body ends in the sheet's own words, read from nafath_verify_sheet.dart, so the two cannot drift; the title and
//      the tap are 0452's. WRONG PICK: the old body, «… ويمكنك الآن نشر الإعلانات العقارية.».
//   R  CONTROL: a refusal (an identity another account holds) still says what 0452 says.
//   M  the file: nafath_bind is 0452's statement with the one sentence changed, the database holds it, the grants are the worker's.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, '..', 'migrations');
const FILES = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
const FILE = FILES.find((f) => f.endsWith('_the_nafath_notice_says_what_the_verification_opens.sql'));
const SHEET = join(HERE, '..', '..', '..', 'mobile-app', 'lib', 'ui', 'widgets', 'nafath', 'nafath_verify_sheet.dart');
const TAG = `n563-${process.pid}-`;
let db, app, worker, n = 0;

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
    const r = await app.query(sql, params); await app.query('COMMIT'); return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
};
const mine = `SELECT id FROM accounts WHERE legacy_phone LIKE '${TAG}%'`;
async function cleanup() {
  for (const sql of [
    `DELETE FROM outbox WHERE payload->>'account' IN (SELECT id::text FROM accounts WHERE legacy_phone LIKE '${TAG}%')`,
    `DELETE FROM notifications WHERE account_id IN (${mine})`,
    `DELETE FROM account_identity WHERE account_id IN (${mine})`,
    `DELETE FROM nafath_transactions WHERE account_id IN (${mine})`,
    `DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}%'`,
  ]) await inEtl(sql);
}
const mk = async (name) => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}${++n}`, name])).rows[0].id;
/** 0483's: the caller's own MFA attempt, born whole, closed «ok», then the worker's binding. */
async function bind(who, hmac = randomBytes(32), enc = randomBytes(40)) {
  const id = (await asApp(who, `
    INSERT INTO nafath_transactions (account_id, state, nonce, provider, expires_at, kind, trans_id, random, nid_hmac, nid_enc)
    VALUES (app_account_id(), $1, $2, 'mock-mfa', now() + interval '180 seconds', 'mfa', $3, '47', $4, $5) RETURNING id`,
  [randomBytes(24).toString('base64url'), randomBytes(24).toString('base64url'), `t-${randomBytes(8).toString('hex')}`, hmac, enc])).rows[0].id;
  assert.equal((await asApp(who, 'SELECT nafath_mfa_close($1, $2) AS v', [id, 'ok'])).rows[0].v, 'ok', 'CONTROL: the attempt closed');
  await worker.query('BEGIN');
  try {
    await worker.query("SELECT set_config('app.role','system',true)");
    const v = (await worker.query('SELECT nafath_bind($1, $2, $3, $4) AS v', [id, hmac, enc, ''])).rows[0].v;
    await worker.query('COMMIT'); return v;
  } catch (e) { await worker.query('ROLLBACK'); throw e; }
}
const inbox = async (who) => (await db.query(
  'SELECT type::text AS type, title, body, opens::text AS opens FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])).rows;

before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = await connect(OWNER_URL); app = await connect(APP_URL); worker = await connect(WORKER_URL);
  await cleanup();
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await app?.end(); await worker?.end(); } });

// The sheet's own sentence after the badge: «تظهر علامة «موثّق عبر نفاذ» على حسابك، ويمكنك الآن …».
const sheetClause = () => {
  const m = /'تظهر علامة «موثّق عبر نفاذ» على حسابك، (ويمكنك الآن [^']+)'/.exec(readFileSync(SHEET, 'utf8'));
  assert.ok(m, 'CONTROL: the sheet no longer says what the badge opens in the words this test reads');
  return m[1];
};

describe('V the verified notice says what the sheet says', () => {
  test('verified: «اكتمل توثيق هويتك عبر النفاذ الوطني الموحد، » then the sheet\'s own clause; title and tap as 0452', async () => {
    const A = await mk('موثق');
    assert.equal(await bind(A), 'verified');
    const clause = sheetClause();
    assert.equal(clause, 'ويمكنك الآن النشر والتواصل على المنصة.', 'CONTROL: the sheet\'s words, as this file quotes them');
    assert.deepEqual(await inbox(A), [{ type: 'system', title: 'تم توثيق هويتك عبر نفاذ',
      body: `اكتمل توثيق هويتك عبر النفاذ الوطني الموحد، ${clause}`, opens: 'account' }]);
    // WRONG PICK: what 0452 wrote, the first gate's words.
    assert.doesNotMatch((await inbox(A))[0].body, /نشر الإعلانات العقارية/);
  });

  test('CONTROL: a refusal (the identity is another account\'s) says what 0452 says, and the second account is told so', async () => {
    const A = await mk('الأول'), B = await mk('الثاني');
    const hmac = randomBytes(32);
    assert.equal(await bind(A, hmac), 'verified');
    assert.equal(await bind(B, hmac), 'identity_taken');
    assert.deepEqual(await inbox(B), [{ type: 'system', title: 'تعذّر توثيق الهوية',
      body: 'الهوية التي تم التحقق منها مرتبطة بحساب آخر. تواصل مع الدعم إن كان هذا حسابك.', opens: 'account' }]);
  });
});

describe('M the file: 0452\'s statement with one sentence changed; installed; the worker\'s door alone', () => {
  const bodyIn = (file) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
    const found = [];
    for (const m of sql.matchAll(/CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?nafath_bind\(/g)) {
      const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
      const start = m.index + open.index + open[0].length;
      found.push(sql.slice(start, sql.indexOf(open[1], start)));
    }
    return found;
  };
  test('nafath_bind: the earlier body with the one sentence changed (and its comment added); the database holds this file\'s', async () => {
    const earlierFile = [...FILES.filter((f) => f < FILE)].reverse().find((f) => bodyIn(f).length);
    const earlier = bodyIn(earlierFile).at(-1), here = bodyIn(FILE);
    assert.equal(here.length, 1);
    const was = earlier.split('\n'), is = here[0].split('\n');
    const dropped = was.filter((l) => !is.includes(l)), added = is.filter((l) => !was.includes(l));
    assert.equal(dropped.length, 1, `lines of ${earlierFile} gone: ${JSON.stringify(dropped)}`);
    assert.match(dropped[0], /ويمكنك الآن نشر الإعلانات العقارية\./);
    assert.equal(added.length, 2, `lines added: ${JSON.stringify(added)}`);
    assert.equal(dropped[0].replace('نشر الإعلانات العقارية.', 'النشر والتواصل على المنصة.'), added[1], 'the sentence is all that changed in that line');
    assert.match(added[0], /^\s*-- 0563: /);
    const { rows } = await db.query("SELECT prosrc FROM pg_proc WHERE proname = 'nafath_bind' AND pronamespace = 'public'::regnamespace");
    assert.equal(rows.length, 1);
    const last = [...FILES].reverse().find((f) => bodyIn(f).length);
    assert.equal(rows[0].prosrc, bodyIn(last).at(-1), 'the installed text is not the last migration\'s');
  });

  test('the file replaces nafath_bind, restates its grants, and writes nothing else; installed as the worker\'s door alone', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8').replace(/--[^\n]*/g, '');
    const top = sql.replace(/AS (\$[A-Za-z_]*\$)[\s\S]*?\1;?/g, 'AS <body>;');
    assert.deepEqual([...top.matchAll(/^(CREATE OR REPLACE FUNCTION|CREATE FUNCTION|COMMENT|REVOKE|GRANT|UPDATE|INSERT|DELETE|ALTER|DROP|DO|SELECT)\b/gm)].map((m) => m[1]),
      ['CREATE OR REPLACE FUNCTION', 'REVOKE', 'GRANT']);
    assert.deepEqual((await db.query(
      `SELECT p.prosecdef AS definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS public
         FROM pg_proc p WHERE p.oid = 'nafath_bind(uuid,bytea,bytea,text)'::regprocedure`)).rows[0],
    { definer: true, owner: 'mokawlon_owner', config: ['search_path=public'], app: false, worker: true, ro: false, public: false });
  });
});
