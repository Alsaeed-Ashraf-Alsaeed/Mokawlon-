// منصة مقاولون — نفاذ in the app, against the database (0483): start, resume, poll, every word Elm can say,
// the binding by the worker, the notices in the inbox, the meters, and the national id that never comes back out.
// Elm is a fake here (the provider seam); the real one is held to its spec in nafath-mfa-provider.test.ts.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { MfaProviderError, mfaProviderFromEnv, mockMfaProvider, type MfaElmStatus, type MfaProblem, type NafathMfaProvider } from '../src/nafath-mfa-provider.ts';
import { NAFATH_AAD } from '../src/nafath-routes.ts';
import { openSecret } from '../src/totp.ts';
import { bindIdentities, runSweeps } from '../src/worker.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { identityHmac } from '../../core/src/nafath.ts';
import { NAFATH_IDENTITY_STARTS, NAFATH_REAL_METERS, type NafathMeters } from '../../core/src/nafath-mfa.ts';
import { mockProvider } from '../src/nafath-provider.ts';
import { idEnding, withCheck } from './nafath-ids.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, worker: pg.Pool | null = null, why = '';
// Declared in backend/etl/fixtures/known-numbers.txt.
const A = '+966552180135', B = '+966552180136', MOD = '+966552180137';
const PHONES = [A, B, MOD];
const keys = generateKeyPairSync('rsa', { modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const sent = new Map<string, string>();
let auth: AuthDeps;
type Who = { id: string; headers: Record<string, string> };
let a: Who, b: Who, moderator: Who;
const hmacKey = randomBytes(32), nidKey = randomBytes(32);
// Synthetic ids with a valid check digit; none is a person's.
const ID_A = withCheck('100000012'), ID_B = withCheck('100000020'), ID_C = withCheck('200000038');
const ALL_IDS = [ID_A, ID_B, ID_C];
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };

async function clean(): Promise<void> {
  const hmacs = ALL_IDS.map((id) => identityHmac(hmacKey, id).toString('hex'));
  await owner!.query("DELETE FROM rate_limits WHERE key IN (SELECT id::text FROM accounts WHERE phone = ANY($1)) OR key = ANY($1) OR key = ANY($2) OR key = '127.0.0.1'", [PHONES, hmacs]);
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
async function asEtl(sql: string, params: unknown[] = []): Promise<void> {
  await owner!.query('BEGIN');
  try {
    await owner!.query("SELECT set_config('app.role', 'etl', true)");
    await owner!.query(sql, params);
    await owner!.query('COMMIT');
  } catch (e) { await owner!.query('ROLLBACK'); throw e; }
}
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
  try { if (owner && pool) await clean(); } finally { await worker?.end(); await pool?.end(); await owner?.end(); }
});
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }

/** Elm, faked: what it answers is set by the test; every call is recorded. */
function fakeElm() {
  const requests: { requestId: string; nationalId: string }[] = [], statuses: { nationalId: string; transId: string; random: string }[] = [];
  const state = { next: 'WAITING' as MfaElmStatus, requestFails: null as MfaProblem | null, statusFails: false };
  const provider: NafathMfaProvider = {
    name: 'rabet',
    async request(r) {
      requests.push(r);
      if (state.requestFails) throw new MfaProviderError(state.requestFails, `fake ${state.requestFails}`);
      return { transId: `elm-${requests.length}-${r.requestId.slice(0, 8)}`, random: String(10 + requests.length).padStart(2, '0') };
    },
    async status(s) { statuses.push(s); if (state.statusFails) throw new MfaProviderError('unavailable', 'fake'); return state.next; },
  };
  return { provider, requests, statuses, state };
}
type Server = ReturnType<typeof buildServer>;
const serve = (provider: NafathMfaProvider | null, opts: { keys?: boolean } = {}) => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!,
  nafathMfa: provider, nafathHmacKey: opts.keys === false ? null : hmacKey, nidKey: opts.keys === false ? null : nidKey });
/** Every body any route answered, so the national id can be looked for in all of them at the end. */
const bodies: string[] = [];
const call = async (app: Server, who: Who | null, method: 'GET' | 'POST', url: string, payload?: unknown) => {
  const r = await app.inject({ method, url, headers: who?.headers ?? APP, payload: payload as Record<string, unknown> | undefined });
  bodies.push(r.body);
  return r;
};
const start = (app: Server, who: Who, nationalId: string) => call(app, who, 'POST', '/api/v1/nafath/mfa/start', { nationalId });
const poll = (app: Server, who: Who, id: string) => call(app, who, 'GET', `/api/v1/nafath/mfa/${id}`);
const errorOf = (r: { statusCode: number; json(): { error: { code: string } } }) => ({ status: r.statusCode, code: r.json().error.code });
const row = async (id: string) => (await owner!.query(
  'SELECT kind, trans_id, random, nid_hmac, nid_enc, consumed_at, outcome, provider, expires_at - created_at AS ttl FROM nafath_transactions WHERE id = $1', [id])).rows[0];
