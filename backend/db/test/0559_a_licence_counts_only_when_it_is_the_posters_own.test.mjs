// منصة مقاولون — 0559 (legal issue 7): a licence counts only when it is the poster's own: REGA's holder, by ID number, is the person asking.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 8 Dec 2026, first-hand: «can we compare the ids ? the nafath id and the rega id ?», then «plan it end to end perfectly
// … cover all the cases». The API keys REGA's holder ID as Nafath's identity is keyed and asks `rega_holder_is_me`; someone else's
// is recorded through the one door as `not_holder`. This file holds the database's half: the comparison's three answers and its
// refusals, the new outcome recorded and told in its own words for both kinds, that it never fits an advertisement nor becomes
// the account's FAL, and the grants (a replace drops them). The routes' half is api/test/rega.db.test.ts.
// Every write is the app role's, signed in as the person, through the door; each notice is read in the receiver's own inbox.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
// Declared in backend/etl/fixtures/known-numbers.txt.
const ME = '+966552185901';
const UNVERIFIED = '+966552185902';
const PHONES = [ME, UNVERIFIED];
// Identities that start with 0, which no Saudi ID does: nobody's. Keyed as Nafath's door keys them (any 32-byte key will do:
// the database compares what it is given).
const KEY = Buffer.alloc(32, 5);
const keyed = (id) => createHmac('sha256', KEY).update(`nafath:${id}`).digest();
const MINE = keyed('0000000301'), THEIRS = keyed('0000000302');

let db, app, me, unverified;
let licence = 7400000000;
const nextLicence = () => String(++licence);

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  await db.connect(); await app.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
  const mk = async (phone, name) => (await db.query(
    'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
  me = await mk(ME, 'معلن'); unverified = await mk(UNVERIFIED, 'غير موثق');
  await db.query("INSERT INTO account_identity (account_id, national_id_hmac, full_name_ar) VALUES ($1, $2, '')", [me, MINE]);
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
  await db?.end(); await app?.end();
});

/** As the signed-in person (or nobody), in one transaction that commits. */
async function as(who, fn) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    if (who) await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    const r = await fn((sql, params = []) => app.query(sql, params));
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
const isMe = (who, holder) => as(who, (q) => q('SELECT rega_holder_is_me($1) AS v', [holder])).then((r) => r.rows[0].v);
const record = (who, kind, number, outcome, days = null) =>
  as(who, (q) => q(`SELECT rega_check_record($1, $2, $3, NULL::smallint, $4,
                      CASE WHEN $5::int IS NULL THEN NULL ELSE (now() AT TIME ZONE 'Asia/Riyadh')::date + $5::int END) AS id`,
    [kind, number, kind === 'ad' ? 'villa' : null, outcome, days])).then((r) => r.rows[0].id);
const lastNotice = async (who) => (await db.query(
  'SELECT title, body FROM notifications WHERE account_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1', [who])).rows[0];
const may = async (role, signature) => (await db.query(
  "SELECT has_function_privilege($1, $2, 'EXECUTE') AS ok", [role, signature])).rows[0].ok;

describe('0559 rega_holder_is_me: is REGA\'s holder the caller', () => {
  test('true for the caller\'s own identity, false for another\'s, NULL for a caller with no Nafath identity', async () => {
    assert.equal(await isMe(me, MINE), true);
    assert.equal(await isMe(me, THEIRS), false);
    assert.equal(await isMe(unverified, MINE), null, 'nobody to compare with: neither yes nor no');
    // Another account's identity is not the caller's, even when it is somebody's.
    await db.query("INSERT INTO account_identity (account_id, national_id_hmac, full_name_ar) VALUES ($1, $2, '')", [unverified, THEIRS]);
    try {
      assert.equal(await isMe(unverified, MINE), false, 'the holder is the other account\'s identity');
      assert.equal(await isMe(unverified, THEIRS), true, 'CONTROL: its own');
    } finally { await db.query('DELETE FROM account_identity WHERE account_id = $1', [unverified]); }
  });

  test('signed in only, and a holder is a 32-byte key', async () => {
    await assert.rejects(() => isMe(null, MINE), (e) => e.code === '42501');
    await assert.rejects(() => isMe(me, null), (e) => e.code === '22023');
    await assert.rejects(() => isMe(me, MINE.subarray(0, 31)), (e) => e.code === '22023');
    await assert.rejects(() => isMe(me, Buffer.concat([MINE, Buffer.alloc(1)])), (e) => e.code === '22023');
  });

  test('the app asks it; nobody else may', async () => {
    assert.equal(await may('mokawlon_app', 'rega_holder_is_me(bytea)'), true);
    for (const role of ['mokawlon_ro', 'mokawlon_worker', 'public']) {
      assert.equal(await may(role, 'rega_holder_is_me(bytea)'), false, role);
    }
  });
});

