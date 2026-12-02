// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The tester numbers' fixed codes (DEMO_ACCOUNTS) at every door that sends a code, over HTTP, against the database.
//
// The owner, 28 Nov 2026: «the code is static and store it in the backend … no need for actual message sending», for
// signing in; 2 Dec 2026: the contact proof and the deletion code too, and spare numbers to sign up with. A tester
// account's code to a tester number is never sent, and the code that works is the TESTER ACCOUNT'S OWN fixed code (so
// the door teaches nobody another tester's code); any other number, or any account that is not a tester's, is sent a
// fresh code as before; and a fixed code proves nothing anywhere else.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { makeSigner, makeVerifier } from '../src/tokens.ts';
import { jwkSet } from '../src/jwks.ts';
import type { AuthDeps } from '../src/auth-config.ts';
import { describeRejection } from '../../core/src/errors.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';

// Declared in backend/etl/fixtures/known-numbers.txt. All but PLAIN and PLAIN_CONTACT are tester numbers here.
const T_BUILDER = '+966552195001', T_CONTACT = '+966552195002', PLAIN = '+966552195003', PLAIN_CONTACT = '+966552195004';
const T_LEAVER = '+966552195005', T_SPARE = '+966552195006', T_BUILDER2 = '+966552195007';
const ACCOUNTS = [T_BUILDER, PLAIN, T_LEAVER, T_SPARE, T_BUILDER2];
const FIXED = new Map([[T_BUILDER, '246810'], [T_CONTACT, '135791'], [T_LEAVER, '112358'], [T_SPARE, '314159'], [T_BUILDER2, '271828']]);

const keys = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
/** Every message the sender was asked to send: to whom, which code, for what. */
const sent: { phone: string; code: string; purpose: string }[] = [];
const sentTo = (phone: string) => sent.filter((m) => m.phone === phone);
let auth: AuthDeps;

async function clean(): Promise<void> {
  const phones = [...ACCOUNTS, T_CONTACT, PLAIN_CONTACT];
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [phones]);
  await owner!.query(
    "DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1' OR key LIKE ANY (SELECT id::text || '%' FROM accounts WHERE phone = ANY($2))",
    [phones, ACCOUNTS]);
  await owner!.query('DELETE FROM accounts WHERE phone = ANY($1)', [ACCOUNTS]);
}

before(async () => {
  auth = {
    cfg: { pepper: Buffer.alloc(32, 5), codeTtlSeconds: 300, cooldownSeconds: 60, demoCodes: FIXED },
    signer: await makeSigner('k1', keys.privateKey, keys.publicKey),
    verifier: makeVerifier(await jwkSet([{ kid: 'k1', publicKeyPem: keys.publicKey }])),
    totpKey: null,
    sender: { name: 'capture', send: async (phone, code, _channel, purpose) => { sent.push({ phone, code, purpose }); } },
    siteOrigin: 'https://mokawlon.com', secureCookies: true,
  };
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

const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const server = () => buildServer({ probes: [], keys: [], auth, tx: pool!, db: pool! });
type App = ReturnType<typeof server>;

/** An account made by hand, signed in the way the app signs in: with the fixed code for a tester number, else the sent one. */
async function signIn(app: App, phone: string, contractor: boolean) {
  const id = (await owner!.query(
    `INSERT INTO accounts (phone, name, slug, signed_up_as, is_canary) VALUES ($1, 'مختبر', $2, $3::party_role, true) RETURNING id`,
    [phone, `tc-${phone.slice(-4)}-q8w3e1`, contractor ? 'contractor' : 'customer'])).rows[0].id as string;
  if (contractor) await owner!.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [id]);
  const before = sentTo(phone).length;
  assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone }, headers: APP })).statusCode, 200);
  const code = FIXED.get(phone) ?? sentTo(phone).at(-1)!.code;
  assert.equal(sentTo(phone).length, before + (FIXED.has(phone) ? 0 : 1), 'a sign-in code went to a tester number, or none to another');
  const me = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone, code }, headers: APP })).json();
  assert.equal(me.accountId, id, JSON.stringify(me));
  return { id, headers: { ...APP, authorization: `Bearer ${me.accessToken}` } };
}
const post = (app: App, h: Record<string, string>, url: string, payload?: object) =>
  app.inject({ method: 'POST', url, headers: h, ...(payload ? { payload } : {}) });

