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
import { contentOwner, type ContentKind, type ContentRef } from './content-owner.ts';
import { cutText } from './text.ts';
import { requireNafath } from './nafath.ts';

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

/** What a block made by content (M2b) remembers: the kind of content, and its title as the blocker saw it (0354). */
export interface BlockedVia { kind: ContentKind; title: string }
export interface BlockedAccount { id: string; name: string; at: string; via: BlockedVia | null }

/** The title a block remembers, cut as 0354's CHECK holds it. */
const VIA_TITLE_MAX = 200;

/**
 * M1. Whom I blocked, newest first, with the name the caller may read by accounts_read (0190, as 0212 and 0214 altered
 * it): the directory, or a tie —
 * a conversation, an engagement, an application or request, a review — and every name for a moderator; '' where none.
 */
export async function blockedAccounts(tx: Queryer): Promise<BlockedAccount[]> {
  const { rows } = await tx.query(
    `SELECT b.blocked_id, b.at, a.name, b.via_kind, b.via_title FROM blocks b LEFT JOIN accounts a ON a.id = b.blocked_id
      WHERE b.blocker_id = app_account_id() ORDER BY b.at DESC, b.blocked_id`);
  return rows.map((r) => ({
    id: String(r.blocked_id), name: String(r.name ?? ''), at: new Date(r.at as string).toISOString(),
    // The content the block was made from (M2b, 0354), the blocker's own row: what the list shows where no name may be
    // read (the owner, 5 Nov 2026). Null for a block by account.
    via: r.via_kind === null || r.via_kind === undefined ? null : { kind: r.via_kind as ContentKind, title: String(r.via_title ?? '') },
  }));
}

/**
 * 0528 (the block batch; the owner, 27 and 28 Nov 2026): a block is REFUSED while a hire is under way between the two, in either direction, and the refusal names the hire's project and its text, for the
 * dialog that says which project and opens it (the app's BL0). `hired`: the CUSTOMER pressed block on the contractor he hired (`block_hired`: he cancels the project first, then blocks); `working`: the hired
 * CONTRACTOR pressed block on his customer (`block_working`: he reports instead). `projectId` is the project's id, and `label` its text cut at a word at 40, as the caller may read it: the customer's own
 * project's, and for the hired contractor only where the project is one he may read, else '' (the database gives it empty; the app says «أحد مشاريعه»).
 */
export interface BlockBarred { outcome: 'hired' | 'working'; projectId: string; label: string }
export type BlockOutcome = 'blocked' | 'unknown' | 'self' | BlockBarred;

/** The refusal `trg_blocks_tell` raises (23514, CONSTRAINT `block_hired` or `block_working`, DETAIL a JSON object `{projectId, label}`), or null for any other error. A DETAIL that is not that object leaves both empty. */
function barredBy(err: unknown): BlockBarred | null {
  const e = err as { code?: string; constraint?: string; detail?: string } | null;
  if (e?.code !== '23514' || (e.constraint !== 'block_hired' && e.constraint !== 'block_working')) return null;
  let d: { projectId?: unknown; label?: unknown } = {};
  try { const parsed: unknown = JSON.parse(e.detail ?? ''); if (parsed && typeof parsed === 'object') d = parsed as typeof d; } catch { /* no usable detail */ }
  return { outcome: e.constraint === 'block_hired' ? 'hired' : 'working', projectId: typeof d.projectId === 'string' ? d.projectId : '', label: typeof d.label === 'string' ? d.label : '' };
}

/**
 * M2. Block one; twice is once. The pair's thread closes and sends refuse by the block's own rules (0150, 0273). `via`:
 * the content a block by content (M2b) was made from, remembered in the same row (0354); a block that already stands
 * keeps what it had. A hire under way between the two REFUSES it (0528: `hired`, `working`): caught after
 * `ROLLBACK TO SAVEPOINT block_one`, so nothing the trigger did is kept and the transaction goes on (M2b's meter, taken before this, stays spent).
 */
export async function block(tx: Queryer, id: string, via: BlockedVia | null = null): Promise<BlockOutcome> {
  await tx.query('SAVEPOINT block_one');
  try {
    await tx.query(
      `INSERT INTO blocks (blocker_id, blocked_id, via_kind, via_title) VALUES (app_account_id(), $1, $2, $3) ON CONFLICT DO NOTHING`,
      [id, via?.kind ?? null, via?.title ?? null]);
    await tx.query('RELEASE SAVEPOINT block_one');
    return 'blocked';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT block_one');
    const e = err as { code?: string; constraint?: string } | null;
    if (e?.code === '23503') return 'unknown';
    if (e?.constraint === 'blocks_check') return 'self';
    const barred = barredBy(err);
    if (barred) return barred;
    throw err;
  }
}

