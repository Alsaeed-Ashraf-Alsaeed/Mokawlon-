// منصة مقاولون — 0484: the publisher's licences are checked at REGA (the owner, 18 Nov 2026, first-hand).
//
// Every write here is made the way production makes it: the app role, signed in as the person, through the door; the
// sweeps as the worker role. Each notice is read in the receiver's own `notifications`.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
// Declared in backend/etl/fixtures/known-numbers.txt.
const BROKER = '+966552180500';
const OWNER = '+966552180501';
const OTHER = '+966552180502';
const MOD = '+966552180503';
const PHONES = [BROKER, OWNER, OTHER, MOD];

let db, app, worker, broker, owner, other, mod, modSession;
const UNCHECKED = (e) => e.code === '23514' && e.constraint === 'properties_ad_licence_unchecked';
const HIDDEN = (e) => e.code === '23514' && e.constraint === 'properties_fal_hidden';

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: APP_URL });
  worker = new pg.Client({ connectionString: WORKER_URL });
  await db.connect(); await app.connect(); await worker.connect();
  assert.equal((await app.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_app');
  assert.equal((await worker.query('SELECT current_user AS u')).rows[0].u, 'mokawlon_worker');
  await db.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
  const mk = async (phone, name) => (await db.query(
    `INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id`, [phone, name])).rows[0].id;
  broker = await mk(BROKER, 'وسيط'); owner = await mk(OWNER, 'مالك'); other = await mk(OTHER, 'آخر');
  mod = await mk(MOD, 'مشرف');
  await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [mod]);
  modSession = (await db.query(
    `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
     VALUES ($1, gen_random_uuid(), sha256(gen_random_uuid()::text::bytea), now() + interval '30 days')
     RETURNING id`, [mod])).rows[0].id;
  await db.query(
    `INSERT INTO moderator_elevations (account_id, session_id, expires_at)
     VALUES ($1, $2, now() + interval '12 hours')`, [mod, modSession]);
});
after(async () => {
  await db?.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
  await db?.end(); await app?.end(); await worker?.end();
});

/** As the signed-in person, in one transaction that commits. */
async function as(who, fn) {
  await app.query('BEGIN');
  try {
    await app.query("SELECT set_config('app.role', 'user', true)");
    await app.query("SELECT set_config('app.account_id', $1, true)", [who]);
    if (who === mod) await app.query("SELECT set_config('app.session_id', $1, true)", [modSession]);
    const r = await fn((sql, params = []) => app.query(sql, params));
    await app.query('COMMIT');
    return r;
  } catch (e) { await app.query('ROLLBACK'); throw e; }
}
const record = (who, kind, number, outcome, { type = 'villa', city = null, days = 365 } = {}) =>
  as(who, (q) => q(`SELECT rega_check_record($1, $2, $3, $4::smallint, $5,
                      CASE WHEN $6::int IS NULL THEN NULL ELSE (now() AT TIME ZONE 'Asia/Riyadh')::date + $6::int END) AS id`,
    [kind, number, kind === 'ad' ? type : null, kind === 'ad' ? city : null, outcome,
     outcome === 'valid' ? days : null])).then((r) => r.rows[0].id);
const sweep = (fn) => worker.query(`SELECT ${fn}(200) AS n`).then((r) => r.rows[0].n);
const notices = (who) => db.query(
  'SELECT title, body, opens::text AS opens FROM notifications WHERE account_id = $1 ORDER BY created_at, id', [who])
  .then((r) => r.rows);
const clearNotices = (who) => db.query('DELETE FROM notifications WHERE account_id = $1', [who]);
const row = (id) => db.query('SELECT * FROM properties WHERE id = $1', [id]).then((r) => r.rows[0]);

