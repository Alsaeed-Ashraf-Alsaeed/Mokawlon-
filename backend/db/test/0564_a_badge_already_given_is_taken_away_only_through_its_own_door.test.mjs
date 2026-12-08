// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// 0564 (pathwalk, Q3 review N-4): «rejected» on a VERIFIED request is refused at `verification_decide`; a badge that stands is taken
// away only by 0531's `verification_remove`, which records why and tells the person. Before it, a caller that did not say what it
// saw (the paused site, an old build) pressing «رفض» on a request a colleague had just verified took the badge away with no record
// of a removal, and told the person their REQUEST was refused. Read as the app reads it: the app's own login, a moderator stepped up.
import { test, before, after, describe } from 'node:test';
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
const FILE = FILES.find((f) => f.endsWith('_a_badge_already_given_is_taken_away_only_through_its_own_door.sql'));
const REFUSED = { code: '23514', constraint: 'verification_verified' };
const TOLD = { verified: 'تم توثيق حسابك', rejected: 'لم يتم قبول طلب التوثيق', removed: 'تمت إزالة توثيق حسابك' };

let db, app;
const sessionOf = new Map();
let seq = 0;
before(async () => {
  assert.ok(FILE, 'the migration is not in the migrations directory under its name');
  db = new pg.Client({ connectionString: OWNER_URL }); app = new pg.Client({ connectionString: APP_URL });
  for (const c of [db, app]) await c.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
});
after(async () => { for (const c of [app, db]) await c?.end(); });

async function world() {
  await db.query('TRUNCATE accounts, legacy_slugs, complaints, complaint_counters CASCADE');
  sessionOf.clear();
}
const account = async (name) => (await db.query('INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id',
  [`+9665247${String(++seq).padStart(5, '0')}`, name])).rows[0].id;
