// منصة مقاولون — 0578 (legal issue 28-a, batch B): a person changes the number they sign in with, with a code to each number.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The database's half of the number change:
//   * who may: the signed-in person, for their own account; only the app calls the two doors; nobody but the owner role reads
//     the numbers left or the pending codes;
//   * the issue: both hashes stored, both numbers answered; the same number refused; 60 s between issues; three a day per
//     account and three a day per new number; whether the new number has an account is NOT told here;
//   * the confirm: both codes or nothing, five tries over both, five minutes; a code sent to a number that is no longer the
//     account's proves nothing; another account's number (now or ever) is refused only after both codes; two accounts
//     racing for one number: one changes, the other is told, and nothing of the loser's moves;
//   * the change: the number, `previous_phone`, `phone_changed_at`, the number left kept in `account_phones`, every OTHER
//     sign-in ended (`phone_change`), a pending deletion code voided, a `phone_change` row in the record; back to an earlier
//     number of one's own is allowed;
//   * a number left signs in to nothing (`otp_account`), while a deleted account's number and a new number answer as before;
//   * the copy (0577) lists the numbers left and the complaints filed with each while it was the person's, and not one filed
//     with it after; the authority lookup (0560) finds the account by any number it held.
import { test, before, beforeEach, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const role = (r) => OWNER_URL.replace('mokawlon_owner', r);
// Declared in backend/etl/fixtures/known-numbers.txt.
const A1 = '+966552185781', A2 = '+966552185782', A3 = '+966552185783';
const B1 = '+966552185784', B2 = '+966552185785';
const C1 = '+966552185786', FREE = '+966552185787', SHARED = '+966552185788', GONE = '+966552185789';
const PHONES = [A1, A2, A3, B1, B2, C1, FREE, SHARED, GONE];

const h = (s) => createHash('sha256').update(s).digest();
const OLD = h('old'), NEW = h('new'), WRONG = h('wrong');

let db, app, app2;

/** One call as the app, signed in as `who` in session `sid` (or a guest), in its own transaction, on connection `c`. */
async function asApp(who, sql, params = [], { c = app, sid = null } = {}) {
  await c.query('BEGIN');
  try {
    await c.query("SELECT set_config('app.role', $1, true)", [who ? 'user' : 'anon']);
    if (who) await c.query("SELECT set_config('app.account_id', $1, true)", [who]);
    if (sid) await c.query("SELECT set_config('app.session_id', $1, true)", [sid]);
    const r = await c.query(sql, params);
    await c.query('COMMIT');
    return r.rows[0];
  } catch (e) { await c.query('ROLLBACK'); throw e; }
}
const issue = (who, phone, oldHash = OLD, newHash = NEW, opts) =>
  asApp(who, 'SELECT * FROM phone_change_issue($1, $2, $3)', [phone, oldHash, newHash], opts);
const confirm = (who, oldHash = OLD, newHash = NEW, opts) =>
  asApp(who, 'SELECT * FROM phone_change_confirm($1, $2)', [oldHash, newHash], opts);
const phoneOf = async (id) => (await db.query('SELECT phone, previous_phone, phone_changed_at, phone_verified_at FROM accounts WHERE id = $1', [id])).rows[0];
const left = async (id) => (await db.query('SELECT phone FROM account_phones WHERE account_id = $1 ORDER BY held_until, phone', [id])).rows.map((r) => r.phone);
/** Lets a test issue again at once: the cooldown reads the pending row's time, the meters their own rows. */
const rewind = async (id) => {
  await db.query("UPDATE phone_change_codes SET issued_at = now() - interval '2 minutes', expires_at = now() + interval '3 minutes' WHERE account_id = $1", [id]);
};
const freshMeters = () => db.query("DELETE FROM rate_limits WHERE scope IN ('phone_change_code', 'phone_change_to')");

async function asEtl(fn) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('app.role', 'etl', true)");
    await fn();
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; }
}

