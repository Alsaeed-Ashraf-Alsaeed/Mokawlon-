// منصة مقاولون — 0560 (legal issue 8): REGA's request for a user's details is answered from one lookup, and every lookup is logged.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// REGA's advertising rules, 2026, Art. 8(10): what the Authority asks about an advertisement or an advertiser, within two
// working days. The owner, 8 Dec 2026, first-hand: «good do it» (the owner handles it; a command only the owner runs; the ID
// number included). This file holds the database's half: who each kind of lookup finds, every phone form, the deleted and
// the suspended, the caps and their «more», the log (one row per account, one naming nobody), the refusals that log
// nothing, and that no internet-facing role can run it or read the log. Opening the ID number is the API's
// (api/test/authority-report.db.test.ts); the command that runs both is backend/staging/box.sh's (held at the end here).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const role = (r) => OWNER_URL.replace('mokawlon_owner', r);
// Declared in backend/etl/fixtures/known-numbers.txt.
const POSTER = '+966552185903', OTHER = '+966552185904', CHANGED = '+966552185905', WAS = '+966552185906';
const PHONES = [POSTER, OTHER, CHANGED, WAS, '+966552185907'];
// Declared too, and nobody's: the lookup that finds no one.
const NOBODY = '+966552185908';
const TAG = `authority-0560-${process.pid}`;
// Licence numbers that are no tester number (70000000XX / 80000000XX) and nobody's.
const LICENCE = '7400560001', FAL = '8400560001', CROWDED = '7400560021';

let db, poster, other, changed, ad, slug;
const lookup = (kind, value, ref = 'REGA/0560', by = 'المالك') =>
  db.query('SELECT authority_lookup($1, $2, $3, $4) AS r', [kind, value, ref, by]).then((x) => x.rows[0].r);
const ids = (r) => r.accounts.map((a) => a.id);
const logged = async () => (await db.query(
  `SELECT reference, handled_by, looked_up_by, looked_up, account_id FROM authority_requests
    WHERE reference LIKE 'REGA/0560%' ORDER BY id`)).rows;

async function account(phone, name) {
  return (await db.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
}
/** An advertisement written straight in, with the three photographs the floor asks for. */
async function property(owner, fields = {}) {
  const f = { title: 'شقة للبيع في الحي', licence: LICENCE, fal: null, deleted: false, ...fields };
  await db.query('BEGIN');
  try {
    const { rows: [p] } = await db.query(
      `INSERT INTO properties (owner_id, slug, title, property_type, offer_type, offer_group, area, price, ad_license_number,
                               ad_license_expiry, fal_license_number, is_active, deleted_at)
       VALUES ($1, $2, $3, 'apartment', 'sale', 'sale', 120, 450000, $4, (now() AT TIME ZONE 'Asia/Riyadh')::date + 90, coalesce($5, ''),
               false, CASE WHEN $6 THEN now() END)
       RETURNING id, slug`, [owner, `${TAG}-${Math.random().toString(36).slice(2)}`, f.title, f.licence, f.fal, f.deleted]);
    for (const i of [1, 2, 3]) {
      await db.query('INSERT INTO property_images (property_id, ordinal, url) VALUES ($1, $2, $3)',
        [p.id, i, `https://files.example/${p.id}/${i}.jpg`]);
    }
    await db.query('COMMIT');
    return p;
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}
async function cleanup() {
  await db.query("DELETE FROM authority_requests WHERE reference LIKE 'REGA/0560%'");
  await db.query('DELETE FROM accounts WHERE phone = ANY($1) OR name LIKE $2', [PHONES, `${TAG}%`]);
}

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  await db.connect();
  await cleanup();
  poster = await account(POSTER, 'معلن');
  other = await account(OTHER, 'معلن آخر');
  changed = await account(CHANGED, 'غيّر رقمه');
  await db.query('UPDATE accounts SET previous_phone = $1, phone_changed_at = now() WHERE id = $2', [WAS, changed]);
  await db.query("INSERT INTO account_identity (account_id, national_id_hmac, national_id_enc, full_name_ar) VALUES ($1, $2, $3, 'الاسم من النفاذ')",
    [poster, Buffer.alloc(32, 1), Buffer.from('sealed-elsewhere')]);
  await db.query('UPDATE accounts SET fal_number = $1, fal_verified_at = now(), fal_expires_on = current_date + 100 WHERE id = $2', [FAL, poster]);
  ({ id: ad, slug } = await property(poster));
  await property(other, { title: 'فيلا محذوفة للبيع', deleted: true });
  await property(other, { title: 'أرض للبيع بالحي', licence: '7400560002', fal: FAL });
  await db.query(`INSERT INTO rega_checks (account_id, kind, number, property_type, outcome) VALUES ($1, 'ad', $2, 'apartment', 'not_found')`,
    [poster, LICENCE]);
});
after(async () => { await cleanup(); await db?.end(); });

