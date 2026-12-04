// منصة مقاولون — نفاذ in the app (Elm's Rabet "Nafath App" API): the person types their national id,
// sees a two-digit number, and picks it in تطبيق نفاذ. Migration 0483.
//
// Three steps, so no database connection is held while Elm is asked anything:
//   1. `reserveNafathMfa`: may this account ask for this identity now? The meters are taken, an
//      open attempt for the SAME identity is resumed (Elm allows one live request per person), an
//      open attempt for another identity is closed, and the new attempt's id is minted.
//   2. the API asks Elm (`requestId` = that id) and gets {transId, random};
//   3. `recordNafathMfa`: the attempt is written whole, the identity sealed for the status call.
// Then the app polls: `pollNafathMfa` answers the attempt's word and, at most once per
// NAFATH_MFA_POLL_SECONDS, hands the API what it needs to ask Elm again; `settleNafathMfa` closes it
// with Elm's answer through `nafath_mfa_close`, which queues the same binding the redirect flow does.
//
// What leaves here never carries the digits: the view is {id, random, expiresAt, status}.
import { randomBytes } from 'node:crypto';
import type { Queryer } from './properties.ts';

/** How long the number is shown. Elm's own request lives about this long; the sweep closes ours a minute after. */
export const NAFATH_MFA_TTL_SECONDS = 180;
/** At most one status call to Elm per attempt in this many seconds, however often the app asks. */
export const NAFATH_MFA_POLL_SECONDS = 2;
/** Per account: the redirect flow's meter, shared (one account, one budget of attempts). Frozen: a ceiling is a constant. */
export const NAFATH_MFA_STARTS = Object.freeze({ perHour: 5, perDay: 20 } as const);
/** Per identity: so many accounts cannot flood one person's تطبيق نفاذ with requests. Frozen like the one above. */
export const NAFATH_IDENTITY_STARTS = Object.freeze({ perHour: 3, perDay: 10 } as const);
/** The two meters a fresh request takes (a resume takes none): per account, and per identity across accounts. */
export interface NafathMeters {
  readonly account: { readonly perHour: number; readonly perDay: number };
  readonly identity: { readonly perHour: number; readonly perDay: number };
}
/** What real Nafath (Elm's Rabet provider) is held to: 5 an hour and 20 a day per account, 3 an hour and 10 a day per
 *  identity. The default of `reserveNafathMfa`, so a caller that names no meters is held to these. */
export const NAFATH_REAL_METERS: NafathMeters = Object.freeze({ account: NAFATH_MFA_STARTS, identity: NAFATH_IDENTITY_STARTS });
/**
 * What the MOCK is held to (the test server, `NAFATH_MFA=mock` with `NAFATH_ALLOW_MOCK=1`; the owner, 4 Dec 2026:
 * «2-raise it», to «Nafath's 5 tries an hour on the test server: keep, or allow more»). Higher than the real ones on both.
 * The identity meter is raised this far because the mock's failure ids (the last two digits 01, 02 and 03) are
 * SHARED by every tester, and that meter counts across accounts: at 3 an hour one tester's tries would block another's.
 * Only the provider carries these (`NafathMfaProvider.meters`); the Rabet provider carries none, so real Nafath
 * keeps `NAFATH_REAL_METERS`. Frozen, with their inner objects: one object is handed to every request the mock takes.
 */
export const NAFATH_MOCK_METERS: NafathMeters = Object.freeze({
  account: Object.freeze({ perHour: 20, perDay: 60 }), identity: Object.freeze({ perHour: 30, perDay: 200 }),
});
/** Elm's pattern for the request (MfaRequestModel.nationalId). */
export const NATIONAL_ID = /^[1234569]\d{9}$/;

/** An id as typed: Elm's pattern, and for a national id (1…) or an iqama (2…) the Luhn check digit both carry.
 *  The other leading digits Elm admits are left to Elm. */