/** Accounts go as the loader takes them away: the record, the register and the append-only tables refuse anyone else. */
const drop = (ids) => asEtl(async () => {
  await db.query('DELETE FROM authority_requests WHERE account_id = ANY($1)', [ids]);
  await db.query('DELETE FROM accounts WHERE id = ANY($1)', [ids]);
});

async function cleanup() {
  await asEtl(async () => {
    const ids = (await db.query(
      `SELECT id FROM accounts WHERE phone = ANY($1) OR previous_phone = ANY($1)
        UNION SELECT account_id FROM account_phones WHERE phone = ANY($1)`, [PHONES])).rows.map((r) => r.id);
    await db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1)', [PHONES]);
    await db.query('DELETE FROM authority_requests WHERE account_id = ANY($1) OR looked_up = ANY($2)', [ids, PHONES]);
    await db.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
    await db.query('DELETE FROM accounts WHERE id = ANY($1)', [ids]);
  });
  await freshMeters();
}

const account = async (phone, name) => (await db.query(
  'INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id;
const session = async (who) => (await db.query(
  `INSERT INTO sessions (account_id, family_id, refresh_hash, expires_at)
   VALUES ($1, gen_random_uuid(), $2, now() + interval '30 days') RETURNING id, family_id`, [who, randomBytes(32)])).rows[0];
/** A verified sign-in code for `phone`, as A2 leaves it: what `otp_account` asks for. */
const verified = async (phone) => {
  const proof = randomBytes(32);
  await db.query(
    `INSERT INTO otp_requests (phone, code_hash, expires_at, verified_at, proof_hash)
     VALUES ($1, $2, now() + interval '5 minutes', now(), $3)
     ON CONFLICT (phone) DO UPDATE SET verified_at = now(), proof_hash = EXCLUDED.proof_hash, consumed_at = NULL,
                                       expires_at = EXCLUDED.expires_at`, [phone, randomBytes(32), proof]);
  return proof;
};
const signsInTo = async (phone) => (await asApp(null, 'SELECT otp_account($1, $2) AS id', [phone, await verified(phone)])).id;

before(async () => {
  db = new pg.Client({ connectionString: OWNER_URL });
  app = new pg.Client({ connectionString: role('mokawlon_app') });
  app2 = new pg.Client({ connectionString: role('mokawlon_app') });
  await db.connect(); await app.connect(); await app2.connect();
  await cleanup();
});
// Each test starts clean: a test that fails before its own `drop` leaves no account holding a fixture number for the next.
beforeEach(cleanup);
after(async () => {
  await cleanup();
  await db.end(); await app.end(); await app2.end();
});

describe('0578 who may change a number', () => {
  test('only the app calls the two doors; nobody else reads the numbers left or the pending codes', async () => {
    for (const r of ['mokawlon_app', 'mokawlon_ro', 'mokawlon_worker']) {
      const { rows: [p] } = await db.query(
        `SELECT has_function_privilege($1, 'phone_change_issue(text, bytea, bytea)', 'EXECUTE') AS i,
                has_function_privilege($1, 'phone_change_confirm(bytea, bytea)', 'EXECUTE') AS c,
                has_function_privilege($1, 'app_account_numbers(uuid)', 'EXECUTE') AS n,
                has_table_privilege($1, 'account_phones', 'SELECT') AS t1,
                has_table_privilege($1, 'phone_change_codes', 'SELECT') AS t2`, [r]);
      assert.deepEqual(p, { i: r === 'mokawlon_app', c: r === 'mokawlon_app', n: false, t1: false, t2: false }, r);
    }
  });

  test('a guest is refused; the hashes and the number are checked before anything is read', async () => {
    const a = await account(A1, 'أ');
    await assert.rejects(issue(null, FREE), { code: '42501' });
    await assert.rejects(confirm(null), { code: '42501' });
    await assert.rejects(issue(a, FREE, h('x').subarray(0, 31)), { code: '22023' });
    await assert.rejects(issue(a, FREE, OLD, OLD), { code: '22023' }, 'the two sides are never one hash');
    await assert.rejects(issue(a, '0552185787'), { code: '22023' }, 'the API normalises the number first');
    assert.equal((await issue(a, A1)).outcome, 'same_number');
    await drop([a]);
  });
});

describe('0578 the issue', () => {
  test('both hashes stored, both numbers answered; 60 s between issues; three a day per account and per new number', async () => {
    const a = await account(A1, 'أ');
    const b = await account(B1, 'ب');
    const r = await issue(a, FREE);
    assert.deepEqual({ ...r }, { outcome: 'sent', old_phone: A1, new_phone: FREE, retry_after: null });
    const { rows: [row] } = await db.query('SELECT * FROM phone_change_codes WHERE account_id = $1', [a]);
    assert.deepEqual([row.old_phone, row.new_phone, row.attempts], [A1, FREE, 0]);
    assert.ok(row.old_hash.equals(OLD) && row.new_hash.equals(NEW));
    const again = await issue(a, FREE);
    assert.equal(again.outcome, 'cooldown');
    assert.ok(again.retry_after >= 1 && again.retry_after <= 60, String(again.retry_after));
    await rewind(a); assert.equal((await issue(a, FREE)).outcome, 'sent');
    await rewind(a); assert.equal((await issue(a, FREE)).outcome, 'sent');
    await rewind(a); assert.equal((await issue(a, FREE)).outcome, 'daily_limit', 'the fourth issue of the day');
    // The new number's own meter: a second account asks for the same number; its fourth is refused on the number's count.
    await freshMeters();
    for (let i = 0; i < 3; i++) { await rewind(b); assert.equal((await issue(b, SHARED)).outcome, 'sent'); }
    await rewind(a); assert.equal((await issue(a, SHARED)).outcome, 'daily_limit', 'the number has had three codes today');
    await freshMeters();
    await drop([a, b]);
  });

  test('whether the new number has an account is not told at the issue', async () => {
    const a = await account(A1, 'أ');
    const b = await account(B1, 'ب');
    assert.equal((await issue(a, B1)).outcome, 'sent', 'another account\'s number: sent all the same');
    await freshMeters();
    await drop([a, b]);
  });
});

describe('0578 the confirm', () => {
  test('nothing pending; a wrong pair counted and committed; one side right is still wrong; five tries over both', async () => {
    const a = await account(A1, 'أ');
    assert.equal((await confirm(a)).outcome, 'no_pending_code');
    await issue(a, FREE);
    let r = await confirm(a, WRONG, NEW);
    assert.deepEqual({ ...r }, { outcome: 'wrong_code', attempts_remaining: 4 });
    r = await confirm(a, OLD, WRONG);
    assert.deepEqual({ ...r }, { outcome: 'wrong_code', attempts_remaining: 3 }, 'the new side wrong');
    r = await confirm(a, NEW, OLD);
    assert.deepEqual({ ...r }, { outcome: 'wrong_code', attempts_remaining: 2 }, 'the two codes swapped');
    await confirm(a, WRONG, WRONG); await confirm(a, WRONG, WRONG);
    r = await confirm(a);
    assert.deepEqual({ ...r }, { outcome: 'too_many_attempts', attempts_remaining: 0 }, 'the right pair after five wrong');
    assert.equal((await phoneOf(a)).phone, A1);
    await freshMeters();
    await drop([a]);
  });

  test('an expired pair changes nothing', async () => {
    const a = await account(A1, 'أ');
    await issue(a, FREE);
    await db.query("UPDATE phone_change_codes SET issued_at = now() - interval '10 minutes', expires_at = now() - interval '5 minutes' WHERE account_id = $1", [a]);
    assert.equal((await confirm(a)).outcome, 'expired');
    assert.equal((await phoneOf(a)).phone, A1);
    await freshMeters();
    await drop([a]);
  });

  test('a code sent to a number that is no longer the account\'s proves nothing', async () => {
    const a = await account(A1, 'أ');
    await issue(a, FREE);
    await asEtl(() => db.query('UPDATE accounts SET phone = $2 WHERE id = $1', [a, A3]));
    assert.equal((await confirm(a)).outcome, 'no_pending_code');
    assert.equal((await phoneOf(a)).phone, A3);
    await freshMeters();
    await drop([a]);
  });

  test('both codes right: the number changes, the old one is kept, every OTHER sign-in ends, and the request is recorded', async () => {
    const a = await account(A1, 'أ');
    const here = await session(a), here2 = await session(a);
    await db.query('UPDATE sessions SET family_id = $2 WHERE id = $1', [here2.id, here.family_id]);
    const other = await session(a);
    await db.query(`INSERT INTO account_delete_codes (account_id, code_hash, expires_at)
                    VALUES ($1, $2, now() + interval '5 minutes')`, [a, h('delete')]);
    await issue(a, A2);
    const r = await confirm(a, OLD, NEW, { sid: here.id });
    assert.deepEqual({ ...r }, { outcome: 'changed', attempts_remaining: null });
    const now = await phoneOf(a);
    assert.equal(now.phone, A2);
    assert.equal(now.previous_phone, A1);
    assert.ok(now.phone_changed_at instanceof Date && now.phone_verified_at instanceof Date);
    assert.deepEqual(await left(a), [A1]);
    const { rows: s } = await db.query('SELECT id, revoked_reason FROM sessions WHERE account_id = $1 ORDER BY id', [a]);
    const reason = Object.fromEntries(s.map((x) => [x.id, x.revoked_reason]));
    assert.equal(reason[here.id], null, 'the device that changed it stays signed in');
    assert.equal(reason[here2.id], null, 'and its own family with it');
    assert.equal(reason[other.id], 'phone_change', 'every other sign-in ends');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM account_delete_codes WHERE account_id = $1', [a])).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM phone_change_codes WHERE account_id = $1', [a])).rows[0].n, 0);
    const { rows: rec } = await db.query('SELECT kind, completed_at FROM data_requests WHERE account_id = $1', [a]);
    assert.deepEqual(rec.map((x) => x.kind), ['phone_change']);
    assert.ok(rec[0].completed_at instanceof Date);
    // And back to the number it left: allowed, with a code to each side again; the list follows.
    await freshMeters();
    await issue(a, A1);
    assert.equal((await confirm(a, OLD, NEW, { sid: here.id })).outcome, 'changed');
    assert.equal((await phoneOf(a)).phone, A1);
    assert.deepEqual(await left(a), [A2]);
    await freshMeters();
    await drop([a]);
  });

  test('another account\'s number, now or ever, is refused only after both codes, and nothing moves', async () => {
    const a = await account(A1, 'أ');
    const b = await account(B1, 'ب');
    await issue(a, B1);
    assert.equal((await confirm(a)).outcome, 'phone_taken');
    assert.equal((await phoneOf(a)).phone, A1);
    assert.deepEqual(await left(a), []);
    // B leaves B1 for B2: B1 is still B's, ever.
    await freshMeters();
    await issue(b, B2);
    assert.equal((await confirm(b)).outcome, 'changed');
    await freshMeters();
    await issue(a, B1);
    assert.equal((await confirm(a)).outcome, 'phone_taken', 'a number another account left');
    assert.deepEqual(await left(a), []);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM data_requests WHERE account_id = $1', [a])).rows[0].n, 0);
    await freshMeters();
    await drop([a, b]);
  });

  test('two accounts confirming one number at once: one changes, the other is told, and nothing of its own moves', async () => {
    const a = await account(A1, 'أ');
    const b = await account(B1, 'ب');
    await issue(a, SHARED);
    await issue(b, SHARED);
    await app.query('BEGIN');
    await app.query("SELECT set_config('app.role', 'user', true), set_config('app.account_id', $1, true)", [a]);
    const first = (await app.query('SELECT * FROM phone_change_confirm($1, $2)', [OLD, NEW])).rows[0];
    assert.equal(first.outcome, 'changed');
    const second = asApp(b, 'SELECT * FROM phone_change_confirm($1, $2)', [OLD, NEW], { c: app2 });
    // The second waits on the first's new number in the unique key; it must not have answered yet.
    const early = await Promise.race([second.then(() => 'answered'), new Promise((r) => setTimeout(() => r('waiting'), 300))]);
    assert.equal(early, 'waiting', 'the second confirm waits for the first');
    await app.query('COMMIT');
    assert.equal((await second).outcome, 'phone_taken');
    assert.equal((await phoneOf(a)).phone, SHARED);
    assert.equal((await phoneOf(b)).phone, B1);
    assert.deepEqual(await left(b), [], 'the loser\'s number left is not recorded');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM data_requests WHERE account_id = $1", [b])).rows[0].n, 0);
    await freshMeters();
    await drop([a, b]);
  });
});