describe('0560 who each lookup finds', () => {
  test('a phone, in every way a Saudi number is written, and the number an account had before', async () => {
    for (const typed of [POSTER, POSTER.slice(1), `00${POSTER.slice(1)}`, `0${POSTER.slice(4)}`, POSTER.slice(4),
      ' +966 55 218 5903 ', '055-218-5903', '٠٥٥٢١٨٥٩٠٣']) {
      assert.deepEqual(ids(await lookup('phone', typed)), [poster], JSON.stringify(typed));
    }
    assert.deepEqual(ids(await lookup('phone', WAS)), [changed], 'the previous number finds who had it');
    assert.deepEqual(ids(await lookup('phone', NOBODY)), [], 'CONTROL: a number nobody has');
  });

  test('an ad licence finds every poster under it, deleted advertisements included, newest first', async () => {
    assert.deepEqual(ids(await lookup('ad_licence', LICENCE)), [other, poster]);
    assert.deepEqual(ids(await lookup('ad_licence', '7400560002')), [other]);
  });

  test('a FAL number finds the account holding it and every poster of an advertisement naming it', async () => {
    assert.deepEqual(new Set(ids(await lookup('fal', FAL))), new Set([poster, other]));
  });

  test('an advertisement by its id, its slug, or its whole link', async () => {
    for (const typed of [ad, slug, `https://mokawlon.com/properties/${slug}`, `https://mokawlon.com/p/${slug}?ref=x#top`]) {
      assert.deepEqual(ids(await lookup('ad', typed)), [poster], typed);
    }
    assert.deepEqual(ids(await lookup('ad', 'no-such-ad')), []);
  });

  test('an account by its id; anything that is not an id finds nobody', async () => {
    assert.deepEqual(ids(await lookup('account', poster)), [poster]);
    assert.deepEqual(ids(await lookup('account', poster.toUpperCase())), [poster]);
    assert.deepEqual(ids(await lookup('account', 'معلن')), []);
  });
});

