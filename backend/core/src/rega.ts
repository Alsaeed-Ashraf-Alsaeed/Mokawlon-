// منصة مقاولون — «تحقق الآن» on the publisher's licences (migration 0484; the owner, 18 Nov 2026, first-hand).
//
// The API asks REGA with no connection held, between the two halves here: `takeRegaCheck` charges the caller's meter,
// `recordRegaCheck` writes REGA's answer through the one door (`rega_check_record`), which tells the person and, for a
// valid FAL, makes it the account's and brings back what its lapse hid. `falOf` is the caller's own FAL, for the form
// and the account page. Run as the app role, signed in.
import type { Queryer } from './properties.ts';

export type RegaKind = 'ad' | 'fal';
/** REGA's answers, and `not_holder` (0559, legal issue 7): valid at REGA, but its holder is not the person asking. */
export type RegaOutcome = 'valid' | 'not_found' | 'expired' | 'city_mismatch' | 'type_mismatch' | 'not_holder' | 'unavailable';

/** Per account and per kind: ten an hour, thirty a day. Every press counts, REGA's silence too (it is a press). */
export const REGA_CHECKS = { perHour: 10, perDay: 30 } as const;

/** The caller's meter for one kind. False when it is spent. */
export async function takeRegaCheck(tx: Queryer, kind: RegaKind): Promise<boolean> {
  const { rows: [r] } = await tx.query(
    `SELECT rate_limit_take($1, app_account_id()::text, $2, interval '1 hour', $3) AS ok`,
    [kind === 'ad' ? 'rega_ad_check' : 'rega_fal_check', REGA_CHECKS.perHour, REGA_CHECKS.perDay]);
  return r?.ok === true;
}

export interface RegaRecord {
  kind: RegaKind; number: string; propertyType?: string | null; cityId?: number | null;
  outcome: RegaOutcome; expiresOn?: string | null;
}

/** Writes REGA's answer for the caller and returns the check's id (the advertisement names it at send). */
export async function recordRegaCheck(tx: Queryer, r: RegaRecord): Promise<string> {
  const { rows: [row] } = await tx.query(
    'SELECT rega_check_record($1, $2, $3, $4::smallint, $5, $6::date) AS id',
    [r.kind, r.number, r.kind === 'ad' ? (r.propertyType ?? null) : null,
     r.kind === 'ad' ? (r.cityId ?? null) : null, r.outcome, r.outcome === 'valid' ? (r.expiresOn ?? null) : null]);
  return String(row.id);
}

/**
 * 0559 (legal issue 7; the owner, 8 Dec 2026: «can we compare the ids? the nafath id and the rega id?»): is the licence
 * REGA answered the caller's own. [holder] is REGA's holder ID keyed the way Nafath's is (`identityHmac`), compared with
 * the caller's own Nafath identity. True theirs, false someone else's, null: the caller has no Nafath identity to compare
 * with. Only the yes or no comes back.
 */
export async function holderIsMe(tx: Queryer, holder: Buffer): Promise<boolean | null> {
  const { rows: [r] } = await tx.query('SELECT rega_holder_is_me($1) AS v', [holder]);
  return r?.v === true ? true : r?.v === false ? false : null;
}

export interface FalView {
  /** The holder's own number, shown to them on the form's ✓ line; never to anybody else. */
  number: string | null;
  /** Verified, not lapsed, and ending after Riyadh's today: what «مرخّص من فال» means. */
  current: boolean;
  /** REGA's end date of the last valid check, `YYYY-MM-DD`. */
  expiresOn: string | null;
  /** The lapse the sweep recorded on the end date: the broker's adverts are hidden until a new valid check. */
  lapsed: boolean;
}

/** The caller's FAL. A caller who never checked one reads all-empty. */
export async function falOf(tx: Queryer): Promise<FalView> {
  const { rows: [a] } = await tx.query(
    `SELECT fal_number, to_char(fal_expires_on, 'YYYY-MM-DD') AS ends, fal_lapsed_at IS NOT NULL AS lapsed,
            account_fal_current(id) AS current
       FROM accounts WHERE id = app_account_id()`);
  if (!a) return { number: null, current: false, expiresOn: null, lapsed: false };
  return {
    number: a.fal_number === null ? null : String(a.fal_number),
    current: a.current === true,
    expiresOn: a.ends === null ? null : String(a.ends),
    lapsed: a.lapsed === true,
  };
}
