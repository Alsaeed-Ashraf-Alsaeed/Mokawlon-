// منصة مقاولون — the FCM v1 sender (owner, 10 Nov: "when the app is closed the notifications should work like normal ones").
// Against a stand-in gateway on 127.0.0.1 only, with a key generated here — never googleapis.com: a real send needs the
// owner's service account on the server. What it pins: the two requests it makes, what each platform's message carries
// (and does not), when a device is DEAD and when it is not, and that nothing secret is ever said.
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANDROID_CHANNEL_ID, FcmError, fcmMessage, fcmSender, readServiceAccount, PUSH_TTL_SECONDS } from '../src/fcm-sender.ts';
import { pushSenderFromEnv } from '../src/push-sender.ts';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const PROJECT = 'mokawlon-stand-in';
const ACCOUNT_JSON = { type: 'service_account', project_id: PROJECT, client_email: 'push@mokawlon-stand-in.iam.gserviceaccount.com', private_key: PEM };

type Seen = { path: string; auth: string; body: string };
const tokenCalls: Seen[] = [];
const sendCalls: Seen[] = [];
let sendAnswers: Array<{ status: number; body: string } | 'hang'> = [];
let tokenAnswer: { status: number; body: string } = { status: 200, body: '' };
let accessN = 0;
let gateway: Server, URL_ = '';
const read = (req: IncomingMessage) => new Promise<string>((ok) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => ok(b)); });

before(async () => {
  gateway = createServer(async (req, res) => {
    const body = await read(req);
    const seen = { path: req.url ?? '', auth: String(req.headers.authorization ?? ''), body };
    if (seen.path === '/token') {
      tokenCalls.push(seen);
      const a = tokenAnswer.status === 200 && tokenAnswer.body === '' ? { status: 200, body: JSON.stringify({ access_token: `access-${++accessN}`, expires_in: 3599 }) } : tokenAnswer;
      res.writeHead(a.status, { 'content-type': 'application/json' }); res.end(a.body);
      return;
    }
    sendCalls.push(seen);
    const a = sendAnswers.length ? sendAnswers.shift()! : { status: 200, body: '{"name":"projects/x/messages/1"}' };
    if (a === 'hang') return;
    res.writeHead(a.status, { 'content-type': 'application/json' }); res.end(a.body);
  });
  await new Promise<void>((ok) => gateway.listen(0, '127.0.0.1', ok));
  const a = gateway.address(); assert.ok(a && typeof a === 'object');
  URL_ = `http://127.0.0.1:${a.port}`;
});
after(() => { gateway.closeAllConnections(); gateway.close(); });
beforeEach(() => { tokenCalls.length = 0; sendCalls.length = 0; sendAnswers = []; tokenAnswer = { status: 200, body: '' }; accessN = 0; });

let dir: string, file: string;
before(() => { dir = mkdtempSync(join(tmpdir(), 'fcm-')); file = join(dir, 'sa.json'); writeFileSync(file, JSON.stringify(ACCOUNT_JSON), { mode: 0o600 }); });
after(() => rmSync(dir, { recursive: true, force: true }));

const lines: string[] = [];
function make(extra: Partial<Parameters<typeof fcmSender>[0]> = {}) {
  lines.length = 0;
  return fcmSender({ account: readServiceAccount(file), url: URL_, tokenUrl: `${URL_}/token`, report: (l) => lines.push(l), ...extra });
}
const MSG = { title: 'عرض جديد على طلبك', body: 'قدّم لك مقاول عرضًا', targetType: 'request', targetId: '0197c2a0-0000-7000-8000-000000000001', type: 'applicationUpdate',
  notificationId: '0197c2a0-0000-7000-8000-0000000000aa', applicationId: '0197c2a0-0000-7000-8000-0000000000bb' };
const ANDROID = { token: 'android-token-AAAA', platform: 'android' };
const IOS = { token: 'ios-token-BBBB', platform: 'ios' };
const err = (status: string, message: string, errorCode?: string) => JSON.stringify({ error: { code: 0, status, message, ...(errorCode ? { details: [{ '@type': 'type.googleapis.com/google.firebase.fcm.v1.FcmError', errorCode }] } : {}) } });

