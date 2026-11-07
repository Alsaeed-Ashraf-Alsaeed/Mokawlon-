// منصة مقاولون — the Appsenders WhatsApp sender (owner, 7 Nov: "appsender sould work in the new backend like the old
// one"), against a stand-in gateway on 127.0.0.1 only — never appsenders.com: a real send needs the owner's keys.
// The request it makes, the verdicts it reads, the words of each purpose, and the configuration that selects it.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { AppsenderError, APPSENDER_DEFAULT_URL, appsenderMessage, appsenderSender } from '../src/appsender.ts';
import { authFromEnv } from '../src/auth-config.ts';

type Seen = { method: string; type: string; form: Record<string, string> };
const seen: Seen[] = [];
let answer: { status: number; body: string; hang?: boolean } = { status: 200, body: '{"status":"success"}' };
let gateway: Server, URL_ = '';
const read = (req: IncomingMessage) => new Promise<string>((ok) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => ok(b)); });
before(async () => {
  gateway = createServer(async (req, res) => {
    const body = await read(req);
    seen.push({ method: req.method ?? '', type: String(req.headers['content-type'] ?? ''), form: Object.fromEntries(new URLSearchParams(body)) });
    if (answer.hang) return;
    res.writeHead(answer.status, { 'content-type': 'application/json' }); res.end(answer.body);
  });
  await new Promise<void>((ok) => gateway.listen(0, '127.0.0.1', ok));
  const a = gateway.address(); assert.ok(a && typeof a === 'object');
  URL_ = `http://127.0.0.1:${a.port}/api/create-message`;
});
after(() => { gateway.closeAllConnections(); gateway.close(); });

// Not keys: stand-ins, so a leak check has something to look for.
const APPKEY = 'app-key-stand-in-7f3a', AUTHKEY = 'auth-key-stand-in-91c2';
const PHONE = '+966500000001', CODE = '482913';
const reported: string[] = [];
const sender = (timeoutMs?: number) => appsenderSender({ url: URL_, appKey: APPKEY, authKey: AUTHKEY, codeTtlSeconds: 300, timeoutMs, report: (l) => reported.push(l) });

describe('the words of each code', () => {
  test('sign-in is the old backend\'s text word for word, its minutes the API\'s code lifetime', () => {
    assert.equal(appsenderMessage('sign_in', CODE, 5), 'رمز التحقق الخاص بك في مقاولون هو: 482913\nينتهي خلال 5 دقائق. لا تشاركه مع أحد.');
  });
  test('a contact proof and an account deletion each say what the code does, and neither is the sign-in text', () => {
    assert.equal(appsenderMessage('contact_proof', CODE, 5), 'رمز تأكيد رقم التواصل في مقاولون هو: 482913\n'
      + 'طلب أحد المقاولين إظهار هذا الرقم للتواصل على صفحته. إن لم يكن هذا طلبك فتجاهل الرسالة ولا تشارك الرمز مع أحد.\nينتهي خلال 5 دقائق.');
    assert.equal(appsenderMessage('account_delete', CODE, 5), 'رمز تأكيد حذف حسابك في مقاولون هو: 482913\n'
      + 'إدخال هذا الرمز يحذف حسابك. لا تشاركه مع أحد، ولن يطلبه منك فريق مقاولون أبدًا.\nينتهي خلال 5 دقائق.');
    const login = appsenderMessage('sign_in', CODE, 5).split('\n')[0];
    for (const p of ['contact_proof', 'account_delete'] as const) assert.ok(!appsenderMessage(p, CODE, 5).includes(login.slice(0, 12)), p);
  });
});