describe('0559 the one door records not_holder', () => {
  test('an ad licence someone else holds: recorded, told in its own words, no end date kept, never fits an advertisement', async () => {
    const number = nextLicence();
    const id = await record(me, 'ad', number, 'not_holder', 365);
    const kept = (await db.query('SELECT kind, outcome, expires_on FROM rega_checks WHERE id = $1', [id])).rows[0];
    assert.deepEqual(kept, { kind: 'ad', outcome: 'not_holder', expires_on: null });
    assert.deepEqual(await lastNotice(me), { title: 'لم يتم التحقق من ترخيص الإعلان',
      body: 'ترخيص الإعلان بهذا الرقم صادر لمعلن آخر لدى الهيئة العامة للعقار، ولا يُنشر الإعلان إلا من حساب صاحب الترخيص.' });
    const fits = (check) => as(me, (q) => q(
      "SELECT rega_ad_check_fits($1, $2, $3, 'villa', NULL::smallint) AS ends", [check, me, number])).then((r) => r.rows[0].ends);
    assert.equal(await fits(id), null, 'someone else\'s licence is no check an advertisement can name');
    assert.notEqual(await fits(await record(me, 'ad', number, 'valid', 365)), null, 'CONTROL: a valid check of the same number fits');
  });

  test('a FAL someone else holds: recorded, told, and the account\'s FAL is left as it was', async () => {
    const mine = nextLicence();
    await record(me, 'fal', mine, 'valid', 200);
    const before = (await db.query(
      'SELECT fal_number, fal_verified_at, fal_expires_on, fal_lapsed_at FROM accounts WHERE id = $1', [me])).rows[0];
    assert.equal(before.fal_number, mine, 'CONTROL: a valid FAL is the account\'s');
    const id = await record(me, 'fal', nextLicence(), 'not_holder');
    assert.equal((await db.query('SELECT outcome FROM rega_checks WHERE id = $1', [id])).rows[0].outcome, 'not_holder');
    assert.deepEqual(await lastNotice(me), { title: 'لم يتم التحقق من رخصة فال',
      body: 'رخصة فال بهذا الرقم صادرة لشخص آخر لدى الهيئة العامة للعقار، ولا تُضاف إلى حسابك إلا رخصة فال الصادرة باسمك.' });
    assert.deepEqual((await db.query(
      'SELECT fal_number, fal_verified_at, fal_expires_on, fal_lapsed_at FROM accounts WHERE id = $1', [me])).rows[0], before);
  });

  test('the list of outcomes is still closed: the door and the table refuse a word REGA cannot say', async () => {
    await assert.rejects(() => record(me, 'ad', nextLicence(), 'not_mine'), (e) => e.code === '22023');
    await assert.rejects(() => db.query(
      "INSERT INTO rega_checks (account_id, kind, number, property_type, outcome) VALUES ($1, 'ad', '1', 'villa', 'not_mine')", [me]),
    (e) => e.code === '23514' && e.constraint === 'rega_checks_outcome_known');
    await assert.rejects(() => db.query(
      "INSERT INTO rega_checks (account_id, kind, number, property_type, outcome) VALUES ($1, 'ad', '1', 'villa', NULL)", [me]),
    (e) => e.code === '23502' || (e.code === '23514' && e.constraint === 'rega_checks_outcome_known'));
  });

  test('the door kept its grants: the app only', async () => {
    const door = 'rega_check_record(text, text, text, smallint, text, date)';
    assert.equal(await may('mokawlon_app', door), true);
    for (const role of ['mokawlon_ro', 'mokawlon_worker', 'public']) assert.equal(await may(role, door), false, role);
  });
});
