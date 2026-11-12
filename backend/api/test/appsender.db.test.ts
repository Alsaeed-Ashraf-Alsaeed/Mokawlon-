// منصة مقاولون — sign-in codes through the Appsenders sender over HTTP (owner, 7 Nov: "appsender sould work in the new
// backend like the old one"), against the database and a stand-in gateway on 127.0.0.1 — never appsenders.com. The
// sender is the one OTP_SENDER=appsenders selects (authFromEnv), so this is the configuration the server runs.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server as HttpServer } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';
import { buildServer } from '../src/server.ts';
import { authFromEnv, type AuthDeps } from '../src/auth-config.ts';
import { appsenderMessage } from '../src/appsender.ts';
import { describeRejection } from '../../core/src/errors.ts';
import { publishLegal, removeAccounts } from './legal-fixture.ts';

const CONN = process.env.DATABASE_URL ?? '';
const REQUIRED = process.env.MK_DB_OPTIONAL !== '1';
let pool: pg.Pool | null = null, owner: pg.Client | null = null, why = '';
let unpublish: (() => Promise<void>) | null = null;
// Declared in backend/etl/fixtures/known-numbers.txt.
const KNOWN = '+966552183701', REFUSED = '+966552183702';
const ALL = [KNOWN, REFUSED];
const forms: Record<string, string>[] = [];
let verdict = '{"status":"success"}';
let delay = 0;      // how long the stand-in gateway thinks before it answers (12 Nov: the real one took longer than the API's old 10 s wait)
let gateway: HttpServer, auth: AuthDeps;
let authEnv: Record<string, string> = {};
const until = async (ok: () => boolean, ms = 4000) => {
  const t0 = Date.now();
  while (!ok()) { if (Date.now() - t0 > ms) throw new Error(`still waiting after ${ms} ms`); await new Promise((r) => setTimeout(r, 15)); }
};

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1' OR key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))", [ALL]);
  await owner!.query('DELETE FROM account_delete_codes WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [ALL]);
  await removeAccounts(owner!, ALL);
}
before(async () => {
  gateway = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      forms.push(Object.fromEntries(new URLSearchParams(b)));
      const v = verdict;
      setTimeout(() => { if (!res.destroyed) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(v); } }, delay);
    });
  });
  await new Promise<void>((ok) => gateway.listen(0, '127.0.0.1', ok));
  const a = gateway.address(); assert.ok(a && typeof a === 'object');
  const k = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  authEnv = { OTP_PEPPER: 'q'.repeat(40), JWT_KID: 'k1', JWT_PRIVATE_KEY_PEM: k.privateKey, JWT_PUBLIC_KEY_PEM: k.publicKey,
    SITE_ORIGIN: 'https://mokawlon.com', OTP_SENDER: 'appsenders', APPSENDER_APP_KEY: 'app-stand-in', APPSENDER_AUTH_KEY: 'auth-stand-in',
    APPSENDER_URL: `http://127.0.0.1:${a.port}/api/create-message` };
  const r = await authFromEnv(authEnv, () => {});
  assert.ok(r.ok, r.ok ? '' : r.reason);
  auth = r.auth;
  if (!CONN) { why = 'DATABASE_URL is not set'; if (REQUIRED) throw new Error(`no database was reached (${why})`); return; }
  try {
    owner = new pg.Client({ connectionString: CONN }); await owner.connect();
    pool = new pg.Pool({ connectionString: CONN.replace('mokawlon_owner', 'mokawlon_app') }); await pool.query('SELECT 1');
    await clean();
    unpublish = await publishLegal(owner);
  } catch (err) { pool = null; why = describeRejection(err); if (REQUIRED) throw new Error(`no database was reached (${why})`); }
});
after(async () => {
  try { if (owner && pool) { await clean(); await unpublish?.(); } } finally { await pool?.end(); await owner?.end(); gateway.closeAllConnections(); gateway.close(); }
});
function needDb(t: { skip(r: string): void }): boolean { if (pool) return false; t.skip(`no database: ${why}`); return true; }
const APP = { 'x-mokawlon-build': '34', 'x-mokawlon-platform': 'android' };
const codeIn = (message: string) => /(\d{6})/.exec(message)?.[1] ?? '';

