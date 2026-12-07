// منصة مقاولون — 0540 (privacy batch R): the records a sign-in leaves behind are kept ninety days past their end, then deleted, or their address cleared.
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 7 Dec 2026; the published policy's retention sentence (mobile-app/lib/data/privacy_policy.dart), whose ninety days test/retention_policy_is_the_function.test.mjs ties to `identity_record_retention()`:
// «نحذف سجلات طلبات رمز الدخول وطلبات التسجيل بعد ٩٠ يومًا من انتهاء صلاحيتها، ونمسح عنوان IP ونوع الجهاز المحفوظين مع كل جلسة دخول، وعنوان IP المحفوظ مع كل عملية تحقق عبر النفاذ الوطني، بعد ٩٠ يومًا من انتهائهما، ونمسح عنوان IP المحفوظ مع الشكوى بعد ٩٠ يومًا من تقديمها، ونحذف عدّادات الحدّ من تكرار الطلبات بعد ٩٠ يومًا من آخر استخدام لها، وسجل المشاهدات بعد ٩٠ يومًا من يوم المشاهدة.»
// What this file holds, per table, with rows planted ONE MINUTE either side of the ninety days (the sweep runs milliseconds after the planting, so a minute is wide
// enough to be stable and narrow enough that a retention of 89 or 91 days is a different answer):
//   * otp_requests, signup_tickets, rate_limits: the row older than ninety days past its end is DELETED; a younger one, and a live one, is untouched;
//   * sessions, moderator_elevations, nafath_transactions: the ROW STAYS and only its address is cleared (a session's user agent with it), when the process it was recorded with ended ninety days ago —
//     an end that is the EARLIER of its expiry and its revocation (or consumption), so a logout counts and an expiry swept late does not;
//   * every sweep is the worker's alone, bounded by its batch (and by a ceiling of 500 whatever the caller asks), idempotent, and reads the index built for it.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { databaseUrl } from './database-url.mjs';

const OWNER_URL = databaseUrl();
const APP_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_app');
const WORKER_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_worker');
const RO_URL = OWNER_URL.replace('mokawlon_owner', 'mokawlon_ro');
// Every row this file plants is found by this tag: a phone starting with it, a key starting with it, an account whose legacy phone starts with it.
const TAG = `p540${process.pid}`;
const PHONE_PREFIX = `+999${String(process.pid).padStart(7, '0')}`;
let db, worker, app, ro, n = 0;

