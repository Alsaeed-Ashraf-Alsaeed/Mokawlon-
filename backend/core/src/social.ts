// منصة مقاولون — the caller's own small lists: push tokens (V1, V2), saved things (L1–L3),
// blocked accounts (M1–M3). Batch 48; no migration.
//
// Every table here is owner-only under RLS (0150, 0160): the four `saved_*` tables and
// `blocks` are written directly under their `_own` policies (the CHECK is the caller), the
// push tokens through 0160's two doors. Nothing here is readable by anybody else, so there
// is no oracle to collapse: a thing that is not there to save is a 404, a self-block a 409,
// and doing the same thing twice is the same state (ON CONFLICT DO NOTHING).
import type { Queryer } from './properties.ts';
import { UUID_PATTERN } from './ids.ts';

const UUID = new RegExp(UUID_PATTERN);

export const SAVED_KINDS = ['contractor', 'listing', 'request', 'property'] as const;
export type SavedKind = typeof SAVED_KINDS[number];
const SAVED_TABLE: Record<SavedKind, { table: string; column: string }> = {
  contractor: { table: 'saved_contractors', column: 'contractor_id' },
  listing: { table: 'saved_listings', column: 'listing_id' },
  request: { table: 'saved_requests', column: 'request_id' },
  property: { table: 'saved_properties', column: 'property_id' },
};

/** L1. The ids of what I saved of one kind, newest first. */
export async function savedIds(tx: Queryer, kind: SavedKind): Promise<string[]> {
  const { rows } = await tx.query('SELECT target_id FROM saved_all WHERE kind = $1::saved_kind AND account_id = app_account_id() ORDER BY at DESC, target_id', [kind]);
  return rows.map((r) => String(r.target_id));
}

export type SaveOutcome = 'saved' | 'unknown' | 'self';

/** L2. Save one; saving it again is the same state. `unknown` when the thing is not there; `self` for one's own profile. */
export async function save(tx: Queryer, kind: SavedKind, id: string): Promise<SaveOutcome> {
  const { table, column } = SAVED_TABLE[kind];
  await tx.query('SAVEPOINT save_one');
  try {
    await tx.query(`INSERT INTO ${table} (account_id, ${column}) VALUES (app_account_id(), $1) ON CONFLICT DO NOTHING`, [id]);
    await tx.query('RELEASE SAVEPOINT save_one');
    return 'saved';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT save_one');
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.code === '23503') return 'unknown';
    if (e?.constraint === 'saved_contractors_check') return 'self';
    throw err;
  }
}

/** L3. Unsave one; not saved is the same state. */
export async function unsave(tx: Queryer, kind: SavedKind, id: string): Promise<void> {
  const { table, column } = SAVED_TABLE[kind];
  await tx.query(`DELETE FROM ${table} WHERE account_id = app_account_id() AND ${column} = $1`, [id]);
}

export interface BlockedAccount { id: string; name: string; at: string }

/**
 * M1. Whom I blocked, newest first, with the name the caller may read by accounts_read (0190, as 0212 and 0214 altered
 * it): the directory, or a tie —
 * a conversation, an engagement, an application or request, a review — and every name for a moderator; '' where none.
 */
export async function blockedAccounts(tx: Queryer): Promise<BlockedAccount[]> {
  const { rows } = await tx.query(
    `SELECT b.blocked_id, b.at, a.name FROM blocks b LEFT JOIN accounts a ON a.id = b.blocked_id
      WHERE b.blocker_id = app_account_id() ORDER BY b.at DESC, b.blocked_id`);
  return rows.map((r) => ({ id: String(r.blocked_id), name: String(r.name ?? ''), at: new Date(r.at as string).toISOString() }));
}

export type BlockOutcome = 'blocked' | 'unknown' | 'self';

/** M2. Block one; twice is once. The pair's thread closes and sends refuse by the block's own rules (0150, 0273). */
export async function block(tx: Queryer, id: string): Promise<BlockOutcome> {
  await tx.query('SAVEPOINT block_one');
  try {
    await tx.query('INSERT INTO blocks (blocker_id, blocked_id) VALUES (app_account_id(), $1) ON CONFLICT DO NOTHING', [id]);
    await tx.query('RELEASE SAVEPOINT block_one');
    return 'blocked';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT block_one');
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.code === '23503') return 'unknown';
    if (e?.constraint === 'blocks_check') return 'self';
    throw err;
  }
}

/** M3. Lift a block; none is the same state. */
export async function unblock(tx: Queryer, id: string): Promise<void> {
  await tx.query('DELETE FROM blocks WHERE blocker_id = app_account_id() AND blocked_id = $1', [id]);
}

/**
 * C9. Somebody signed in opened a call or a WhatsApp to the contractor [contractorId], from their profile: the contractor
 * is told «تواصل جديد» (W-8i, 0344), as both front ends told them on Firebase. The door decides everything — the caller is
 * the actor and the copy is the server's, only a contractor the public can see is told, once per caller and contractor a
 * day, metered per caller — and answers 0 or 1, which the route does not pass on. A malformed id names nobody.
 */
export async function contractorContacted(tx: Queryer, contractorId: string): Promise<number> {
  if (!UUID.test(contractorId)) return 0;
  const { rows: [r] } = await tx.query('SELECT contractor_contacted($1::uuid) AS n', [contractorId]);
  return Number(r.n);
}

export type DevicePlatform = 'ios' | 'android' | 'web';

// THE TOKEN IS A SECRET (c8, batch 48): registering moves a device to whoever presents its
// token, so the token is a bearer credential for that device's notification stream. It is
// never logged, never echoed in a reply or an error, never sent to analytics; since 0292 the
// two doors are its only writers.

/** V1. This device's token is mine, newest twenty kept (0160's door). */
export async function registerPushToken(tx: Queryer, token: string, platform: DevicePlatform): Promise<void> {
  await tx.query('SELECT push_token_register($1, $2::device_platform)', [token, platform]);
}

/** V2. Forget it (sign-out on this device); a token that is not mine or not there is the same state. */
export async function forgetPushToken(tx: Queryer, token: string): Promise<void> {
  await tx.query('SELECT push_token_forget($1)', [token]);
}
