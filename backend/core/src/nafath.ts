// منصة مقاولون — نفاذ (T1, T2): the handshake's rows, and the worker's binding. Batch 50,
// migration 0293.
//
// The API opens a transaction for the signed-in caller (0020's row, the app's own to insert),
// claims it by its state when the provider's browser comes back (a door — the callback
// carries no sign-in), settles it with what the provider said, and the BINDING — one identity,
// one account — is the worker's (`nafath_bind` → `nafath_assert`). What the API keeps of the
// national id is an HMAC (`NAFATH_HMAC_KEY`) and a seal (`NID_ENC_KEY`); the digits themselves
// live only in the provider's reply, for the length of one request.
import { createHmac, randomBytes } from 'node:crypto';
import type { Queryer } from './properties.ts';

export const NAFATH_TRANSACTION_TTL_SECONDS = 10 * 60;
export const NAFATH_STARTS = { perHour: 5, perDay: 20 } as const;

/**
 * Whether the platform asks for Nafath before a publish or a contact (0498; the owner, 20 Nov 2026: «no one can publish a
 * project or a good or contacting anyone without nafath verficatIon»): `app_config` key `nafath`, field
 * `requiredForPublishers`, which until 0498 held property adverts alone and now holds every publish and every contact. The
 * field keeps its name because both front ends read it by that name. On only when the field is the JSON value true, as both
 * front ends have always read Firebase's `/config/nafath` (`gateFrom` in webapp/src/lib/nafath.ts, NafathConfig in the
 * app); an absent row or field, or any other value, is off, so it cannot throw on what is stored. Asked through
 * `nafath_required()`, the one reading every guard makes too (0498): until then `trg_property_nafath` read it with
 * `::boolean`, and the two parted on 14 of the 22 stored values the W-1 round-11 review measured. The shared server turns it
 * on in backend/staging/after-migrate.sql (S4), with the app's half; every fresh database, and every test's, has it off.
 */
export async function nafathGate(tx: Queryer): Promise<{ requiredForPublishers: boolean }> {
  const { rows: [r] } = await tx.query('SELECT nafath_required() AS required');
  return { requiredForPublishers: r?.required === true };
}

/**
 * The refusal of a publish or a contact to an account Nafath has not verified (0498), in the shape the database raises it:
 * 42501, the constraint `nafath_required`. Thrown by [requireNafath]; the API answers it, and the database's own, from every
 * route as 403 `{code: 'forbidden', reason: 'nafath_required'}` ([isNafathRequired]).
 */
export class NafathRequired extends Error {
  readonly code = '42501';
  readonly constraint = 'nafath_required';
  constructor() {
    super('nafath_required: this account has not verified its identity with Nafath');
    this.name = 'NafathRequired';
  }
}

/**
 * Asked FIRST at every door that publishes or contacts (0498), before anything is read, metered or written: the database's
 * guards refuse the same caller at the write, and this makes the refusal come before a meter is taken (a chat by advert
 * counts every answer it gives) and before any other refusal says something about what was asked. One read: the switch's
 * row and the caller's account, by their keys. Throws [NafathRequired] when the switch is on and the caller has not verified.
 */
export async function requireNafath(tx: Queryer): Promise<void> {
  const { rows: [r] } = await tx.query('SELECT nafath_stops_me() AS stops');
  if (r?.stops === true) throw new NafathRequired();
}

/** The Nafath refusal, whether core threw it ([requireNafath]) or a guard of the database raised it (0498; 0245's property
 *  guard since 0498 too): by its NAME, never its words, which are prose and may be reworded. */
export function isNafathRequired(err: unknown): boolean {
  try {
    const e = err as { code?: unknown; constraint?: unknown } | null;
    return e?.code === '42501' && e.constraint === 'nafath_required';
  } catch {
    return false;
  }
}

/** [nafathGate]'s answer on the wire (`GET /api/v1/config/nafath`): its one field, required, so a value the mapper
 *  stopped building fails the serialiser rather than reaching the app as an absent field it would read as off. */
export const NAFATH_GATE_SCHEMA = {
  type: 'object',
  properties: { requiredForPublishers: { type: 'boolean' } },
  required: ['requiredForPublishers'],
} as const;

/** T1. Open a handshake for the caller: state and nonce minted here, the row the caller's own. */
export async function startNafath(tx: Queryer, provider: string, ip: string | null | undefined): Promise<{ state: string; nonce: string } | 'rate_limited'> {
  const { rows: [m] } = await tx.query(`SELECT rate_limit_take('nafath_start', app_account_id()::text, $1, interval '1 hour', $2) AS ok`, [NAFATH_STARTS.perHour, NAFATH_STARTS.perDay]);
  if (m?.ok !== true) return 'rate_limited';
  const state = randomBytes(32).toString('base64url'), nonce = randomBytes(32).toString('base64url');
  await tx.query(
    `INSERT INTO nafath_transactions (account_id, state, nonce, provider, expires_at, ip)
     VALUES (app_account_id(), $1, $2, $3, now() + ($4 || ' seconds')::interval, $5)`, [state, nonce, provider, String(NAFATH_TRANSACTION_TTL_SECONDS), ip ?? null]);
  return { state, nonce };
}

export type Claimed = { problem: null; id: string; accountId: string; nonce: string; provider: string } | { problem: 'unknown_state' | 'state_used' | 'state_expired'; id: string | null };

/** T2, first half: the transaction by its state, consumed. Every miss is a word. */
export async function claimNafath(tx: Queryer, state: string): Promise<Claimed> {
  const { rows: [r] } = await tx.query('SELECT problem, id, account_id, nonce, provider FROM nafath_transaction_claim($1)', [state]);
  if (!r) return { problem: 'unknown_state', id: null };  // no row: a state nobody minted
  if (r.problem) return { problem: String(r.problem) as 'unknown_state' | 'state_used' | 'state_expired', id: r.id === null ? null : String(r.id) };
  return { problem: null, id: String(r.id), accountId: String(r.account_id), nonce: String(r.nonce), provider: String(r.provider) };
}

/** The identity's key: a keyed hash of the digits, never the digits. The key is `NAFATH_HMAC_KEY`. */
export function identityHmac(key: Buffer, nationalId: string): Buffer {
  return createHmac('sha256', key).update(`nafath:${nationalId}`).digest();
}

export type SettleOutcome = 'ok' | 'bad_code' | 'no_identity' | 'error';

/** T2, second half: what the provider said, for the same STATE the claim took. `ok` queues the worker's binding. */
export async function settleNafath(tx: Queryer, state: string, outcome: SettleOutcome, identity?: { hmac: Buffer; enc: Buffer; name: string } | null): Promise<void> {
  await tx.query('SELECT nafath_transaction_settle($1, $2, $3, $4, $5)', [state, outcome, identity?.hmac ?? null, identity?.enc ?? null, identity?.name ?? null]);
}
