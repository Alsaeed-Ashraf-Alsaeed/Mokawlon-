// منصة مقاولون — T1, T2 and the worker's binding, against the database (batch 50, 0293).
//
// The handshake is single-use by state (0020), the provider is a seam driven by the mock
// here, the identity is keyed and sealed by the API and bound by the worker — one identity,
// one account — and every outcome reaches the browser as one word in a query.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { mockProvider, providerFromEnv, type NafathProvider } from '../src/nafath-provider.ts';
import { NAFATH_AAD } from '../src/nafath-routes.ts';
import { openSecret } from '../src/totp.ts';
import { bindIdentities } from '../src/worker.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { withActor } from '../../core/src/actor.ts';
import { identityHmac, nafathGate, startNafath } from '../../core/src/nafath.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, worker: pg.Pool | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const A = '+966552180132', B = '+966552180133', MOD = '+966552180134';
const PHONES = [A, B, MOD];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let a: Who, b: Who, moderator: Who;
const hmacKey = randomBytes(32), nidKey = randomBytes(32);
const RETURN = 'https://mokawlon.com/me/nafath';
// A statement under the ETL bypass (0020's guards), in its own transaction, rolled back on error
// so a failed fixture never leaves the owner connection aborted for the tests after it.
async function asEtl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query(sql, params);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
async function clean(): Promise<void> {
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = '127.0.0.1'", [PHONES]);
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [PHONES]);
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query("DELETE FROM outbox WHERE event_type = 'nafath.assert' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query("DELETE FROM outbox WHERE aggregate = 'notification' AND (payload->>'account')::uuid IN (SELECT id FROM accounts WHERE phone = ANY($1))", [PHONES]);
    await owner!.query('DELETE FROM account_identity WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [PHONES]);
    await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [PHONES]);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
before(async () => {
  auth = { cfg: { pepper: Buffer.alloc(32, 7), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: new Map() },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])), totpKey: null,
    sender: { name: 'capture', send: async (p, c) => { sent.set(p, c); } }, siteOrigin: 'https://mokawlon.com', secureCookies: true };
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    worker = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_worker') });
    await clean();
    const first = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
    const signIn = async (phone: string, name: string): Promise<Who> => {
      const id = (await owner!.query('INSERT INTO accounts (phone, name, is_canary) VALUES ($1, $2, true) RETURNING id', [phone, name])).rows[0].id as string;
      await first.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP });
      const d = (await first.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code: sent.get(phone) }, headers: APP })).json();
      assert.ok(d.accessToken, `${name} never signed in: ${JSON.stringify(d)}`);
      return { id, headers: { ...APP, authorization: `Bearer ${d.accessToken}` } };
    };
    a = await signIn(A, 'الأول'); b = await signIn(B, 'الثاني'); moderator = await signIn(MOD, 'مشرف');
    await owner.query('INSERT INTO moderators (account_id) VALUES ($1) ON CONFLICT DO NOTHING', [moderator.id]);
    await first.close();
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => {
  // Clean, then end every pool even if the clean fails — an open pool is a hung run.
  try { if (owner && pool) await clean(); } finally { await worker?.end(); await pool?.end(); await owner?.end(); }
});
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
type Server = ReturnType<typeof buildServer>;
const serve = (nafath: NafathProvider | null = mockProvider(RETURN)) => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, nafath, nafathHmacKey: hmacKey, nidKey });
const refusal = (res: { statusCode: number; json(): { error: { code: string; reason?: string } } }) => ({ status: res.statusCode, ...res.json().error });
const start = async (app: Server, who: Who) => { const r = await app.inject({ method: 'POST', url: '/api/v1/nafath/start', headers: who.headers, payload: {} }); assert.equal(r.statusCode, 200, r.body); return new URL(r.json().authorizeUrl); };
const callback = (app: Server, qs: Record<string, string>) => app.inject({ method: 'GET', url: `/api/v1/nafath/callback?${new URLSearchParams(qs)}` });
const outcome = (res: { headers: Record<string, unknown> }) => new URL(String(res.headers.location)).searchParams.get('nafath');
// The start meter (5/h per account) is spent by each test; a test starts with it fresh.
const freshMeter = () => owner!.query("DELETE FROM rate_limits WHERE scope = 'nafath_start' AND key = ANY($1)", [[a.id, b.id, moderator.id]]);
const txn = async (state: string) => (await owner!.query('SELECT consumed_at, outcome FROM nafath_transactions WHERE state = $1', [state])).rows[0] as { consumed_at: string | null; outcome: string | null } | undefined;

