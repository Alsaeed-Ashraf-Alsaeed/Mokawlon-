// منصة مقاولون — sign-in: A1 (ask for a code), A2 (check it), A3 (register), A4 (refresh).
//
// The database holds every rule that matters (0020, 0219): the code's life and attempt
// budget, the send cooldown and daily cap, the single-use proof a verification mints, the
// signup ticket, the one sign-in each verification buys, refresh-token rotation and reuse.
// This module is the sequence those functions are called in, inside ONE transaction per
// request (`withActor`), and the secrets the database never sees: the raw code, the raw
// proof, the raw refresh token and the raw signup ticket. The database stores hashes only.
//
// It returns OUTCOMES, it does not throw them. A wrong code must COMMIT, because the
// attempt it spent is the whole of the guessing budget; an outcome returned lets
// `withActor` commit, where a thrown one would roll the attempt back and give the guesser
// it for free. It throws only what should undo the request: a refusal from the database
// (`42501`), which means the request was not allowed to happen at all.
//
// No token is minted here. An access token is a signature over what this returns, made by
// the API with a key core never holds (`jose` and the key stay out of core).

import { createHash, createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { SignInTx, Tx } from './actor.ts';
import { acceptedName } from './me.ts';

export type Channel = 'whatsapp' | 'sms';
export type Platform = 'ios' | 'android' | 'web';

export interface AuthConfig {
  /** The HMAC key a code is hashed under. At least 32 bytes; the API refuses to start without it. */
  pepper: Buffer;
  /** How long a code lives, and the least time between two sends to one number. */
  codeTtlSeconds: number;
  cooldownSeconds: number;
  /** Store-review accounts: number → fixed code. Their codes are not sent (0020's demo_accounts). */
  demoCodes: ReadonlyMap<string, string>;
}

/** Where a request came from, as far as the request says: recorded on the session. */
export interface Device {
  ip?: string | null;
  platform?: Platform | null;
  appBuild?: number | null;
  userAgent?: string | null;
}

/** 32 random bytes, base64url: a refresh token, a signup ticket, a proof. */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** What the database stores for a token: its SHA-256, never the token. */
export const tokenHash = (token: string): Buffer => createHash('sha256').update(token).digest();

/**
 * What the database stores for a code: HMAC-SHA256 under the pepper, over `phone:code`.
 * The phone is in the message so one code cannot be tried against another number's hash,
 * and the pepper so a leaked table is not a list of six-digit codes (functions/index.js
 * `hashCode`, the same construction).
 */
export const codeHash = (pepper: Buffer, phone: string, code: string): Buffer =>
  createHmac('sha256', pepper).update(`${phone}:${code}`).digest();

/** A six-digit code, uniformly drawn: `randomInt`'s upper bound is exclusive. */
export const newCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * A number as the database keys it: `+9665XXXXXXXX`, from what a person types —
 * `0512345678`, `512345678`, `00966…`, `+966 5…` — or `null` when it is not a number.
 * Asked of `complaint_phone()` (0001) rather than written again here: one definition of
 * "a Saudi mobile, with or without its trunk zero", which is the rule the register already
 * uses for the same kind of input. Other dial codes pass through as E.164.
 */
export async function normalisePhone(tx: Tx, raw: unknown): Promise<string | null> {
  if (typeof raw !== 'string' || raw.length > 32) return null;
  const { rows } = await tx.query('SELECT complaint_phone($1) AS p', [raw]);
  const p = rows[0]?.p;
  return typeof p === 'string' ? p : null;
}

/** Per-IP ceilings, as the live functions had them (functions/index.js:240-250). */
export const IP_LIMITS = {
  send: { perHour: 12, perDay: 40 },
  verify: { perHour: 30, perDay: 120 },
} as const;

async function ipAllows(tx: Tx, scope: 'otp_ip_send' | 'otp_ip_verify', ip: string | null | undefined,
  limit: { perHour: number; perDay: number }): Promise<boolean> {
  // No address is no meter: a request with no IP cannot be one address's hundredth. The
  // API always passes one; this is a direct call from a test or a script.
  if (!ip) return true;
  const { rows } = await tx.query(
    `SELECT rate_limit_take($1, $2, $3, interval '1 hour', $4) AS ok`,
    [scope, ip, limit.perHour, limit.perDay]);
  return rows[0]?.ok === true;
}

// ---------------------------------------------------------------------------------------
// A1 — ask for a code
// ---------------------------------------------------------------------------------------

export type RequestOutcome =
  | { outcome: 'sent'; phone: string; expiresAt: string; code: string | null }
  | { outcome: 'cooldown'; retryAfterSeconds: number }
  | { outcome: 'daily_limit' }
  | { outcome: 'ip_limit' }
  | { outcome: 'invalid_phone' };

/**
 * A1. Issues a code for the number and hands it back to be SENT — `code` is null for a
 * demo number, whose fixed code is never sent. The caller sends it and only then answers
 * the client; a failed send must not look like a sent code.
 *
 * Every well-formed number gets the same answer whether or not it has an account: there
 * is no account check here, so A1 cannot be used to ask who is registered.
 */
export async function requestCode(
  tx: Tx, cfg: AuthConfig, input: { phone: unknown; channel: Channel; ip?: string | null },
): Promise<RequestOutcome> {
  const phone = await normalisePhone(tx, input.phone);
  if (phone === null) return { outcome: 'invalid_phone' };
  const demo = cfg.demoCodes.get(phone);
  // A demo number pays no per-IP meter either: a store reviewer on a shared address
  // must not be locked out by the address's other traffic.
  if (demo === undefined && !(await ipAllows(tx, 'otp_ip_send', input.ip, IP_LIMITS.send))) {
    return { outcome: 'ip_limit' };
  }
  const code = demo ?? newCode();
  const { rows } = await tx.query(
    `SELECT outcome, expires_at, retry_after
       FROM otp_issue($1, $2, $3::otp_channel, make_interval(secs => $4), make_interval(secs => $5), $6::inet)`,
    [phone, codeHash(cfg.pepper, phone, code), input.channel, cfg.codeTtlSeconds, cfg.cooldownSeconds,
     input.ip ?? null]);
  const r = rows[0] ?? {};
  if (r.outcome === 'cooldown') return { outcome: 'cooldown', retryAfterSeconds: Number(r.retry_after ?? 0) };
  if (r.outcome === 'daily_limit') return { outcome: 'daily_limit' };
  if (r.outcome !== 'sent') throw new Error(`otp_issue answered '${String(r.outcome)}'`);
  return {
    outcome: 'sent', phone,
    expiresAt: r.expires_at instanceof Date ? r.expires_at.toISOString() : String(r.expires_at),
    code: demo === undefined ? code : null,
  };
}

// ---------------------------------------------------------------------------------------
// A2 — check the code
// ---------------------------------------------------------------------------------------

export interface SignedIn {
  accountId: string;
  sessionId: string;
  /** The raw refresh token: handed to the client once, stored only as its hash. */
  refreshToken: string;
  refreshValidUntil: string;
}

export type VerifyOutcome =
  | ({ outcome: 'signed_in' } & SignedIn)
  | { outcome: 'new_number'; signupToken: string; signupValidUntil: string }
  | { outcome: 'wrong_code'; attemptsRemaining: number }
  | { outcome: 'expired' | 'no_pending_code' | 'too_many_attempts' | 'ip_limit' | 'invalid_phone' | 'invalid_code' };

async function startSession(tx: SignInTx, accountId: string, proofHash: Buffer, device: Device): Promise<SignedIn> {
  await tx.as({ role: 'user', accountId });
  const refreshToken = newToken();
  const { rows } = await tx.query(
    `SELECT session_id, valid_until
       FROM session_start($1, $2, $3::device_platform, $4, $5, $6::inet)`,
    [tokenHash(refreshToken), proofHash, device.platform ?? null, device.appBuild ?? null,
     device.userAgent ?? null, device.ip ?? null]);
  const r = rows[0];
  if (!r?.session_id) throw new Error('session_start returned no session');
  return {
    accountId, sessionId: String(r.session_id), refreshToken,
    refreshValidUntil: r.valid_until instanceof Date ? r.valid_until.toISOString() : String(r.valid_until),
  };
}

/**
 * A2. Checks the code. A number with an account signs in, in the same transaction; a new
 * number gets a signup ticket for A3. The proof `otp_verify` records is minted here and
 * spent here: it never leaves this function.
 */
export async function verifyCode(
  tx: SignInTx, cfg: AuthConfig, input: { phone: unknown; code: unknown; device?: Device },
): Promise<VerifyOutcome> {
  const device = input.device ?? {};
  const phone = await normalisePhone(tx, input.phone);
  if (phone === null) return { outcome: 'invalid_phone' };
  // A code is digits: anything else was never issued, and costs no attempt and no query.
  if (typeof input.code !== 'string' || !/^\d{4,8}$/.test(input.code)) return { outcome: 'invalid_code' };
  if (!cfg.demoCodes.has(phone) && !(await ipAllows(tx, 'otp_ip_verify', device.ip, IP_LIMITS.verify))) {
    return { outcome: 'ip_limit' };
  }
  const proof = newToken();
  const proofHash = tokenHash(proof);
  const { rows } = await tx.query(
    'SELECT outcome, attempts_remaining FROM otp_verify($1, $2, $3)',
    [phone, codeHash(cfg.pepper, phone, input.code), proofHash]);
  const v = rows[0] ?? {};
  if (v.outcome === 'wrong_code') return { outcome: 'wrong_code', attemptsRemaining: Number(v.attempts_remaining ?? 0) };
  if (v.outcome === 'expired' || v.outcome === 'no_pending_code' || v.outcome === 'too_many_attempts') {
    return { outcome: v.outcome };
  }
  if (v.outcome !== 'ok') throw new Error(`otp_verify answered '${String(v.outcome)}'`);
  return signInVerified(tx, phone, proofHash, device);
}

/**
 * After a number is verified, by A2's code or by Firebase's SMS (0380): the account it signs in to, or a sign-up ticket
 * for a new one. ONE copy, so the two ways in cannot drift on who a number signs in to, a suspended account or consent.
 */
async function signInVerified(
  tx: SignInTx, phone: string, proofHash: Buffer, device: Device,
): Promise<({ outcome: 'signed_in' } & SignedIn) | { outcome: 'new_number'; signupToken: string; signupValidUntil: string }> {
  const { rows: [who] } = await tx.query('SELECT otp_account($1, $2) AS id', [phone, proofHash]);
  const accountId = who?.id ?? null;
  if (accountId === null) {
    const signupToken = newToken();
    const { rows: [t] } = await tx.query('SELECT signup_ticket_issue($1, $2, $3, $4::inet) AS until',
      [phone, proofHash, tokenHash(signupToken), device.ip ?? null]);
    return {
      outcome: 'new_number', signupToken,
      signupValidUntil: t.until instanceof Date ? t.until.toISOString() : String(t.until),
    };
  }
  await tx.as({ role: 'user', accountId: String(accountId) });
  const { rows: [b] } = await tx.query('SELECT otp_bind_account($1, $2) AS ok', [phone, accountId]);
  if (b?.ok !== true) throw new Error('otp_bind_account bound nothing to a verification it had just made');
  return { outcome: 'signed_in', ...(await startSession(tx, String(accountId), proofHash, device)) };
}

export type FirebaseVerifyOutcome =
  | ({ outcome: 'signed_in' } & SignedIn)
  | { outcome: 'new_number'; signupToken: string; signupValidUntil: string }
  | { outcome: 'token_used' | 'daily_limit' | 'ip_limit' | 'invalid_phone' };

/**
 * FIREBASE-SMS (owner, 7 Nov: "sms with firebase"). The number a Firebase ID token proved — the API has checked the
 * token (`firebase-token.ts`) and passes its `phone_number` claim and the token's hash — is recorded as verified
 * (`otp_verify_firebase`, 0380: once per token, within A1's daily meter for the number), and then signs in exactly as
 * A2's does. The per-address meter is A2's: an SMS sign-in is a verification.
 */
export async function verifyFirebase(
  tx: SignInTx, input: { phone: unknown; idTokenHash: Buffer; device?: Device },
): Promise<FirebaseVerifyOutcome> {
  const device = input.device ?? {};
  const phone = await normalisePhone(tx, input.phone);
  if (phone === null) return { outcome: 'invalid_phone' };
  if (!(await ipAllows(tx, 'otp_ip_verify', device.ip, IP_LIMITS.verify))) return { outcome: 'ip_limit' };
  const proofHash = tokenHash(newToken());
  const { rows: [v] } = await tx.query('SELECT outcome FROM otp_verify_firebase($1, $2, $3, $4::inet)',
    [phone, proofHash, input.idTokenHash, device.ip ?? null]);
  if (v?.outcome === 'token_used' || v?.outcome === 'daily_limit') return { outcome: v.outcome };
  if (v?.outcome !== 'ok') throw new Error(`otp_verify_firebase answered '${String(v?.outcome)}'`);
  return signInVerified(tx, phone, proofHash, device);
}

// ---------------------------------------------------------------------------------------
// A3 — register
// ---------------------------------------------------------------------------------------

/** The two texts a person accepts to have an account, each by the version they were shown (0170). */
export interface Consents {
  terms: string;
  privacy: string;
}

export interface Registration {
  signupToken: string;
  role: 'customer' | 'contractor';
  name: string;
  /** The version of each text the sign-up screen showed and the person accepted: `terms-…`, `privacy-…`. */
  consents: Consents;
  /** Legal issue 29-a (0580): the person ticked «أقر بأن عمري 18 سنة أو أكثر». A sign-up without it is refused. */
  adult: boolean;
  device?: Device;
}

/**
 * A3. Spends the signup ticket to make the account, names it, records its acceptance of the
 * terms and of the privacy policy, and signs it in — all in one transaction, so a registration
 * that cannot sign in makes no account, and no account exists without its consent on record.
 * The ticket's hash is the sign-in's proof (`session_start` accepts a spent ticket of the same
 * verification).
 *
 * The public address is made here, from the name, as the loader made every migrated one
 * (`slugFor`). An account without one has no page address, no sitemap entry and a uuid
 * canonical (mokawlon-47, batch 11), and the application cannot set it afterwards. Six
 * random characters make a taken address rare; a taken one is tried again with new ones,
 * inside a savepoint, because the refusal aborts whatever it runs in. `mint` is the uuid
 * the six characters come from: a parameter so a test can make the first one collide.
 */
export async function register(tx: SignInTx, input: Registration, mint: () => string = randomUUID): Promise<SignedIn> {
  // The name FIRST, before anything reads the ticket: a refused name leaves the ticket as it was, so the person
  // corrects it and sends again. B2's rule (`acceptedName`), so the two writers of accounts.name take the same names.
  const name = acceptedName(input.name);
  if (name === null) throw new Error('name_invalid: a name has a letter or a digit in it, and at most 120 characters');
  // Legal issue 29-a (the owner, 12 Dec 2026: «29-a»): every sign-up states the person is 18 or older; without it, refused
  // before the ticket is read, as a refused name is.
  if (input.adult !== true) throw new Error('adult_required: a sign-up states «أقر بأن عمري 18 سنة أو أكثر»');
  // The published versions, before anything reads the ticket either. With none, no screen can have shown the text
  // that is published, and the definer's refusal below would read as legal_changed: every person told to update an
  // app that is up to date (the T-1 review's L1; app_config loses its 'legal' row to a TRUNCATE … CASCADE, as the
  // test suites run it). The platform's to fix, not the person's: refused as not configured, the ticket as it was.
  const { rows: [legal] } = await tx.query(
    "SELECT value->>'terms' AS terms, value->>'privacy' AS privacy FROM app_config WHERE key = 'legal'");
  if (!legal?.terms || !legal?.privacy) throw new Error('legal_unpublished: no published version of the terms or the privacy policy');
  const ticketHash = tokenHash(input.signupToken);
  let accountId: string | null = null;
  for (let attempt = 1; accountId === null; attempt++) {
    await tx.query('SAVEPOINT register_address');
    try {
      const { rows: [r] } = await tx.query('SELECT account_register($1, $2::party_role, $3) AS id',
        [ticketHash, input.role, slugFor(name, mint())]);
      accountId = String(r.id);
      await tx.query('RELEASE SAVEPOINT register_address');
    } catch (err) {
      await tx.query('ROLLBACK TO SAVEPOINT register_address');
      if (attempt >= SLUG_ATTEMPTS || !/^slug_taken\b/.test(err instanceof Error ? err.message : '')) throw err;
    }
  }
  await tx.as({ role: 'user', accountId });
  await tx.query('UPDATE accounts SET name = $2 WHERE id = $1', [accountId, name]);
  // A contractor is an account WITH a profile: the directory, the contractor's page and the
  // sitemap all join on it, so a contractor registered without one is listed nowhere.
  if (input.role === 'contractor') {
    await tx.query('INSERT INTO contractor_profiles (account_id) VALUES ($1)', [accountId]);
  }
  // Every sign-up asks «الموافقة على الشروط» and records it (owner, 22 October 2026): the terms and the
  // privacy policy, each by the version the screen showed, through the one door that records consent (0170).
  // A version that is not the published one is a screen still showing yesterday's text; refused, the whole
  // registration rolls back and the ticket is left as it was. No client spends it again, though: today's text
  // comes with the page loaded again or the app updated, and both start the sign-up over (the T-1 review's L2).
  for (const document of ['terms', 'privacy'] as const) {
    try {
      await tx.query('SELECT account_record_consent($1, $2)', [document, input.consents[document]]);
    } catch (err) {
      if ((err as { code?: unknown } | null)?.code === '23514') {
        throw new Error(`legal_changed: the ${document} version shown is not the published one`);
      }
      throw err;
    }
  }
  // 29-a (0580): when the person stated they are 18 or older, kept on the account in the same transaction.
  await tx.query('SELECT account_declare_adult()');
  // The welcome (W-8i, 0343): the new account's first inbox row, as both front ends wrote it on Firebase. In a
  // savepoint, and a refusal only rolls it back: a failed welcome must not turn a created account into a failed
  // sign-up (the app's rule). The door writes only in the transaction that made the account.
  await tx.query('SAVEPOINT register_welcome');
  try {
    await tx.query('SELECT account_welcome()');
    await tx.query('RELEASE SAVEPOINT register_welcome');
  } catch {
    await tx.query('ROLLBACK TO SAVEPOINT register_welcome');
  }
  return startSession(tx, accountId, ticketHash, input.device ?? {});
}

const SLUG_ATTEMPTS = 3;
const SLUG_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';   // no 0/1/i/l/o — misread aloud
const PHONEY = /[0-9\u0660-\u0669][0-9\u0660-\u0669\s\-().+]{4,}[0-9\u0660-\u0669]/g;

/**
 * A public address: up to five words of the name, then six characters from the last 30
 * bits of `uuid`. A COPY of `backend/etl/src/slug.mjs`'s `slugify`, held to it by a
 * differential test (`api/test/auth-slug.test.ts`), so a registered account's address has
 * the shape every loaded one has. A run with seven or more digits is a phone number people
 * put in their name, and it never reaches the URL.
 */
export function slugFor(name: string, uuid: string): string {
  const words = String(name ?? '')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(PHONEY, (m) => ((m.match(/[0-9\u0660-\u0669]/g) || []).length >= 7 ? ' ' : m))
    .replace(/[^\u0621-\u064AA-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-').filter(Boolean).slice(0, 5).join('-');
  let n = parseInt(uuid.replace(/-/g, '').slice(-8), 16) >>> 0;
  let tail = '';
  for (let i = 0; i < 6; i++) { tail = SLUG_ALPHABET[n % 31] + tail; n = Math.floor(n / 31); }
  return `${words.slice(0, 60) || 'مستخدم'}-${tail}`;
}

// ---------------------------------------------------------------------------------------
// A4 — refresh
// ---------------------------------------------------------------------------------------

export type RefreshOutcome =
  | { outcome: 'rotated'; accountId: string; sessionId: string; refreshToken: string; refreshValidUntil: string }
  | { outcome: 'unknown' | 'revoked' | 'expired' | 'reuse' };

/**
 * A4. Presents a refresh token and receives the next. `reuse` means the token was already
 * rotated and presented again: the database has revoked the whole family (0020), and the
 * caller must sign in again. The outcome is RETURNED so that revocation commits.
 */
export async function refresh(
  tx: Tx, input: { refreshToken: unknown; device?: Device },
): Promise<RefreshOutcome> {
  if (typeof input.refreshToken !== 'string' || input.refreshToken.length < 20 || input.refreshToken.length > 200) {
    return { outcome: 'unknown' };
  }
  const device = input.device ?? {};
  const next = newToken();
  const { rows: [r] } = await tx.query(
    `SELECT outcome, session_id, account_id, valid_until
       FROM session_rotate($1, $2, $3, $4, $5::inet)`,
    [tokenHash(input.refreshToken), tokenHash(next), device.appBuild ?? null, device.userAgent ?? null,
     device.ip ?? null]);
  if (r?.outcome !== 'rotated') {
    const o = r?.outcome;
    return { outcome: o === 'revoked' || o === 'expired' || o === 'reuse' ? o : 'unknown' };
  }
  return {
    outcome: 'rotated', accountId: String(r.account_id), sessionId: String(r.session_id), refreshToken: next,
    refreshValidUntil: r.valid_until instanceof Date ? r.valid_until.toISOString() : String(r.valid_until),
  };
}

// ---------------------------------------------------------------------------------------
// A5, A6 — sign out
// ---------------------------------------------------------------------------------------

/**
 * A5. Ends this sign-in: its whole refresh family, so no older token of the same device is
 * left to refresh. The transaction runs as the token's account AND session
 * (`withActor`), and `session_logout` refuses a session that is not the caller's own, so a
 * token for somebody else's session signs nobody out. A sign-in already ended answers 0:
 * a second tap is not an error.
 *
 * `pushToken` is this device's push token, deleted in the same transaction so the phone
 * stops receiving the account's notifications. Only the caller's own row can match: the
 * table's policy is the owner's.
 */
export async function logout(tx: Tx, input: { pushToken?: string | null } = {}): Promise<{ ended: number }> {
  const { rows: [r] } = await tx.query('SELECT session_logout() AS n');
  if (typeof input.pushToken === 'string' && input.pushToken !== '') {
    // Through the door since 0292: the app role no longer holds DELETE on push_tokens.
    await tx.query('SELECT push_token_forget($1)', [input.pushToken]);
  }
  return { ended: Number(r?.n ?? 0) };
}

/** A6. Ends every live sign-in of the account, this one included. Needs a live session. */
export async function logoutAll(tx: Tx): Promise<{ ended: number }> {
  const { rows: [r] } = await tx.query('SELECT session_logout_all() AS n');
  return { ended: Number(r?.n ?? 0) };
}

// ---------------------------------------------------------------------------------------
// A7 — the moderator's second factor
// ---------------------------------------------------------------------------------------

export type ElevateOutcome =
  | { outcome: 'elevated'; modUntil: string }
  /** `clockSkew`: the code matched the API's clock and the database's clock refused its step. */
  | { outcome: 'wrong_code'; clockSkew?: true }
  /** The sealed secret did not open: the SERVER's fault (a wrong key), never the moderator's guess. */
  | { outcome: 'unavailable' }
  | { outcome: 'forbidden' | 'not_enrolled' | 'too_many_attempts' | 'already_elevated' };

/**
 * A7. Elevates THIS sign-in to moderator for twelve hours, on a correct authenticator code.
 * The database counts the attempt, hands back the sealed secret, and records the step;
 * `check` — the API's, which holds `TOTP_KEK` — opens the secret and answers the step the
 * code matched, or null. The database cannot tell a checked code from an unchecked one
 * (0020, «What the API must do»), so this is the one place the comparison happens, and a
 * null never reaches `moderator_elevate`.
 *
 * OUTCOMES, NOT THROWS, where an attempt was spent: a wrong code is settled as failed and
 * COMMITTED, so a guess is never free, and so is a code the database refuses after it
 * matched (a step already used: the same six digits replayed). Each definer runs under a
 * savepoint, because its refusal aborts whatever it runs in.
 */
export async function elevate(
  tx: Tx, input: { code: string; ip?: string | null },
  check: (sealed: Buffer) => number | null | 'unopened',
): Promise<ElevateOutcome> {
  // Asked first, so a moderator tapping twice spends no attempt on the second tap.
  const { rows: [m] } = await tx.query('SELECT app_is_moderator() AS v');
  if (m?.v === true) return { outcome: 'already_elevated' };

  // Before the attempt is charged, so an attempt the SERVER could not judge can be undone.
  await tx.query('SAVEPOINT attempt');
  const issued = await guarded(tx, 'SELECT challenge, secret_enc FROM moderator_totp_challenge()', []);
  if ('refusal' in issued) {
    const why = issued.refusal;
    if (why === 'forbidden' || why === 'not_enrolled' || why === 'too_many_attempts') return { outcome: why };
    throw issued.error;
  }
  const { challenge, secret_enc: sealed } = issued.rows[0] as { challenge: string; secret_enc: Buffer };
  const step = check(sealed);
  if (step === 'unopened') {
    // A secret that does not open under this process's key is a wrong TOTP_KEK, not a
    // guess: counted, one misconfiguration would lock every moderator out, fifteen minutes
    // at a time, with nothing to say why (mokawlon-47). The challenge is rolled back with
    // the charge — an unsettled challenge counts as a failure too.
    await tx.query('ROLLBACK TO SAVEPOINT attempt');
    return { outcome: 'unavailable' };
  }
  if (step === null) {
    await tx.query('SELECT moderator_totp_fail($1)', [challenge]);
    return { outcome: 'wrong_code' };
  }
  const done = await guarded(tx, 'SELECT moderator_elevate($1, $2, $3::inet) AS until', [challenge, step, input.ip ?? null]);
  if ('refusal' in done) {
    // Matched, and still refused: a step already spent, or the API's clock a step away
    // from the database's. Either way the attempt counts.
    if (done.refusal === 'code_reused' || done.refusal === 'step_out_of_window') {
      await tx.query('SELECT moderator_totp_fail($1)', [challenge]);
      // Counted either way (a caller can offer an old step), but a skewed clock is said.
      return done.refusal === 'step_out_of_window' ? { outcome: 'wrong_code', clockSkew: true } : { outcome: 'wrong_code' };
    }
    if (done.refusal === 'already_elevated') return { outcome: 'already_elevated' };
    throw done.error;
  }
  const until = done.rows[0].until;
  return { outcome: 'elevated', modUntil: until instanceof Date ? until.toISOString() : String(until) };
}

/** A definer's refusal by its reason, after rolling back to before it; anything else rethrown. */
async function guarded(
  tx: Tx, sql: string, params: unknown[],
): Promise<{ rows: Record<string, unknown>[] } | { refusal: string; error: unknown }> {
  await tx.query('SAVEPOINT guarded');
  try {
    const out = await tx.query(sql, params);
    await tx.query('RELEASE SAVEPOINT guarded');
    return out;
  } catch (error) {
    await tx.query('ROLLBACK TO SAVEPOINT guarded');
    const msg = error instanceof Error ? error.message : '';
    const known = /^(forbidden|not_enrolled|too_many_attempts|code_reused|step_out_of_window|already_elevated|challenge_invalid)\b/.exec(msg);
    return { refusal: known ? known[1] : '', error };
  }
}
