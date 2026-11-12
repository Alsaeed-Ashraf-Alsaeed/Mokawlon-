// منصة مقاولون — what sign-in needs from the environment, or why it cannot run.
//
// ABSENT IS NOT A CRASH. Like the signing key for JWKS (`jwks.ts`), a missing piece leaves
// the process running and the sign-in routes answering 503 `unavailable`, so `/health` and
// every public read keep working and the reason is one line in the log. A MALFORMED piece
// is the same answer with a different reason — never a half-configured sign-in: a short
// pepper, a demo list that does not parse, or a signer whose key the JWKS does not publish
// would each work for some requests and fail others.
//
// No value is ever echoed: every reason names the VARIABLE, never what it holds.

import type { AuthConfig } from '../../core/src/auth.ts';
import { makeSigner, makeVerifier, SignerInvalidError, type TokenSigner, type TokenVerifier } from './tokens.ts';
import { jwkSet, keysFromEnv } from './jwks.ts';
import { readKek } from './totp.ts';
import { logSender, type OtpSender } from './otp-sender.ts';
import { APPSENDER_DEFAULT_URL, appsenderSender } from './appsender.ts';

/** APPSENDER_WAIT_MS: how long a request waits for the gateway's verdict. From half a second to 15 s: the app's own client gives up at 20 s. */
export const APPSENDER_WAIT_MIN_MS = 500, APPSENDER_WAIT_MAX_MS = 15_000;
import { firebaseVerifier, type FirebaseVerifier } from './firebase-token.ts';

export interface AuthDeps {
  cfg: AuthConfig;
  signer: TokenSigner;
  /** Checks a signed-in request's access token against the keys the JWKS publishes. */
  verifier: TokenVerifier;
  /**
   * `TOTP_KEK`: opens a moderator's sealed authenticator secret (A7, `totp.ts`). Null when
   * unset, and then A7 alone answers 503 `not_configured` — the rest of sign-in is not a
   * moderator's and does not wait for it.
   */
  totpKey: Buffer | null;
  sender: OtpSender;
  /**
   * FIREBASE-SMS (owner, 7 Nov): checks the Firebase ID token an SMS sign-in brings (`firebase-token.ts`). Null — or
   * absent, in a test's hand-built deps — when FIREBASE_PROJECT_ID is unset, and then POST /auth/firebase alone answers
   * 503 channel_unavailable, as A1 answers SMS.
   */
  firebase?: FirebaseVerifier | null;
  /** The site's own origin, for the cross-site check on cookie requests: `https://mokawlon.com`. */
  siteOrigin: string;
  /** `Secure` on the cookies: everywhere but a developer's http://localhost. */
  secureCookies: boolean;
}

export type AuthFromEnv = { ok: true; auth: AuthDeps } | { ok: false; reason: string };

/** `+9665…:123456,+9665…:654321` — store-review accounts and their fixed codes. */
export function parseDemoAccounts(raw: string | undefined): Map<string, string> | null {
  const out = new Map<string, string>();
  if (raw === undefined || raw.trim() === '') return out;
  for (const part of raw.split(',')) {
    const m = /^\s*(\+\d{8,15}):(\d{4,8})\s*$/.exec(part);
    if (!m) return null;
    out.set(m[1], m[2]);
  }
  return out;
}

/**
 * TOTAL: it returns a reason and never throws. It reads a PRIVATE key, and `deps.ts`
 * prints what a configuration step throws in full; a reason written here names a
 * variable, where an error thrown from a library is not promised to leave the key out.
 */
export async function authFromEnv(
  env: Record<string, string | undefined>, devSink: (line: string) => void,
): Promise<AuthFromEnv> {
  try {
    return await read(env, devSink);
  } catch {
    return { ok: false, reason: 'the sign-in configuration could not be read' };
  }
}