let n = 0;
let licence = 7100000000;
const nextLicence = () => String(++licence);
/** An advertisement by `who`, through the app role, with its three photographs, naming `check` when given. */
async function advert(who, { role = 'owner', number, check = null, fal = '', group = 'sale', type = 'villa' } = {}) {
  const tag = `${++n}-${Date.now()}`;
  return as(who, async (q) => {
    const id = (await q(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, advertiser_role,
                               ad_license_number, ad_license_expiry, fal_license_number, ad_licence_check_id)
       VALUES ($1, $2, 'فيلا للبيع في حي النرجس', $3, $9, $4, 400, $5::advertiser_role, $6,
               CASE WHEN $4 = 'wanted' THEN NULL ELSE (now() AT TIME ZONE 'Asia/Riyadh')::date + 30 END, $7, $8)
       RETURNING id`,
      [who, `فيلا-${tag}`, type, group, role, number, fal, check, group === 'wanted' ? 'wantedBuy' : group]))
      .rows[0].id;
    for (const i of [1, 2, 3]) {
      await q('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [id, i, `https://files.mokawlon.com/public/images/${tag}-${i}.webp`]);
    }
    return id;
  });
}
/** Its run over: the one case an approval switches an advertisement back on (0350), so the arms that keep it off are reached. */
async function runEnded(id) {
  await db.query("SELECT set_config('app.role', 'etl', false)");
  try { await db.query("UPDATE properties SET expires_at = now() - interval '1 day' WHERE id = $1", [id]); }
  finally { await db.query("SELECT set_config('app.role', '', false)"); }
}
const approve = (id) => as(mod, (q) => q("SELECT property_review($1, 'approved', NULL, 60) AS o", [id]));