/** The poll throttle, spent: Elm may be asked again on the next poll. */
const unthrottle = (id: string) => asEtl("UPDATE nafath_transactions SET last_polled_at = now() - interval '1 minute' WHERE id = $1", [id]);
const freshMeters = () => owner!.query("DELETE FROM rate_limits WHERE scope IN ('nafath_start', 'nafath_identity')");
/** The count a meter holds for its key now: the account's (`nafath_start`) or the identity's (`nafath_identity`, keyed by the hex of its hmac). */
const taken = async (scope: 'nafath_start' | 'nafath_identity', key: string) =>
  Number((await owner!.query('SELECT window_count FROM rate_limits WHERE scope = $1 AND key = $2', [scope, key])).rows[0]?.window_count ?? 0);
const hexOf = (id: string) => identityHmac(hmacKey, id).toString('hex');
/** The same meter's count for TODAY (`rate_limit_take` rolls it on the Riyadh date). */
const takenToday = async (scope: 'nafath_start' | 'nafath_identity', key: string) =>
  Number((await owner!.query('SELECT day_count FROM rate_limits WHERE scope = $1 AND key = $2', [scope, key])).rows[0]?.day_count ?? 0);
/** The hour long past on every nafath meter, so that the HOUR can refuse nothing and only the day can (0020's rate_limit_take: a window
 *  older than its length admits the take and starts again; the day is checked whatever the window says). */
const rollWindows = () => owner!.query("UPDATE rate_limits SET window_start = now() - interval '2 hours' WHERE scope IN ('nafath_start', 'nafath_identity')");
/** A meter row as a test needs it: `dayCount` taken today, the hour long past. */
const setDay = (scope: 'nafath_start' | 'nafath_identity', key: string, dayCount: number) => owner!.query(
  `INSERT INTO rate_limits (scope, key, window_start, window_count, day_stamp, day_count)
   VALUES ($1, $2, now() - interval '2 hours', 1, (now() AT TIME ZONE 'Asia/Riyadh')::date, $3)
   ON CONFLICT (scope, key) DO UPDATE SET window_start = excluded.window_start, window_count = excluded.window_count,
     day_stamp = excluded.day_stamp, day_count = excluded.day_count`, [scope, key, dayCount]);
/** `n` synthetic ids, none used twice, so that no identity meter is ever what refuses. */
const spare = (n: number) => { const ids = Array.from({ length: n }, (_, i) => withCheck(String(100000100 + i))); ALL_IDS.push(...ids); return ids; };
const withMeters = (provider: NafathMfaProvider, meters: NafathMeters): NafathMfaProvider => ({ ...provider, meters });
const inbox = async (who: Who, title: string) => Number((await owner!.query('SELECT count(*) AS n FROM notifications WHERE account_id = $1 AND title = $2', [who.id, title])).rows[0].n);
const unverify = async (who: Who) => {
  await asEtl('DELETE FROM account_identity WHERE account_id = $1', [who.id]);
  await asEtl('UPDATE accounts SET nafath_verified_at = NULL WHERE id = $1', [who.id]);
};
const closeAll = (who: Who) => asEtl("UPDATE nafath_transactions SET consumed_at = now(), outcome = 'error', nid_enc = NULL WHERE account_id = $1 AND consumed_at IS NULL", [who.id]);