describe('0560 what the record holds', () => {
  test('the account, Nafath (the ID still sealed), FAL, every advertisement with its words, and the licence checks', async () => {
    const [a] = (await lookup('phone', POSTER)).accounts;
    assert.equal(a.name, 'معلن');
    assert.equal(a.phone, POSTER);
    assert.equal(a.deleted_at, null);
    assert.equal(a.nafath.full_name_ar, 'الاسم من النفاذ');
    assert.equal(a.nafath.national_id_sealed, Buffer.from('sealed-elsewhere').toString('base64'), 'sealed: the database cannot open it');
    assert.equal(a.fal.number, FAL);
    assert.equal(a.properties.length, 1);
    const [p] = a.properties;
    assert.equal(p.title, 'شقة للبيع في الحي');
    assert.equal(p.ad_license_number, LICENCE);
    assert.equal(p.property_type, 'apartment');
    assert.ok(typeof p.property_type_label === 'string' && p.property_type_label.length > 0, 'the type in Arabic');
    assert.ok(typeof p.offer_type_label === 'string' && p.offer_type_label.length > 0, 'the offer in Arabic');
    assert.equal(Number(p.price), 450000);
    assert.equal(a.properties_more, false);
    assert.deepEqual(a.rega_checks.map((c) => [c.kind, c.number, c.outcome]), [['ad', LICENCE, 'not_found']]);
    assert.equal(a.rega_checks_more, false);
  });

  test('a deleted advertisement, a deleted account and a suspended one are found and say so', async () => {
    const o = (await lookup('phone', OTHER)).accounts[0];
    assert.ok(o.properties.find((p) => p.title === 'فيلا محذوفة للبيع').deleted_at !== null);
    assert.equal(o.nafath, null, 'no Nafath identity');
    await db.query("UPDATE accounts SET suspended_at = now(), suspended_until = now() + interval '3 days' WHERE id = $1", [other]);
    try {
      const s = (await lookup('phone', OTHER)).accounts[0];
      assert.ok(s.suspended_at !== null && s.suspended_until !== null);
    } finally { await db.query('UPDATE accounts SET suspended_at = NULL, suspended_until = NULL WHERE id = $1', [other]); }
    await db.query("UPDATE accounts SET deleted_at = now() WHERE id = $1", [changed]);
    try {
      assert.notEqual((await lookup('phone', CHANGED)).accounts[0].deleted_at, null);
    } finally { await db.query('UPDATE accounts SET deleted_at = NULL WHERE id = $1', [changed]); }
  });

  test('the caps: 20 accounts, 200 advertisements and 200 checks, the newest, each with «more» set', async () => {
    const crowd = [];
    // Twenty-two, not twenty-one: with 21 posters a lookup that kept the OLDEST 21 before the cut still returned the right
    // 20, so the test could not tell the two apart (mutant L14 lived). With 22, the newest is the one only «newest» keeps.
    for (let i = 0; i < 22; i++) {
      // No phone: an account the loader brought in by its old key only (legacy_phone, in the loader's mode), so twenty-two
      // need no number.
      await db.query('BEGIN');
      await db.query("SELECT set_config('app.role', 'etl', true)");
      const id = (await db.query('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $1, true) RETURNING id', [`${TAG}-${i}`])).rows[0].id;
      await db.query('COMMIT');
      crowd.push({ id, first: (await property(id, { licence: CROWDED })).id });
    }
    const r = await lookup('ad_licence', CROWDED);
    assert.equal(r.accounts.length, 20);
    assert.equal(r.accounts_more, true);
    assert.ok(!ids(r).includes(crowd[0].id) && !ids(r).includes(crowd[1].id), 'the two oldest posters are the ones left out');
    assert.ok(ids(r).includes(crowd[21].id), 'the newest poster is kept');
    const busy = crowd[21].id;
    for (let i = 0; i < 200; i++) await property(busy, { licence: CROWDED });
    await db.query(`INSERT INTO rega_checks (account_id, kind, number, property_type, outcome)
                    SELECT $1, 'ad', $2, 'apartment', 'not_found' FROM generate_series(1, 201)`, [busy, CROWDED]);
    // The first check, made a day earlier: the oldest of the 202.
    const { rows: [oldest] } = await db.query(
      "UPDATE rega_checks SET checked_at = checked_at - interval '1 day' WHERE id = (SELECT min(id::text)::uuid FROM rega_checks WHERE account_id = $1) RETURNING id", [busy]);
    const b = (await lookup('account', busy)).accounts[0];
    assert.deepEqual([b.properties.length, b.properties_more, b.rega_checks.length, b.rega_checks_more], [200, true, 200, true]);
    assert.ok(!b.properties.some((p) => p.id === crowd[21].first), 'the oldest advertisement is the one left out');
    assert.ok(!b.rega_checks.some((k) => k.id === oldest.id), 'the oldest check is the one left out');
    const c = (await lookup('account', crowd[2].id)).accounts[0];
    assert.deepEqual([c.properties.length, c.properties_more, c.rega_checks_more], [1, false, false], 'CONTROL: under the caps');
  });
});