describe('the handshake (T1, T2)', () => {
  test('start opens a single-use transaction; the callback claims it once, exchanges the code, settles, and sends one word back', async (t) => {
    if (needDb(t)) return; await freshMeter(); const app = serve();
    try {
      assert.equal((await app.inject({ method: 'POST', url: '/api/v1/nafath/start', headers: APP, payload: {} })).statusCode, 401);
      const url = await start(app, a);
      assert.equal(url.origin + url.pathname, 'https://mokawlon.com/nafath/mock');
      const state = url.searchParams.get('state')!, nonce = url.searchParams.get('nonce')!;
      assert.ok(state.length >= 32 && nonce.length >= 32);
      assert.deepEqual(await txn(state), { consumed_at: null, outcome: null });
      // Misses, one word each, and none consumes the real one.
      assert.equal(outcome(await callback(app, { state: 'x'.repeat(40), code: nonce })), 'unknown_state');
      assert.equal(outcome(await callback(app, { state: 'short', code: nonce })), 'bad_request');
      assert.deepEqual(await txn(state), { consumed_at: null, outcome: null });
      // The wrong code consumes the transaction (single use) and settles bad_code.
      assert.equal(outcome(await callback(app, { state, code: 'not-the-nonce' })), 'bad_code');
      assert.equal((await txn(state))!.outcome, 'bad_code');
      assert.equal(outcome(await callback(app, { state, code: nonce })), 'state_used', 'a consumed state was claimed again');
      // A fresh one, expired under it: expired.
      const stale = await start(app, a);
      // Aged as a whole (the row keeps `expires_at > created_at`): started twenty minutes ago.
      await asEtl("UPDATE nafath_transactions SET created_at = now() - interval '20 minutes', expires_at = now() - interval '1 second' WHERE state = $1", [stale.searchParams.get('state')]);
      assert.equal(outcome(await callback(app, { state: stale.searchParams.get('state')!, code: stale.searchParams.get('nonce')! })), 'state_expired');
      // The real thing: ok, the identity keyed and sealed, the binding queued for the worker.
      const good = await start(app, a);
      const res = await callback(app, { state: good.searchParams.get('state')!, code: good.searchParams.get('nonce')! });
      assert.equal(res.statusCode, 302); assert.equal(outcome(res), 'ok'); assert.equal(res.headers['cache-control'], 'private, no-store');
      assert.ok(!String(res.headers.location).match(/\d{10}/), 'digits reached the redirect');
      assert.equal((await txn(good.searchParams.get('state')!))!.outcome, 'ok');
      const { rows: [job] } = await owner!.query("SELECT payload FROM outbox WHERE event_type = 'nafath.assert' AND payload->>'account' = $1 ORDER BY created_at DESC LIMIT 1", [a.id]);
      assert.ok(job, 'no binding was queued'); assert.ok(!JSON.stringify(job.payload).match(/"1\d{9}"/), 'the national id is in the outbox in clear');
      assert.equal(openSecret(nidKey, NAFATH_AAD(a.id), Buffer.from(String(job.payload.enc), 'base64'))?.length, 10, 'the seal does not open under this account\'s AAD');
      assert.equal(openSecret(nidKey, NAFATH_AAD(b.id), Buffer.from(String(job.payload.enc), 'base64')), null, 'the seal opens under another account\'s AAD');
      // Nothing is bound until the worker runs.
      assert.equal((await owner!.query('SELECT nafath_verified_at FROM accounts WHERE id = $1', [a.id])).rows[0].nafath_verified_at, null);
      const bound = await bindIdentities(worker!);
      assert.deepEqual([bound.bound, bound.refused, bound.failed], [1, 0, 0]);
      assert.ok((await owner!.query('SELECT nafath_verified_at FROM accounts WHERE id = $1', [a.id])).rows[0].nafath_verified_at, 'the badge did not follow');
      const { rows: [idrow] } = await owner!.query('SELECT national_id_hmac, provider FROM account_identity WHERE account_id = $1', [a.id]);
      assert.equal(idrow.provider, 'nafath');
      const mine = (await app.inject({ method: 'GET', url: '/api/v1/me', headers: a.headers })).json();
      assert.equal(mine.nafathVerified, true);
      assert.equal(Number((await owner!.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'تم توثيق هويتك عبر نفاذ'", [a.id])).rows[0].count), 1);
      // Again for the same account: the same id, verified again, no second identity row.
      const again = await start(app, a);
      assert.equal(outcome(await callback(app, { state: again.searchParams.get('state')!, code: again.searchParams.get('nonce')! })), 'ok');
      assert.deepEqual((await bindIdentities(worker!)).bound, 1);
      assert.equal(Number((await owner!.query('SELECT count(*) FROM account_identity WHERE account_id = $1', [a.id])).rows[0].count), 1);
      // The starts have a share: four spent above, the fifth passes, the sixth in an hour is refused.
      await start(app, a);
      assert.deepEqual(refusal(await app.inject({ method: 'POST', url: '/api/v1/nafath/start', headers: a.headers, payload: {} })), { status: 429, code: 'too_many_attempts' });
    } finally { await app.close(); }
  });

  test('one identity, one account: an account bound elsewhere is a mismatch, a free id binds, and a third account asserting a bound id is refused as taken; each told, the moderators told', async (t) => {
    if (needDb(t)) return;
    // A provider that vouches for the SAME id for everybody.
    const same: NafathProvider = { ...mockProvider(RETURN), async exchange({ code, nonce }) { return code === nonce ? { nationalId: '1234567890', fullNameAr: 'سعد' } : null; } };
    await freshMeter(); const app = serve(same);
    try {
      for (const who of [a, b]) {
        const u = await start(app, who);
        assert.equal(outcome(await callback(app, { state: u.searchParams.get('state')!, code: u.searchParams.get('nonce')! })), 'ok');
      }
      const bound = await bindIdentities(worker!);
      // `a` already held its mock id from the first test: the same key for `a` now differs → identity_mismatch; `b` takes… no: a holds the OLD id, so 1234567890 is free and b wins it.
      assert.equal(bound.failed, 0);
      const { rows: outcomes } = await owner!.query('SELECT t.outcome, ac.phone FROM nafath_transactions t JOIN accounts ac ON ac.id = t.account_id WHERE t.account_id = ANY($1) AND t.consumed_at IS NOT NULL ORDER BY t.created_at DESC LIMIT 2', [[a.id, b.id]]);
      const byPhone = Object.fromEntries(outcomes.map((r) => [r.phone, r.outcome]));
      assert.equal(byPhone[A], 'identity_mismatch', 'an account already bound to another id was rebound');
      assert.equal(byPhone[B], 'ok', 'a free id was refused');
      assert.equal(Number((await owner!.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'تعذّر توثيق الهوية'", [a.id])).rows[0].count), 1);
      assert.equal(Number((await owner!.query("SELECT count(*) FROM notifications WHERE account_id = $1 AND title = 'هوية نفاذ مكررة'", [moderator.id])).rows[0].count), 1, 'the moderators were not told of the mismatch');
      assert.equal((await owner!.query('SELECT nafath_verified_at FROM accounts WHERE id = $1', [b.id])).rows[0].nafath_verified_at !== null, true);
      // ONE IDENTITY, ONE ACCOUNT: a third account, never bound, asserting the id `b` now holds
      // is refused `identity_taken`, told so, and the moderators told again — in the taken words.
      const u = await start(app, moderator);
      assert.equal(outcome(await callback(app, { state: u.searchParams.get('state')!, code: u.searchParams.get('nonce')! })), 'ok');
      assert.deepEqual((await bindIdentities(worker!)).refused, 1);
      const { rows: [third] } = await owner!.query('SELECT t.outcome FROM nafath_transactions t WHERE t.account_id = $1 AND t.consumed_at IS NOT NULL ORDER BY t.created_at DESC LIMIT 1', [moderator.id]);
      assert.equal(third.outcome, 'identity_taken', 'a second account took an identity already bound');
      assert.equal((await owner!.query('SELECT nafath_verified_at FROM accounts WHERE id = $1', [moderator.id])).rows[0].nafath_verified_at, null, 'the badge followed a refused binding');
      assert.equal(Number((await owner!.query('SELECT count(*) FROM account_identity WHERE account_id = $1', [moderator.id])).rows[0].count), 0);
      const { rows: [told] } = await owner!.query("SELECT body FROM notifications WHERE account_id = $1 AND title = 'تعذّر توثيق الهوية' ORDER BY created_at DESC LIMIT 1", [moderator.id]);
      assert.match(String(told.body), /مرتبطة بحساب آخر/);
      const { rows: modNotes } = await owner!.query("SELECT body FROM notifications WHERE account_id = $1 AND title = 'هوية نفاذ مكررة' ORDER BY created_at", [moderator.id]);
      assert.deepEqual(modNotes.map((n) => /مرتبطة بحساب آخر/.test(String(n.body))), [false, true], 'the moderators\' two notices did not say which refusal each was');
      // Core control: the identity key is a keyed hash of the digits, never the digits.
      assert.equal(identityHmac(hmacKey, '1234567890').toString('hex'), (await owner!.query('SELECT encode(national_id_hmac, \'hex\') AS h FROM account_identity WHERE account_id = $1', [b.id])).rows[0].h);
      const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [b.id])).rows[0].id as string;
      assert.notEqual(await withActor(pool!, { role: 'user', accountId: b.id, sessionId: session }, (tx) => startNafath(tx, 'mock', null)), 'rate_limited');
    } finally { await app.close(); }
  });

  test('no provider: T1 is 503 and the callback sends not_configured; the mock needs NAFATH_ALLOW_MOCK', async (t) => {
    if (needDb(t)) return; const app = serve(null);
    try {
      assert.deepEqual(refusal(await app.inject({ method: 'POST', url: '/api/v1/nafath/start', headers: a.headers, payload: {} })), { status: 503, code: 'not_configured', reason: 'nafath' });
      assert.equal(outcome(await callback(app, { state: 'x'.repeat(40), code: 'y' })), 'not_configured');
      assert.equal(providerFromEnv({ NAFATH_PROVIDER: 'mock' }).provider, null);
      // The opt-in is a VALUE, not a presence (50 fix, c8): what an operator writes to turn it
      // OFF turns it off, and only the three spellings of yes turn it on — with a notice.
      for (const off of ['0', 'false', 'no', 'FALSE', ' ', 'off', 'mock']) {
        assert.equal(providerFromEnv({ NAFATH_PROVIDER: 'mock', NAFATH_ALLOW_MOCK: off }).provider, null, `NAFATH_ALLOW_MOCK=${JSON.stringify(off)} enabled the mock`);
      }
      for (const on of ['1', 'true', 'yes', 'TRUE', ' yes ']) {
        const got = providerFromEnv({ NAFATH_PROVIDER: 'mock', NAFATH_ALLOW_MOCK: on });
        assert.equal(got.provider?.name, 'mock', `NAFATH_ALLOW_MOCK=${JSON.stringify(on)} did not enable the mock`);
        assert.match(String(got.notice), /MOCK/, 'a live mock came with no notice');
      }
      assert.equal(providerFromEnv({ NAFATH_PROVIDER: 'oidc', NAFATH_ISSUER: 'https://x', NAFATH_CLIENT_ID: 'c', NAFATH_CLIENT_SECRET: 's', NAFATH_REDIRECT_URI: 'https://mokawlon.com/api/v1/nafath/callback' }).notice, undefined, 'a real provider carried the mock notice');
      assert.equal(providerFromEnv({ NAFATH_PROVIDER: 'oidc', NAFATH_ISSUER: 'https://x' }).provider, null);
    } finally { await app.close(); }
  });
});

// The gate the website's account pages word their banner by (W-2a): app_config's nafath row, read by its signed-in
// caller as the trigger that decides reads it (0080's trg_property_nafath), but never throwing on what is stored.
describe('the gate (W-2a)', () => {
  test('nafathGate, as a signed-in caller: on only for the JSON value true; off for no row, no field, or any other value', async (t) => {
    if (needDb(t)) return;
    const had = (await owner!.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0] ?? null;
    const session = (await owner!.query('SELECT id FROM sessions WHERE account_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1', [a.id])).rows[0].id as string;
    const gate = () => withActor(pool!, { role: 'user', accountId: a.id, sessionId: session }, (tx) => nafathGate(tx));
    const put = async (value: string | null) => {
      await owner!.query("DELETE FROM app_config WHERE key = 'nafath'");
      if (value !== null) await owner!.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1::jsonb)", [value]);
    };
    try {
      const cases: Array<[string | null, boolean]> = [
        [null, false], ['{}', false], ['{"requiredForPublishers": true}', true], ['{"requiredForPublishers": false}', false],
        ['{"requiredForPublishers": "true"}', false], ['{"requiredForPublishers": 1}', false], ['{"requiredForPublishers": null}', false],
      ];
      for (const [value, want] of cases) {
        await put(value);
        assert.deepEqual(await gate(), { requiredForPublishers: want }, `app_config nafath = ${value}`);
      }
      // The corner the property guard's old `::boolean` read differently (the string "true" as on): since 0498 every guard
      // asks nafath_required(), the reading above, so the string "true" is off there too. Measured, not assumed.
      await put('{"requiredForPublishers": "true"}');
      assert.equal((await owner!.query('SELECT nafath_required() AS v')).rows[0].v, false);
      assert.equal((await owner!.query("SELECT (value->>'requiredForPublishers')::boolean AS v FROM app_config WHERE key = 'nafath'")).rows[0].v, true,
        'the fixture: the cast the old guard made still reads this value as on, so the line above measures the change');
    } finally {
      await owner!.query("DELETE FROM app_config WHERE key = 'nafath'");
      if (had) await owner!.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1)", [had.value]);
    }
  });

  // The app's API build reads the same answer over HTTP, with no bearer: the route is core's gate as is, on the
  // API's own role (S1's path), so each stored value reads there as it reads above.
  test('GET /api/v1/config/nafath, unsigned: the same reading — on only for the JSON value true', async (t) => {
    if (needDb(t)) return;
    const had = (await owner!.query("SELECT value FROM app_config WHERE key = 'nafath'")).rows[0] ?? null;
    const app = serve();
    try {
      const cases: Array<[string | null, boolean]> = [
        [null, false], ['{}', false], ['{"requiredForPublishers": true}', true], ['{"requiredForPublishers": "true"}', false],
      ];
      for (const [value, want] of cases) {
        await owner!.query("DELETE FROM app_config WHERE key = 'nafath'");
        if (value !== null) await owner!.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1::jsonb)", [value]);
        const res = await app.inject({ method: 'GET', url: '/api/v1/config/nafath' });
        assert.equal(res.statusCode, 200, `app_config nafath = ${value}`);
        assert.deepEqual(res.json(), { requiredForPublishers: want }, `app_config nafath = ${value}`);
      }
    } finally {
      await app.close();
      await owner!.query("DELETE FROM app_config WHERE key = 'nafath'");
      if (had) await owner!.query("INSERT INTO app_config (key, value) VALUES ('nafath', $1)", [had.value]);
    }
  });
});