describe('codes go out through Appsenders (OTP_SENDER=appsenders)', () => {
  test('a sign-in code reaches the gateway in the old words, and signs in; a deletion code goes in its own words', async (t) => {
    if (needDb(t)) return;
    await owner!.query("INSERT INTO accounts (phone, name, is_canary) VALUES ($1, 'عميل', true)", [KNOWN]);
    const app = buildServer({ probes: [], keys: [], auth, tx: pool! });
    try {
      forms.length = 0; verdict = '{"status":"success"}';
      const a1 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: KNOWN, channel: 'whatsapp' }, headers: APP });
      assert.deepEqual([a1.statusCode, a1.json()], [200, { expiresInSeconds: 300 }]);
      assert.equal(forms.length, 1);
      const code = codeIn(forms[0].message);
      assert.deepEqual(forms[0], { appkey: 'app-stand-in', authkey: 'auth-stand-in', to: KNOWN.slice(1), message: appsenderMessage('sign_in', code, 5) });
      const a2 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: KNOWN, code }, headers: APP });
      assert.equal(a2.statusCode, 200, JSON.stringify(a2.json()));
      const headers = { ...APP, authorization: `Bearer ${a2.json().accessToken}` };
      const del = await app.inject({ method: 'POST', url: '/api/v1/me/delete-code', headers });
      assert.equal(del.statusCode, 200, JSON.stringify(del.json()));
      assert.equal(forms.length, 2);
      assert.equal(forms[1].message, appsenderMessage('account_delete', codeIn(forms[1].message), 5));
      assert.equal(forms[1].to, KNOWN.slice(1));
      // SMS is Firebase's: refused before a code is issued, and nothing goes to the gateway.
      const sms = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: KNOWN, channel: 'sms' }, headers: APP });
      assert.deepEqual([sms.statusCode, sms.json()], [503, { error: { code: 'channel_unavailable', reason: 'sms' } }]);
      assert.equal(forms.length, 2);
    } finally { await app.close(); }
  });
  test('a gateway that refuses is 502 send_failed, never a 200 for a code nobody sent', async (t) => {
    if (needDb(t)) return;
    const app = buildServer({ probes: [], keys: [], auth, tx: pool! });
    try {
      forms.length = 0; verdict = '{"status":"failed"}';
      const a1 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: REFUSED }, headers: APP });
      assert.deepEqual([a1.statusCode, a1.json()], [502, { error: { code: 'send_failed' } }]);
      assert.equal(forms.length, 1, 'the gateway was asked');
    } finally { await app.close(); verdict = '{"status":"success"}'; }
  });
  test('a SLOW gateway does not fail the sign-in (12 Nov, the owner could not sign in): 200 inside the wait, the code that went out late is the code that was issued, the cooldown stays charged, and the late outcome reaches the operator', async (t) => {
    if (needDb(t)) return;
    await clean();      // the earlier tests spent this number's cooldown
    const lines: string[] = [];
    const slow = await authFromEnv({ ...authEnv, APPSENDER_WAIT_MS: '500' }, (l) => lines.push(l));
    assert.ok(slow.ok, slow.ok ? '' : slow.reason);
    const app = buildServer({ probes: [], keys: [], auth: slow.auth, tx: pool! });
    try {
      // The gateway needs 3 s and the sender waits 0.5 s. The property is that the sign-in did NOT wait for the gateway, so the bound sits
      // under the gateway's delay, not over the wait: 0.5 s plus the request's own database work, which a busy machine stretches. At
      // delay 1500 with a bound of 1200 it failed under load (1452 ms and 1210 ms, gen4, 12 Nov: the only red in each run, green alone).
      // A sender that waited for the verdict takes at least `delay`, so it still fails here.
      forms.length = 0; verdict = '{"status":"success"}'; delay = 3000;
      const t0 = Date.now();
      const a1 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: REFUSED }, headers: APP });
      const took = Date.now() - t0;
      assert.deepEqual([a1.statusCode, a1.json()], [200, { expiresInSeconds: 300 }], 'a slow gateway is not a failed send');
      assert.ok(took < delay - 500, `the sign-in waited ${took} ms: it must answer well before the gateway does (the gateway needs ${delay}, the wait is 500)`);
      assert.equal(forms.length, 1, 'the gateway was asked exactly once');
      assert.deepEqual(lines, [], 'nothing is reported while the gateway is still thinking');
      // The cooldown stayed charged: asking again is the cooldown, and the gateway is not asked a second time.
      const again = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/request', payload: { phone: REFUSED }, headers: APP });
      assert.equal(again.statusCode, 429, JSON.stringify(again.json()));
      assert.equal(forms.length, 1);
      // The code in the message that went out is the code that was issued: it signs in.
      const a2 = await app.inject({ method: 'POST', url: '/api/v1/auth/otp/verify', payload: { phone: REFUSED, code: codeIn(forms[0].message) }, headers: APP });
      assert.equal(a2.statusCode, 200, JSON.stringify(a2.json()));
      await until(() => lines.length === 1, 8000);
      assert.equal(lines[0], 'appsenders: a sign_in code was accepted by the gateway late (it had not answered after 500 ms)');
    } finally { await app.close(); delay = 0; }
  });
});