describe('0578 a number left signs in to nothing', () => {
  test('the number left is refused; the new one signs in; a deleted account\'s number and a new number answer as before', async () => {
    const a = await account(A1, 'أ');
    const g = await account(GONE, 'سيُحذف');
    await issue(a, A2);
    assert.equal((await confirm(a)).outcome, 'changed');
    await assert.rejects(signsInTo(A1), /a number its account changed away from does not sign in/);
    assert.equal(await signsInTo(A2), a);
    assert.equal(await signsInTo(C1), null, 'a number nobody ever held: a new number');
    await db.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [g]);
    assert.equal(await signsInTo(GONE), g, 'a deleted account\'s number still names it (session_start refuses it)');
    await freshMeters();
    await drop([a, g]);
  });
});

describe('0578 who matches by number', () => {
  test('the copy lists the numbers left, and the complaints filed with one while it was the person\'s, not after', async () => {
    const a = await account(A1, 'أ');
    const file = (phone, details, at) => asEtl(() => db.query(
      `INSERT INTO complaints (reg_year, reg_seq, complainant_name, complainant_phone, category, subject, details, due_at,
                               source_digest, registered_at)
       VALUES (2026, $4, 'x', $1, 'other', 'برقم', $2, now() + interval '5 days', sha256(convert_to($2, 'UTF8')), $3)`,
      [phone, details, at, 990578 + Math.floor(Math.random() * 9000)]));
    await file(A1, 'قبل التغيير 0578', new Date(Date.now() - 86_400_000));
    await issue(a, A2);
    assert.equal((await confirm(a)).outcome, 'changed');
    await file(A1, 'بعد التغيير 0578', new Date(Date.now() + 1000));
    await file(A2, 'بالرقم الجديد 0578', new Date());
    const { copy } = (await asApp(a, 'SELECT account_data_copy() AS r')).r;
    assert.equal(copy.account.phone, A2);
    assert.deepEqual(copy.account.earlier_phones.map((x) => x.phone), [A1]);
    assert.ok(copy.account.earlier_phones[0].until);
    const filed = copy.complaints_filed.map((c) => c.details).sort();
    assert.deepEqual(filed, ['بالرقم الجديد 0578', 'قبل التغيير 0578'].sort(), 'not the one filed with A1 after A1 was left');
    await freshMeters();
    await asEtl(() => db.query('DELETE FROM complaints WHERE complainant_phone = ANY($1)', [[A1, A2]]));
    await drop([a]);
  });

  test('the authority lookup finds the account by a number it left, two changes ago, and lists every number left', async () => {
    const a = await account(A1, 'أ');
    await issue(a, A2); assert.equal((await confirm(a)).outcome, 'changed');
    await freshMeters();
    await issue(a, A3); assert.equal((await confirm(a)).outcome, 'changed');
    assert.equal((await phoneOf(a)).previous_phone, A2, 'previous_phone keeps only the last number left');
    const { rows: [r] } = await db.query("SELECT authority_lookup('phone', $1, 'REF-0578', 'اختبار') AS r", ['0' + A1.slice(4)]);
    assert.deepEqual(r.r.accounts.map((x) => x.id), [a], 'found by the number left two changes ago');
    assert.deepEqual(r.r.accounts[0].earlier_phones.map((x) => x.phone).sort(), [A1, A2].sort());
    await freshMeters();
    await drop([a]);
  });
});