describe('the two requests it makes', () => {
  test('the access token is a signed JWT-bearer assertion for the messaging scope, and the send carries it', async () => {
    const out = await make().send([ANDROID], MSG);
    assert.deepEqual(out, [{ token: ANDROID.token, ok: true }]);
    assert.equal(tokenCalls.length, 1);
    const form = new URLSearchParams(tokenCalls[0]!.body);
    assert.equal(form.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
    const [h, c, s] = String(form.get('assertion')).split('.');
    assert.deepEqual(JSON.parse(Buffer.from(h!, 'base64url').toString()), { alg: 'RS256', typ: 'JWT' });
    const claims = JSON.parse(Buffer.from(c!, 'base64url').toString());
    assert.equal(claims.iss, ACCOUNT_JSON.client_email);
    assert.equal(claims.scope, 'https://www.googleapis.com/auth/firebase.messaging');
    assert.equal(claims.aud, `${URL_}/token`);
    assert.equal(claims.exp - claims.iat, 3600);
    // The signature verifies under the key's PUBLIC half: it was signed with the service account's key.
    assert.ok(createVerify('RSA-SHA256').update(`${h}.${c}`).verify(publicKey, Buffer.from(s!, 'base64url')));
    assert.equal(sendCalls.length, 1);
    assert.equal(sendCalls[0]!.path, `/v1/projects/${PROJECT}/messages:send`);
    assert.equal(sendCalls[0]!.auth, 'Bearer access-1');
  });

  test('an Android message names the app\'s channel, high priority and a day to live, and carries no badge; the target and the type travel as strings', async () => {
    await make().send([ANDROID], MSG);
    const m = JSON.parse(sendCalls[0]!.body).message;
    assert.equal(m.token, ANDROID.token);
    assert.deepEqual(m.notification, { title: MSG.title, body: MSG.body });
    // The type is the word the app's NotificationType reads (push_service.dart _handleForeground: the mute, the deal strip); the
    // id is the notice's own, which the app marks read when the push is tapped (14 Nov 2026); the offer's id (0537) is the one the
    // app opens the offers list at, written here by hand and not read back from MSG.
    assert.deepEqual(m.data, { targetType: 'request', targetId: MSG.targetId, type: 'applicationUpdate', notificationId: MSG.notificationId, applicationId: '0197c2a0-0000-7000-8000-0000000000bb' });
    assert.equal(m.android.priority, 'HIGH');
    assert.equal(m.android.ttl, `${PUSH_TTL_SECONDS}s`);
    assert.deepEqual(m.android.notification, { channel_id: ANDROID_CHANNEL_ID, sound: 'default' });
    assert.equal(ANDROID_CHANNEL_ID, 'mokawlon_default', 'the channel MainActivity.kt creates and the manifest names');
    assert.equal(m.apns, undefined);
    assert.ok(!JSON.stringify(m).includes('badge'));
  });

  test('an iOS message is an alert at priority 10 with a default sound, expiring in a day, and carries no badge', async () => {
    await make({ now: () => 1_800_000_000_000 }).send([IOS], MSG);
    const m = JSON.parse(sendCalls[0]!.body).message;
    assert.deepEqual(m.apns.headers, { 'apns-priority': '10', 'apns-push-type': 'alert', 'apns-expiration': String(1_800_000_000 + PUSH_TTL_SECONDS) });
    assert.deepEqual(m.apns.payload, { aps: { sound: 'default' } });
    assert.deepEqual(m.data, { targetType: 'request', targetId: MSG.targetId, type: 'applicationUpdate', notificationId: MSG.notificationId, applicationId: '0197c2a0-0000-7000-8000-0000000000bb' });
    assert.equal(m.android, undefined);
    assert.ok(!JSON.stringify(m).includes('badge'));
  });

  test('a notice about no target sends no target at all, one with no type no type, a push with no notice no id and one about no offer no offer — never the strings "null" or ""', () => {
    const m = fcmMessage('t', 'android', { title: 'a', body: 'b', targetType: null, targetId: null, type: null, notificationId: null, applicationId: null }, 0) as { data: Record<string, string> };
    assert.deepEqual(m.data, {});
    const blank = fcmMessage('t', 'android', { title: 'a', body: 'b', targetType: '', targetId: '', type: '', notificationId: '', applicationId: '' }, 0) as { data: Record<string, string> };
    assert.deepEqual(blank.data, {});
    const place = fcmMessage('t', 'android', { title: 'a', body: 'b', targetType: 'reportQueue', targetId: null, type: 'system', notificationId: 'n-place', applicationId: null }, 0) as { data: Record<string, string> };
    assert.deepEqual(place.data, { targetType: 'reportQueue', type: 'system', notificationId: 'n-place' });
    // A notice about a project, not an offer: the key is ABSENT (the app reads absent as «no offer»), never '' and never null.
    const project = fcmMessage('t', 'android', { title: 'a', body: 'b', targetType: 'request', targetId: 'r1', type: 'requestUpdate', notificationId: 'n-project', applicationId: null }, 0) as { data: Record<string, string> };
    assert.deepEqual(project.data, { targetType: 'request', targetId: 'r1', type: 'requestUpdate', notificationId: 'n-project' });
    assert.equal('applicationId' in project.data, false);
    // A chat message's push: it writes no notice, so it names none, and no offer either.
    const chat = fcmMessage('t', 'android', { title: 'a', body: 'b', targetType: 'chat', targetId: 'c1', type: 'newMessage', notificationId: null, applicationId: null }, 0) as { data: Record<string, string> };
    assert.deepEqual(chat.data, { targetType: 'chat', targetId: 'c1', type: 'newMessage' });
  });

  test('a notice about an offer carries the offer\'s id as a string beside the project\'s, on Android and on iOS: the data is the same on both', () => {
    const offer = { title: 'a', body: 'b', targetType: 'request', targetId: 'r1', type: 'applicationUpdate', notificationId: 'n1', applicationId: 'q-9' };
    for (const platform of ['android', 'ios']) {
      const m = fcmMessage('t', platform, offer, 0) as { data: Record<string, string> };
      assert.deepEqual(m.data, { targetType: 'request', targetId: 'r1', type: 'applicationUpdate', notificationId: 'n1', applicationId: 'q-9' }, platform);
    }
  });

  test('twenty devices of one push mint ONE access token, and the next push reuses it until it nears its end', async () => {
    let t = 1_000_000;
    const s = make({ now: () => t });
    const devices = Array.from({ length: 20 }, (_, i) => ({ token: `tok-${i}`, platform: 'android' }));
    const out = await s.send(devices, MSG);
    assert.equal(out.filter((r) => r.ok).length, 20);
    assert.equal(tokenCalls.length, 1, 'one mint for twenty sends');
    assert.deepEqual(out.map((r) => r.token), devices.map((d) => d.token), 'results come back in the order of the devices');
    await s.send([ANDROID], MSG);
    assert.equal(tokenCalls.length, 1, 'cached');
    t += 3300 * 1000; // 55 minutes: inside the five-minute margin of the hour
    await s.send([ANDROID], MSG);
    assert.equal(tokenCalls.length, 2, 'renewed before it ends');
  });
});

describe('what a refusal means for the device', () => {
  const verdict = async (status: number, body: string, device = ANDROID) => {
    sendAnswers = [{ status, body }];
    const [r] = await make().send([device], MSG);
    return r!;
  };

  test('UNREGISTERED is dead, however the gateway spells it', async () => {
    assert.deepEqual(await verdict(404, err('NOT_FOUND', 'Requested entity was not found.', 'UNREGISTERED')), { token: ANDROID.token, ok: false, dead: true, why: 'UNREGISTERED' });
    assert.equal((await verdict(404, '')).ok, false);
    assert.equal(((await verdict(404, '')) as { dead: boolean }).dead, true, 'a bare 404 with no body is the same verdict');
  });

  test('SENDER_ID_MISMATCH is dead (a token another project issued), PERMISSION_DENIED is not (our configuration)', async () => {
    const dead = await verdict(403, err('PERMISSION_DENIED', 'SenderId mismatch', 'SENDER_ID_MISMATCH'));
    assert.equal(dead.ok === false && dead.dead, true);
    const kept = await verdict(403, err('PERMISSION_DENIED', 'Permission denied on resource'));
    assert.equal(kept.ok === false && kept.dead, false);
    assert.match(lines.join('\n'), /refused \(HTTP 403/);
  });

  test('INVALID_ARGUMENT is dead ONLY when it names the registration token — a payload fault must not bury a device', async () => {
    const bad = await verdict(400, err('INVALID_ARGUMENT', 'The registration token is not a valid FCM registration token', 'INVALID_ARGUMENT'));
    assert.deepEqual(bad, { token: ANDROID.token, ok: false, dead: true, why: 'INVALID_TOKEN' });
    const payload = await verdict(400, err('INVALID_ARGUMENT', 'Invalid value at message.data (map), Field value must be string', 'INVALID_ARGUMENT'));
    assert.equal(payload.ok === false && payload.dead, false, 'a malformed payload is OURS: every device would be buried in one round');
    assert.match((payload as { why: string }).why, /^HTTP 400 INVALID_ARGUMENT$/);
  });

  test('429, 500 and 503 are weather: not dead, tried again', async () => {
    for (const status of [429, 500, 503]) {
      const r = await verdict(status, err('UNAVAILABLE', 'The service is currently unavailable.', 'UNAVAILABLE'));
      assert.equal(r.ok === false && r.dead, false, String(status));
      assert.match((r as { why: string }).why, new RegExp(`^HTTP ${status}`));
    }
  });

  test('a gateway that cannot be reached, or does not answer, is not a dead device', async () => {
    const down = fcmSender({ account: readServiceAccount(file), url: 'http://127.0.0.1:1', tokenUrl: `${URL_}/token` });
    const [r] = await down.send([ANDROID], MSG);
    assert.deepEqual(r, { token: ANDROID.token, ok: false, dead: false, why: 'unreachable' });
    sendAnswers = ['hang'];
    const slow = make({ timeoutMs: 150 });
    const [t] = await slow.send([ANDROID], MSG);
    assert.deepEqual(t, { token: ANDROID.token, ok: false, dead: false, why: 'timeout' });
  });

  test('a 401 mints a NEW access token and tries once more; a second 401 is the configuration\'s, not the device\'s', async () => {
    sendAnswers = [{ status: 401, body: err('UNAUTHENTICATED', 'expired') }];
    const [ok] = await make().send([ANDROID], MSG);
    assert.equal(ok!.ok, true);
    assert.equal(tokenCalls.length, 2);
    assert.deepEqual(sendCalls.map((c) => c.auth), ['Bearer access-1', 'Bearer access-2']);
    sendCalls.length = 0; tokenCalls.length = 0; accessN = 0;
    sendAnswers = [{ status: 401, body: err('UNAUTHENTICATED', 'no') }, { status: 401, body: err('UNAUTHENTICATED', 'no') }];
    const [no] = await make().send([ANDROID], MSG);
    assert.equal(no!.ok === false && no!.dead, false);
    assert.equal(sendCalls.length, 2, 'tried once more, not forever');
  });

  test('a token endpoint that refuses fails every device WITHOUT burying one, and says why once', async () => {
    tokenAnswer = { status: 400, body: '{"error":"invalid_grant","error_description":"Invalid JWT Signature."}' };
    const out = await make().send([ANDROID, IOS], MSG);
    assert.equal(out.every((r) => !r.ok && !r.dead), true);
    assert.equal(sendCalls.length, 0, 'nothing is sent without a token');
    assert.equal(lines.filter((l) => /token endpoint answered HTTP 400/.test(l)).length, 1, 'said once, not once per device');
  });
});

describe('nothing secret is ever said', () => {
  test('no result, no report line and no error carries a device token, the key, an access token or the gateway\'s words', async () => {
    const secrets = [ANDROID.token, IOS.token, 'access-1', PEM.split('\n')[1]!, 'Invalid JWT Signature', 'SECRET-GATEWAY-WORDS'];
    sendAnswers = [
      { status: 400, body: err('INVALID_ARGUMENT', 'SECRET-GATEWAY-WORDS in the payload') },
      { status: 403, body: err('PERMISSION_DENIED', 'SECRET-GATEWAY-WORDS') },
    ];
    const out = await make().send([ANDROID, IOS], MSG);
    const said = JSON.stringify(out.map((r) => (r.ok ? '' : r.why))) + lines.join('\n');
    for (const s of secrets) assert.ok(!said.includes(s), `leaked ${s.slice(0, 12)}`);
  });
});

describe('the service account file', () => {
  const write = (v: unknown) => { const f = join(dir, `x-${Math.random()}.json`); writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v)); return f; };
  const refused = (f: string, re: RegExp) => assert.throws(() => readServiceAccount(f), (e) => e instanceof FcmError && re.test(e.message) && !e.message.includes('BEGIN'));

  test('a file that is missing, not JSON, or missing a field is refused in words about the FILE', () => {
    refused(join(dir, 'nope.json'), /cannot be read/);
    refused(write('{not json'), /not a JSON object/);
    refused(write({ ...ACCOUNT_JSON, client_email: undefined }), /client_email/);
    refused(write({ ...ACCOUNT_JSON, project_id: 'X' }), /project_id/);
    refused(write({ ...ACCOUNT_JSON, private_key: 'not a key' }), /not a private key/);
    refused(write({ ...ACCOUNT_JSON, private_key: undefined }), /no private_key/);
  });

  test('the sender the worker boots with: none when unset, the dev one only outside production, and a bad setting stops the boot', () => {
    const say = () => {};
    assert.equal(pushSenderFromEnv({}, say), null);
    assert.equal(pushSenderFromEnv({ PUSH_SENDER: 'log' }, say)?.name, 'log');
    assert.equal(pushSenderFromEnv({ PUSH_SENDER: 'log', NODE_ENV: 'production' }, say), null, 'a log line is not a push, and production never pretends');
    assert.throws(() => pushSenderFromEnv({ PUSH_SENDER: 'apns' }, say), /not a sender this build has/);
    assert.throws(() => pushSenderFromEnv({ PUSH_SENDER: 'fcm' }, say), /FCM_SERVICE_ACCOUNT_FILE/);
    assert.throws(() => pushSenderFromEnv({ PUSH_SENDER: 'fcm', FCM_SERVICE_ACCOUNT_FILE: join(dir, 'nope.json') }, say), /cannot be read/);
    assert.equal(pushSenderFromEnv({ PUSH_SENDER: 'fcm', FCM_SERVICE_ACCOUNT_FILE: file }, say)?.name, 'fcm');
    // The signed assertion and the access token go wherever the token URL says: production never takes a stand-in's.
    assert.throws(() => pushSenderFromEnv({ PUSH_SENDER: 'fcm', FCM_SERVICE_ACCOUNT_FILE: file, NODE_ENV: 'production', FCM_TOKEN_URL: 'http://evil.example/token' }, say), /refused in production/);
    assert.throws(() => pushSenderFromEnv({ PUSH_SENDER: 'fcm', FCM_SERVICE_ACCOUNT_FILE: file, NODE_ENV: 'production', FCM_URL: 'http://evil.example' }, say), /refused in production/);
    assert.equal(pushSenderFromEnv({ PUSH_SENDER: 'fcm', FCM_SERVICE_ACCOUNT_FILE: file, NODE_ENV: 'production' }, say)?.name, 'fcm');
  });
});
