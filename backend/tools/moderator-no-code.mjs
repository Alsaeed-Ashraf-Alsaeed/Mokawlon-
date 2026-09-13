#!/usr/bin/env node
// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير

/**
 * Turns the moderator's authenticator code off, or back on — with no deploy.
 *
 * ## How
 *
 * Every gate — `isModerator()` in `firestore.rules`, `isElevated` in
 * `backend/functions/index.js`, `currentSession` on the site, `ModeratorSession` in the
 * app — asks one question: is the `modUntil` claim in the future? Only
 * `elevateModerator` normally writes it, for twelve hours. `on` writes it for
 * decades instead, so the code screen never appears. Nothing caps the value.
 *
 * ## Running it
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=webapp/service-account.json \
 *     node backend/tools/moderator-no-code.mjs on       # no code needed
 *   ... node backend/tools/moderator-no-code.mjs off     # code required again
 *   ... node backend/tools/moderator-no-code.mjs status
 *
 * ## After `on`
 *
 * The claim reaches a session on its next token. The app picks it up within the
 * hour on its own; the site bakes claims into its cookie at sign-in, so sign out
 * of the site and back in once.
 *
 * ## After `off`
 *
 * Removing the claim is not enough on its own: a cookie or token minted while
 * it was on still carries the far-future value. So `off` also revokes every
 * session for these numbers — the site checks revocation on each request — and
 * each moderator signs in again and enters the code.
 *
 * ## What it costs
 *
 * While on, the second factor is gone: whoever takes over one of these phone
 * numbers holds the whole moderation panel, with no expiry.
 */

import { createRequire } from 'node:module';
import { argv, exit, env } from 'node:process';

const require = createRequire(import.meta.url);
const admin = require('firebase-admin');

const MODERATOR_PHONES = ['+966559020008', '+966539783865', '+393802027466'];

/** 2100-01-01T00:00:00Z. Far enough that it never lapses by accident. */
const NEVER = 4102444800;

const mode = (argv[2] || '').trim();
if (!['on', 'off', 'status'].includes(mode)) {
  console.error('usage: node backend/tools/moderator-no-code.mjs on|off|status');
  exit(2);
}

if (!env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error(
    'GOOGLE_APPLICATION_CREDENTIALS is not set. Point it at the service-account\n' +
    'JSON — webapp/service-account.json locally.');
  exit(2);
}

admin.initializeApp({ credential: admin.credential.applicationDefault() });
const auth = admin.auth();

function describe(until) {
  if (typeof until !== 'number') return 'no claim (code required)';
  if (until * 1000 <= Date.now()) return 'expired (code required)';
  if (until >= NEVER) return 'no code needed';
  return `code entered, valid until ${new Date(until * 1000).toISOString()}`;
}

let failed = false;
for (const phone of MODERATOR_PHONES) {
  let user;
  try {
    user = await auth.getUser(phone);
  } catch (err) {
    // No Auth record means the number has never signed in, and a claim cannot
    // be set on an account that does not exist. Sign in once, then run again.
    console.warn(`${phone}: skipped — ${err.code || err.message}`);
    failed = true;
    continue;
  }
  const claims = { ...(user.customClaims || {}) };
  const before = describe(claims.modUntil);

  if (mode === 'on') {
    claims.modUntil = NEVER;
    await auth.setCustomUserClaims(phone, claims);
  } else if (mode === 'off') {
    delete claims.modUntil;
    await auth.setCustomUserClaims(phone, claims);
    await auth.revokeRefreshTokens(phone);
  }

  const after = describe(
    (await auth.getUser(phone)).customClaims?.modUntil);
  console.log(mode === 'status' ?
    `${phone}: ${after}` :
    `${phone}: ${before}  →  ${after}`);
}

exit(failed ? 1 : 0);