describe('نفاذ in the app: the number flow', () => {
  test('refused before Elm is asked: signed out, unconfigured, a wrong check digit, a wrong shape', async (t) => {
    if (needDb(t)) return; await freshMeters();
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      assert.equal((await call(app, null, 'POST', '/api/v1/nafath/mfa/start', { nationalId: ID_A })).statusCode, 401);
      assert.equal((await call(app, null, 'GET', '/api/v1/nafath/mfa/current')).statusCode, 401);
      const wrongDigit = ID_A.slice(0, 9) + String((Number(ID_A[9]) + 1) % 10);
      assert.deepEqual(errorOf(await start(app, a, wrongDigit)), { status: 400, code: 'invalid_national_id' });
      for (const bad of ['', '7000000000', `${ID_A}0`, ID_A.slice(1)]) assert.equal((await start(app, a, bad)).statusCode, 400, bad);
      assert.equal((await call(app, a, 'POST', '/api/v1/nafath/mfa/start', { nationalId: ID_A, extra: 1 })).statusCode, 400);
      assert.equal(elm.requests.length, 0, 'Elm was asked about a refused id');
    } finally { await app.close(); }
    for (const unconfigured of [serve(null), serve(fakeElm().provider, { keys: false })]) {
      try { assert.deepEqual(errorOf(await start(unconfigured, a, ID_A)), { status: 503, code: 'not_configured' }); }
      finally { await unconfigured.close(); }
    }
  });

  test('start asks Elm once with our id; the same id again resumes the same number; current finds it, for its owner only', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a);
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      const r = await start(app, a, ID_A);
      assert.equal(r.statusCode, 200, r.body);
      const v = r.json();
      assert.deepEqual(Object.keys(v).sort(), ['expiresAt', 'id', 'random', 'status']);
      assert.equal(v.status, 'waiting'); assert.match(v.random, /^\d{2}$/);
      assert.deepEqual(elm.requests, [{ requestId: v.id, nationalId: ID_A }]);
      const left = Date.parse(v.expiresAt) - Date.now();
      assert.ok(left > 170_000 && left <= 180_000, `the number lives ${left} ms`);
      const stored = await row(v.id);
      assert.equal(stored.kind, 'mfa'); assert.equal(stored.provider, 'rabet'); assert.equal(stored.random, v.random);
      assert.ok(identityHmac(hmacKey, ID_A).equals(stored.nid_hmac));
      assert.equal(openSecret(nidKey, NAFATH_AAD(a.id), stored.nid_enc), ID_A, 'the seal does not open to the id for this account');
      assert.equal(openSecret(nidKey, NAFATH_AAD(b.id), stored.nid_enc), null, "the seal opens for another account's AAD");
      // Again with the same id: the same attempt, and Elm is not asked twice (it keeps one live request per person).
      const again = (await start(app, a, ID_A)).json();
      assert.deepEqual(again, v); assert.equal(elm.requests.length, 1);
      const cur = (await call(app, a, 'GET', '/api/v1/nafath/mfa/current')).json();
      assert.deepEqual(cur, { attempt: v });
      // Another account knows nothing of it.
      assert.deepEqual((await call(app, b, 'GET', '/api/v1/nafath/mfa/current')).json(), { attempt: null });
      assert.deepEqual(errorOf(await poll(app, b, v.id)), { status: 404, code: 'not_found' });
      assert.equal(elm.statuses.length, 0, "another account's poll asked Elm");
      assert.equal((await poll(app, a, 'not-a-uuid')).statusCode, 400);
      assert.deepEqual(errorOf(await poll(app, a, '01890a5d-ac96-774b-bcce-b30209a00999')), { status: 404, code: 'not_found' });
    } finally { await app.close(); }
  });

  test('a poll asks Elm at most once per two seconds; COMPLETED binds through the worker, verifies, notifies, and erases the seal', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      const v = (await start(app, a, ID_A)).json();
      assert.equal((await poll(app, a, v.id)).json().status, 'waiting');
      assert.deepEqual(elm.statuses, [{ nationalId: ID_A, transId: (await row(v.id)).trans_id, random: v.random }]);
      // Asked again at once: answered from the row, Elm not asked.
      elm.state.next = 'COMPLETED';
      assert.equal((await poll(app, a, v.id)).json().status, 'waiting');
      assert.equal(elm.statuses.length, 1, 'the throttle let a second status call through');
      await unthrottle(v.id);
      const before = await inbox(a, 'تم توثيق هويتك عبر نفاذ');
      assert.equal((await poll(app, a, v.id)).json().status, 'binding');
      const closed = await row(v.id);
      assert.equal(closed.outcome, 'ok'); assert.equal(closed.nid_enc, null, 'the seal outlived the attempt');
      // The queued binding carries the seal, never the digits.
      const { rows: [ev] } = await owner!.query("SELECT payload FROM outbox WHERE event_type = 'nafath.assert' AND aggregate_id = $1", [v.id]);
      assert.ok(ev, 'no binding was queued'); assert.ok(!JSON.stringify(ev.payload).includes(ID_A), 'the outbox carries the national id');
      assert.equal(ev.payload.hmac, identityHmac(hmacKey, ID_A).toString('hex'));
      const bound = await bindIdentities(worker!);
      assert.equal(bound.bound, 1, JSON.stringify(bound));
      assert.equal((await poll(app, a, v.id)).json().status, 'verified');
      assert.equal(elm.statuses.length, 2, 'a closed attempt asked Elm');
      assert.equal(await inbox(a, 'تم توثيق هويتك عبر نفاذ'), before + 1);
      assert.ok((await owner!.query('SELECT nafath_verified_at FROM accounts WHERE id = $1', [a.id])).rows[0].nafath_verified_at);
      // Verified: nothing more to start, and nothing current.
      assert.deepEqual(errorOf(await start(app, a, ID_A)), { status: 409, code: 'already_verified' });
      assert.deepEqual((await call(app, a, 'GET', '/api/v1/nafath/mfa/current')).json(), { attempt: null });
    } finally { await app.close(); }
  });

  test('REJECTED and EXPIRED close the attempt, erase the seal and tell the person; Elm not answering keeps it waiting', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(b); await unverify(b);
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      for (const [word, status, title] of [['REJECTED', 'rejected', 'لم يكتمل التوثيق عبر نفاذ'], ['EXPIRED', 'expired', 'انتهت مهلة التوثيق عبر نفاذ']] as const) {
        const v = (await start(app, b, ID_B)).json();
        elm.state.statusFails = true;
        assert.equal((await poll(app, b, v.id)).json().status, 'waiting', 'Elm down ended the attempt');
        assert.notEqual((await row(v.id)).nid_enc, null);
        elm.state.statusFails = false; elm.state.next = word; await unthrottle(v.id);
        const n = await inbox(b, title);
        assert.equal((await poll(app, b, v.id)).json().status, status);
        const r = await row(v.id);
        assert.equal(r.outcome, status); assert.equal(r.nid_enc, null);
        assert.equal(await inbox(b, title), n + 1, `«${title}» is not in the inbox`);
        assert.equal((await poll(app, b, v.id)).json().status, status, 'a closed attempt changed its word');
      }
      assert.equal(Number((await owner!.query('SELECT count(*) AS n FROM outbox WHERE event_type = $1 AND payload->>$2 = $3', ['nafath.assert', 'account', b.id])).rows[0].n), 0,
        'a refusal queued a binding');
    } finally { await app.close(); }
  });

  test('an attempt well past its time closes as expired without asking Elm; the sweep closes the ones nobody came back to', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(b); await unverify(b);
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      const v = (await start(app, b, ID_B)).json();
      await asEtl("UPDATE nafath_transactions SET created_at = now() - interval '10 minutes', expires_at = now() - interval '5 minutes' WHERE id = $1", [v.id]);
      assert.equal((await poll(app, b, v.id)).json().status, 'expired');
      assert.equal(elm.statuses.length, 0); assert.equal((await row(v.id)).nid_enc, null);
      // Gone from current too, and a new start is a new attempt.
      assert.deepEqual((await call(app, b, 'GET', '/api/v1/nafath/mfa/current')).json(), { attempt: null });
      const w = (await start(app, b, ID_B)).json();
      assert.notEqual(w.id, v.id);
      await asEtl("UPDATE nafath_transactions SET created_at = now() - interval '10 minutes', expires_at = now() - interval '5 minutes' WHERE id = $1", [w.id]);
      const n = await inbox(b, 'انتهت مهلة التوثيق عبر نفاذ');
      const round = await runSweeps(worker!);
      assert.ok(typeof round.nafath_mfa_expire_sweep === 'number' && round.nafath_mfa_expire_sweep >= 1, JSON.stringify(round.nafath_mfa_expire_sweep));
      assert.equal((await row(w.id)).outcome, 'expired'); assert.equal((await row(w.id)).nid_enc, null);
      assert.equal(await inbox(b, 'انتهت مهلة التوثيق عبر نفاذ'), n + 1);
    } finally { await app.close(); }
  });

  test('another id while one is open gives the open one up quietly; Elm refusing or down is a word and writes no attempt', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(b); await unverify(b);
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      const v = (await start(app, b, ID_B)).json();
      const w = (await start(app, b, ID_C)).json();
      assert.notEqual(w.id, v.id);
      assert.equal((await row(v.id)).outcome, 'error'); assert.equal((await row(v.id)).nid_enc, null);
      assert.equal((await poll(app, b, v.id)).json().status, 'error');
      await closeAll(b);
      const count = async () => Number((await owner!.query('SELECT count(*) AS n FROM nafath_transactions WHERE account_id = $1', [b.id])).rows[0].n);
      const n = await count();
      for (const [problem, status, code] of [['unavailable', 503, 'provider_unavailable'], ['pending', 409, 'request_pending'], ['refused', 400, 'nafath_refused']] as const) {
        // Each failed request spent the meters (a stranger retrying while Elm is down is still counted): fresh for each case.
        elm.state.requestFails = problem; await freshMeters();
        assert.deepEqual(errorOf(await start(app, b, ID_B)), { status, code });
      }
      assert.equal(await count(), n, 'a request Elm did not take was written');
    } finally { await app.close(); }
  });

  test('the per-identity meter: three fresh requests an hour for one id, whichever accounts ask', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await closeAll(b); await unverify(a); await unverify(b);
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      const who = [a, b, a, b];
      for (let i = 0; i < NAFATH_IDENTITY_STARTS.perHour; i++) {
        const r = await start(app, who[i], ID_C);
        assert.equal(r.statusCode, 200, `request ${i + 1}: ${r.body}`);
        await closeAll(who[i]);
      }
      assert.deepEqual(errorOf(await start(app, who[3], ID_C)), { status: 429, code: 'too_many_attempts' });
      assert.equal(elm.requests.length, NAFATH_IDENTITY_STARTS.perHour);
      // Another identity is its own meter.
      assert.equal((await start(app, b, ID_B)).statusCode, 200);
    } finally { await app.close(); }
  });

  test("an identity already another account's: approved in Nafath, refused at the binding, both told", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await closeAll(b); await unverify(a); await unverify(b);
    const elm = fakeElm(); const app = serve(elm.provider);
    try {
      elm.state.next = 'COMPLETED';
      const va = (await start(app, a, ID_A)).json(); await poll(app, a, va.id); await bindIdentities(worker!);
      assert.equal((await poll(app, a, va.id)).json().status, 'verified');
      const n = await inbox(b, 'تعذّر توثيق الهوية'), m = await inbox(moderator, 'هوية نفاذ مكررة');
      const vb = (await start(app, b, ID_A)).json();
      assert.equal((await poll(app, b, vb.id)).json().status, 'binding');
      await bindIdentities(worker!);
      assert.equal((await poll(app, b, vb.id)).json().status, 'identity_taken');
      assert.equal(await inbox(b, 'تعذّر توثيق الهوية'), n + 1);
      assert.equal(await inbox(moderator, 'هوية نفاذ مكررة'), m + 1);
      assert.equal((await owner!.query('SELECT nafath_verified_at FROM accounts WHERE id = $1', [b.id])).rows[0].nafath_verified_at, null);
      // A's own binding is to ID_A: A, its badge taken away, typing another id is refused before Elm is asked.
      await asEtl('UPDATE accounts SET nafath_verified_at = NULL WHERE id = $1', [a.id]);
      const asked = elm.requests.length;
      assert.deepEqual(errorOf(await start(app, a, ID_C)), { status: 409, code: 'identity_mismatch' });
      assert.equal(elm.requests.length, asked);
    } finally { await app.close(); }
  });

  test('the mock, end to end through the routes: a tester id completes after its delay, and is one identity', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await closeAll(b); await unverify(a); await unverify(b);
    let now = Date.now();
    const app = serve(mockMfaProvider({ now: () => now }));
    try {
      // The tester ids (owner, 2 Dec 2026): 40000000XX, 10…99 completes.
      const id = '4000000013';
      ALL_IDS.push(id);
      const v = (await start(app, b, id)).json();
      assert.equal((await poll(app, b, v.id)).json().status, 'waiting');
      now += 8_000; await unthrottle(v.id);
      assert.equal((await poll(app, b, v.id)).json().status, 'binding');
      assert.equal((await row(v.id)).provider, 'mock-mfa');
      await bindIdentities(worker!);
      assert.equal((await poll(app, b, v.id)).json().status, 'verified');
      // A second account on the same tester id: approved by the mock, refused at the binding.
      const va = (await start(app, a, id)).json();
      now += 8_000; await unthrottle(va.id);
      assert.equal((await poll(app, a, va.id)).json().status, 'binding');
      await bindIdentities(worker!);
      assert.equal((await poll(app, a, va.id)).json().status, 'identity_taken');
    } finally { await app.close(); }
  });

  test('the mock through the routes: 03 is Elm down, and an id that is not a tester id is refused', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const app = serve(mockMfaProvider());
    try {
      ALL_IDS.push('4000000003', '4000000000', '4000100010');
      const count = async () => Number((await owner!.query('SELECT count(*) AS n FROM nafath_transactions WHERE account_id = $1', [a.id])).rows[0].n);
      const n = await count();
      assert.deepEqual(errorOf(await start(app, a, '4000000003')), { status: 503, code: 'provider_unavailable' });
      // 00, a middle digit changed, and a real-shaped national id: each passes the form and is refused by the mock.
      for (const id of ['4000000000', '4000100010', ID_B]) {
        assert.deepEqual(errorOf(await start(app, a, id)), { status: 400, code: 'nafath_refused' }, id);
      }
      assert.equal(await count(), n, 'a request the mock did not take was written');
    } finally { await app.close(); }
  });

  test('the mock the server runs answers a tester id in the start itself, so the app is never left on a number nobody can pick (the owner, 7 Dec 2026: «the test nafath sheets should not apear for test codes»)', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await closeAll(b); await unverify(a); await unverify(b);
    const served = mfaProviderFromEnv({ NAFATH_MFA: 'mock', NAFATH_ALLOW_MOCK: '1' }).provider;
    assert.equal(served?.answersAtOnce, true);
    const app = serve(served);
    const ok = '4000000016', no = '4000000001', late = '4000000002';
    ALL_IDS.push(ok, no, late, '4000000017');
    try {
      // 10…99: approved in the start's own answer, closed as ok; the worker binds it and the next poll says verified.
      const v = (await start(app, b, ok)).json();
      assert.equal(v.status, 'binding');
      const r = await row(v.id);
      assert.equal(r.outcome, 'ok'); assert.notEqual(r.consumed_at, null);
      await bindIdentities(worker!);
      assert.equal((await poll(app, b, v.id)).json().status, 'verified');
      // 01 and 02: refused and expired in the start's answer; nothing is left open to show a number for.
      assert.equal((await start(app, a, no)).json().status, 'rejected');
      assert.equal((await start(app, a, late)).json().status, 'expired');
      assert.equal((await call(app, a, 'GET', '/api/v1/nafath/mfa/current')).json().attempt, null, 'an attempt was left open');
      // 03 and an id that is not a tester id are still said at the start.
      assert.deepEqual(errorOf(await start(app, a, '4000000003')), { status: 503, code: 'provider_unavailable' });
      assert.deepEqual(errorOf(await start(app, a, '4000000000')), { status: 400, code: 'nafath_refused' });
    } finally { await app.close(); await unverify(b); }
    // CONTROL: the mock the tests walk the polls with (its delays) still starts on the number.
    const slow = serve(mockMfaProvider());
    try { assert.equal((await start(slow, a, '4000000017')).json().status, 'waiting'); } finally { await slow.close(); await closeAll(a); }
  });

  test('the start asks Elm its word only when the provider says it is ready; a word that does not come leaves the number up, polled as before', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const elm = fakeElm(); elm.state.next = 'COMPLETED';
    const [x, y, z] = spare(3);
    const real = serve(elm.provider), quick = serve({ ...elm.provider, answersAtOnce: true });
    try {
      // CONTROL: real Nafath's provider is not asked in the start, whatever it would say.
      assert.equal((await start(real, a, x!)).json().status, 'waiting');
      assert.equal(elm.statuses.length, 0, 'real Nafath was asked its word in the start');
      await closeAll(a);
      const v = (await start(quick, a, y!)).json();
      assert.equal(v.status, 'binding');
      assert.equal(elm.statuses.length, 1);
      assert.equal(elm.statuses[0]!.nationalId, y, 'asked about another id');
      assert.equal(elm.statuses[0]!.transId, (await row(v.id)).trans_id);
      await bindIdentities(worker!); await unverify(a);
      // Elm does not answer: the start still stands, on the number, and the poll asks again.
      elm.state.statusFails = true;
      const w = await start(quick, a, z!);
      assert.equal(w.statusCode, 200, w.body);
      assert.equal(w.json().status, 'waiting');
      assert.equal((await row(w.json().id)).consumed_at, null);
    } finally { await real.close(); await quick.close(); await closeAll(a); await unverify(a); }
  });

  test("the provider's own meters are the ones taken: 7 an hour let 7 fresh requests through, the 8th is a 429 and counted nowhere", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    // Account and identity differ, so a swap of the two would show; every request is a different id, so only the account meter can refuse.
    const elm = fakeElm(); const app = serve(withMeters(elm.provider, { account: { perHour: 7, perDay: 20 }, identity: { perHour: 50, perDay: 200 } }));
    const ids = spare(8);
    try {
      for (let i = 0; i < 7; i++) {
        const r = await start(app, a, ids[i]!);
        assert.equal(r.statusCode, 200, `request ${i + 1}: ${r.body}`);
        await closeAll(a);
      }
      assert.deepEqual(errorOf(await start(app, a, ids[7]!)), { status: 429, code: 'too_many_attempts' });
      assert.equal(elm.requests.length, 7, 'Elm was asked for a request the meter refused');
      assert.equal(await taken('nafath_start', a.id), 7, 'a refused take counted itself');
      assert.equal(await taken('nafath_identity', hexOf(ids[7]!)), 0, 'the identity meter was taken for a request the account meter refused');
    } finally { await app.close(); }
  });

  test("a provider that names no meters is held to real Nafath's: 5 an hour for an account, the 6th is a 429", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const elm = fakeElm(); const app = serve(elm.provider);
    const ids = spare(NAFATH_REAL_METERS.account.perHour + 1);
    try {
      assert.equal(elm.provider.meters, undefined);
      for (let i = 0; i < NAFATH_REAL_METERS.account.perHour; i++) {
        const r = await start(app, a, ids[i]!);
        assert.equal(r.statusCode, 200, `request ${i + 1}: ${r.body}`);
        await closeAll(a);
      }
      assert.deepEqual(errorOf(await start(app, a, ids[NAFATH_REAL_METERS.account.perHour]!)), { status: 429, code: 'too_many_attempts' });
      assert.equal(elm.requests.length, NAFATH_REAL_METERS.account.perHour);
      assert.equal(await taken('nafath_start', a.id), NAFATH_REAL_METERS.account.perHour);
    } finally { await app.close(); }
  });

  test("the provider's identity meters are the ones taken: real Nafath refuses the 4th start on one id from other accounts, 5 an hour lets it through and refuses the 6th", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await closeAll(b); await unverify(a); await unverify(b);
    const who = [a, b, a, b, a, b];
    const run = async (app: Server, n: number) => { const out = []; for (let i = 0; i < n; i++) { out.push(await start(app, who[i]!, ID_C)); await closeAll(who[i]!); } return out; };
    const real = fakeElm(); const appReal = serve(real.provider);
    try {
      const got = await run(appReal, 4);
      assert.deepEqual(got.map((r) => r.statusCode), [200, 200, 200, 429]);
      assert.equal(real.requests.length, 3);
    } finally { await appReal.close(); }
    await freshMeters();
    // The account meter is wide here (9 an hour, each of the two accounts makes 3), so only the identity meter can refuse.
    const raised = fakeElm(); const appRaised = serve(withMeters(raised.provider, { account: { perHour: 9, perDay: 20 }, identity: { perHour: 5, perDay: 20 } }));
    try {
      const got = await run(appRaised, 6);
      assert.deepEqual(got.map((r) => r.statusCode), [200, 200, 200, 200, 200, 429], got.map((r) => r.body).join(' '));
      assert.deepEqual(errorOf(got[5]!), { status: 429, code: 'too_many_attempts' });
      assert.equal(raised.requests.length, 5);
      assert.equal(await taken('nafath_identity', hexOf(ID_C)), 5);
    } finally { await appRaised.close(); }
  });

  test('the mock, through the routes, holds its own higher meters: one tester id six times from one account, past what real Nafath allows either meter', async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const app = serve(mockMfaProvider());
    const id = '4000000014'; ALL_IDS.push(id);
    const n = NAFATH_REAL_METERS.account.perHour + 1;
    try {
      assert.ok(n > NAFATH_REAL_METERS.identity.perHour);
      for (let i = 0; i < n; i++) {
        const r = await start(app, a, id);
        assert.equal(r.statusCode, 200, `request ${i + 1}: ${r.body}`);
        await closeAll(a);
      }
      assert.equal(await taken('nafath_start', a.id), n);
      assert.equal(await taken('nafath_identity', hexOf(id)), n);
    } finally { await app.close(); }
  });

  test("the account meter is the redirect flow's key too: past its 5 an hour the number flow goes on and a redirect start is a 429, until the hour rolls", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, nafath: mockProvider('https://mokawlon.com/me/nafath'),
      nafathMfa: mockMfaProvider(), nafathHmacKey: hmacKey, nidKey });
    const id = '4000000015'; ALL_IDS.push(id);
    const redirect = () => app.inject({ method: 'POST', url: '/api/v1/nafath/start', headers: a.headers, payload: {} });
    try {
      for (let i = 0; i < 6; i++) { assert.equal((await start(app, a, id)).statusCode, 200); await closeAll(a); }
      assert.equal(await taken('nafath_start', a.id), 6);
      // The redirect flow's own ceiling is 5: the counter the number flow left is past it.
      const refused = await redirect();
      assert.deepEqual({ status: refused.statusCode, code: refused.json().error.code }, { status: 429, code: 'too_many_attempts' });
      // The number flow's ceiling is 20: it goes on.
      assert.equal((await start(app, a, id)).statusCode, 200); await closeAll(a);
      assert.equal(await taken('nafath_start', a.id), 7);
      // The window is a fixed hour from its first take; once it has passed, the redirect flow is admitted and the counter starts again.
      await owner!.query("UPDATE rate_limits SET window_start = now() - interval '2 hours' WHERE scope = 'nafath_start' AND key = $1", [a.id]);
      assert.equal((await redirect()).statusCode, 200);
      assert.equal(await taken('nafath_start', a.id), 1);
    } finally { await closeAll(a); await app.close(); }
  });

  test("the account's DAY ceiling is the provider's: with the hour long past before every start, 3 a day let 3 through and the 4th is a 429", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    // The hour is wide (50) and rolled before each start, the identity's day is wide (200) and every id is new: only the account's day can refuse.
    const elm = fakeElm(); const app = serve(withMeters(elm.provider, { account: { perHour: 50, perDay: 3 }, identity: { perHour: 50, perDay: 200 } }));
    const ids = spare(4);
    try {
      for (let i = 0; i < 3; i++) {
        await rollWindows();
        const r = await start(app, a, ids[i]!);
        assert.equal(r.statusCode, 200, `request ${i + 1}: ${r.body}`);
        await closeAll(a);
      }
      await rollWindows();
      assert.deepEqual(errorOf(await start(app, a, ids[3]!)), { status: 429, code: 'too_many_attempts' });
      assert.equal(elm.requests.length, 3);
      assert.equal(await takenToday('nafath_start', a.id), 3, 'a refused take counted itself');
    } finally { await app.close(); }
  });

  test("the identity's DAY ceiling is the provider's: one id from two accounts, the hour long past before every start, 3 a day let 3 through and the 4th is a 429", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await closeAll(b); await unverify(a); await unverify(b);
    // The accounts' day is wide (200), so only the identity's day can refuse; the id is the same every time.
    const elm = fakeElm(); const app = serve(withMeters(elm.provider, { account: { perHour: 50, perDay: 200 }, identity: { perHour: 50, perDay: 3 } }));
    const who = [a, b, a, b];
    try {
      for (let i = 0; i < 3; i++) {
        await rollWindows();
        const r = await start(app, who[i]!, ID_C);
        assert.equal(r.statusCode, 200, `request ${i + 1}: ${r.body}`);
        await closeAll(who[i]!);
      }
      await rollWindows();
      assert.deepEqual(errorOf(await start(app, who[3]!, ID_C)), { status: 429, code: 'too_many_attempts' });
      assert.equal(elm.requests.length, 3);
      assert.equal(await takenToday('nafath_identity', hexOf(ID_C)), 3, 'a refused take counted itself');
    } finally { await app.close(); }
  });

  test("real Nafath's account DAY ceiling is 20: at 19 taken today (the hour long past) one start is admitted and the next is a 429", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const elm = fakeElm(); const app = serve(elm.provider);   // no meters: the real ones
    const ids = spare(2);
    try {
      await setDay('nafath_start', a.id, 19);
      const r = await start(app, a, ids[0]!);
      assert.equal(r.statusCode, 200, r.body);
      await closeAll(a); await rollWindows();
      assert.deepEqual(errorOf(await start(app, a, ids[1]!)), { status: 429, code: 'too_many_attempts' });
      assert.equal(elm.requests.length, 1);
      assert.equal(await takenToday('nafath_start', a.id), 20);
    } finally { await app.close(); }
  });

  test("real Nafath's identity DAY ceiling is 10: at 9 taken today (the hour long past) one start is admitted and the next, from another account, is a 429", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await closeAll(b); await unverify(a); await unverify(b);
    const elm = fakeElm(); const app = serve(elm.provider);   // no meters: the real ones
    const [id] = spare(1);
    try {
      await setDay('nafath_identity', hexOf(id!), 9);
      const r = await start(app, a, id!);
      assert.equal(r.statusCode, 200, r.body);
      await closeAll(a); await rollWindows();
      assert.deepEqual(errorOf(await start(app, b, id!)), { status: 429, code: 'too_many_attempts' });
      assert.equal(elm.requests.length, 1);
      assert.equal(await takenToday('nafath_identity', hexOf(id!)), 10);
    } finally { await app.close(); }
  });

  test("the redirect flow's day is the same key: at 20 taken today it is a 429 while the number flow goes on, until the Riyadh day changes", async (t) => {
    if (needDb(t)) return; await freshMeters(); await closeAll(a); await unverify(a);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool!, nafath: mockProvider('https://mokawlon.com/me/nafath'),
      nafathMfa: mockMfaProvider(), nafathHmacKey: hmacKey, nidKey });
    const id = '4000000016'; ALL_IDS.push(id);
    const redirect = () => app.inject({ method: 'POST', url: '/api/v1/nafath/start', headers: a.headers, payload: {} });
    try {
      await setDay('nafath_start', a.id, 20);   // the hour long past: only the day is in question
      const refused = await redirect();
      assert.deepEqual({ status: refused.statusCode, code: refused.json().error.code }, { status: 429, code: 'too_many_attempts' });
      assert.equal(await takenToday('nafath_start', a.id), 20, 'a refused redirect start counted itself');
      // The number flow's own day ceiling is 60: it goes on.
      await rollWindows();
      assert.equal((await start(app, a, id)).statusCode, 200); await closeAll(a);
      assert.equal(await takenToday('nafath_start', a.id), 21);
      // The day changes: yesterday's stamp, and the redirect flow is admitted with the day's count starting again.
      await owner!.query("UPDATE rate_limits SET day_stamp = day_stamp - 1, window_start = now() - interval '2 hours' WHERE scope = 'nafath_start' AND key = $1", [a.id]);
      assert.equal((await redirect()).statusCode, 200);
      assert.equal(await takenToday('nafath_start', a.id), 1);
    } finally { await closeAll(a); await app.close(); }
  });

  test('no answer of any route carried a national id', (t) => {
    if (needDb(t)) return;
    assert.ok(bodies.length > 20, `only ${bodies.length} answers were recorded`);
    for (const body of bodies) for (const id of ALL_IDS) assert.ok(!body.includes(id), `an answer carries ${id}: ${body.slice(0, 200)}`);
  });
});