describe('0560 the log', () => {
  test('one row per account returned, or one naming nobody; the reference and the name trimmed; what was typed, as typed', async () => {
    await db.query("DELETE FROM authority_requests WHERE reference LIKE 'REGA/0560%'");
    await lookup('fal', FAL, '  REGA/0560-a  ', '  المالك  ');
    await lookup('phone', '٠٥٥٢١٨٥٩٠٨', 'REGA/0560-b');
    const rows = await logged();
    assert.equal(rows.length, 3);
    assert.deepEqual(new Set(rows.slice(0, 2).map((r) => r.account_id)), new Set([poster, other]));
    assert.deepEqual(rows[0], { reference: 'REGA/0560-a', handled_by: 'المالك', looked_up_by: 'fal', looked_up: FAL, account_id: rows[0].account_id });
    assert.deepEqual(rows[2], { reference: 'REGA/0560-b', handled_by: 'المالك', looked_up_by: 'phone', looked_up: '0552185908', account_id: null });
  });

  test('a lookup refused logs nothing: an unknown kind, an empty value, reference or name, or one too long', async () => {
    await db.query("DELETE FROM authority_requests WHERE reference LIKE 'REGA/0560%'");
    const refused = [
      ['email', POSTER, 'REGA/0560', 'المالك'], [null, POSTER, 'REGA/0560', 'المالك'],
      ['phone', '   ', 'REGA/0560', 'المالك'], ['phone', null, 'REGA/0560', 'المالك'], ['phone', '5'.repeat(201), 'REGA/0560', 'المالك'],
      ['phone', POSTER, '  ', 'المالك'], ['phone', POSTER, null, 'المالك'], ['phone', POSTER, `REGA/0560${'x'.repeat(200)}`, 'المالك'],
      ['phone', POSTER, 'REGA/0560', ' '], ['phone', POSTER, 'REGA/0560', null], ['phone', POSTER, 'REGA/0560', 'م'.repeat(101)],
    ];
    for (const args of refused) {
      await assert.rejects(() => db.query('SELECT authority_lookup($1, $2, $3, $4)', args), (e) => e.code === '22023', JSON.stringify(args));
    }
    assert.deepEqual(await logged(), []);
    await lookup('phone', POSTER);
    assert.equal((await logged()).length, 1, 'CONTROL: the same lookup, whole, is logged');
  });

  test('an account the Authority asked about cannot be erased out from under its record', async () => {
    const id = await account('+966552185907', `${TAG}-asked`);
    await lookup('account', id);
    await assert.rejects(() => db.query('DELETE FROM accounts WHERE id = $1', [id]), (e) => e.code === '23503');
    await db.query("DELETE FROM authority_requests WHERE reference LIKE 'REGA/0560%' AND account_id = $1", [id]);
  });
});

describe('0560 only the owner', () => {
  test('the app, the worker and analytics can neither run the lookup nor read or write the log', async () => {
    for (const r of ['mokawlon_app', 'mokawlon_worker', 'mokawlon_ro']) {
      const { rows: [p] } = await db.query(
        `SELECT has_function_privilege($1, 'authority_lookup(text, text, text, text)', 'EXECUTE') AS run,
                has_table_privilege($1, 'authority_requests', 'SELECT') AS read,
                has_table_privilege($1, 'authority_requests', 'INSERT') AS write`, [r]);
      assert.deepEqual(p, { run: false, read: false, write: false }, r);
    }
    assert.equal((await db.query("SELECT has_function_privilege('public', 'authority_lookup(text, text, text, text)', 'EXECUTE') AS v")).rows[0].v, false);
    assert.equal((await db.query("SELECT relrowsecurity AS v FROM pg_class WHERE relname = 'authority_requests'")).rows[0].v, true);
    const app = new pg.Client({ connectionString: role('mokawlon_app') });
    await app.connect();
    try {
      await assert.rejects(() => app.query("SELECT authority_lookup('phone', $1, 'REGA/0560', 'x')", [POSTER]), (e) => e.code === '42501');
      await assert.rejects(() => app.query('SELECT count(*) FROM authority_requests'), (e) => e.code === '42501');
    } finally { await app.end(); }
  });

  test('the command on the server runs it as the owner, hands every value over as a psql variable, and opens the ID in the API', () => {
    const box = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../staging/box.sh'), 'utf8');
    const start = box.indexOf('  authority-lookup)');
    assert.ok(start > 0, 'box.sh has the subcommand');
    const body = box.slice(start, box.indexOf(';;', start));
    assert.match(body, /\[ \$# -eq 5 \]/, 'four values, each required');
    assert.match(body, /SELECT authority_lookup\(:'kind', :'value', :'ref', :'by'\)/, 'quoted by psql, never pasted into SQL');
    assert.match(body, /-v ref="\$2" -v by="\$3" -v kind="\$4" -v value="\$5"/);
    assert.match(body, /docker exec -i mkstage-db psql -U mokawlon_owner /, 'the owner role, over the container socket');
    assert.match(body, /DC exec -T api node src\/authority-report\.ts/, 'the ID opened where the key is');
    assert.doesNotMatch(body, /\$\{?[2-5]\}?'|'\$\{?[2-5]/, 'no value spliced into a quoted string');
  });
});
