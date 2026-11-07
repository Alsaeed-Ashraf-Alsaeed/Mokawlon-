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
let gateway: HttpServer, auth: AuthDeps;

async function clean(): Promise<void> {
  await owner!.query('DELETE FROM otp_requests WHERE phone = ANY($1)', [ALL]);
  await owner!.query("DELETE FROM rate_limits WHERE key = ANY($1) OR key = '127.0.0.1' OR key IN (SELECT id::text FROM accounts WHERE phone = ANY($1))", [ALL]);
  await owner!.query('DELETE FROM account_delete_codes WHERE account_id IN (SELECT id FROM accounts WHERE phone = ANY($1))', [ALL]);
  await removeAccounts(owner!, ALL);
}
before(async () => {
  gateway = createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => { forms.push(Object.fromEntries(new URLSearchParams(b))); res.writeHead(200, { 'content-type': 'application/json' }); res.end(verdict); });
  });
  await new Promise<void>((ok) => gateway.listen(0, '127.0.0.1', ok));
  const a = gateway.address(); assert.ok(a && typeof a === 'object');
  const k = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const r = await authFromEnv({ OTP_PEPPER: 'q'.repeat(40), JWT_KID: 'k1', JWT_PRIVATE_KEY_PEM: k.privateKey, JWT_PUBLIC_KEY_PEM: k.publicKey,
    SITE_ORIGIN: 'https://mokawlon.com', OTP_SENDER: 'appsenders', APPSENDER_APP_KEY: 'app-stand-in', APPSENDER_AUTH_KEY: 'auth-stand-in',
    APPSENDER_URL: `http://127.0.0.1:${a.port}/api/create-message` }, () => {});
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
});