async function read(
  env: Record<string, string | undefined>, devSink: (line: string) => void,
): Promise<AuthFromEnv> {
  const production = env.NODE_ENV === 'production';
  const pepper = env.OTP_PEPPER;
  if (!pepper) return { ok: false, reason: 'OTP_PEPPER is not set' };
  if (Buffer.byteLength(pepper, 'utf8') < 32) return { ok: false, reason: 'OTP_PEPPER is shorter than 32 bytes' };

  const demo = parseDemoAccounts(env.DEMO_ACCOUNTS);
  if (demo === null) return { ok: false, reason: 'DEMO_ACCOUNTS does not read as +number:code pairs separated by commas' };

  const kid = env.JWT_KID;
  const priv = env.JWT_PRIVATE_KEY_PEM;
  const pub = env.JWT_PUBLIC_KEY_PEM;
  if (!kid || !priv || !pub) return { ok: false, reason: 'JWT_KID, JWT_PRIVATE_KEY_PEM and JWT_PUBLIC_KEY_PEM are all required to sign in' };
  let signer: TokenSigner;
  try {
    signer = await makeSigner(kid, priv, pub);
  } catch (err) {
    return { ok: false, reason: err instanceof SignerInvalidError ? err.message : 'the signing key could not be read' };
  }
  // The verifier reads the SAME set the JWKS endpoint serves (`keysFromEnv`), so a token
  // this service accepts is one any other verifier holding the published set accepts too.
  let verifier: TokenVerifier;
  try {
    verifier = makeVerifier(await jwkSet(keysFromEnv(env)));
  } catch {
    return { ok: false, reason: 'the published key set could not be read' };
  }

  // Absent is allowed (see `totpKey`); present and not a 32-byte base64 key is refused, as
  // every malformed piece here is: a key that opens nothing would answer every moderator
  // "wrong code" and look like a typo on the phone.
  const totpKey = env.TOTP_KEK === undefined || env.TOTP_KEK === '' ? null : readKek(env.TOTP_KEK);
  if (env.TOTP_KEK && totpKey === null) return { ok: false, reason: 'TOTP_KEK is not 32 bytes of base64' };

  const codeTtlSeconds = 300;
  let sender: OtpSender;
  if (env.OTP_SENDER === 'appsenders') {
    // The old backend's gateway (owner, 7 Nov). Its two keys are the owner's, set on the server and never committed;
    // a reason names them and never holds them. A key still the deploy-time placeholder is the old sender's
    // `assertConfigured`: Appsenders would answer it with an error that reads like an expired key.
    const appKey = env.APPSENDER_APP_KEY, authKey = env.APPSENDER_AUTH_KEY;
    if (!appKey || !authKey) return { ok: false, reason: 'OTP_SENDER=appsenders needs APPSENDER_APP_KEY and APPSENDER_AUTH_KEY' };
    if (appKey.startsWith('PLACEHOLDER') || authKey.startsWith('PLACEHOLDER')) {
      return { ok: false, reason: 'APPSENDER_APP_KEY or APPSENDER_AUTH_KEY is still the placeholder' };
    }
    let url: URL;
    try { url = new URL(env.APPSENDER_URL || APPSENDER_DEFAULT_URL); } catch { return { ok: false, reason: 'APPSENDER_URL is not an address' }; }
    // The keys travel in the body, so in production they travel over TLS only.
    if (production && url.protocol !== 'https:') return { ok: false, reason: 'APPSENDER_URL must be https in production' };
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: 'APPSENDER_URL is not an address' };
    // How long a sign-in waits for the gateway's verdict (appsender.ts). Absent is the default; present and not a whole number of
    // milliseconds inside the bounds is refused by name, like its neighbours — a typo on a tuning knob must not silently become
    // a wait the app has already given up on.
    let waitMs: number | undefined;
    const rawWait = env.APPSENDER_WAIT_MS?.trim();
    if (rawWait) {
      waitMs = /^[0-9]{1,6}$/.test(rawWait) ? Number(rawWait) : NaN;
      if (!(waitMs >= APPSENDER_WAIT_MIN_MS && waitMs <= APPSENDER_WAIT_MAX_MS)) {
        return { ok: false, reason: `APPSENDER_WAIT_MS is not a whole number of milliseconds from ${APPSENDER_WAIT_MIN_MS} to ${APPSENDER_WAIT_MAX_MS}` };
      }
    }
    sender = appsenderSender({ url: url.href, appKey, authKey, codeTtlSeconds, waitMs, report: devSink });
  } else if (env.OTP_SENDER === 'log') {
    if (production) return { ok: false, reason: 'OTP_SENDER=log writes codes to the log and is refused in production' };
    sender = logSender(devSink);
  } else if (!env.OTP_SENDER) {
    return { ok: false, reason: 'OTP_SENDER is not set: no way to send a code' };
  } else {
    return { ok: false, reason: 'OTP_SENDER names a sender this build does not have' };
  }

  // FIREBASE-SMS: optional, as TOTP_KEK is — WhatsApp sign-in does not wait for it. Present, it must be a project id;
  // the emulator's unsigned tokens are a developer's, and refused in production as OTP_SENDER=log is.
  let firebase: FirebaseVerifier | null = null;
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST !== undefined && env.FIREBASE_AUTH_EMULATOR_HOST !== '';
  if (emulator && production) return { ok: false, reason: 'FIREBASE_AUTH_EMULATOR_HOST accepts unsigned tokens and is refused in production' };
  const projectId = env.FIREBASE_PROJECT_ID;
  if (projectId) {
    if (!/^[a-z0-9-]{4,40}$/.test(projectId)) return { ok: false, reason: 'FIREBASE_PROJECT_ID is not a Firebase project id' };
    firebase = firebaseVerifier({ projectId, emulator });
  } else if (emulator) {
    return { ok: false, reason: 'FIREBASE_AUTH_EMULATOR_HOST is set without FIREBASE_PROJECT_ID' };
  }

  const origin = env.SITE_ORIGIN;
  let siteOrigin: string;
  try {
    const u = new URL(origin ?? '');
    siteOrigin = u.origin;
    if (production && u.protocol !== 'https:') return { ok: false, reason: 'SITE_ORIGIN must be https in production' };
  } catch {
    return { ok: false, reason: 'SITE_ORIGIN is not set to the site\'s origin' };
  }

  return {
    ok: true,
    auth: {
      cfg: { pepper: Buffer.from(pepper, 'utf8'), codeTtlSeconds, cooldownSeconds: 60, demoCodes: demo },
      signer, verifier, totpKey, sender, firebase, siteOrigin,
      secureCookies: new URL(siteOrigin).protocol === 'https:',
    },
  };
}