describe('the request it makes, and the verdicts it reads', () => {
  test('one form-encoded POST with the keys, the number\'s digits as the old handler sent them, and the purpose\'s words', async () => {
    seen.length = 0; answer = { status: 200, body: '{"status":"success"}' };
    await sender().send(PHONE, CODE, 'whatsapp', 'sign_in');
    assert.deepEqual(seen, [{ method: 'POST', type: 'application/x-www-form-urlencoded',
      form: { appkey: APPKEY, authkey: AUTHKEY, to: '966500000001', message: appsenderMessage('sign_in', CODE, 5) } }]);
    await sender().send(PHONE, CODE, 'whatsapp', 'account_delete');
    assert.equal(seen[1].form.message, appsenderMessage('account_delete', CODE, 5));
  });
  test('a 200 is a delivery when its verdict is empty or one of the old list, in any case', async () => {
    for (const body of ['{"status":"success"}', '{"message_status":"Sent"}', '{"status":"queued"}', '{"status":true}', '{"status":"OK"}', '{}', 'not json']) {
      answer = { status: 200, body };
      await sender().send(PHONE, CODE, 'whatsapp', 'sign_in');
    }
    assert.deepEqual(reported, [], 'a delivery reports nothing');
  });
  test('a refusal: a non-2xx answer, a 200 with another verdict, a gateway that does not answer — each a named error that holds no key, phone or code', async () => {
    const errs: string[] = [];
    reported.length = 0;
    for (const a of [{ status: 500, body: '{"message":"boom"}' }, { status: 401, body: '' }, { status: 200, body: '{"status":"failed","message":"invalid authkey auth-key-stand-in-91c2"}' },
      { status: 200, body: '{"message_status":"rejected"}' }, { status: 200, body: '', hang: true }]) {
      answer = a;
      const e = await sender(300).send(PHONE, CODE, 'whatsapp', 'sign_in').then(() => null, (x: unknown) => x);
      assert.ok(e instanceof AppsenderError, `${JSON.stringify(a)} was not refused`);
      errs.push(e.message);
    }
    assert.deepEqual(errs, ['the gateway answered HTTP 500', 'the gateway answered HTTP 401', 'the gateway refused the message',
      'the gateway refused the message', 'the gateway did not answer in time']);
    for (const m of errs) for (const secret of [APPKEY, AUTHKEY, PHONE, CODE]) assert.ok(!m.includes(secret), `${secret} in «${m}»`);
    // The operator is told each one, by purpose and reason — the route itself says only send_failed.
    assert.deepEqual(reported, errs.map((m) => `appsenders: a sign_in code was not sent: ${m}`));
  });
  test('SMS is not this gateway\'s: refused before anything is sent, never sent by WhatsApp unasked', async () => {
    seen.length = 0; answer = { status: 200, body: '{}' };
    await assert.rejects(() => sender().send(PHONE, CODE, 'sms', 'sign_in'), AppsenderError);
    assert.equal(seen.length, 0);
  });
  test('a gateway nobody listens on is a refusal, not a hang', async () => {
    const dead = appsenderSender({ url: 'http://127.0.0.1:9/api/create-message', appKey: APPKEY, authKey: AUTHKEY, codeTtlSeconds: 300, timeoutMs: 500 });
    await assert.rejects(() => dead.send(PHONE, CODE, 'whatsapp', 'sign_in'), /could not be reached|did not answer/);
  });
});

describe('OTP_SENDER=appsenders: selected by the environment, every bad piece a named reason that holds no key', () => {
  const k = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const good = { OTP_PEPPER: 'p'.repeat(40), JWT_KID: 'k1', JWT_PRIVATE_KEY_PEM: k.privateKey, JWT_PUBLIC_KEY_PEM: k.publicKey,
    SITE_ORIGIN: 'https://mokawlon.com', OTP_SENDER: 'appsenders', APPSENDER_APP_KEY: APPKEY, APPSENDER_AUTH_KEY: AUTHKEY };
  test('complete, the sender is appsenders, posting to the default address unless one is named', async () => {
    const r = await authFromEnv(good, () => {});
    assert.ok(r.ok && r.auth.sender.name === 'appsenders');
    assert.equal(APPSENDER_DEFAULT_URL, 'https://appsenders.com/api/create-message');
    seen.length = 0; answer = { status: 200, body: '{}' };
    const local = await authFromEnv({ ...good, APPSENDER_URL: URL_ }, () => {});
    assert.ok(local.ok);
    await local.auth.sender.send(PHONE, CODE, 'whatsapp', 'sign_in');
    assert.equal(seen.length, 1, 'APPSENDER_URL is where it posts');
    assert.equal(seen[0].form.message, appsenderMessage('sign_in', CODE, local.auth.cfg.codeTtlSeconds / 60));
    assert.ok((await authFromEnv({ ...good, NODE_ENV: 'production' }, () => {})).ok, 'the default address is https, so production takes it');
  });
  for (const [name, over, reason] of [
    ['no app key', { APPSENDER_APP_KEY: undefined }, /needs APPSENDER_APP_KEY and APPSENDER_AUTH_KEY/],
    ['no auth key', { APPSENDER_AUTH_KEY: '' }, /needs APPSENDER_APP_KEY and APPSENDER_AUTH_KEY/],
    ['a placeholder key', { APPSENDER_AUTH_KEY: 'PLACEHOLDER-set-me' }, /still the placeholder/],
    ['an address that is not one', { APPSENDER_URL: 'not a url' }, /APPSENDER_URL is not an address/],
    ['an address of another scheme', { APPSENDER_URL: 'file:///etc/passwd' }, /APPSENDER_URL is not an address/],
    ['plain http in production', { APPSENDER_URL: 'http://gateway.test/api/create-message', NODE_ENV: 'production' }, /must be https in production/],
  ] as [string, Record<string, string | undefined>, RegExp][]) {
    test(name, async () => {
      const r = await authFromEnv({ ...good, ...over }, () => {});
      assert.ok(!r.ok, `${name} was accepted`);
      assert.match(r.reason, reason);
      for (const secret of [APPKEY, AUTHKEY]) assert.ok(!r.reason.includes(secret));
    });
  }
});
