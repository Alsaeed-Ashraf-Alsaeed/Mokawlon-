// منصة مقاولون — a property is rated by the person who took it, and the owner replies (S-B, migration 0402; owner, 10 Nov 2026).
//
// The person named in a CONFIRMED deal rates its owner once (stars in halves, and words if they like); the owner answers once. Both are
// database doors (property_review_write / property_review_reply): each answers an OUTCOME for a refusal and writes nothing on one. This
// file maps outcomes to the shapes the routes send, and reads the deal back the way every route of the deal does, so the app draws one
// object (`Deal`, with its `review` and `canRate`) wherever it meets a deal. contract-deal-rating-profile.md v2.2 is the design.
//
// WHAT IS NOT HERE ON PURPOSE: no refusal for a block (a block does not rewrite history, 0261) and no meter (the table's two unique
// indexes, one rating per deal and one per property, are the bound); no door for a moderator's takedown (a later batch, if the owner wants a
// property rating reportable).
import type { Queryer } from './properties.ts';
import { dealById, eitherDoor, type Deal } from './deals.ts';

/** The draft of a rating: stars in halves from one to five, and words (up to 400 characters; absent, null and blank all store nothing). */
export interface PropertyReviewDraft { rate: number; body?: string | null }

/** Why a rating is refused; each is an outcome of the door and wrote nothing. A test holds this list equal to the door's own outcomes. */
export const RATE_REFUSALS = ['unknown', 'bad_rate', 'not_confirmed', 'already_rated'] as const;
export type RateRefusal = typeof RATE_REFUSALS[number];
export type RateOutcome = { outcome: 'written'; deal: Deal } | { outcome: RateRefusal };

/**
 * The person named rates the owner of a confirmed deal. `unknown` is ONE answer for a deal that is not theirs as the person named and
 * one that is not there. On success the deal is read back as the caller reads it: its `review` is filled and `canRate` is false.
 */
export async function rateDeal(tx: Queryer, dealId: string, draft: PropertyReviewDraft): Promise<RateOutcome> {
  // S-G2: a good's deal is rated through the same route; the property's door answers `unknown` (and writes nothing) for it.
  const o = await eitherDoor(tx, 'SELECT outcome FROM property_review_write($1, $2, $3)', 'SELECT outcome FROM listing_review_write($1, $2, $3)',
    [dealId, draft.rate, draft.body ?? '']);
  if (o === 'written') {
    const d = await dealById(tx, dealId);
    if (d) return { outcome: 'written', deal: d };
    throw new Error('a rating the door made is not readable by its writer');
  }
  return { outcome: o as RateRefusal };
}

/** Why a reply is refused (held equal to the door's outcomes by a test). */
export const REPLY_REFUSALS = ['blank', 'unknown', 'not_the_subject', 'already_replied'] as const;
export type ReplyRefusal = typeof REPLY_REFUSALS[number];
export type ReplyOutcome = { outcome: 'replied'; repliedAt: string } | { outcome: ReplyRefusal };

/** The rated owner answers a live rating, once. The person who rated is told by the door. */
export async function replyToPropertyReview(tx: Queryer, reviewId: string, reply: string): Promise<ReplyOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome, replied FROM property_review_reply($1, $2)', [reviewId, reply]);
  const o = String(r.outcome);
  if (o === 'replied') return { outcome: 'replied', repliedAt: new Date(r.replied as string).toISOString() };
  return { outcome: o as ReplyRefusal };
}

/** The rated publisher answers a live GOODS rating, once (S-G2, 0413's listing_review_reply). The person who rated is told by the door. */
export async function replyToGoodReview(tx: Queryer, reviewId: string, reply: string): Promise<ReplyOutcome> {
  const { rows: [r] } = await tx.query('SELECT outcome, replied FROM listing_review_reply($1, $2)', [reviewId, reply]);
  const o = String(r.outcome);
  if (o === 'replied') return { outcome: 'replied', repliedAt: new Date(r.replied as string).toISOString() };
  return { outcome: o as ReplyRefusal };
}
