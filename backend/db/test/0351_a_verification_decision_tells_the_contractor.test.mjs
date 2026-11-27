// منصة مقاولون — 0351: a moderator's verdict on a verification request tells the contractor, in Firebase's words.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const PH = { a: '+966552180350', b: '+966552180351', modA: '+966552180352', modB: '+966552180353' };

let db, app;
const sessionOf = new Map();
const id = {};
before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
  for (const [k, phone] of Object.entries(PH)) {
    id[k] = (await db.query(
      `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'مؤسسة البناء الحديث', true) RETURNING id`,
      [phone])).rows[0].id;
  }
  for (const mod of [id.modA, id.modB]) {
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
    const session = (await db.query(
      `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
       VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days')
       RETURNING id`, [mod])).rows[0].id;
    await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
       VALUES ($1, $2, now() + interval '12 hours')`, [mod, session]);
    sessionOf.set(mod, session);
  }
  // THE FIXTURE IS ONLY A FIXTURE IF IT WORKS: an elevation that is not live makes every
  // refusal below the wrong refusal, and every notice-free arm vacuous.
  const live = await asApp(id.modA, 'SELECT app_is_moderator() AS v', [], sessionOf.get(id.modA));
  assert.equal(live.rows[0].v, true, 'the elevation fixture is not live');
});
after(async () => {
  await db?.query('DELETE FROM rate_limits WHERE key = ANY($1)', [Object.values(id)]);
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [Object.values(PH)]);
  await db?.end(); await app?.end();
});

async function asApp(who, sql, params = [], session = null) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    if (session) await app.query("SELECT set_config('app.session_id', $1, true)", [session]);
    const r = await app.query(sql, params);
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}

/** A fresh ask from `who`: the request and its document, as the owner writes them (0110's tests do the same). */
async function ask(who) {
  await db.query('DELETE FROM verification_requests WHERE account_id = $1', [who]);
  await db.query('DELETE FROM verification_documents WHERE account_id = $1', [who]);
  await db.query('DELETE FROM notifications WHERE account_id = $1', [who]);
  await db.query(`INSERT INTO verification_documents (account_id, ordinal, object_path) VALUES ($1, 1, $2)`,
    [who, `verification/${who}/cr.jpg`]);
  // As the contractor, as verification_submit runs (0373): the moderators' digest leaves out the one who asked, so
  // a moderator's own ask, which this file refuses as "party", writes nothing to their inbox.
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.account_id', $1, true)", [who]);
    await db.query(
      `INSERT INTO verification_requests (account_id, contractor_name, document, document_number, document_ordinal)
       VALUES ($1, 'مؤسسة البناء الحديث', 'commercialRegistration', '1010101010', 1)`, [who]);
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
const submissionsOf = async (who) => (await db.query(
  'SELECT submissions FROM verification_requests WHERE account_id = $1', [who])).rows[0].submissions;
const decide = async (mod, who, status, note = null, submissions = null) => asApp(mod,
  'SELECT verification_decide($1, $2, $3::verification_status, $4)',
  [who, submissions ?? await submissionsOf(who), status, note], sessionOf.get(mod));
const noticesFor = async (who) => (await db.query(
  `SELECT id, title, body, type::text AS type, target_type::text AS target_type, target_id, actor_id, by_system
     FROM notifications WHERE account_id = $1 ORDER BY created_at, id`, [who])).rows;

describe('0351 the verdict tells the contractor', () => {
  test('replacing the door kept who may call it: the app, and nobody else', async () => {
    // bootstrap.sql's event trigger revokes a replaced definer from the app and the worker; 0351 restates 0284's grant.
    const can = async (role) => (await db.query(
      `SELECT has_function_privilege($1, 'verification_decide(uuid,integer,verification_status,text)', 'EXECUTE') AS v`,
      [role])).rows[0].v;
    assert.equal(await can('mokawlon_app'), true, 'P5 cannot call the verdict door: every verdict answers 42501');
    assert.equal(await can('mokawlon_worker'), false);
    assert.equal(await can('mokawlon_ro'), false);
  });

  test('a rejection: Firebase\'s title, the moderator\'s note as the body, no actor, and its push queued', async () => {
    await ask(id.a);
    assert.deepEqual(await noticesFor(id.a), [], 'the ask itself wrote a notice to the contractor');
    await decide(id.modA, id.a, 'rejected', '  الصورة غير واضحة  ');
    const told = await noticesFor(id.a);
    assert.equal(told.length, 1, 'the contractor was not told of the verdict, or told twice');
    const [n] = told;
    assert.equal(n.title, 'لم يتم قبول طلب التوثيق');
    assert.equal(n.body, 'الصورة غير واضحة', 'the body is not the note the request now holds');
    assert.equal(n.type, 'moderation');
    assert.equal(n.target_type, 'worker');
    assert.equal(n.target_id, id.a, 'the tap does not open the contractor\'s own profile');
    assert.equal(n.by_system, true, 'the notice is metered against the moderator');
    // An actor would name the moderator to the contractor, and the inbox (K1) hides a row whose actor the
    // reader blocked — so a contractor who blocked that account would never learn the verdict.
    assert.equal(n.actor_id, null, 'the notice names the moderator who decided');
    assert.equal((await db.query('SELECT count(*)::int AS c FROM outbox WHERE dedupe_key = $1',
      ['push:' + n.id])).rows[0].c, 1, 'the verdict is never pushed to the contractor\'s phone');
  });

  test('an approval with no note: «تم توثيق حسابك», and the request\'s default sentence as the body', async () => {
    await ask(id.a);
    await decide(id.modA, id.a, 'verified');
    const told = await noticesFor(id.a);
    assert.deepEqual(told.map((n) => [n.title, n.body]), [['تم توثيق حسابك', 'تم توثيق حسابك بعد المراجعة']]);
    const note = (await db.query('SELECT note FROM verification_requests WHERE account_id = $1', [id.a])).rows[0].note;
    assert.equal(told[0].body, note, 'the notice and the request say different things');
  });

  test('a blank note is a blank note: the rejection\'s default sentence', async () => {
    await ask(id.a);
    await decide(id.modA, id.a, 'rejected', '   ');
    assert.deepEqual((await noticesFor(id.a)).map((n) => [n.title, n.body]),
      [['لم يتم قبول طلب التوثيق', 'لم يتم قبول طلب التوثيق بعد المراجعة']]);
  });

  test('once per decision: the same verdict by the same moderator again tells nobody; a changed mind, or another moderator, does', async () => {
    await ask(id.a);
    await decide(id.modA, id.a, 'rejected', 'الصورة غير واضحة');
    await decide(id.modA, id.a, 'rejected', 'الصورة غير واضحة');
    assert.equal((await noticesFor(id.a)).length, 1, 'a repeated verdict told the contractor twice');
    await decide(id.modA, id.a, 'verified');
    assert.deepEqual((await noticesFor(id.a)).map((n) => n.title), ['لم يتم قبول طلب التوثيق', 'تم توثيق حسابك'],
      'a moderator who changed their mind did not tell the contractor');
    await decide(id.modB, id.a, 'verified');
    assert.equal((await noticesFor(id.a)).length, 3, 'another moderator\'s verdict told nobody');
  });

  test('a resubmission clears the last verdict, so the same moderator\'s same verdict on it tells again', async () => {
    await ask(id.a);
    await decide(id.modA, id.a, 'rejected', 'الصورة غير واضحة');
    await db.query('UPDATE verification_requests SET submitted_at = now() WHERE account_id = $1', [id.a]);
    await decide(id.modA, id.a, 'rejected', 'الصورة غير واضحة');
    assert.equal((await noticesFor(id.a)).length, 2, 'the verdict on the new submission told nobody');
  });

  test('a refused verdict tells nobody: replaced, his own request, not elevated, or a word that is not a verdict', async () => {
    await ask(id.a);
    const seen = await submissionsOf(id.a);
    await db.query('UPDATE verification_requests SET submitted_at = now() WHERE account_id = $1', [id.a]);
    await assert.rejects(() => decide(id.modA, id.a, 'verified', null, seen),
      (e) => e.constraint === 'verification_replaced');
    // Party (0524): a moderator deciding their own ask. It was `verification_routed` while the door asked `accounts_related`, whose first arm is the
    // identity; the tie bar is gone for verification and the identity is a line of its own.
    await ask(id.modA);
    await assert.rejects(() => decide(id.modA, id.modA, 'verified'), (e) => e.constraint === 'verification_party');
    assert.deepEqual(await noticesFor(id.modA), []);
    // Not elevated: no session named, so app_is_moderator() is false.
    const now = await submissionsOf(id.a);
    await assert.rejects(() => asApp(id.modA, 'SELECT verification_decide($1, $2, $3::verification_status, $4)',
      [id.a, now, 'verified', null]), (e) => e.constraint === 'moderator_elevated');
    await assert.rejects(() => decide(id.modA, id.a, 'pending'), (e) => e.constraint === 'verdict_status');
    assert.deepEqual(await noticesFor(id.a), [], 'a refused verdict wrote a notice');
  });

  test('the longest note the request keeps fits the notice: five hundred characters, the body\'s own limit', async () => {
    await ask(id.b);
    await decide(id.modA, id.b, 'rejected', 'ب'.repeat(700));
    const [n] = await noticesFor(id.b);
    assert.equal(n.body.length, 500, 'a long note failed the decision or was cut differently from the request');
  });
});