// "A minute past the ninety days" and "a minute inside them", as SQL the planting inlines.
const PAST = "now() - interval '90 days 1 minute'";
const INSIDE = "now() - interval '89 days 23 hours 59 minutes'";
const connect = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); return c; };
const phone = () => `${PHONE_PREFIX}${String(++n).padStart(3, '0')}`;
const addr = () => `203.0.113.${(++n % 250) + 1}`; // TEST-NET-3 (RFC 5737): an address that belongs to nobody
const inEtl = async (sql, params = []) => {
  await db.query('BEGIN');
  try { await db.query("SELECT set_config('app.role','etl',true)"); const r = await db.query(sql, params); await db.query('COMMIT'); return r; }
  catch (e) { await db.query('ROLLBACK'); throw e; }
};
const account = async () => (await inEtl('INSERT INTO accounts (legacy_phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [`${TAG}-${++n}`, 'سجل'])).rows[0].id;

async function cleanup() {
  await db.query('DELETE FROM otp_requests WHERE phone LIKE $1', [`${PHONE_PREFIX}%`]);
  await db.query('DELETE FROM signup_tickets WHERE phone LIKE $1', [`${PHONE_PREFIX}%`]);
  await db.query('DELETE FROM rate_limits WHERE key LIKE $1', [`${TAG}%`]);
  await db.query("DELETE FROM rate_limits WHERE scope = 'otp_ip_send' AND key LIKE '203.0.113.%'");
  await inEtl(`DELETE FROM accounts WHERE legacy_phone LIKE '${TAG}-%'`); // sessions, elevations, handshakes and the moderator row go with it
}

/** One call of a sweep as the worker, answering how many rows it handled. */
const sweep = async (fn, limit = 500) => Number((await worker.query(`SELECT ${fn}($1) AS n`, [limit])).rows[0].n);
/** A sweep run to 0, as the worker's loop runs it: the total it handled. */
async function drain(fn) { let total = 0; for (let i = 0; i < 1000; i++) { const k = await sweep(fn); total += k; if (k === 0) return total; } throw new Error(`${fn} never answered 0`); }
const SIX = ['otp_requests_prune', 'signup_tickets_prune', 'rate_limits_prune', 'session_traces_clear', 'moderator_elevation_ips_clear', 'nafath_transaction_ips_clear'];

// ---- the plantings ---------------------------------------------------------------------------------------------------
/** A code row ending at `expires` (a SQL expression), with its address; `verified` makes it a verified one. */
async function otp(expires, { verified = false } = {}) {
  const p = phone();
  await db.query(
    `INSERT INTO otp_requests (phone, code_hash, expires_at, last_sent_at, verified_at, proof_hash, request_ip)
     VALUES ($1, $2, ${expires}, ${expires} - interval '5 minutes', ${verified ? `${expires} - interval '1 minute'` : 'NULL'}, $3, $4)`,
    [p, randomBytes(32), verified ? randomBytes(32) : null, addr()]);
  return p;
}
const otpRow = async (p) => (await db.query('SELECT * FROM otp_requests WHERE phone = $1', [p])).rows[0];
/** A signup ticket whose end is `expires`. */
async function ticket(expires, { spent = false } = {}) {
  const t = randomBytes(32);
  await db.query(
    `INSERT INTO signup_tickets (token_hash, phone, created_at, expires_at, used_at, proof_hash, ip)
     VALUES ($1, $2, ${expires} - interval '15 minutes', ${expires}, ${spent ? `${expires} - interval '10 minutes'` : 'NULL'}, $3, $4)`,
    [t, phone(), randomBytes(32), addr()]);
  return t;
}
const ticketRow = async (t) => (await db.query('SELECT * FROM signup_tickets WHERE token_hash = $1', [t])).rows[0];
/** A meter row last counted at `updated` (a SQL expression); its key is an address, as the per-address scopes' are. */
async function meter(updated, { key = `${TAG}-${++n}`, scope = 'privret_probe', blocked = null, windowStart = null } = {}) {
  await db.query(
    `INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count, blocked_until, updated_at)
     VALUES ($1, $2, ${windowStart ?? updated}, 3, ((${updated}) AT TIME ZONE 'Asia/Riyadh')::date, 3, ${blocked ?? 'NULL'}, ${updated})`, [scope, key]);
  return { scope, key };
}
const meterRow = async ({ scope, key }) => (await db.query('SELECT * FROM rate_limits WHERE scope = $1 AND key = $2', [scope, key])).rows[0];
/** A session row: `created`, `expires` and `revoked` are SQL expressions (revoked may be null). */
async function session(acct, { created, expires, revoked = null, ip = addr(), ua = `ua-${TAG}` }) {
  return (await db.query(
    // platform and app_build are what the sweep must NOT touch beside the address and the user agent: they carry values, so clearing one more column is seen.
    `INSERT INTO sessions (account_id, family_id, refresh_hash, platform, app_build, user_agent, ip, created_at, last_used_at, expires_at, revoked_at, revoked_reason)
     VALUES ($1, gen_random_uuid(), $2, 'android', 42, $3, $4, ${created}, ${created}, ${expires}, ${revoked ?? 'NULL'}, ${revoked ? "'logout'" : 'NULL'}) RETURNING id`,
    [acct, randomBytes(32), ua, ip])).rows[0].id;
}
const WHOLE_SESSION = 'id, account_id, family_id, refresh_hash, replaced_by, rotated_from, platform, app_build, user_agent, created_at, last_used_at, expires_at, revoked_at, revoked_reason';
const tracesOf = (rows) => Object.fromEntries(rows.map((r) => [r.id, [r.ip, r.user_agent]]));
const sessionRows = async (ids) => (await db.query(`SELECT ${WHOLE_SESSION}, ip::text AS ip FROM sessions WHERE id = ANY($1) ORDER BY id`, [ids])).rows;
/** The row with what the sweep clears taken out: whatever is left must be exactly as it was. */
const withoutTraces = (rows) => rows.map(({ ip, user_agent, ...rest }) => rest);
/** A moderator's elevation on a session of its own. */
async function elevation(acct, { elevated, expires, revoked = null, ip = addr() }) {
  const sess = await session(acct, { created: elevated, expires: `${elevated} + interval '90 days'`, ip: null, ua: null });
  return (await db.query(
    `INSERT INTO moderator_elevations (account_id, session_id, elevated_at, expires_at, revoked_at, ip)
     VALUES ($1, $2, ${elevated}, ${expires}, ${revoked ?? 'NULL'}, $3) RETURNING id`, [acct, sess, ip])).rows[0].id;
}
const WHOLE_ELEVATION = 'id, account_id, session_id, family_id, elevated_at, expires_at, revoked_at';
const elevationRows = async (ids) => (await db.query(`SELECT ${WHOLE_ELEVATION}, ip::text AS ip FROM moderator_elevations WHERE id = ANY($1) ORDER BY id`, [ids])).rows;
/** A Nafath handshake: `created`, `expires`, `consumed` are SQL expressions. */
async function handshake(acct, { created, expires, consumed = null, ip = addr() }) {
  return (await db.query(
    `INSERT INTO nafath_transactions (account_id, state, nonce, created_at, expires_at, consumed_at, outcome, ip)
     VALUES ($1, $2, $3, ${created}, ${expires}, ${consumed ?? 'NULL'}, ${consumed ? "'ok'" : 'NULL'}, $4) RETURNING id`,
    [acct, randomBytes(24).toString('base64url'), randomBytes(24).toString('base64url'), ip])).rows[0].id;
}
const WHOLE_HANDSHAKE = 'id, account_id, state, nonce, provider, created_at, expires_at, consumed_at, outcome, kind';
const handshakeRows = async (ids) => (await db.query(`SELECT ${WHOLE_HANDSHAKE}, ip::text AS ip FROM nafath_transactions WHERE id = ANY($1) ORDER BY id`, [ids])).rows;
const ipsOf = (rows) => Object.fromEntries(rows.map((r) => [r.id, r.ip]));

before(async () => {
  db = await connect(OWNER_URL); worker = await connect(WORKER_URL); app = await connect(APP_URL); ro = await connect(RO_URL);
  assert.deepEqual([(await worker.query('SELECT current_user AS u')).rows[0].u, (await app.query('SELECT current_user AS u')).rows[0].u], ['mokawlon_worker', 'mokawlon_app']);
  await cleanup();
  // Whatever older than ninety days another file left in these tables goes first, so every count below is about the rows planted here.
  for (const fn of SIX) await drain(fn);
});
after(async () => { try { if (db) await cleanup(); } finally { await db?.end(); await worker?.end(); await app?.end(); await ro?.end(); } });

describe('the period', () => {
  test('the number the policy publishes is ninety days, in one place', async () => {
    const { rows: [r] } = await db.query("SELECT identity_record_retention() = interval '90 days' AS ninety, pg_typeof(identity_record_retention())::text AS t");
    assert.equal(r.ninety, true); assert.equal(r.t, 'interval');
    // ONE place: no sweep carries its own literal. A body that does would keep its own period when this one moves.
    const { rows } = await db.query(
      `SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = ANY($1) AND prosrc !~ 'identity_record_retention\\(\\)'`, [SIX]);
    assert.deepEqual(rows, [], 'a sweep that does not read the one period');
    const { rows: hard } = await db.query(
      `SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = ANY($1) AND prosrc ~* 'interval ''[0-9]'`, [SIX]);
    assert.deepEqual(hard, [], 'a sweep that writes an interval literal of its own');
  });
});

describe('deleted ninety days after their end: the code, the ticket, the counter', () => {
  test('a code ninety days dead is deleted, whole, with its address; a younger one and a live one are untouched, and a second run changes nothing', async () => {
    const oldPlain = await otp(PAST), oldVerified = await otp(PAST, { verified: true });
    const young = await otp(INSIDE), youngVerified = await otp(INSIDE, { verified: true }), live = await otp("now() + interval '5 minutes'");
    const keptBefore = [await otpRow(young), await otpRow(youngVerified), await otpRow(live)];
    assert.ok(keptBefore.every((r) => r.request_ip), 'the fixtures carry an address');
    assert.equal(await sweep('otp_requests_prune'), 2, 'the sweep did not handle exactly the two rows past their ninety days');
    assert.equal(await otpRow(oldPlain), undefined, 'a code ninety days past its end was kept');
    assert.equal(await otpRow(oldVerified), undefined, 'a verified code ninety days past its end was kept');
    assert.deepEqual([await otpRow(young), await otpRow(youngVerified), await otpRow(live)], keptBefore, 'a row inside its ninety days was touched');
    assert.equal(await sweep('otp_requests_prune'), 0, 'a second run found something to do');
    assert.deepEqual([await otpRow(young), await otpRow(youngVerified), await otpRow(live)], keptBefore, 'a second run changed a row');
  });

  test('a ticket ninety days dead is deleted, spent or not; a younger one and a live one are untouched, and a second run changes nothing', async () => {
    const oldOpen = await ticket(PAST), oldSpent = await ticket(PAST, { spent: true });
    const young = await ticket(INSIDE), youngSpent = await ticket(INSIDE, { spent: true }), live = await ticket("now() + interval '10 minutes'");
    const keptBefore = [await ticketRow(young), await ticketRow(youngSpent), await ticketRow(live)];
    assert.ok(keptBefore.every((r) => r.ip), 'the fixtures carry an address');
    assert.equal(await sweep('signup_tickets_prune'), 2);
    assert.equal(await ticketRow(oldOpen), undefined, 'an unspent ticket ninety days past its end was kept');
    assert.equal(await ticketRow(oldSpent), undefined, 'a spent ticket ninety days past its end was kept');
    assert.deepEqual([await ticketRow(young), await ticketRow(youngSpent), await ticketRow(live)], keptBefore, 'a ticket inside its ninety days was touched');
    assert.equal(await sweep('signup_tickets_prune'), 0);
    assert.deepEqual([await ticketRow(young), await ticketRow(youngSpent), await ticketRow(live)], keptBefore);
  });

  test('a counter ninety days past its last count is deleted, the address keys of the per-address scopes among them; one still BLOCKED, and a younger one, are untouched', async () => {
    // The five scopes whose key IS the caller's address (core/src/auth.ts, complaints.ts, reports.ts), as a real row of one.
    const old = await meter(PAST, { scope: 'otp_ip_send', key: addr() });
    const oldBlockedOver = await meter(PAST, { blocked: "now() - interval '1 day'" });
    const oldBlockedStill = await meter(PAST, { blocked: "now() + interval '1 day'" });
    const young = await meter(INSIDE);
    // A day-only meter never moves its window_start (0020), so a counter used yesterday can carry a window_start a year old: its age is its LAST COUNT.
    const youngByUpdate = await meter(INSIDE, { windowStart: "now() - interval '200 days'" });
    const keptBefore = [await meterRow(oldBlockedStill), await meterRow(young), await meterRow(youngByUpdate)];
    assert.equal(await sweep('rate_limits_prune'), 2, 'the sweep did not handle exactly the old counter and the old one whose block is over');
    assert.equal(await meterRow(old), undefined, 'an address counter ninety days old was kept');
    assert.equal(await meterRow(oldBlockedOver), undefined);
    assert.deepEqual([await meterRow(oldBlockedStill), await meterRow(young), await meterRow(youngByUpdate)], keptBefore, 'a row still blocked, or counted inside its ninety days, was touched');
    assert.equal(await sweep('rate_limits_prune'), 0);
  });

  test('deleting an old counter changes no answer: a counter at its daily ceiling from long ago admits a take, and so does the same address with no row', async () => {
    // The claim the migration rests on («a counter row older than two days is the same as no row»), run rather than argued.
    const stale = await meter(PAST, { key: `${TAG}-stale` }), none = { scope: 'privret_probe', key: `${TAG}-none` };
    assert.equal((await meterRow(stale)).day_count, 3, 'the fixture is at its ceiling');
    const take = async ({ scope, key }) => (await db.query('SELECT rate_limit_take($1, $2, 3, interval \'1 hour\', 3) AS ok', [scope, key])).rows[0].ok;
    assert.equal(await take(none), true, 'a new address was refused');
    assert.equal(await take(stale), true, 'a counter from ninety days ago still refused a take');
    await db.query('DELETE FROM rate_limits WHERE scope = $1 AND key = $2', [none.scope, none.key]);
    await meter(PAST, { key: `${TAG}-stale2` });
    await sweep('rate_limits_prune');
    assert.equal(await meterRow({ scope: 'privret_probe', key: `${TAG}-stale2` }), undefined);
    assert.equal(await take({ scope: 'privret_probe', key: `${TAG}-stale2` }), true, 'after the sweep the address was refused a take');
    assert.equal((await meterRow({ scope: 'privret_probe', key: `${TAG}-stale2` })).day_count, 1, 'the row was not born fresh');
  });
});

describe('cleared ninety days after the process ended: the row stays, its address goes', () => {
  test('a session: the earlier of its expiry and its revocation is its end, and only the address and user agent of an ended one go', async () => {
    const a = await account();
    // expired a minute past the ninety days; expired a minute inside them; never ended.
    const expiredOld = await session(a, { created: "now() - interval '200 days'", expires: PAST });
    const expiredYoung = await session(a, { created: "now() - interval '200 days'", expires: INSIDE });
    const live = await session(a, { created: "now() - interval '5 days'", expires: "now() + interval '85 days'" });
    // logged out a minute past the ninety days, its absolute expiry still only ten days gone: the LOGOUT is the end.
    const loggedOutOld = await session(a, { created: "now() - interval '100 days'", expires: "now() - interval '10 days'", revoked: PAST });
    // swept as expired just now, a hundred and ten days after it expired: the EXPIRY is the end, not the late sweep.
    const sweptLate = await session(a, { created: "now() - interval '200 days'", expires: "now() - interval '110 days'", revoked: "now() - interval '1 day'" });
    // logged out inside the ninety days, though it expired long ago: the earlier of the two is the expiry, so it is OLD.
    const expiredThenRevokedYoung = await session(a, { created: "now() - interval '200 days'", expires: PAST, revoked: INSIDE });
    // an ended one with a user agent and no address: the user agent goes alone. And one with neither: nothing to do, so it is not counted.
    const noAddress = await session(a, { created: "now() - interval '200 days'", expires: PAST, ip: null });
    const nothingHeld = await session(a, { created: "now() - interval '200 days'", expires: PAST, ip: null, ua: null });
    // an address with no user agent, ended: the address goes alone.
    const noAgent = await session(a, { created: "now() - interval '200 days'", expires: PAST, ua: null });
    const ids = [expiredOld, expiredYoung, live, loggedOutOld, sweptLate, expiredThenRevokedYoung, noAddress, nothingHeld, noAgent];
    const before = await sessionRows(ids);
    assert.equal(before.filter((r) => r.ip).length, 7);
    assert.equal(before.filter((r) => r.user_agent).length, 7);
    assert.equal(await sweep('session_traces_clear'), 6, 'the sweep did not clear exactly the six ended sessions that held an address or a user agent');
    const after = await sessionRows(ids);
    assert.deepEqual(withoutTraces(after), withoutTraces(before), 'a session row changed in something other than its address and user agent');
    const kept = tracesOf(before);
    assert.deepEqual(tracesOf(after), {
      [expiredOld]: [null, null], [expiredYoung]: kept[expiredYoung], [live]: kept[live],
      [loggedOutOld]: [null, null], [sweptLate]: [null, null], [expiredThenRevokedYoung]: [null, null],
      [noAddress]: [null, null], [nothingHeld]: [null, null], [noAgent]: [null, null],
    }, 'the wrong sessions lost their address or user agent');
    assert.ok(kept[expiredYoung][0] && kept[expiredYoung][1] && kept[live][0] && kept[live][1], 'the fixtures a young or live session keeps carry both');
    assert.equal(await sweep('session_traces_clear'), 0, 'a second run found something to do');
    assert.deepEqual(await sessionRows(ids), after);
  });

  test('clearing a session trace ends nothing: no sign-in is revoked, no elevation is touched', async () => {
    const a = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [a]);
    // the elevation's own session is old and holds an address; the elevation is LIVE and on that session's family.
    const sess = await session(a, { created: "now() - interval '200 days'", expires: PAST });
    const e = (await db.query(
      `INSERT INTO moderator_elevations (account_id, session_id, elevated_at, expires_at, ip) VALUES ($1, $2, now(), now() + interval '11 hours', $3) RETURNING id`,
      [a, sess, addr()])).rows[0].id;
    const before = await elevationRows([e]);
    assert.equal(await sweep('session_traces_clear'), 1);
    assert.deepEqual(await elevationRows([e]), before, 'clearing the session address touched its elevation');
    assert.equal((await sessionRows([sess]))[0].revoked_at, null, 'clearing an address revoked the session');
  });

  test('an elevation: the earlier of its expiry and its revocation is its end', async () => {
    const a = await account();
    await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [a]);
    const expiredOld = await elevation(a, { elevated: `${PAST} - interval '11 hours'`, expires: PAST });
    const expiredYoung = await elevation(a, { elevated: `${INSIDE} - interval '11 hours'`, expires: INSIDE });
    // stepped down a minute past the ninety days, its twelve hours running on to 89.5 days ago: the STEP-DOWN is the end.
    const steppedDownOld = await elevation(a, { elevated: "now() - interval '90 days 30 minutes'", expires: "now() - interval '90 days 30 minutes' + interval '12 hours'", revoked: "now() - interval '90 days 29 minutes'" });
    const sweptLate = await elevation(a, { elevated: "now() - interval '120 days'", expires: "now() - interval '119 days 12 hours'", revoked: "now() - interval '1 day'" });
    const live = await elevation(a, { elevated: 'now()', expires: "now() + interval '11 hours'" });
    const noAddress = await elevation(a, { elevated: "now() - interval '120 days'", expires: "now() - interval '119 days 12 hours'", ip: null });
    const ids = [expiredOld, expiredYoung, steppedDownOld, sweptLate, live, noAddress];
    const before = await elevationRows(ids);
    assert.equal(before.filter((r) => r.ip).length, 5);
    assert.equal(await sweep('moderator_elevation_ips_clear'), 3, 'the sweep did not clear exactly the three ended elevations that held an address');
    const after = await elevationRows(ids);
    assert.deepEqual(after.map(({ ip, ...r }) => r), before.map(({ ip, ...r }) => r), 'an elevation row changed in something other than its address');
    assert.deepEqual(ipsOf(after), {
      [expiredOld]: null, [expiredYoung]: ipsOf(before)[expiredYoung], [steppedDownOld]: null, [sweptLate]: null, [live]: ipsOf(before)[live], [noAddress]: null,
    });
    assert.equal(await sweep('moderator_elevation_ips_clear'), 0);
    assert.deepEqual(await elevationRows(ids), after);
  });

  test('a Nafath handshake: the earlier of its expiry and its consumption is its end; its state and outcome stay as the evidence', async () => {
    const a = await account();
    const expiredOld = await handshake(a, { created: "now() - interval '100 days'", expires: PAST });
    const expiredYoung = await handshake(a, { created: "now() - interval '100 days'", expires: INSIDE });
    // claimed a minute past the ninety days, its own expiry still 89 days gone: the CLAIM is the end.
    const claimedOld = await handshake(a, { created: "now() - interval '100 days'", expires: "now() - interval '89 days'", consumed: PAST });
    // claimed late, a day ago, after its expiry: the EXPIRY is the end when it is the earlier. Expired a minute past the ninety days, so it is OLD; expired a minute inside them, so it is young.
    const claimedLateOld = await handshake(a, { created: "now() - interval '100 days'", expires: PAST, consumed: "now() - interval '1 day'" });
    const claimedLateYoung = await handshake(a, { created: "now() - interval '100 days'", expires: INSIDE, consumed: "now() - interval '1 day'" });
    const open = await handshake(a, { created: 'now()', expires: "now() + interval '3 minutes'" });
    const noAddress = await handshake(a, { created: "now() - interval '100 days'", expires: PAST, ip: null });
    const ids = [expiredOld, expiredYoung, claimedOld, claimedLateOld, claimedLateYoung, open, noAddress];
    const before = await handshakeRows(ids);
    assert.equal(before.filter((r) => r.ip).length, 6);
    assert.equal(await sweep('nafath_transaction_ips_clear'), 3, 'the sweep did not clear exactly the three ended handshakes that held an address');
    const after = await handshakeRows(ids);
    assert.deepEqual(after.map(({ ip, ...r }) => r), before.map(({ ip, ...r }) => r), 'a handshake row changed in something other than its address');
    assert.deepEqual(ipsOf(after), {
      [expiredOld]: null, [expiredYoung]: ipsOf(before)[expiredYoung], [claimedOld]: null, [claimedLateOld]: null, [claimedLateYoung]: ipsOf(before)[claimedLateYoung], [open]: ipsOf(before)[open], [noAddress]: null,
    });
    assert.equal(await sweep('nafath_transaction_ips_clear'), 0);
    assert.deepEqual(await handshakeRows(ids), after);
  });
});