export function nationalIdLooksValid(id: string): boolean {
  if (!NATIONAL_ID.test(id)) return false;
  if (id[0] !== '1' && id[0] !== '2') return true;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    let d = id.charCodeAt(i) - 48;
    if (i % 2 === 0) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

export type NafathMfaStatus =
  | 'waiting' | 'binding' | 'verified'
  | 'rejected' | 'expired' | 'error' | 'identity_taken' | 'identity_mismatch';
export interface NafathMfaView { id: string; random: string; expiresAt: string; status: NafathMfaStatus }
export type NafathMfaRefusal = 'already_verified' | 'identity_mismatch' | 'rate_limited' | 'identity_rate_limited';

const iso = (v: unknown) => (v instanceof Date ? v : new Date(String(v))).toISOString();

/** An attempt's word from its row and the account's flag. */
function statusOf(r: Record<string, unknown>): NafathMfaStatus {
  if (r.consumed_at === null || r.consumed_at === undefined) return 'waiting';
  switch (r.outcome) {
    case 'ok': return r.verified === true ? 'verified' : 'binding';
    case 'rejected': case 'expired': case 'identity_taken': case 'identity_mismatch': return r.outcome;
    default: return 'error';
  }
}
const viewOf = (r: Record<string, unknown>): NafathMfaView =>
  ({ id: String(r.id), random: String(r.random), expiresAt: iso(r.expires_at), status: statusOf(r) });

const ROW = `t.id, t.random, t.expires_at, t.consumed_at, t.outcome, t.nid_hmac,
  (SELECT a.nafath_verified_at IS NOT NULL FROM accounts a WHERE a.id = t.account_id) AS verified`;

/**
 * Step 1. A refusal word; or the caller's live attempt for this same identity (`resume`: Elm would
 * refuse a second request for it, so the app shows the same number again); or a fresh id to ask Elm
 * with. The meters count only a fresh request: a resume asks Elm nothing. `meters` are the provider's own
 * (the mock's are higher); none named is real Nafath's.
 *
 * The account meter's key is `('nafath_start', account)`, the SAME row the redirect flow's `startNafath` takes
 * (core/src/nafath.ts, NAFATH_STARTS: 5 an hour, 20 a day). `rate_limit_take` keeps one counter per key and
 * compares it to the ceiling of the CALLER at the moment of the take, so a mock account that has made 6 starts in the
 * hour has a counter of 6: the number flow (ceiling 20) goes on, the redirect flow (ceiling 5) is refused until the
 * hour's window rolls. The day is the same: with 20 or more mock starts counted in a Riyadh day, a redirect start
 * (ceiling 20 a day) is refused until the day changes, while the number flow goes on to its own 60. The app no
 * longer reaches the redirect flow (NafathPage has no entry point).
 */
export async function reserveNafathMfa(tx: Queryer, hmac: Buffer, meters: NafathMeters = NAFATH_REAL_METERS):
  Promise<{ refused: NafathMfaRefusal } | { resume: NafathMfaView } | { id: string }> {
  const { rows: [p] } = await tx.query('SELECT nafath_mfa_precheck($1) AS word', [hmac]);
  if (p?.word === 'already_verified' || p?.word === 'identity_mismatch') return { refused: p.word };
  const { rows: open } = await tx.query(
    `SELECT ${ROW}, t.expires_at > now() AS live FROM nafath_transactions t
      WHERE t.account_id = app_account_id() AND t.kind = 'mfa' AND t.consumed_at IS NULL
      ORDER BY t.id DESC LIMIT 5`);
  const same = open.find((r) => r.live === true && Buffer.isBuffer(r.nid_hmac) && hmac.equals(r.nid_hmac));
  if (same) return { resume: viewOf(same) };
  const { rows: [m] } = await tx.query(
    `SELECT rate_limit_take('nafath_start', app_account_id()::text, $1, interval '1 hour', $2) AS ok`,
    [meters.account.perHour, meters.account.perDay]);
  if (m?.ok !== true) return { refused: 'rate_limited' };
  const { rows: [n] } = await tx.query(
    `SELECT rate_limit_take('nafath_identity', encode($1::bytea, 'hex'), $2, interval '1 hour', $3) AS ok`,
    [hmac, meters.identity.perHour, meters.identity.perDay]);
  if (n?.ok !== true) return { refused: 'identity_rate_limited' };
  // Another identity typed while one is open: the old attempt is given up, quietly, its seal erased.
  for (const r of open) await tx.query(`SELECT nafath_mfa_close($1, 'error')`, [r.id]);
  const { rows: [u] } = await tx.query('SELECT uuidv7() AS id');
  return { id: String(u!.id) };
}

/** Step 3. The attempt Elm accepted, written whole. Answers the view the app shows. */
export async function recordNafathMfa(tx: Queryer, a: {
  id: string; provider: string; transId: string; random: string; hmac: Buffer; enc: Buffer; ip: string | null | undefined;
}): Promise<NafathMfaView> {
  const { rows: [r] } = await tx.query(
    `INSERT INTO nafath_transactions (id, account_id, state, nonce, provider, expires_at, ip, kind, trans_id, random, nid_hmac, nid_enc)
     VALUES ($1, app_account_id(), $2, $3, $4, now() + ($5 || ' seconds')::interval, $6, 'mfa', $7, $8, $9, $10)
     RETURNING id, random, expires_at, consumed_at, outcome`,
    [a.id, randomBytes(24).toString('base64url'), randomBytes(24).toString('base64url'), a.provider,
     String(NAFATH_MFA_TTL_SECONDS), a.ip ?? null, a.transId, a.random, a.hmac, a.enc]);
  return viewOf(r!);
}

/** What the API needs to ask Elm about an open attempt: never leaves the server. */
export interface NafathMfaAsk { transId: string; random: string; enc: Buffer; provider: string }

/**
 * The caller's attempt by id (another account's is null: not theirs to know of). An open attempt
 * whose time is well past is closed as expired here. When the attempt is open and Elm was not asked
 * in the last NAFATH_MFA_POLL_SECONDS, `ask` is the claim to ask it now (one poller wins the slot).
 */
export async function pollNafathMfa(tx: Queryer, id: string): Promise<{ view: NafathMfaView; ask: NafathMfaAsk | null } | null> {
  const { rows: [r] } = await tx.query(
    `SELECT ${ROW}, t.expires_at < now() - interval '1 minute' AS stale FROM nafath_transactions t
      WHERE t.id = $1 AND t.account_id = app_account_id() AND t.kind = 'mfa'`, [id]);
  if (!r) return null;
  if (statusOf(r) !== 'waiting') return { view: viewOf(r), ask: null };
  if (r.stale === true) {
    await tx.query(`SELECT nafath_mfa_close($1, 'expired')`, [id]);
    return { view: { ...viewOf(r), status: 'expired' }, ask: null };
  }
  const { rows: [due] } = await tx.query(
    `UPDATE nafath_transactions SET last_polled_at = now()
      WHERE id = $1 AND consumed_at IS NULL
        AND (last_polled_at IS NULL OR last_polled_at < now() - ($2 || ' seconds')::interval)
      RETURNING trans_id, random, nid_enc, provider`, [id, String(NAFATH_MFA_POLL_SECONDS)]);
  if (!due || !Buffer.isBuffer(due.nid_enc)) return { view: viewOf(r), ask: null };
  return { view: viewOf(r), ask: { transId: String(due.trans_id), random: String(due.random), enc: due.nid_enc, provider: String(due.provider) } };
}

/** Elm's word on an open attempt. WAITING changes nothing; the rest close it. Answers the view after. */
export async function settleNafathMfa(tx: Queryer, id: string, elm: 'WAITING' | 'REJECTED' | 'EXPIRED' | 'COMPLETED'): Promise<NafathMfaView | null> {
  const outcome = elm === 'COMPLETED' ? 'ok' : elm === 'REJECTED' ? 'rejected' : elm === 'EXPIRED' ? 'expired' : null;
  if (outcome) await tx.query('SELECT nafath_mfa_close($1, $2)', [id, outcome]);
  const { rows: [r] } = await tx.query(
    `SELECT ${ROW} FROM nafath_transactions t WHERE t.id = $1 AND t.account_id = app_account_id() AND t.kind = 'mfa'`, [id]);
  return r ? viewOf(r) : null;
}

/** Closes the caller's open attempt as an error (Elm could not be reached about it, or the seal would not open). */
export async function failNafathMfa(tx: Queryer, id: string): Promise<void> {
  await tx.query(`SELECT nafath_mfa_close($1, 'error')`, [id]);
}

/** The caller's newest attempt still in its time, so an app killed mid-flow reopens on the same number. */
export async function currentNafathMfa(tx: Queryer): Promise<NafathMfaView | null> {
  const { rows: [r] } = await tx.query(
    `SELECT ${ROW} FROM nafath_transactions t
      WHERE t.account_id = app_account_id() AND t.kind = 'mfa' AND t.consumed_at IS NULL AND t.expires_at > now()
      ORDER BY t.id DESC LIMIT 1`);
  return r ? viewOf(r) : null;
}
