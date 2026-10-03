// منصة مقاولون — core/src/auth.ts end to end, as the app role, through withActor (11b).
//
// Every rule is the database's (0020, 0219); what these check is the SEQUENCE and the
// transaction boundaries: that a wrong code's spent attempt survives, that a new number
// reaches an account through a ticket, that a returning customer — whom the app role cannot
// see — signs back in, and that a refresh token presented twice ends the family.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { withActor, withSignIn } from '../../core/src/actor.ts';
import {
  refresh, register, requestCode, slugFor, verifyCode, type AuthConfig,
} from '../../core/src/auth.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt.
const NEW = '+966552170021';
const RETURNING = '+966552170022';
const TYPED = '0552170023';            // as a person types it: the trunk zero, no country code
const COOL = '+966552170024';
const COLLIDE = '+966552170028';
const HOLDER = '+966552170029';
const ALL = [NEW, RETURNING, '+966552170023', COOL, COLLIDE, HOLDER];
const IP = '203.0.113.77';              // TEST-NET-3: documentation only, never routed

const cfg: AuthConfig = {
  pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map(),
};

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM signup_tickets WHERE phone = ANY($1)', [ALL]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = $2", [ALL, IP]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [ALL]);
}

before(async () => {
  if (!CONN) {
    why = 'DATABASE_URL is not set';
    if (REQUIRED) throw new Error(`no database was reached (${why}) — every check below would have skipped`);
    return;
  }
  try {
    owner = new pg.Client({ connectionString: CONN });
    await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') });
    await pool.query('SELECT 1');
    await clean();
  } catch (err) {
    pool = null; why = describeRejection(err);
    if (REQUIRED) throw new Error(`no database was reached (${why})`);
  }
});
after(async () => { try { if (owner && pool) await clean(); } finally { await pool?.end(); await owner?.end(); } });

function needDb(t: { skip(r: string): void }): boolean {
  if (pool) return false;
  t.skip(`no database: ${why}`); return true;
}

const anon = <T>(work: Parameters<typeof withActor<T>>[2]) => withActor(pool!, { role: 'anon' }, work);
const ask = (phone: string) => anon((tx) => requestCode(tx, cfg, { phone, channel: 'whatsapp', ip: IP }));
/** Sign-in's own transaction, the only one that may change who it is (13). */
const signIn = <T>(work: Parameters<typeof withSignIn<T>>[1]) => withSignIn(pool!, work);
const check = (phone: string, code: string) => signIn((tx) => verifyCode(tx, cfg, { phone, code, device: { ip: IP } }));
const attempts = async (phone: string) =>
  Number((await owner!.query('SELECT attempts FROM otp_requests WHERE phone = $1', [phone])).rows[0]?.attempts);