describe('bounded, the worker\'s alone, and served by an index', () => {
  /** `k` rows past their ninety days, for each of the six sweeps. */
  const PLANT = {
    otp_requests_prune: async (k) => { for (let i = 0; i < k; i++) await otp(PAST); },
    signup_tickets_prune: async (k) => { for (let i = 0; i < k; i++) await ticket(PAST); },
    rate_limits_prune: async (k) => { for (let i = 0; i < k; i++) await meter(PAST); },
    session_traces_clear: async (k) => { const a = await account(); for (let i = 0; i < k; i++) await session(a, { created: "now() - interval '200 days'", expires: PAST }); },
    moderator_elevation_ips_clear: async (k) => {
      const a = await account(); await db.query('INSERT INTO moderators (account_id) VALUES ($1)', [a]);
      for (let i = 0; i < k; i++) await elevation(a, { elevated: "now() - interval '120 days'", expires: "now() - interval '119 days 12 hours'" });
    },
    nafath_transaction_ips_clear: async (k) => { const a = await account(); for (let i = 0; i < k; i++) await handshake(a, { created: "now() - interval '100 days'", expires: PAST }); },
  };
  for (const fn of SIX) {
    test(`${fn} handles at most the batch it is given, and runs out`, async () => {
      await PLANT[fn](7);
      assert.deepEqual([await sweep(fn, 3), await sweep(fn, 3), await sweep(fn, 3), await sweep(fn, 3)], [3, 3, 1, 0],
        'seven due rows in batches of three should answer 3, 3, 1, 0');
    });
  }

  for (const fn of SIX) {
    test(`${fn}: a batch beyond the ceiling is clamped to 500 whatever the caller asks`, async () => {
      await PLANT[fn](510);
      assert.equal(await sweep(fn, 100000), 500, 'a caller asking for a hundred thousand handled more (or fewer) than the 500 ceiling');
      assert.equal(await sweep(fn, 100000), 10);
      assert.equal(await sweep(fn, 100000), 0);
    });
  }

  // «A refresh or a login is never made to wait»: a due row another transaction holds is SKIPPED, left for the next round, and the sweep goes on with the rest.
  const DUE = {
    otp_requests_prune: "SELECT 1 FROM otp_requests WHERE expires_at < now() - interval '90 days' FOR UPDATE",
    signup_tickets_prune: "SELECT 1 FROM signup_tickets WHERE expires_at < now() - interval '90 days' FOR UPDATE",
    rate_limits_prune: "SELECT 1 FROM rate_limits WHERE updated_at < now() - interval '90 days' AND (blocked_until IS NULL OR blocked_until <= now()) FOR UPDATE",
    session_traces_clear: "SELECT 1 FROM sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < now() - interval '90 days' AND (ip IS NOT NULL OR user_agent IS NOT NULL) FOR UPDATE",
    moderator_elevation_ips_clear: "SELECT 1 FROM moderator_elevations WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < now() - interval '90 days' AND ip IS NOT NULL FOR UPDATE",
    nafath_transaction_ips_clear: "SELECT 1 FROM nafath_transactions WHERE LEAST(expires_at, COALESCE(consumed_at, expires_at)) < now() - interval '90 days' AND ip IS NOT NULL FOR UPDATE",
  };
  for (const fn of SIX) {
    test(`${fn} skips a row somebody else holds instead of waiting for it`, async () => {
      await PLANT[fn](3);
      const holder = await connect(OWNER_URL);
      try {
        await holder.query('BEGIN');
        assert.equal((await holder.query(DUE[fn])).rowCount, 3, 'the holder did not lock the three due rows');
        await worker.query("SET lock_timeout = '1500ms'");
        try {
          assert.equal(await sweep(fn), 0, 'a sweep handled a row another transaction held');
        } finally { await worker.query('RESET lock_timeout'); }
        await holder.query('COMMIT');
        assert.equal(await sweep(fn), 3, 'the rows were not left for the next round');
      } finally { await holder.query('ROLLBACK').catch(() => {}); await holder.end(); }
    });
  }

  test('every sweep refuses no batch size and a batch of nothing, before it writes', async () => {
    for (const fn of SIX) {
      for (const bad of ['NULL', '0', '-3']) {
        await assert.rejects(() => worker.query(`SELECT ${fn}(${bad})`), (e) => e.code === '22023', `${fn}(${bad}) was not refused`);
      }
    }
  });

  test('the worker runs them and nobody else may: not the application, not analytics, not PUBLIC', async () => {
    for (const fn of SIX) {
      const { rows: [p] } = await db.query(
        `SELECT has_function_privilege('mokawlon_worker', $1, 'EXECUTE') AS worker, has_function_privilege('mokawlon_app', $1, 'EXECUTE') AS app,
                has_function_privilege('mokawlon_ro', $1, 'EXECUTE') AS ro, p.prosecdef AS definer, p.prosrc ~ 'app_is_system' AS checks,
                EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE a.grantee = 0) AS public
           FROM pg_proc p WHERE p.oid = $1::regprocedure`, [`${fn}(integer)`]);
      assert.deepEqual(p, { worker: true, app: false, ro: false, definer: true, checks: true, public: false }, fn);
      await assert.rejects(() => app.query(`SELECT ${fn}(10)`), (e) => e.code === '42501', `${fn}: the application ran the worker's sweep`);
      await assert.rejects(() => ro.query(`SELECT ${fn}(10)`), (e) => e.code === '42501', `${fn}: analytics ran the worker's sweep`);
    }
  });

  test('the predicate of each sweep is the one its index was built for, so a round with nothing to do is one probe', async () => {
    // Every sweep's WHERE, as the function writes it. The two halves are held together: the function's own source carries the text below, and the plan
    // for that text, with a sequential scan forbidden, names the index. A rewritten predicate or a rewritten index fails one of the two.
    const CASES = [
      ['otp_requests_prune', 'o.expires_at < now() - identity_record_retention()',
        'SELECT o.phone FROM otp_requests o WHERE o.expires_at < now() - identity_record_retention() ORDER BY o.expires_at LIMIT 500', 'otp_requests_expiry'],
      ['signup_tickets_prune', 't.expires_at < now() - identity_record_retention()',
        'SELECT t.token_hash FROM signup_tickets t WHERE t.expires_at < now() - identity_record_retention() ORDER BY t.expires_at LIMIT 500', 'signup_tickets_expiry'],
      ['rate_limits_prune', 'r.updated_at < now() - identity_record_retention()',
        'SELECT r.scope, r.key FROM rate_limits r WHERE r.updated_at < now() - identity_record_retention() AND (r.blocked_until IS NULL OR r.blocked_until <= now()) ORDER BY r.updated_at LIMIT 500', 'rate_limits_sweep'],
      ['session_traces_clear', 'LEAST(s.expires_at, COALESCE(s.revoked_at, s.expires_at)) < now() - identity_record_retention()',
        'SELECT s.id FROM sessions s WHERE (s.ip IS NOT NULL OR s.user_agent IS NOT NULL) AND LEAST(s.expires_at, COALESCE(s.revoked_at, s.expires_at)) < now() - identity_record_retention() ORDER BY LEAST(s.expires_at, COALESCE(s.revoked_at, s.expires_at)), s.id LIMIT 500', 'sessions_trace_sweep'],
      ['moderator_elevation_ips_clear', 'LEAST(e.expires_at, COALESCE(e.revoked_at, e.expires_at)) < now() - identity_record_retention()',
        'SELECT e.id FROM moderator_elevations e WHERE e.ip IS NOT NULL AND LEAST(e.expires_at, COALESCE(e.revoked_at, e.expires_at)) < now() - identity_record_retention() ORDER BY LEAST(e.expires_at, COALESCE(e.revoked_at, e.expires_at)), e.id LIMIT 500', 'moderator_elevations_ip_sweep'],
      ['nafath_transaction_ips_clear', 'LEAST(t.expires_at, COALESCE(t.consumed_at, t.expires_at)) < now() - identity_record_retention()',
        'SELECT t.id FROM nafath_transactions t WHERE t.ip IS NOT NULL AND LEAST(t.expires_at, COALESCE(t.consumed_at, t.expires_at)) < now() - identity_record_retention() ORDER BY LEAST(t.expires_at, COALESCE(t.consumed_at, t.expires_at)), t.id LIMIT 500', 'nafath_transactions_ip_sweep'],
    ];
    await db.query('SET enable_seqscan = off'); await db.query('SET enable_bitmapscan = off');
    try {
      for (const [fn, text, query, index] of CASES) {
        const { rows: [{ prosrc }] } = await db.query('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [`${fn}(integer)`]);
        assert.ok(prosrc.includes(text), `${fn} no longer says «${text}»: this test's copy of its predicate has drifted`);
        const plan = (await db.query(`EXPLAIN ${query}`)).rows.map((r) => r['QUERY PLAN']).join('\n');
        assert.match(plan, new RegExp(`Index (Only )?Scan using ${index}\\b`), `${fn} does not read ${index}:\n${plan}`);
        // Naming the index is not enough: an index on the wrong key is scanned whole, with the range as a filter and a sort on top. The RANGE must be the index's own condition (whatever the period is spelled as: the period has its own test), and nothing sorts.
        assert.match(plan, /Index Cond: \(.*< \(now\(\) - '[^']+'::interval\)\)/, `${fn} reads ${index} but the ninety days are not its index condition:\n${plan}`);
        assert.doesNotMatch(plan, /\bSort\b/, `${fn} sorts what its index should hand over in order:\n${plan}`);
      }
    } finally { await db.query('RESET enable_seqscan'); await db.query('RESET enable_bitmapscan'); }
  });
});
