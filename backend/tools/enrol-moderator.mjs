#!/usr/bin/env node
// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * Enrols a moderator's second factor.
 *
 * ## Why by hand, from a laptop
 *
 * The whole value of this factor is that it is not reachable through the thing
 * it protects. An in-app "set up 2FA" screen would be reachable by whoever just
 * took over the phone number, which is the attack — they would enrol their own
 * authenticator and be done. So enrolment is out of band, from a machine
 * holding the service account, and there is deliberately no way to do it from
 * either front end.
 *
 * ## Running it
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=webapp/service-account.json \
 *     node backend/tools/enrol-moderator.mjs +966559020008
 *
 * It prints a secret and an `otpauth://` URI. Scan the URI (or type the secret)
 * into Google Authenticator, 1Password, Aegis — anything that does TOTP — and
 * then sign in to /admin and enter the six digits it shows.
 *
 * ## After you run it
 *
 * The secret is printed ONCE and stored only in Firestore, under
 * `serverConfig/moderatorTotp`, which `firestore.rules` denies to every client
 * in both directions. Nothing can read it back to you. Losing it means running
 * this again, which issues a new one and invalidates the old.
 *
 * Re-running for a number that is already enrolled REPLACES its secret, so the
 * authenticator entry has to be replaced too. It asks before doing that.
 */

import { createRequire } from 'node:module';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout, argv, exit, env } from 'node:process';

const require = createRequire(import.meta.url);
const admin = require('firebase-admin');
const totp = require('../functions/totp.js');

const MODERATOR_PHONES = ['+966559020008', '+966539783865', '+393802027466'];
const DOC = 'serverConfig/moderatorTotp';

const phone = (argv[2] || '').trim();
if (!phone) {
  console.error('usage: node backend/tools/enrol-moderator.mjs +9665XXXXXXXX');
  exit(2);
}
if (!MODERATOR_PHONES.includes(phone)) {
  // Enrolling a number that is not on the list would produce a secret that can
  // never be used: `elevateModerator` checks the list first. Say so now rather
  // than after the write.
  console.error(
    `${phone} is not in MODERATOR_PHONES. Add it to these four lists first:\n` +
    '  firestore.rules            isModerator()\n' +
    '  storage.rules              verificationDocs read\n' +
    '  backend/functions/index.js         MODERATOR_PHONES\n' +
    '  webapp/src/lib/auth/moderators.ts\n' +
    'The app is not one of them: it draws الإدارة from the API\'s own list (B1),\n' +
    'and mobile-app/lib/data.dart Moderators.phones feeds only its support sheet.');
  exit(2);
}

if (!env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error(
    'GOOGLE_APPLICATION_CREDENTIALS is not set. Point it at the service-account\n' +
    'JSON — webapp/service-account.json locally — so the Admin SDK can write\n' +
    'serverConfig, which no client may touch.');
  exit(2);
}

admin.initializeApp({ credential: admin.credential.applicationDefault() });
const db = admin.firestore();

const ref = db.doc(DOC);
const snap = await ref.get();
const existing = snap.exists ? snap.data() : {};

const rl = createInterface({ input: stdin, output: stdout });
if (existing[phone]?.secret) {
  const answer = await rl.question(
    `${phone} is already enrolled (since ${existing[phone].enrolledAt}).\n` +
    'Replacing the secret invalidates the authenticator entry it is using.\n' +
    'Type REPLACE to continue: ');
  if (answer.trim() !== 'REPLACE') {
    console.log('Nothing changed.');
    rl.close();
    exit(0);
  }
}
rl.close();

const secret = totp.generateSecret();
await ref.set(
  { [phone]: { secret, enrolledAt: new Date().toISOString() } },
  { merge: true },
);

console.log(`
Enrolled ${phone}.

  Secret : ${secret}
  URI    : ${totp.provisioningUri(secret, phone)}

Add it to an authenticator app now — this is the only time it is shown.
Then sign in and enter the six digits at /admin.

An elevation lasts 12 hours, after which the queues ask again.
`);
await admin.app().delete();