describe('a tester number is never sent a code; its fixed code is the one that works', () => {
  test('the contact proof: a tester number gets no message and the tester account\'s own code proves it; another number is sent one', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const b = await signIn(app, T_BUILDER, true);
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: T_CONTACT, whatsappPhone: PLAIN_CONTACT } }, headers: b.headers });
    const asked = await post(app, b.headers, '/api/v1/me/contact-proof', { kind: 'contact' });
    assert.deepEqual([asked.statusCode, asked.json()], [200, { expiresInSeconds: 300 }]);
    assert.equal(sentTo(T_CONTACT).length, 0, 'a message went to a tester number');
    // A second ask inside the minute waits, as for any number.
    assert.equal((await post(app, b.headers, '/api/v1/me/contact-proof', { kind: 'contact' })).json().error.code, 'cooldown');
    const wrong = await post(app, b.headers, '/api/v1/me/contact-proof/verify', { kind: 'contact', code: '000000' });
    assert.deepEqual([wrong.statusCode, wrong.json().error.code], [400, 'wrong_code']);
    // The typed tester number's own code proves nothing here (that would make this door a guess at its sign-in code).
    assert.equal((await post(app, b.headers, '/api/v1/me/contact-proof/verify', { kind: 'contact', code: FIXED.get(T_CONTACT) })).json().error.code, 'wrong_code');
    const ok = await post(app, b.headers, '/api/v1/me/contact-proof/verify', { kind: 'contact', code: FIXED.get(T_BUILDER) });
    assert.equal(ok.statusCode, 200, ok.body);
    assert.equal(ok.json().contractor.contactPhoneProved, true);

    // The WhatsApp number is not a tester number: a fresh code is SENT to it, as a contact proof, as before.
    const wa = await post(app, b.headers, '/api/v1/me/contact-proof', { kind: 'whatsapp' });
    assert.equal(wa.statusCode, 200, wa.body);
    assert.equal(sentTo(PLAIN_CONTACT).length, 1);
    const [m] = sentTo(PLAIN_CONTACT);
    assert.equal(m.purpose, 'contact_proof');
    assert.match(m.code, /^\d{6}$/);
    assert.ok(!wa.body.includes(m.code));
    // A tester number's fixed code does not stand in for a sent one.
    for (const code of [FIXED.get(T_CONTACT)!, FIXED.get(T_BUILDER)!]) {
      if (code === m.code) continue;
      assert.equal((await post(app, b.headers, '/api/v1/me/contact-proof/verify', { kind: 'whatsapp', code })).json().error.code, 'wrong_code');
    }
    assert.equal((await post(app, b.headers, '/api/v1/me/contact-proof/verify', { kind: 'whatsapp', code: m.code })).json().contractor.whatsappPhoneProved, true);
    await app.close();
  });

  test('the contact proof\'s daily cap counts a tester number once per ask: the rolled-back first issue charges nothing', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const b2 = await signIn(app, T_BUILDER2, true);
    await owner!.query("DELETE FROM rate_limits WHERE scope IN ('contact_proof', 'contact_proof_pair', 'contact_proof_to')");
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: T_CONTACT } }, headers: b2.headers });
    // One account, one number: two codes a day (0223). Both asks are answered, the third is the cap.
    for (let i = 0; i < 2; i++) {
      await owner!.query("UPDATE contact_proofs SET issued_at = now() - interval '2 minutes' WHERE account_id = $1", [b2.id]);
      const r = await post(app, b2.headers, '/api/v1/me/contact-proof', { kind: 'contact' });
      assert.equal(r.statusCode, 200, `ask ${i + 1}: ${r.body}`);
    }
    await owner!.query("UPDATE contact_proofs SET issued_at = now() - interval '2 minutes' WHERE account_id = $1", [b2.id]);
    assert.deepEqual((await post(app, b2.headers, '/api/v1/me/contact-proof', { kind: 'contact' })).json(), { error: { code: 'daily_limit' } });
    assert.equal(sentTo(T_CONTACT).length, 0);
    assert.equal((await post(app, b2.headers, '/api/v1/me/contact-proof/verify', { kind: 'contact', code: FIXED.get(T_BUILDER2) })).statusCode, 200);
    await app.close();
  });

  test('an account that is not a tester\'s, typing a tester number, takes the ordinary path: a fresh code is SENT, the fixed one is refused', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const p = await signIn(app, PLAIN, true);
    await owner!.query("DELETE FROM rate_limits WHERE scope IN ('contact_proof', 'contact_proof_pair', 'contact_proof_to')");
    await app.inject({ method: 'PATCH', url: '/api/v1/me', payload: { contractor: { contactPhone: T_BUILDER } }, headers: p.headers });
    const before = sentTo(T_BUILDER).length;
    assert.equal((await post(app, p.headers, '/api/v1/me/contact-proof', { kind: 'contact' })).statusCode, 200);
    assert.equal(sentTo(T_BUILDER).length, before + 1, 'no code was sent: the fixed code was used for an account that is not a tester\'s');
    const m = sentTo(T_BUILDER).at(-1)!;
    assert.equal(m.purpose, 'contact_proof');
    if (m.code !== FIXED.get(T_BUILDER)) {
      assert.equal((await post(app, p.headers, '/api/v1/me/contact-proof/verify', { kind: 'contact', code: FIXED.get(T_BUILDER) })).json().error.code, 'wrong_code');
    }
    assert.equal((await post(app, p.headers, '/api/v1/me/contact-proof/verify', { kind: 'contact', code: m.code })).json().contractor.contactPhoneProved, true);
    await app.close();
  });

  test('the deletion code: a tester login number gets no message, its fixed code deletes, and the minute\'s wait is one issue\'s', async (t) => {
    if (needDb(t)) return;
    const app = server();
    const me = await signIn(app, T_LEAVER, false);
    const asked = await post(app, me.headers, '/api/v1/me/delete-code');
    assert.deepEqual([asked.statusCode, asked.json()], [200, { expiresInSeconds: 300 }]);
    assert.equal(sentTo(T_LEAVER).length, 0, 'a deletion code went to a tester number');
    assert.equal((await post(app, me.headers, '/api/v1/me/delete-code')).statusCode, 429, 'a second code inside the minute');
    const del = (code: string) => app.inject({ method: 'DELETE', url: '/api/v1/me', headers: me.headers, payload: { code } });
    assert.equal((await del(FIXED.get(T_BUILDER)!)).json().error.code, 'wrong_code', 'another tester number\'s code');
    assert.equal((await owner!.query('SELECT deleted_at IS NULL AS a FROM accounts WHERE id = $1', [me.id])).rows[0].a, true);
    const done = await del(FIXED.get(T_LEAVER)!);
    assert.deepEqual([done.statusCode, done.json()], [200, { done: true }]);
    assert.equal((await owner!.query('SELECT deleted_at IS NOT NULL AS d FROM accounts WHERE id = $1', [me.id])).rows[0].d, true);
    await app.close();
  });

  test('a spare tester number with no account signs up with its fixed code, and is sent nothing', async (t) => {
    if (needDb(t)) return;
    const app = server();
    assert.equal((await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: T_SPARE }, headers: APP })).statusCode, 200);
    assert.equal(sentTo(T_SPARE).length, 0);
    const wrong = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: T_SPARE, code: FIXED.get(T_LEAVER) }, headers: APP });
    assert.equal(wrong.json().accessToken, undefined, 'another tester number\'s code signed in');
    const ok = (await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: T_SPARE, code: FIXED.get(T_SPARE) }, headers: APP })).json();
    assert.equal(ok.isNew, true, JSON.stringify(ok));
    assert.match(ok.signupToken ?? '', /^.{20,}$/);
    await app.close();
  });
});