/**
 * The share of blocks made by content, per caller: J2 BY ADVERT's (core's CHAT_BY_ADVERT), as the owner decided on
 * 5 Nov 2026 — each block so made hands the caller the owner's account, so it is metered like the door that does the
 * same, and nobody maps advertisers at scale. Its own scope: a visitor who messaged twenty advertisers can still block.
 */
export const BLOCK_BY_CONTENT = { perHour: 20, perDay: 60 } as const;

export type BlockByContentOutcome = { outcome: 'blocked'; id: string } | { outcome: 'unknown' | 'self' | 'rate_limited' } | BlockBarred;

/**
 * M2b. Block whoever posted a property, a listing, a sponsored advert or a request, from its page, which names nobody
 * (content-owner.ts). Like any block (owner, 5 Nov 2026): M2's own row, twice is once, and the answer names the
 * account, which M1 then lists by name and M3 lifts. The share is taken first, so a refused or unknown call spends it
 * too; `unknown` for content the caller could not open, a hidden advert's as no advert's; `self` for one's own.
 */
export async function blockByContent(tx: Queryer, ref: ContentRef): Promise<BlockByContentOutcome> {
  const { rows: [m] } = await tx.query(`SELECT rate_limit_take('block_by_content', app_account_id()::text, $1, interval '1 hour', $2) AS ok`,
    [BLOCK_BY_CONTENT.perHour, BLOCK_BY_CONTENT.perDay]);
  if (m?.ok !== true) return { outcome: 'rate_limited' };
  const found = await contentOwner(tx, ref);
  if (!found) return { outcome: 'unknown' };
  // The row remembers what it was made from, so «المحظورون» can say which advert where it may not say whom (0354).
  const title = cutText(found.summary.trim(), VIA_TITLE_MAX);
  const out = await block(tx, found.ownerId, title === '' ? null : { kind: ref.kind, title });
  if (out === 'blocked') return { outcome: 'blocked', id: found.ownerId };
  // A hire under way (0528) is refused with the project it names, and the meter taken above stays spent, as it does for a refusal of any kind here.
  return typeof out === 'string' ? { outcome: out } : out;
}

/**
 * The lifts of one block per pair (the blocker and the blocked), per hour and per day (0521, the plan's B7; the owner: «make sure to handle all the cases around it and the loops»). A BLOCK IS
 * REFUSED ONLY FOR A HIRE UNDER WAY BETWEEN THE TWO (0528, the owner's rule: the customer cancels first, the contractor reports instead; a person can always report), never for a meter; every block and every lift tells
 * the other person (0467), so the CYCLE of block and lift is what is bounded, at its lift. Four an hour and twelve a day, as a withdrawal's and a flip's meters are.
 */
export const UNBLOCK = { perHour: 4, perDay: 12 } as const;
export type UnblockOutcome = 'unblocked' | 'rate_limited';

/**
 * M3. Lift a block; none is the same state. METERED PER PAIR (0521): the count is taken only for a lift that happens (a lift of no block deletes nothing and charges nothing), after the delete and
 * under one savepoint, so a refused lift puts the block back and writes nothing (the 0467 notice of the lift is the delete's trigger, which the rollback undoes with it). Keyed by the blocker and the
 * blocked («blocker:blocked»), which is the whole pair: only a blocker lifts.
 */
export async function unblock(tx: Queryer, id: string): Promise<UnblockOutcome> {
  await tx.query('SAVEPOINT unblock_one');
  try {
    const { rows } = await tx.query('DELETE FROM blocks WHERE blocker_id = app_account_id() AND blocked_id = $1 RETURNING 1 AS lifted', [id]);
    if (rows.length === 0) { await tx.query('RELEASE SAVEPOINT unblock_one'); return 'unblocked'; }
    const { rows: [m] } = await tx.query(
      `SELECT rate_limit_take('unblock', app_account_id()::text || ':' || $1::text, $2, interval '1 hour', $3) AS ok`, [id, UNBLOCK.perHour, UNBLOCK.perDay]);
    if (m?.ok !== true) { await tx.query('ROLLBACK TO SAVEPOINT unblock_one'); return 'rate_limited'; }
    await tx.query('RELEASE SAVEPOINT unblock_one');
    return 'unblocked';
  } catch (err) {
    await tx.query('ROLLBACK TO SAVEPOINT unblock_one');
    throw err;
  }
}

/**
 * C9. Somebody signed in opened a call or a WhatsApp to the contractor [contractorId], from their profile: the contractor
 * is told «تواصل جديد» (W-8i, 0344), as both front ends told them on Firebase. The door decides everything — the caller is
 * the actor and the copy is the server's, only a contractor the public can see is told, once per caller and contractor a
 * day, metered per caller — and answers 0 or 1, which the route does not pass on. A malformed id names nobody.
 */
export async function contractorContacted(tx: Queryer, contractorId: string): Promise<number> {
  if (!UUID.test(contractorId)) return 0;
  // 0498: a contact asks for Nafath first, as the door itself does.
  await requireNafath(tx);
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