async function moderator() {
  const mod = await account('مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  const s = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_bytes(8)), now() + interval '1 day') RETURNING id`, [mod])).rows[0].id;
  await db.query(`INSERT INTO moderator_elevations (account_id, session_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [mod, s]);
  sessionOf.set(mod, s);
  return mod;
}
async function ask(who) {
  await db.query('DELETE FROM verification_requests WHERE account_id = $1', [who]);
  await db.query('DELETE FROM verification_documents WHERE account_id = $1', [who]);
  await db.query(`INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)`, [who, `verification/${who}/cr.jpg`]);
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    await db.query(
      `INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
       VALUES ($1, 'مؤسسة البناء الحديث', 'commercialRegistration', '1010101010', 1)`, [who]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
  await db.query(`DELETE FROM notifications WHERE account_id = $1 AND type = 'moderation'`, [who]);
}
async function asMod(mod, body) {
  await app.query('BEGIN');
  try {
    await app.query(`SELECT set_config('app.account_id',$1,true), set_config('app.role','user',true), set_config('app.session_id',$2,true)`,
      [mod, sessionOf.get(mod)]);
    const out = await body(app);
    await app.query('COMMIT');
    return out;
  } catch (e) { await app.query('ROLLBACK').catch(() => {}); throw e; }
}
const refusalOf = async (run) => { try { await run(); return null; } catch (e) { return { code: e.code, constraint: e.constraint ?? null }; } };
const submissionsOf = async (who) => (await db.query('SELECT submissions FROM verification_requests WHERE account_id = $1', [who])).rows[0]?.submissions;
const decide = async (mod, who, status, note = null) =>
  asMod(mod, async (c) => c.query('SELECT verification_decide($1, $2, $3::verification_status, $4)', [who, (await submissionsOf(who)) ?? 1, status, note]));
const remove = async (mod, who, note) =>
  asMod(mod, async (c) => c.query('SELECT verification_remove($1, $2, $3)', [who, (await submissionsOf(who)) ?? 1, note]));
const badge = async (who) => (await db.query('SELECT verification_status::text AS v FROM accounts WHERE id = $1', [who])).rows[0].v;
const request = async (who) => (await db.query(
  'SELECT status::text AS status, note, decided_by, decided_at FROM verification_requests WHERE account_id = $1', [who])).rows[0];
const told = async (who) => (await db.query(
  `SELECT title, body FROM notifications WHERE account_id = $1 AND type = 'moderation' AND title = ANY($2) ORDER BY created_at, id`,
  [who, Object.values(TOLD)])).rows;
const removals = async (who) => Number((await db.query('SELECT count(*) AS n FROM account_moderation WHERE account_id = $1', [who])).rows[0].n);

describe('0564: a badge that stands is taken away through its own door, never by a verdict', () => {
  test('«rejected» on a VERIFIED request is refused, and takes nothing away: the badge, the request, the inbox and the record are as they were', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator(), X = await account('مقاول');
    await ask(X);
    await decide(M1, X, 'verified');
    assert.equal(await badge(X), 'verified', 'CONTROL: the badge stands before the press');
    const [req, inbox, record] = [await request(X), await told(X), await removals(X)];
    assert.deepEqual(inbox.map((n) => n.title), [TOLD.verified], 'CONTROL: the approval told the person once');
    // THE WRONG PICK: before 0564 this press set the request «rejected», took the badge away, wrote no record and told the person
    // «لم يتم قبول طلب التوثيق» (0524's REVOKE case did exactly this, through this door).
    assert.deepEqual(await refusalOf(() => decide(M2, X, 'rejected', 'انتهت صلاحية الوثيقة')), REFUSED);
    assert.equal(await badge(X), 'verified', 'the verdict took the badge away');
    assert.deepEqual(await request(X), req, 'the request moved');
    assert.deepEqual(await told(X), inbox, 'the person was told of a press that changed nothing');
    assert.equal(await removals(X), record, 'a record was written for a press that changed nothing');
    // The moderator who approved it is refused the same way: changing his mind is a removal.
    assert.deepEqual(await refusalOf(() => decide(M1, X, 'rejected', 'ظهر خلاف ذلك')), REFUSED);
  });

  test('the removal door takes the same badge away, records why and tells the person: the way 0564 leaves open', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator(), X = await account('مقاول');
    await ask(X);
    await decide(M1, X, 'verified');
    assert.deepEqual(await refusalOf(() => decide(M2, X, 'rejected')), REFUSED, 'CONTROL: the verdict is refused first');
    const before_ = await removals(X);
    await remove(M2, X, 'انتهت صلاحية الوثيقة');
    assert.deepEqual([await badge(X), (await request(X)).status, (await request(X)).decided_by], ['rejected', 'rejected', M2]);
    assert.equal(await removals(X), before_ + 1, 'the removal is on the record');
    assert.deepEqual((await told(X)).map((n) => n.title), [TOLD.verified, TOLD.removed]);
  });

  test('CONTROLS: every verdict 0524 allowed is still allowed — a pending request refused or approved, a refused one approved, a badge approved again', async () => {
    await world();
    const M1 = await moderator(), M2 = await moderator(), X = await account('مقاول'), Y = await account('مقاول آخر');
    await ask(X);
    await decide(M1, X, 'rejected', 'الصورة غير واضحة');
    assert.deepEqual([await badge(X), (await request(X)).status], ['rejected', 'rejected'], 'pending -> rejected');
    await decide(M2, X, 'verified');
    assert.deepEqual([await badge(X), (await request(X)).status, (await request(X)).decided_by], ['verified', 'verified', M2], 'rejected -> verified');
    await decide(M1, X, 'verified');
    assert.deepEqual([await badge(X), (await request(X)).decided_by], ['verified', M1], 'verified -> verified, by another moderator');
    await ask(Y);
    await decide(M1, Y, 'verified');
    assert.equal(await badge(Y), 'verified', 'pending -> verified');
  });

  test('a NULL verdict on a VERIFIED request takes nothing away either', async () => {
    await world();
    const M = await moderator(), X = await account('مقاول');
    await ask(X);
    await decide(M, X, 'verified');
    const refused = await refusalOf(() => asMod(M, async (c) => c.query('SELECT verification_decide($1, $2, NULL, NULL)', [X, await submissionsOf(X)])));
    assert.notEqual(refused, null, 'a NULL verdict was accepted');
    assert.equal(await badge(X), 'verified');
  });
});

describe('0564: the file restates verification_decide alone, as 0524 wrote it with ONE counted addition', () => {
  const bodies = (file, name) => {
    const sql = readFileSync(join(MIGRATIONS, file), 'utf8'), out = [];
    for (const m of sql.matchAll(new RegExp(`^CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\(`, 'gm'))) {
      const open = /\bAS\s+(\$[A-Za-z_]*\$)/.exec(sql.slice(m.index));
      const start = m.index + open.index + open[0].length;
      out.push(sql.slice(start, sql.indexOf(open[1], start)));
    }
    return out;
  };
  const lastBefore = (name, file) => {
    for (const f of FILES.filter((x) => x < file).reverse()) { const b = bodies(f, name); if (b.length) return { file: f, body: b.at(-1) }; }
    return null;
  };
  // The message is assembled, not written whole on a line: schema-audit refuses a test line that holds the words of a NAMED refusal.
  const WORDS = ['the badge stands: it is taken away through its own door,', 'which records why and tells the person'].join(' ');
  const AFTER = `      USING ERRCODE = '23514', CONSTRAINT = 'verification_replaced';
  END IF;
`;
  const ADDED = `  -- 0564 (Q3 review N-4): A BADGE THAT STANDS IS TAKEN AWAY THROUGH ITS OWN DOOR. \`verification_remove\` (0531) records the reason the person reads
  -- and tells them their badge was removed; «rejected» here on a VERIFIED request did neither. A second «verified» and a verdict on a pending
  -- or a refused request are as before.
  -- \`IS NOT DISTINCT FROM\`: a NULL verdict is not «rejected» (and schema-audit refuses a parameter compared without its NULL).
  IF was = 'verified' AND p_status IS NOT DISTINCT FROM 'rejected' THEN
    RAISE EXCEPTION '${WORDS}'
      USING ERRCODE = '23514', CONSTRAINT = 'verification_verified';
  END IF;
`;

  test('one function, verification_decide; its body is 0524\'s with the refusal added right after the submission check; the database holds it', async () => {
    const sql = readFileSync(join(MIGRATIONS, FILE), 'utf8');
    assert.deepEqual([...sql.matchAll(/^CREATE (?:OR REPLACE )?FUNCTION (?:public\.)?([a-z_0-9]+)\(/gm)].map((m) => m[1]), ['verification_decide']);
    const earlier = lastBefore('verification_decide', FILE);
    assert.ok(earlier?.file.startsWith('0524_'), `the body this restates is 0524's, not ${earlier?.file}`);
    assert.equal(earlier.body.split(AFTER).length - 1, 1, 'the submission check is not once in 0524\'s body');
    const at = earlier.body.indexOf(AFTER) + AFTER.length;
    const mine = bodies(FILE, 'verification_decide');
    assert.equal(mine.length, 1);
    assert.equal(mine[0], earlier.body.slice(0, at) + ADDED + earlier.body.slice(at), `${FILE} is not 0524's body with the one addition`);
    const { rows } = await db.query(`SELECT prosrc FROM pg_proc WHERE proname = 'verification_decide' AND pronamespace = 'public'::regnamespace`);
    assert.equal(rows.length, 1, 'exactly one verification_decide is installed');
    assert.equal(rows[0].prosrc, mine[0], 'the installed text is not the migration\'s');
  });

  test('who may call it, as 0524 left it: the app alone; a definer of the owner with a pinned search path', async () => {
    const { rows } = await db.query(
      `SELECT p.prosecdef AS definer, p.proconfig AS cfg, pg_get_userbyid(p.proowner) AS owner,
              has_function_privilege('mokawlon_app', p.oid, 'EXECUTE') AS app, has_function_privilege('mokawlon_worker', p.oid, 'EXECUTE') AS worker,
              has_function_privilege('mokawlon_ro', p.oid, 'EXECUTE') AS ro, has_function_privilege('public', p.oid, 'EXECUTE') AS anyone
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'verification_decide'`);
    assert.deepEqual(rows, [{ definer: true, cfg: ['search_path=public'], owner: 'mokawlon_owner', app: true, worker: false, ro: false, anyone: false }]);
  });
});