describe('sign-in, end to end', () => {
  test('a NEW number: a wrong code costs an attempt that STAYS spent, then a ticket, an account, a session', async (t) => {
    if (needDb(t)) return;
    const sent = await ask(NEW);
    assert.equal(sent.outcome, 'sent');
    if (sent.outcome !== 'sent') return;
    assert.match(sent.code ?? '', /^\d{6}$/);
    // The code is stored only as its HMAC: the raw code appears nowhere in the row.
    const stored = (await owner!.query('SELECT code_hash FROM otp_requests WHERE phone = $1', [NEW])).rows[0].code_hash;
    assert.equal(stored.length, 32);
    assert.ok(!stored.toString('latin1').includes(sent.code!));

    const wrong = sent.code === '000000' ? '111111' : '000000';
    const w = await check(NEW, wrong);
    assert.deepEqual(w, { outcome: 'wrong_code', attemptsRemaining: 4 });
    // COMMITTED: a returned outcome, not a thrown one, so the guess was not free.
    assert.equal(await attempts(NEW), 1);

    const v = await check(NEW, sent.code!);
    assert.equal(v.outcome, 'new_number');
    if (v.outcome !== 'new_number') return;
    const me = await signIn((tx) => register(tx, { signupToken: v.signupToken, role: 'contractor', name: 'مؤسسة التسجيل' }));
    assert.match(me.accountId, /^[0-9a-f-]{36}$/);
    assert.match(me.refreshToken, /^[A-Za-z0-9_-]{43}$/);
    const row = (await owner!.query(
      'SELECT name, signed_up_as::text AS role, phone_verified_at IS NOT NULL AS proved FROM accounts WHERE id = $1',
      [me.accountId])).rows[0];
    assert.deepEqual(row, { name: 'مؤسسة التسجيل', role: 'contractor', proved: true });
    // An address, from the name, and the directory lists the contractor by it (mokawlon-47).
    const listed = (await owner!.query(
      'SELECT a.slug, d.slug AS listed FROM accounts a LEFT JOIN contractor_directory d ON d.id = a.id WHERE a.id = $1',
      [me.accountId])).rows[0];
    assert.match(listed.slug ?? '', /^مؤسسة-التسجيل-[2-9a-z]{6}$/);
    assert.equal(listed.listed, listed.slug, 'the directory does not list the new contractor by its address');
    // Then out of it: other test files page the directory at the same time (14). The window
    // is this test's own few statements, not the whole run.
    await owner!.query('UPDATE accounts SET is_canary = true WHERE id = $1', [me.accountId]);
    // The session stores the refresh token's hash, never the token.
    const s = (await owner!.query('SELECT refresh_hash FROM sessions WHERE id = $1', [me.sessionId])).rows[0];
    assert.ok(s && !s.refresh_hash.toString('latin1').includes(me.refreshToken));
    // The ticket signs in once.
    await assert.rejects(() => signIn((tx) => register(tx, { signupToken: v.signupToken, role: 'customer', name: 'x' })),
      /ticket_invalid|already_registered/);
  });

  test('a RETURNING CUSTOMER, invisible to the app role, signs back in to the same account', async (t) => {
    if (needDb(t)) return;
    const id = (await owner!.query('INSERT INTO accounts (phone, name) VALUES ($1, $2) RETURNING id',
      [RETURNING, 'عميل عائد'])).rows[0].id;
    const sent = await ask(RETURNING);
    assert.equal(sent.outcome, 'sent');
    if (sent.outcome !== 'sent') return;
    const v = await check(RETURNING, sent.code!);
    assert.equal(v.outcome, 'signed_in');
    if (v.outcome !== 'signed_in') return;
    assert.equal(v.accountId, id);
    // No second account was made for the number.
    assert.equal(Number((await owner!.query('SELECT count(*) FROM accounts WHERE phone = $1', [RETURNING])).rows[0].count), 1);
  });

  test('a number as a person types it is keyed as the database keys it', async (t) => {
    if (needDb(t)) return;
    const sent = await ask(TYPED);
    assert.deepEqual(sent.outcome === 'sent' && sent.phone, '+966552170023');
    assert.deepEqual(await ask('not a number'), { outcome: 'invalid_phone' });
    assert.deepEqual(await check('+966552170023', 'abc'), { outcome: 'invalid_code' });
  });

  test('a second request inside the cooldown is told when to try again', async (t) => {
    if (needDb(t)) return;
    assert.equal((await ask(COOL)).outcome, 'sent');
    const again = await ask(COOL);
    assert.equal(again.outcome, 'cooldown');
    assert.ok(again.outcome === 'cooldown' && again.retryAfterSeconds > 0 && again.retryAfterSeconds <= 60);
  });

  test('a TAKEN address is tried again with new characters; three taken leave the ticket unspent', async (t) => {
    if (needDb(t)) return;
    const name = 'مقاول 0551234567';
    const [U, V] = ['01890a5d-ac96-774b-bcce-b30209a00011', '01890a5d-ac96-774b-bcce-b30209a00012'];
    await owner!.query('INSERT INTO accounts (phone, name, slug) VALUES ($1, $2, $3)', [HOLDER, 'حاجز', slugFor(name, U)]);
    const sent = await ask(COLLIDE);
    assert.equal(sent.outcome, 'sent');
    if (sent.outcome !== 'sent') return;
    const v = await check(COLLIDE, sent.code!);
    assert.equal(v.outcome, 'new_number');
    if (v.outcome !== 'new_number') return;
    const input = { signupToken: v.signupToken, role: 'customer' as const, name };
    await assert.rejects(() => signIn((tx) => register(tx, input, () => U)), /slug_taken/);
    const tries: string[] = [];
    const me = await signIn((tx) => register(tx, input, () => { const u = tries.length ? V : U; tries.push(u); return u; }));
    assert.deepEqual(tries, [U, V]);
    const slug = (await owner!.query('SELECT slug FROM accounts WHERE id = $1', [me.accountId])).rows[0].slug;
    assert.equal(slug, slugFor(name, V));
    // The phone number in the name is not in the address.
    assert.doesNotMatch(slug.slice(0, -7), /\d/);
    // A customer has no contractor profile, so is in no directory.
    assert.equal((await owner!.query('SELECT count(*)::int AS n FROM contractor_profiles WHERE account_id = $1',
      [me.accountId])).rows[0].n, 0);
  });

  test('REFRESH rotates; the old token presented again ends the WHOLE family', async (t) => {
    if (needDb(t)) return;
    const sent = await ask(RETURNING);
    // The previous test's cooldown may still hold this number: reset its send time.
    if (sent.outcome === 'cooldown') {
      await owner!.query(`UPDATE otp_requests SET last_sent_at = now() - interval '2 minutes' WHERE phone = $1`, [RETURNING]);
    }
    const again = sent.outcome === 'sent' ? sent : await ask(RETURNING);
    assert.equal(again.outcome, 'sent');
    if (again.outcome !== 'sent') return;
    const v = await check(RETURNING, again.code!);
    assert.equal(v.outcome, 'signed_in');
    if (v.outcome !== 'signed_in') return;

    const r1 = await anon((tx) => refresh(tx, { refreshToken: v.refreshToken }));
    assert.equal(r1.outcome, 'rotated');
    if (r1.outcome !== 'rotated') return;
    assert.equal(r1.accountId, v.accountId);
    assert.notEqual(r1.refreshToken, v.refreshToken);

    // Past the database's thirty-second forgiveness for a lost response, a presented old
    // token is reuse (0020's session_rotate).
    await owner!.query(`UPDATE sessions SET created_at = created_at - interval '1 minute' WHERE account_id = $1`, [v.accountId]);
    const replay = await anon((tx) => refresh(tx, { refreshToken: v.refreshToken }));
    assert.equal(replay.outcome, 'reuse');
    // COMMITTED: the family is revoked, so even the NEWEST token no longer works.
    assert.equal((await anon((tx) => refresh(tx, { refreshToken: r1.refreshToken }))).outcome, 'revoked');
    assert.equal((await anon((tx) => refresh(tx, { refreshToken: 'x'.repeat(43) }))).outcome, 'unknown');
  });
});