describe('0484 the one door into rega_checks', () => {
  test('every answer is recorded and tells the person in its own words; «unavailable» is recorded and tells nobody', async () => {
    await clearNotices(owner);
    const words = {
      valid: 'تم التحقق من ترخيص الإعلان', not_found: 'لم نجد ترخيص الإعلان', expired: 'ترخيص الإعلان منتهي',
      city_mismatch: 'مدينة ترخيص الإعلان', type_mismatch: 'نوع العقار في ترخيص الإعلان',
    };
    for (const outcome of Object.keys(words)) await record(owner, 'ad', nextLicence(), outcome);
    await record(owner, 'ad', nextLicence(), 'unavailable');
    const got = await notices(owner);
    assert.equal(got.length, 5, 'one notice per answer, none for «unavailable»');
    for (const [i, outcome] of Object.keys(words).entries()) {
      assert.ok((got[i].title + got[i].body).includes(words[outcome]), `${outcome}: ${got[i].title} ${got[i].body}`);
    }
    const kept = await db.query("SELECT outcome FROM rega_checks WHERE account_id = $1 AND kind = 'ad' ORDER BY id", [owner]);
    assert.deepEqual(kept.rows.map((r) => r.outcome),
      ['valid', 'not_found', 'expired', 'city_mismatch', 'type_mismatch', 'unavailable']);
  });

  test('a «valid» needs an end after today, a word REGA can say, and a caller', async () => {
    await assert.rejects(() => record(owner, 'ad', nextLicence(), 'valid', { days: 0 }), (e) => e.code === '22023');
    await assert.rejects(() => record(owner, 'ad', nextLicence(), null), (e) => e.code === '22023');
    await assert.rejects(() => record(owner, 'fal', nextLicence(), 'city_mismatch'), (e) => e.code === '23514');
    // A FAL names no place: one sent with a city is refused, not emptied.
    await assert.rejects(() => as(owner, (q) => q(
      "SELECT rega_check_record('fal', $1, NULL, 1::smallint, 'not_found', NULL::date)", [nextLicence()])),
    (e) => e.code === '23514' && e.constraint === 'rega_checks_fal_has_no_place');
    await app.query('BEGIN');
    await assert.rejects(() => app.query(
      "SELECT rega_check_record('ad', '7000000001', 'villa', NULL::smallint, 'not_found', NULL::date)"),
    (e) => e.code === '42501');
    await app.query('ROLLBACK');
  });

  test('the checks are nobody\'s to read but the doors\'', async () => {
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.account_id', $1, true)", [owner]);
    await assert.rejects(() => app.query('SELECT * FROM rega_checks'), (e) => e.code === '42501');
    await app.query('ROLLBACK');
  });

  test('the marks are the doors\' to write: a person names neither the FAL hiding nor the reminder on an ad, nor their FAL', async () => {
    for (const sql of [
      "UPDATE properties SET fal_hidden_at = NULL WHERE owner_id = app_account_id()",
      "UPDATE properties SET licence_reminded_expiry = NULL WHERE owner_id = app_account_id()",
      "UPDATE accounts SET fal_expires_on = '2099-01-01' WHERE id = app_account_id()",
      "UPDATE accounts SET fal_lapsed_at = NULL WHERE id = app_account_id()",
    ]) {
      await assert.rejects(() => as(owner, (q) => q(sql)), (e) => e.code === '42501', sql);
    }
    // Born hidden is refused at the grant first (the trigger's own arm is the second layer, behind it).
    await assert.rejects(() => as(owner, (q) => q(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, fal_hidden_at)
       VALUES (app_account_id(), 'x-born-hidden', 'فيلا', 'villa', 'sale', 'sale', 400, now())`)), (e) => e.code === '42501');
  });
});

describe('0484 an advertisement names the check of its own licence', () => {
  test('the fitting check gives REGA\'s end date; another owner\'s, number, type, city, or a day-old one is refused', async () => {
    const number = nextLicence();
    const check = await record(owner, 'ad', number, 'valid', { days: 200 });
    const id = await advert(owner, { number, check });
    const r = await row(id);
    const today = (await db.query("SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date + 200 AS d")).rows[0].d;
    assert.equal(r.ad_license_expiry.toISOString(), today.toISOString(), 'the date is REGA\'s, not the one typed');

    // CONTROL beside each refusal: the same insert with the fitting check went through above.
    const mine = await record(owner, 'ad', nextLicence(), 'valid');
    await assert.rejects(() => advert(other, { number: licence.toString(), check: mine }), UNCHECKED, 'another owner\'s');
    await assert.rejects(() => advert(owner, { number: nextLicence(), check: mine }), UNCHECKED, 'another number');
    const forFlat = await record(owner, 'ad', nextLicence(), 'valid', { type: 'apartment' });
    await assert.rejects(() => advert(owner, { number: licence.toString(), check: forFlat }), UNCHECKED, 'another type');
    // The advert names no city; a check made for one does not fit it.
    const forCity = await record(owner, 'ad', nextLicence(), 'valid', { city: 1 });
    await assert.rejects(() => advert(owner, { number: licence.toString(), check: forCity }), UNCHECKED, 'another city');
    const refused = await record(owner, 'ad', nextLicence(), 'not_found');
    await assert.rejects(() => advert(owner, { number: licence.toString(), check: refused }), UNCHECKED, 'a refusal');
    const old = await record(owner, 'ad', nextLicence(), 'valid');
    await db.query("UPDATE rega_checks SET checked_at = now() - interval '25 hours' WHERE id = $1", [old]);
    await assert.rejects(() => advert(owner, { number: licence.toString(), check: old }), UNCHECKED, 'a day old');
  });

  test('changing the number, the type or the city under the same check is refused (A3); other edits are not held', async () => {
    const number = nextLicence();
    const check = await record(owner, 'ad', number, 'valid');
    const id = await advert(owner, { number, check });
    await assert.rejects(() => as(owner, (q) => q('UPDATE properties SET ad_license_number = $2 WHERE id = $1',
      [id, nextLicence()])), UNCHECKED);
    await assert.rejects(() => as(owner, (q) => q("UPDATE properties SET property_type = 'apartment' WHERE id = $1",
      [id])), UNCHECKED);
    // CONTROL: the title is not the licence's.
    await as(owner, (q) => q("UPDATE properties SET title = 'فيلا واسعة للبيع' WHERE id = $1", [id]));
    // Even a day later: an edit that leaves the licence alone does not ask for a new check.
    await db.query("UPDATE rega_checks SET checked_at = now() - interval '3 days' WHERE id = $1", [check]);
    await as(owner, (q) => q("UPDATE properties SET title = 'فيلا واسعة جدًا للبيع' WHERE id = $1", [id]));
  });

  test('a licence on another standing advertisement is in use; a refused, deleted or retired one is not (A5)', async () => {
    const number = nextLicence();
    const id = await advert(owner, { number, check: await record(owner, 'ad', number, 'valid') });
    const inUse = (except) => as(other, (q) => q('SELECT ad_licence_in_use($1, $2) AS v', [number, except]))
      .then((r) => r.rows[0].v);
    assert.equal(await inUse(null), true);
    assert.equal(await inUse(id), false, 'the advertisement itself, being edited');
    await as(mod, (q) => q("SELECT property_review($1, 'rejected', 'رقم الترخيص لا يخص هذا العقار', 60)", [id]));
    assert.equal(await inUse(null), false, 'refused');
  });
});

describe('0484 FAL, once per account', () => {
  let fal, ad, wanted, asOwner, paused;
  test('a valid FAL is the account\'s, with its end date and the badge', async () => {
    await clearNotices(broker);
    fal = nextLicence();
    await record(broker, 'fal', fal, 'valid', { days: 40 });
    const a = (await db.query('SELECT fal_number, fal_expires_on, fal_lapsed_at FROM accounts WHERE id = $1', [broker])).rows[0];
    assert.equal(a.fal_number, fal);
    assert.equal(a.fal_lapsed_at, null);
    assert.equal((await as(other, (q) => q('SELECT account_fal_current($1) AS v', [broker]))).rows[0].v, true);
    assert.equal((await as(other, (q) => q('SELECT account_fal_current($1) AS v', [owner]))).rows[0].v, false,
      'an account that never verified FAL has no badge');
    const got = await notices(broker);
    assert.equal(got.length, 1);
    assert.match(got[0].title, /تم التحقق من رخصة فال/);

    const n1 = nextLicence();
    ad = await advert(broker, { role: 'broker', number: n1, check: await record(broker, 'ad', n1, 'valid'), fal });
    const n2 = nextLicence();
    asOwner = await advert(broker, { role: 'owner', number: n2, check: await record(broker, 'ad', n2, 'valid') });
    wanted = await advert(broker, { role: 'broker', number: '', group: 'wanted', fal });
    const n6 = nextLicence();
    paused = await advert(broker, { role: 'broker', number: n6, check: await record(broker, 'ad', n6, 'valid'), fal });
    for (const id of [ad, asOwner, paused]) await approve(id);
    // Paused by its broker before the FAL ends: the lapse does not mark it, and nothing may switch it on meanwhile.
    await as(broker, (q) => q('UPDATE properties SET is_active = false WHERE id = $1', [paused]));
  });

  test('reminded 30 days before, then 7, once each (F4)', async () => {
    await clearNotices(broker);
    await sweep('fal_expiry_sweep');
    await sweep('fal_expiry_sweep');
    assert.equal((await notices(broker)).length, 0, '40 days out: no reminder yet');
    await db.query("UPDATE accounts SET fal_expires_on = (now() AT TIME ZONE 'Asia/Riyadh')::date + 20 WHERE id = $1", [broker]);
    await sweep('fal_expiry_sweep'); await sweep('fal_expiry_sweep');
    await db.query("UPDATE accounts SET fal_expires_on = (now() AT TIME ZONE 'Asia/Riyadh')::date + 5 WHERE id = $1", [broker]);
    await sweep('fal_expiry_sweep'); await sweep('fal_expiry_sweep');
    const got = await notices(broker);
    assert.deepEqual(got.map((x) => x.title), ['رخصة فال تنتهي قريبًا', 'رخصة فال تنتهي قريبًا']);
    assert.equal((await row(ad)).is_active, true, 'a reminder hides nothing');
  });

  test('on the end date: the badge goes, every live broker ad is hidden, one notice; «مالك» and «مطلوب» stay (F5, F9, N6)', async () => {
    await clearNotices(broker);
    await db.query("UPDATE accounts SET fal_expires_on = (now() AT TIME ZONE 'Asia/Riyadh')::date WHERE id = $1", [broker]);
    assert.ok(await sweep('fal_expiry_sweep') >= 1);
    await sweep('fal_expiry_sweep');
    const hidden = await row(ad);
    assert.equal(hidden.is_active, false);
    assert.ok(hidden.fal_hidden_at);
    assert.equal(hidden.status, 'approved', 'the sweep is not an edit');
    assert.equal((await row(asOwner)).is_active, true, 'posted as «مالك»: no FAL needed');
    assert.equal((await row(wanted)).fal_hidden_at, null, 'a «مطلوب» ad needs Nafath only');
    assert.equal((await row(paused)).fal_hidden_at, null, 'paused by its owner: the sweep hides only what is live');
    const got = await notices(broker);
    assert.equal(got.length, 1, 'one notice, not one per ad');
    assert.equal(got[0].title, 'انتهت رخصة فال');
    assert.match(got[0].body, /أُخفيت إعلاناتك العقارية حتى تجديدها/);
    assert.equal(got[0].opens, 'myProperties');
    assert.equal((await as(other, (q) => q('SELECT account_fal_current($1) AS v', [broker]))).rows[0].v, false);
    assert.equal((await db.query('SELECT count(*)::int AS c FROM properties_live WHERE id = $1', [ad])).rows[0].c, 0);
  });

  test('hidden, it cannot be switched on by its owner, nor by an approval after an edit (F8)', async () => {
    await assert.rejects(() => as(broker, (q) => q('UPDATE properties SET is_active = true WHERE id = $1', [ad])), HIDDEN);
    // F8: the edit itself is allowed, and sends it for review.
    await as(broker, (q) => q("UPDATE properties SET title = 'فيلا للبيع بسعر جديد' WHERE id = $1", [ad]));
    assert.equal((await row(ad)).status, 'pending');
    await clearNotices(broker);
    await approve(ad);
    const after = await row(ad);
    assert.equal(after.status, 'approved');
    assert.equal(after.is_active, false, 'the approval brought back an ad hidden for FAL');
    assert.match((await notices(broker))[0].body, /مخفي حتى تجديد رخصة فال/);
    // A broker's ad paused before the lapse holds through the lapse itself: not by its owner's switch, nor by an
    // approval after an edit.
    await assert.rejects(() => as(broker, (q) => q('UPDATE properties SET is_active = true WHERE id = $1', [paused])), HIDDEN);
    await as(broker, (q) => q("UPDATE properties SET title = 'فيلا للبيع متوقفة مؤقتًا' WHERE id = $1", [paused]));
    await runEnded(paused);
    await approve(paused);
    assert.equal((await row(paused)).is_active, false, 'an approval switched on a broker ad while the FAL has lapsed');
    // The mark holds by itself, not through the lapse: a hidden ad its broker turned into «مالك» (where the lapse no
    // longer reaches) stays off, by its owner's switch and by an approval, until the renewal.
    const n5 = nextLicence();
    const turned = await advert(broker, { role: 'owner', number: n5, check: await record(broker, 'ad', n5, 'valid') });
    await db.query('UPDATE properties SET is_active = false, fal_hidden_at = now() WHERE id = $1', [turned]);
    await assert.rejects(() => as(broker, (q) => q('UPDATE properties SET is_active = true WHERE id = $1', [turned])), HIDDEN);
    await as(broker, (q) => q("UPDATE properties SET title = 'فيلا للبيع من المالك' WHERE id = $1", [turned]));
    await runEnded(turned);
    await approve(turned);
    const turnedAfter = await row(turned);
    assert.equal(turnedAfter.status, 'approved');
    assert.equal(turnedAfter.is_active, false, 'an approval brought back an ad still marked hidden');
    await db.query('UPDATE properties SET deleted_at = now() WHERE id = $1', [turned]);
    // And a new broker ad is refused while the FAL has lapsed.
    const n3 = nextLicence();
    await assert.rejects(() => advert(broker, { role: 'broker', number: n3, check: '00000000-0000-0000-0000-000000000000', fal }),
      (e) => e.code === '23514');
  });

  test('renewed: the hidden ads come back by themselves, one notice «عادت إعلاناتك»; one whose ad licence ended is retired (F6)', async () => {
    const n4 = nextLicence();
    // A second hidden ad whose ad licence ends before the renewal.
    await db.query("UPDATE accounts SET fal_lapsed_at = NULL WHERE id = $1", [broker]);
    const second = await advert(broker, { role: 'broker', number: n4, check: await record(broker, 'ad', n4, 'valid'), fal });
    await approve(second);
    await db.query('UPDATE accounts SET fal_lapsed_at = now() WHERE id = $1', [broker]);
    await db.query(`UPDATE properties SET is_active = false, fal_hidden_at = now() WHERE id = $1`, [second]);
    await db.query("SELECT set_config('app.role', 'etl', false)");
    await db.query("UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date - 1 WHERE id = $1", [second]);
    await db.query("SELECT set_config('app.role', '', false)");
    await clearNotices(broker);

    await record(broker, 'fal', nextLicence(), 'valid', { days: 365 });
    const back = await row(ad);
    assert.equal(back.is_active, true);
    assert.equal(back.fal_hidden_at, null);
    assert.equal((await db.query('SELECT count(*)::int AS c FROM properties_live WHERE id = $1', [ad])).rows[0].c, 1,
      'back on the board, without another review');
    const retired = await row(second);
    assert.equal(retired.is_active, false);
    assert.equal(retired.fal_hidden_at, null);
    assert.ok(retired.licence_retired_at, 'its ad licence ended meanwhile: the licence\'s own retirement');
    assert.equal((await row(paused)).is_active, false, 'paused by its owner, it stays paused: the renewal brings back the hidden only');
    const got = await notices(broker);
    assert.deepEqual(got.map((x) => x.title), ['عادت إعلاناتك', 'تم التحقق من رخصة فال']);
    assert.equal(got[0].opens, 'myProperties');
    const a = (await db.query('SELECT fal_number, fal_lapsed_at, fal_reminded_days FROM accounts WHERE id = $1', [broker])).rows[0];
    assert.equal(a.fal_lapsed_at, null);
    assert.equal(a.fal_reminded_days, null, 'the next end date is reminded again');
    assert.notEqual(a.fal_number, fal, 'a new FAL number replaces the old one (F10)');
  });
});

describe('0484 the ad licence\'s end', () => {
  test('reminded once, 7 days before, with a new advertisement as the remedy; on the day hidden «مخفي لانتهاء ترخيص الإعلان» (A6, A8; the words since 0549)', async () => {
    const number = nextLicence();
    const id = await advert(owner, { number, check: await record(owner, 'ad', number, 'valid', { days: 6 }) });
    await approve(id);
    await clearNotices(owner);
    await sweep('property_licence_remind_sweep');
    await sweep('property_licence_remind_sweep');
    let got = await notices(owner);
    assert.equal(got.length, 1, 'once per end date');
    assert.equal(got[0].title, 'ترخيص إعلانك العقاري ينتهي قريبًا');
    // 0549 (legal issue 6): the renewal cannot be written onto the live advertisement, so the reminder says what happens and the remedy.
    assert.match(got[0].body, /^ينتهي ترخيص إعلان «[^»]+» في \d{4}-\d{2}-\d{2}\. بعد هذا التاريخ يُخفى الإعلان، والإعلان العقاري لا يُعدَّل بعد نشره، /);
    assert.match(got[0].body, /فلعرضه من جديد أصدر ترخيصًا جديدًا من منصة الهيئة العامة للعقار وأضف إعلانًا جديدًا به\.$/);
    assert.doesNotMatch(got[0].body, /حدّث الإعلان|عدّل/, 'no edit is named');
    assert.equal((await row(id)).status, 'approved', 'the reminder is not an edit');

    await db.query("SELECT set_config('app.role', 'etl', false)");
    await db.query("UPDATE properties SET ad_license_expiry = (now() AT TIME ZONE 'Asia/Riyadh')::date WHERE id = $1", [id]);
    await db.query("SELECT set_config('app.role', '', false)");
    await clearNotices(owner);
    await sweep('property_licence_sweep');
    got = await notices(owner);
    assert.equal(got.length, 1);
    // 0549 (legal issue 6): a published advertisement is not edited, so the remedy is a new licence and a new advertisement.
    assert.match(got[0].body, /مخفي لانتهاء ترخيص الإعلان/);
    assert.match(got[0].body, /ثم احذف هذا الإعلان وأضف إعلانًا جديدًا به\./);
  });
});
