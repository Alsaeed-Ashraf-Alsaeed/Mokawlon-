'use strict';

/**
 * The Wathq decision paths, end to end, against a **fake registry**.
 *
 * These are the highest-stakes branches in the whole app: one of them awards a
 * verified badge with no human in the loop. Until now they had never executed —
 * the trigger tests ran with Wathq switched off, and the Wathq unit tests cover
 * the name matching but never the wiring that acts on it.
 *
 * A local HTTP server stands in for the registry, so every outcome — confirmed,
 * not found, inactive, name mismatch, unreachable — can be forced deliberately.
 *
 * Run: npm --prefix rules-tests run test:wathq-decisions
 */

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8085';
const admin = require('firebase-admin');

const PHONE = '+966500000001';
const CR = '1010101010';

let db;
let server;
let port;

/// What the fake registry answers next. Set per test.
let reply = {status: 200, body: {}};
/// Every request it received, so the auth header can be asserted.
let received = [];

before(async () => {
  admin.initializeApp({ projectId: 'mokawlon-test' });
  db = admin.firestore();

  server = http.createServer((req, res) => {
    received.push({url: req.url, headers: req.headers});
    if (reply.hang) return; // never responds, to exercise the timeout
    res.writeHead(reply.status, {'Content-Type': 'application/json'});
    res.end(JSON.stringify(reply.body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await admin.app().delete();
});

async function wipe() {
  for (const col of ['users', 'verificationRequests', 'serverConfig']) {
    const docs = await db.collection(col).listDocuments();
    for (const d of docs) {
      const subs = await d.listCollections();
      for (const sub of subs) {
        const inner = await sub.listDocuments();
        await Promise.all(inner.map((i) => i.delete()));
      }
      await d.delete();
    }
  }
}

beforeEach(async () => {
  await wipe();
  received = [];
  // Point the trigger at the fake registry. This is the same document an
  // operator edits in the console — so the test also proves that path works.
  await db.doc('serverConfig/wathq').set({
    baseUrl: `http://127.0.0.1:${port}`,
    crPath: '/cr',
    authHeader: 'apiKey',
    authPrefix: '',
    namePaths: ['crName', 'name'],
    statusPaths: ['status.name', 'status'],
    activeWords: ['نشط', 'active'],
    enabled: true,
    // The endpoint below is this file's own server, so it is confirmed by
    // construction and a 404 from it really does mean "no such registration".
    // In production this stays false until a known-good CR number has returned
    // a 200 through the real path — see `DEFAULT_CONFIG.trustNotFound`.
    trustNotFound: true,
  });
});

async function seedContractor(name = 'عبدالله محمد') {
  await db.collection('users').doc(PHONE).set({
    phone: PHONE, name, wasCustomer: false, location: 'الرياض',
    date: new Date().toISOString(),
  });
}

async function submit(name = 'عبدالله محمد') {
  await db.collection('verificationRequests').doc(PHONE).set({
    contractorPhone: PHONE, contractorName: name,
    document: 'commercialRegistration', documentNumber: CR,
    submittedAt: new Date().toISOString(), documentPath: '',
    status: 'pending',
  });
}

/// Generous for the same reason as the trigger suite: the first invocation pays
/// a cold start. Throws on timeout so a slow trigger cannot be mistaken for a
/// wrong decision.
async function decision({ timeoutMs = 45000 } = {}) {
  const started = Date.now();
  for (;;) {
    const snap = await db.collection('users').doc(PHONE).get();
    const data = snap.data() || {};
    if (data.verificationStatus) return data;
    if (Date.now() - started > timeoutMs) {
      throw new Error(`no decision written within ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function requestDoc() {
  return (await db.collection('verificationRequests').doc(PHONE).get()).data();
}

describe('Wathq decisions', () => {
  test('active registration + matching name = VERIFIED', async () => {
    // The only automatic approval in the system.
    reply = {status: 200, body: {
      crName: 'مؤسسة عبدالله محمد للمقاولات العامة',
      status: {name: 'نشط'},
    }};
    await seedContractor('عبدالله محمد');
    await submit('عبدالله محمد');

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'verified');
    // Stamped only on a genuine confirmation.
    assert.ok(user.verifiedAt, 'verifiedAt must be set on approval');
    assert.strictEqual((await requestDoc()).registryOutcome, 'confirmed');
  });

  test('a DIFFERENT name does not get a badge', async () => {
    // The attack this guards: photograph a competitor's certificate and type
    // their number. It escalates to a human rather than approving or refusing.
    reply = {status: 200, body: {
      crName: 'مؤسسة عبدالله محمد للمقاولات العامة',
      status: {name: 'نشط'},
    }};
    await seedContractor('سعد الغامدي');
    await submit('سعد الغامدي');

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'pending');
    assert.strictEqual((await requestDoc()).registryOutcome, 'nameMismatch');
  });

  test('no such registration = REJECTED', async () => {
    reply = {status: 404, body: {}};
    await seedContractor();
    await submit();

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'rejected');
    assert.match(user.verificationNote, /لا يوجد سجل/);
  });

  test('a 404 from an UNCONFIRMED endpoint never rejects anybody', async () => {
    // `crPath` ships as a documented guess, and a wrong one answers 404 for
    // every contractor alive. Believing that would auto-reject the entire
    // intake with «لا يوجد سجل تجاري بهذا الرقم» the first time the key is
    // set — a contractor refused because our integration was misconfigured,
    // which the failure policy forbids. Unconfirmed, it escalates instead.
    await db.doc('serverConfig/wathq')
      .set({trustNotFound: false}, {merge: true});
    reply = {status: 404, body: {}};
    await seedContractor();
    await submit();

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'pending');
    assert.strictEqual((await requestDoc()).registryOutcome, 'unavailable');
  });

  test('an inactive registration = REJECTED', async () => {
    reply = {status: 200, body: {crName: 'مؤسسة عبدالله محمد', status: {name: 'ملغي'}}};
    await seedContractor();
    await submit();

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'rejected');
    assert.match(user.verificationNote, /غير نشط/);
  });

  test('a registry outage never rejects anybody', async () => {
    // Our outage must not cost a contractor their badge.
    reply = {status: 503, body: {}};
    await seedContractor();
    await submit();

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'pending');
    assert.strictEqual((await requestDoc()).registryOutcome, 'unavailable');
  });

  test('a bad API key never rejects anybody either', async () => {
    // 401/403 is our misconfiguration, not their problem.
    reply = {status: 401, body: {}};
    await seedContractor();
    await submit();
    assert.strictEqual((await decision()).verificationStatus, 'pending');
  });

  test('an unreadable response escalates rather than deciding', async () => {
    reply = {status: 200, body: {unexpected: 'shape'}};
    await seedContractor();
    await submit();

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'pending');
  });

  test('an ABSENT status is not treated as inactive', async () => {
    // The distinction that decides whether somebody is auto-rejected.
    reply = {status: 200, body: {crName: 'مؤسسة عبدالله محمد للمقاولات'}};
    await seedContractor('عبدالله محمد');
    await submit('عبدالله محمد');

    const user = await decision();
    assert.notStrictEqual(user.verificationStatus, 'rejected');
  });

  test('the API key is sent in the configured header', async () => {
    reply = {status: 200, body: {crName: 'x', status: {name: 'نشط'}}};
    await seedContractor();
    await submit();
    await decision();

    assert.ok(received.length > 0, 'the registry was never called');
    assert.ok(received[0].headers['apikey'], 'apiKey header missing');
    assert.match(received[0].url, new RegExp(`/cr/${CR}$`));
  });

  test('the console switch turns registry checking off', async () => {
    // Independent of the secret, for turning it off mid-incident.
    await db.doc('serverConfig/wathq').set({enabled: false}, {merge: true});
    reply = {status: 200, body: {crName: 'x', status: {name: 'نشط'}}};
    await seedContractor();
    await submit();

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'pending');
    assert.strictEqual(received.length, 0, 'registry must not be called');
  });

  test('a freelance certificate never hits the CR endpoint', async () => {
    reply = {status: 200, body: {crName: 'x', status: {name: 'نشط'}}};
    await seedContractor();
    await db.collection('verificationRequests').doc(PHONE).set({
      contractorPhone: PHONE, contractorName: 'عبدالله محمد',
      document: 'freelanceCertificate', documentNumber: '123456',
      submittedAt: new Date().toISOString(), documentPath: '',
      status: 'pending',
    });

    const user = await decision();
    assert.strictEqual(user.verificationStatus, 'pending');
    assert.strictEqual(received.length, 0,
      'Wathq knows nothing about freelance certificates');
  });

  test('a malformed number is rejected before the registry is called',
    async () => {
      // No point paying for a lookup on a number that cannot be one.
      reply = {status: 200, body: {crName: 'x', status: {name: 'نشط'}}};
      await seedContractor();
      await db.collection('verificationRequests').doc(PHONE).set({
        contractorPhone: PHONE, contractorName: 'عبدالله محمد',
        document: 'commercialRegistration', documentNumber: '123',
        submittedAt: new Date().toISOString(), documentPath: '',
        status: 'pending',
      });

      const user = await decision();
      assert.strictEqual(user.verificationStatus, 'rejected');
      assert.strictEqual(received.length, 0);
    });
});
